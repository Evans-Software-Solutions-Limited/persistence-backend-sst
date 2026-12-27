import { ScreenShell } from "@/ui/components/ScreenShell";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "@tamagui/core";
import { Pressable, View as RNView } from "react-native";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Btn, HeaderBar, IconBtn } from "@/ui/components/foundation";
import { IconBack, iconDefaults } from "@/ui/components/icons";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { DatePickerField } from "@/ui/components/DatePickerField";
import { localDayISO } from "@/shared/utils";
import type {
  ProfileGender,
  ProfilePageHeightUnit,
  ProfilePageWeightUnit,
} from "@/domain/models/profilePage";
import { fixedNumber } from "@/shared/utils/locale";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import { parseTypedNumber } from "@/shared/utils/typed-number";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";

/**
 * Edit Profile screen — pure presenter. Shell-refreshed for 08-profile-
 * settings (STORY-008 AC 8.1): new <HeaderBar> + <Btn> + design tokens
 * replace the legacy Ionicons/StyleSheet chrome. Behaviour unchanged from
 * the M6 port (fullName + fitnessLevel + isProfilePublic), plus the new DOB
 * field (STORY-010 AC 10.3 — store DOB, derive age elsewhere).
 *
 * insets.top is applied to the header so content clears the notch (the
 * (tabs) layout's headerShown:false removed the native top inset — see
 * 14-navigation/SMOKE_TEST.md top-inset known-issue).
 */

export type EditProfileFitnessLevel =
  | "beginner"
  | "intermediate"
  | "advanced"
  | "elite";

const FITNESS_LEVELS: EditProfileFitnessLevel[] = [
  "beginner",
  "intermediate",
  "advanced",
  "elite",
];

/**
 * Sex options for the TDEE calculator. Framed as a metabolic input, not a
 * gender-identity statement — "Prefer not to say" persists as `other`, which
 * the calculator maps to the midpoint BMR baseline (nutrition.service).
 */
const GENDER_OPTIONS: { value: ProfileGender; label: string }[] = [
  {
    value: "male",
    get label() {
      return t("account:profile.male");
    },
  },
  {
    value: "female",
    get label() {
      return t("account:profile.female");
    },
  },
  {
    value: "other",
    get label() {
      return t("account:profile.other");
    },
  },
];

const CM_PER_INCH = 2.54;

function cmToFeetInches(cmValue: number): { feet: number; inches: number } {
  const totalInches = cmValue / CM_PER_INCH;
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches - feet * 12;
  return { feet, inches };
}

function feetInchesToCm(feet: number, inches: number): number {
  return (feet * 12 + inches) * CM_PER_INCH;
}

export type EditProfilePresenterProps = {
  fullName: string;
  fitnessLevel: EditProfileFitnessLevel;
  /** ISO date string (YYYY-MM-DD) or "" when unset. */
  dateOfBirth: string;
  /** Sex for the TDEE calc; null when never set (no chip selected). */
  gender: ProfileGender | null;
  /** Height in cm, as the raw text-field string; "" when unset. */
  heightCm: string;
  /** Persisted display-unit preference for the weigh-in sheet's weight
   *  toggle. Independent of `heightUnit` — users routinely mix units. */
  weightUnit: ProfilePageWeightUnit;
  /** Persisted display-unit preference for the height field below — this
   *  directly controls which input(s) render (cm vs ft+in), not just a
   *  seed for local state. */
  heightUnit: ProfilePageHeightUnit;
  /**
   * v1 launch: the "Public Profile" toggle is NOT rendered — public profile
   * discoverability ships no discovery UI or moderation yet (Apple Guideline
   * 1.2 de-risk). The container wiring is intentionally left in place (still
   * passed, just unrendered) so public sharing can be reintroduced WITH
   * moderation later without re-threading the props.
   */
  isProfilePublic: boolean;
  isSaving: boolean;
  isLoadingInitial: boolean;
  errorMessage: string | null;

  onFullNameChange: (value: string) => void;
  onFitnessLevelChange: (value: EditProfileFitnessLevel) => void;
  onDateOfBirthChange: (value: string) => void;
  onGenderChange: (value: ProfileGender) => void;
  onHeightCmChange: (value: string) => void;
  onWeightUnitChange: (value: ProfilePageWeightUnit) => void;
  onHeightUnitChange: (value: ProfilePageHeightUnit) => void;
  onIsProfilePublicChange: (value: boolean) => void;
  onSave: () => void;
  onBack: () => void;
  /** Onboarding reuses this screen with journey-specific shell copy/actions. */
  onboarding?: boolean;
  title?: string;
  eyebrow?: string;
  subtitle?: string;
  saveLabel?: string;
  onSkip?: () => void;
  /** Current avatar URL (null when no avatar set). */
  avatarUrl?: string | null;
  /** Cache-bust key for the avatar image. */
  avatarCacheKey?: number;
  /** True while the avatar picker/upload is in flight. */
  isAvatarWorking?: boolean;
  /** Opens the avatar picker sheet (Camera / Library / Remove / Cancel). */
  onSelectAvatar?: () => void;
};

export function EditProfilePresenter({
  fullName,
  fitnessLevel,
  dateOfBirth,
  gender,
  heightCm,
  weightUnit,
  heightUnit,
  // `isProfilePublic` / `onIsProfilePublicChange` are intentionally NOT
  // destructured/rendered for v1 — see the props-type note. Kept on the type
  // so the container wiring stays intact for a later moderated re-launch.
  isSaving,
  isLoadingInitial,
  errorMessage,
  avatarUrl,
  avatarCacheKey = 0,
  isAvatarWorking = false,
  onSelectAvatar,
  onFullNameChange,
  onFitnessLevelChange,
  onDateOfBirthChange,
  onGenderChange,
  onHeightCmChange,
  onWeightUnitChange,
  onHeightUnitChange,
  onSave,
  onBack,
  onboarding = false,
  title,
  eyebrow,
  subtitle,
  saveLabel,
  onSkip,
}: EditProfilePresenterProps) {
  const t = useT();
  const styles = useStyles();
  const { color, pick } = usePalette();
  const insets = useSafeAreaInsets();

  // Raw text backing the feet/inches inputs when `heightUnit === "ftin"`.
  // Canonical value is always cm (matches the `heightCm` prop/DB column);
  // these are a display convenience derived from it, never a second source
  // of truth. `heightUnit` itself is a controlled prop (persisted from the
  // profile) — no local mirror/seed-effect needed for the toggle itself,
  // only for re-deriving feet/inches text whenever we (re-)enter ft/in mode
  // from cm mode or from first mount.
  const [feetText, setFeetText] = useState("");
  const [inchesText, setInchesText] = useState("");
  useRewriteNumbers((again) => {
    setFeetText(again);
    setInchesText(again);
  });

  const seedFeetInchesFromCm = (cmString: string) => {
    const cmNum = parseTypedNumber(cmString);
    if (cmNum === null) {
      setFeetText("");
      setInchesText("");
    } else {
      const { feet, inches } = cmToFeetInches(cmNum);
      setFeetText(String(feet));
      setInchesText(fixedNumber(inches, 1));
    }
  };

  const prevHeightUnitRef = useRef<ProfilePageHeightUnit | null>(null);
  useEffect(() => {
    if (isLoadingInitial) return;
    if (heightUnit === "ftin" && prevHeightUnitRef.current !== "ftin") {
      seedFeetInchesFromCm(heightCm);
    }
    prevHeightUnitRef.current = heightUnit;
    // `heightCm` deliberately omitted — this re-derives feet/inches only on
    // an ftin-mode ENTRY (mount-while-ftin, or a cm→ftin toggle), not on
    // every cm change, so it doesn't fight the ft/in fields' own typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoadingInitial, heightUnit]);

  const commitFeetInches = (feetStr: string, inchesStr: string) => {
    const trimmedFeet = feetStr.trim();
    const trimmedInches = inchesStr.trim();
    if (trimmedFeet === "" && trimmedInches === "") {
      onHeightCmChange("");
      return;
    }
    const feet = trimmedFeet === "" ? 0 : parseTypedNumber(trimmedFeet);
    const inches = trimmedInches === "" ? 0 : parseTypedNumber(trimmedInches);
    if (feet === null || inches === null) return;
    onHeightCmChange(fixedNumber(feetInchesToCm(feet, inches), 1));
  };
  const onFeetChange = (text: string) => {
    setFeetText(text);
    commitFeetInches(text, inchesText);
  };
  const onInchesChange = (text: string) => {
    setInchesText(text);
    commitFeetInches(feetText, text);
  };

  const body = isLoadingInitial ? (
    <View flex={1} alignItems="center" justifyContent="center">
      <PLogoDrawLoader />
    </View>
  ) : (
    <KeyboardAvoider style={{ flex: 1 }}>
      <KeyboardAwareScroll
        bottomOffset={onboarding ? clearFooter(76 + insets.bottom) : undefined}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: onboarding ? 16 : 20,
          paddingTop: onboarding ? 4 : 12,
          paddingBottom: onboarding ? 88 : 40 + insets.bottom,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {errorMessage ? (
          <View
            marginBottom={16}
            paddingHorizontal={14}
            paddingVertical={10}
            borderRadius={12}
            backgroundColor="$errorDim"
            borderWidth={1}
            borderColor="$errorLine"
            testID="edit-profile-error"
          >
            <Text
              fontFamily="$body"
              fontSize={13}
              color="$errorText"
              textAlign="center"
            >
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {/* Avatar */}
        {onSelectAvatar ? (
          <Pressable
            onPress={onSelectAvatar}
            disabled={isAvatarWorking || isSaving}
            accessibilityRole="button"
            accessibilityLabel={t("account:profile.changePicture")}
            testID="edit-profile-avatar"
            style={({ pressed }) => ({
              opacity: pressed ? 0.8 : 1,
              alignItems: "center",
              marginBottom: 24,
            })}
          >
            <RNView
              style={{
                width: 80,
                height: 80,
                borderRadius: 9999,
                backgroundColor: pick("#171922", color.$surface2),
                borderWidth: 2,
                borderColor: pick("#23252F", color.$border2),
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              {avatarUrl ? (
                <Image
                  key={`${avatarUrl}-${avatarCacheKey}`}
                  source={{
                    uri: `${avatarUrl}${avatarUrl.includes("?") ? "&" : "?"}_cb=${avatarCacheKey}`,
                  }}
                  style={{ width: 76, height: 76, borderRadius: 9999 }}
                  contentFit="cover"
                  transition={200}
                  cachePolicy="memory-disk"
                  testID="edit-profile-avatar-image"
                />
              ) : (
                <Text
                  fontFamily="$display"
                  fontWeight="700"
                  fontSize={28}
                  color="$text3"
                >
                  {fullName.trim().charAt(0).toUpperCase() || "–"}
                </Text>
              )}
            </RNView>
            <Text
              fontFamily="$body"
              fontSize={12}
              color="$primaryText"
              marginTop={8}
            >
              {isAvatarWorking
                ? t("account:profile.uploading")
                : t("account:profile.changePhoto")}
            </Text>
          </Pressable>
        ) : null}

        {/* Full Name */}
        <View marginBottom={20}>
          <FieldLabel>{t("account:profile.fullName")}</FieldLabel>
          <TextInput
            style={styles.input}
            value={fullName}
            onChangeText={onFullNameChange}
            placeholder={t("account:profile.fullNameExample")}
            placeholderTextColor={color.$text3}
            autoCapitalize="words"
            autoCorrect={false}
            editable={!isSaving}
            testID="edit-profile-full-name"
          />
        </View>

        {/* Date of Birth (STORY-010) */}
        <View marginBottom={20}>
          <FieldLabel>{t("account:profile.birthDate")}</FieldLabel>
          <DatePickerField
            label={t("account:profile.birthDateLabel")}
            value={dateOfBirth}
            onChange={onDateOfBirthChange}
            maximumDate={localDayISO()}
            allowClear
            disabled={isSaving}
            helperText={t("account:profile.birthDateHelp")}
            testID="edit-profile-dob"
          />
        </View>

        {/* Sex — TDEE calculator input (M9). Framed as a metabolic input. */}
        <View marginBottom={20}>
          <FieldLabel>{t("account:profile.sex")}</FieldLabel>
          <View flexDirection="row" flexWrap="wrap" gap={8}>
            {GENDER_OPTIONS.map((option) => {
              const selected = option.value === gender;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => onGenderChange(option.value)}
                  disabled={isSaving}
                  testID={`edit-profile-gender-${option.value}`}
                  style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
                >
                  <View
                    paddingHorizontal={16}
                    paddingVertical={10}
                    borderRadius={12}
                    backgroundColor={selected ? "$primaryDim" : "$cardRaised"}
                    borderWidth={1}
                    borderColor={selected ? "$primaryLine" : "$border"}
                  >
                    <Text
                      fontFamily="$display"
                      fontSize={13}
                      fontWeight={selected ? "700" : "400"}
                      color={selected ? "$primaryText" : "$text2"}
                    >
                      {option.label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <Text fontFamily="$body" fontSize={11} color="$text3" marginTop={4}>
            {t("account:profile.caloriesOnly")}
          </Text>
        </View>

        {/* Height — TDEE calculator input (M9). Canonical value is always
              cm (matches the `heightCm` prop/DB column); ft+in is a display
              convenience converted at the toggle boundary. */}
        <View marginBottom={20}>
          <View
            flexDirection="row"
            alignItems="center"
            justifyContent="space-between"
            marginBottom={8}
          >
            <FieldLabel>{t("account:profile.height")}</FieldLabel>
            <View
              flexDirection="row"
              gap={4}
              backgroundColor="$surface3"
              borderRadius={999}
              padding={3}
            >
              {(["cm", "ftin"] as const).map((u) => {
                const on = heightUnit === u;
                return (
                  <Pressable
                    key={u}
                    onPress={() => onHeightUnitChange(u)}
                    disabled={isSaving}
                    testID={`edit-profile-height-unit-${u}`}
                    accessibilityLabel={
                      u === "cm"
                        ? t("account:profile.useCm")
                        : t("account:profile.useFeet")
                    }
                  >
                    <View
                      paddingVertical={6}
                      paddingHorizontal={12}
                      borderRadius={999}
                      backgroundColor={on ? "$primary" : "transparent"}
                      outlineWidth={1}
                      outlineColor={on ? "$primaryEdge" : "transparent"}
                      outlineOffset={-1}
                    >
                      <Text
                        fontWeight="700"
                        fontSize={11.5}
                        color={on ? "$primaryInk" : "$text3"}
                      >
                        {u === "cm"
                          ? t("account:profile.unitCm")
                          : t("account:profile.unitFeet")}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {heightUnit === "cm" ? (
            <TextInput
              style={styles.input}
              value={heightCm}
              onChangeText={onHeightCmChange}
              placeholder={t("account:profile.heightExample")}
              placeholderTextColor={color.$text3}
              keyboardType="number-pad"
              editable={!isSaving}
              testID="edit-profile-height"
            />
          ) : (
            <View flexDirection="row" gap={10}>
              <View flex={1}>
                <TextInput
                  style={styles.input}
                  value={feetText}
                  onChangeText={onFeetChange}
                  placeholder={t("account:profile.feet")}
                  placeholderTextColor={color.$text3}
                  keyboardType="number-pad"
                  editable={!isSaving}
                  testID="edit-profile-height-feet"
                />
              </View>
              <View flex={1}>
                <TextInput
                  style={styles.input}
                  value={inchesText}
                  onChangeText={onInchesChange}
                  placeholder={t("account:profile.inches")}
                  placeholderTextColor={color.$text3}
                  keyboardType="decimal-pad"
                  editable={!isSaving}
                  testID="edit-profile-height-inches"
                />
              </View>
            </View>
          )}
          <Text fontFamily="$body" fontSize={11} color="$text3" marginTop={4}>
            {t("account:profile.caloriesOnly")}
          </Text>
        </View>

        {/* Weight unit — persisted preference for the weigh-in sheet's
              kg/lb toggle. Independent of height's unit below: users
              routinely mix units (e.g. kg + ft/in). */}
        <View marginBottom={20}>
          <FieldLabel>{t("account:profile.weightUnit")}</FieldLabel>
          <View flexDirection="row" flexWrap="wrap" gap={8}>
            {[
              { value: "kg" as const, label: t("account:profile.kilograms") },
              { value: "lb" as const, label: t("account:profile.pounds") },
            ].map((option) => {
              const selected = option.value === weightUnit;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => onWeightUnitChange(option.value)}
                  disabled={isSaving}
                  testID={`edit-profile-weight-unit-${option.value}`}
                  style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
                >
                  <View
                    paddingHorizontal={16}
                    paddingVertical={10}
                    borderRadius={12}
                    backgroundColor={selected ? "$primaryDim" : "$cardRaised"}
                    borderWidth={1}
                    borderColor={selected ? "$primaryLine" : "$border"}
                  >
                    <Text
                      fontFamily="$display"
                      fontSize={13}
                      fontWeight={selected ? "700" : "400"}
                      color={selected ? "$primaryText" : "$text2"}
                    >
                      {option.label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Fitness Level */}
        <View marginBottom={20}>
          <FieldLabel>{t("account:profile.fitnessLevel")}</FieldLabel>
          <View flexDirection="row" flexWrap="wrap" gap={8}>
            {FITNESS_LEVELS.map((level) => {
              const selected = level === fitnessLevel;
              return (
                <Pressable
                  key={level}
                  onPress={() => onFitnessLevelChange(level)}
                  disabled={isSaving}
                  testID={`edit-profile-fitness-${level}`}
                  style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
                >
                  <View
                    paddingHorizontal={16}
                    paddingVertical={10}
                    borderRadius={12}
                    backgroundColor={selected ? "$primaryDim" : "$cardRaised"}
                    borderWidth={1}
                    borderColor={selected ? "$primaryLine" : "$border"}
                  >
                    <Text
                      fontFamily="$display"
                      fontSize={13}
                      fontWeight={selected ? "700" : "400"}
                      color={selected ? "$primaryText" : "$text2"}
                    >
                      {t(`account:profile.level.${level}`)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Public Profile — HIDDEN for v1 launch (public discoverability
              ships no discovery UI / moderation yet; Apple Guideline 1.2
              de-risk). Container wiring retained; see the props-type note.
              Reintroduce WITH moderation in a later update. */}

        {onboarding ? null : (
          <View marginTop={8}>
            <Btn
              variant="filled"
              tone="primary"
              size="lg"
              full
              onPress={onSave}
              disabled={isSaving}
              testID="edit-profile-save"
            >
              {isSaving
                ? t("account:profile.saving")
                : (saveLabel ?? t("account:profile.save"))}
            </Btn>
          </View>
        )}
      </KeyboardAwareScroll>
      {onboarding ? (
        <View
          paddingHorizontal={20}
          paddingTop={12}
          paddingBottom={insets.bottom + 12}
          backgroundColor="$bg"
          borderTopWidth={1}
          borderColor="$border"
          testID="edit-profile-save-footer"
        >
          <Btn
            variant="filled"
            tone="primary"
            size="lg"
            full
            onPress={onSave}
            disabled={isSaving}
            testID="edit-profile-save"
          >
            {isSaving
              ? t("account:profile.saving")
              : (saveLabel ?? t("account:profile.save"))}
          </Btn>
        </View>
      ) : null}
    </KeyboardAvoider>
  );

  if (!onboarding) {
    return (
      <ScreenShell
        template="pushed"
        title={title ?? t("account:profile.edit")}
        onBack={onBack}
        backLabel={t("account:goBack")}
        backTestID="edit-profile-back"
        testID="edit-profile-screen"
      >
        {body}
      </ScreenShell>
    );
  }

  return (
    <View flex={1} paddingTop={insets.top} testID="edit-profile-screen">
      <HeaderBar
        large
        title={title ?? t("account:profile.edit")}
        eyebrow={eyebrow}
        sub={subtitle}
        leading={
          <IconBtn
            icon={<IconBack {...iconDefaults({ size: 20 })} />}
            tone="ghost"
            onPress={onBack}
            accessibilityLabel={t("account:goBack")}
            testID="edit-profile-back"
          />
        }
        trailing={
          onSkip ? (
            <Btn variant="ghost" tone="primary" size="md" onPress={onSkip}>
              {t("account:onboarding.skip")}
            </Btn>
          ) : undefined
        }
      />

      {body}
    </View>
  );
}

function FieldLabel({ children }: { children: string }) {
  return (
    <Text
      fontFamily="$display"
      fontWeight="600"
      fontSize={14}
      color="$text"
      marginBottom={8}
    >
      {children}
    </Text>
  );
}

const useStyles = themedStyles(({ color, pick }) => ({
  input: {
    backgroundColor: pick("#171922", color.$surface2),
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: pick("#F4F4F6", color.$text),
    borderWidth: 1,
    borderColor: pick("#23252F", color.$border2),
  },
}));
