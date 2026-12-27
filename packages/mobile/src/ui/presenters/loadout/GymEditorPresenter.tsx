import type { ReactNode } from "react";
import { Image, Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { EquipmentScanDraft } from "@/domain/models/loadout";
import type { EquipmentPickerGroup } from "@/domain/services/loadout.service";
import { itemLabel, referenceName } from "@/shared/utils";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import {
  FlatRow,
  PageButton,
  RowIcon,
  SectionHeading,
  TextAction,
} from "@/ui/components/composite";
import { useFlatHairline } from "@/ui/components/composite/Flat";
import { BottomSheet } from "@/ui/components/foundation";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { TextInput } from "@/ui/components/foundation/TextInput";
import {
  IconCamera,
  IconCheck,
  IconDumbbell,
  IconGrid,
  IconList,
} from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { EquipmentChipGrid } from "./EquipmentChipGrid";
import { useT } from "@/ui/hooks/useT";

/**
 * The gym editor's pages (PER-247, canvas GY3 to GY7): scan or pick, confirm
 * what the photo found, then name the gym and tick its kit. Edit gym is the
 * same last page, filled in. Pure; `GymEditorContainer` owns the form.
 */

const Line = (p: {
  children: ReactNode;
  tone?: "$text3" | "$errorText";
  center?: boolean;
  testID?: string;
}) => (
  <Text
    fontFamily="$body"
    fontSize={12}
    lineHeight={17}
    color={p.tone ?? "$text3"}
    textAlign={p.center ? "center" : undefined}
    testID={p.testID}
  >
    {p.children}
  </Text>
);

function Footer(p: { children: ReactNode }) {
  const { color } = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <View
      paddingHorizontal={16}
      paddingTop={12}
      paddingBottom={Math.max(insets.bottom, 12)}
      gap={6}
      borderTopWidth={1}
      style={{ borderTopColor: color.$border }}
    >
      {p.children}
    </View>
  );
}

// ── GY3: scan or pick ────────────────────────────────────────────────────────

export function GymStartStep(p: {
  /** Off while offline: picking always works. */
  scanAvailable: boolean;
  onScan(): void;
  onPick(): void;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingTop: 18, gap: 8 }}
      testID="gym-start"
    >
      <Text
        fontFamily="$display"
        fontWeight="800"
        fontSize={26}
        lineHeight={32}
        letterSpacing={-0.7}
        color="$text"
        accessibilityRole="header"
      >
        {t("account:gym.start.title")}
      </Text>
      <Line>{t("account:gym.start.body")}</Line>
      <View marginTop={8}>
        {p.scanAvailable ? (
          <FlatRow
            first
            leading={<RowIcon icon={IconCamera} />}
            title={t("account:gym.start.scan")}
            badge={
              <View
                borderRadius={4}
                paddingHorizontal={5}
                paddingVertical={3}
                backgroundColor="$primary"
                style={{
                  outlineWidth: 1,
                  outlineColor: color.$primaryEdge,
                  outlineOffset: -1,
                }}
              >
                <Text
                  fontFamily="$mono"
                  fontWeight="700"
                  fontSize={9}
                  lineHeight={10}
                  letterSpacing={0.8}
                  color="$primaryInk"
                >
                  {t("account:gym.start.fastest")}
                </Text>
              </View>
            }
            detail={t("account:gym.start.scanBody")}
            onPress={p.onScan}
            testID="gym-start-scan"
          />
        ) : null}
        <FlatRow
          first={!p.scanAvailable}
          leading={<RowIcon icon={IconGrid} />}
          title={t("account:gym.start.pick")}
          detail={t("account:gym.start.pickBody")}
          onPress={p.onPick}
          testID="gym-start-pick"
        />
      </View>
    </ScrollView>
  );
}

// ── GY4: what the photo found ────────────────────────────────────────────────

export function GymScanStep(p: {
  photoUri: string;
  draft: EquipmentScanDraft;
  removedIds: ReadonlySet<string>;
  onToggle(equipmentTypeId: string): void;
  onContinue(): void;
}) {
  const { color, wash } = usePalette();
  const t = useT();
  const found = p.draft.detected;
  return (
    <View flex={1} testID="gym-scan-result">
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingTop: 14, gap: 14 }}
      >
        <Image
          source={{ uri: p.photoUri }}
          accessibilityLabel={t("account:gym.photo")}
          resizeMode="cover"
          style={{
            height: 150,
            borderRadius: 14,
            backgroundColor: color.$surface2,
          }}
        />
        {found.length > 0 ? (
          <View gap={10}>
            <SectionHeading
              title={t("account:gym.found", { count: found.length })}
              meta={t("account:gym.tapToRemove")}
            />
            <View flexDirection="row" flexWrap="wrap" gap={8}>
              {found.map((d) => {
                // Bodyweight is added by the server and true of every room:
                // removing it would drop every bodyweight exercise.
                const always = d.source === "injected";
                const on = always || !p.removedIds.has(d.equipmentTypeId);
                return (
                  <Pressable
                    key={d.equipmentTypeId}
                    onPress={() => p.onToggle(d.equipmentTypeId)}
                    disabled={always}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: always }}
                    accessibilityLabel={
                      always
                        ? t("account:scan.always", {
                            equipment: referenceName("equipment", d.name),
                          })
                        : referenceName("equipment", d.name)
                    }
                    hitSlop={4}
                    testID={`gym-scan-chip-${d.equipmentTypeId}`}
                  >
                    <View
                      height={36}
                      paddingHorizontal={13}
                      borderRadius={9999}
                      borderWidth={1}
                      flexDirection="row"
                      alignItems="center"
                      gap={6}
                      style={{
                        borderColor: on ? color.$primaryLine : color.$border2,
                        backgroundColor: on
                          ? wash("primary", 0.12)
                          : "transparent",
                      }}
                    >
                      {on ? (
                        <IconCheck
                          size={13}
                          color={color.$primaryText}
                          strokeWidth={3}
                        />
                      ) : null}
                      {/* The catalogue's name, never the model's own label. */}
                      <Text
                        fontFamily="$display"
                        fontWeight="600"
                        fontSize={13}
                        color={on ? "$primaryText" : "$text2"}
                      >
                        {referenceName("equipment", d.name)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : (
          <Line testID="gym-scan-empty">{t("account:scan.nothing")}</Line>
        )}
        <Line>{t("account:gym.onlyOurList")}</Line>
      </ScrollView>
      <Footer>
        <PageButton onPress={p.onContinue} testID="gym-scan-continue">
          {t("account:onboarding.continue")}
        </PageButton>
      </Footer>
    </View>
  );
}

// ── GY5 and GY6: name it and tick its kit ────────────────────────────────────

export type GymFormStepProps = {
  mode: "new" | "edit";
  name: string;
  nameError: string | null;
  selectedIds: ReadonlySet<string>;
  /** A save that failed for a reason no field explains. */
  formError: string | null;
  groups: readonly EquipmentPickerGroup[];
  equipmentLoading: boolean;
  saving: boolean;
  scanAvailable: boolean;
  onName(name: string): void;
  onToggle(equipmentTypeId: string): void;
  onRetryEquipment(): void;
  onScan(): void;
  onDelete(): void;
  onSave(): void;
};

export function GymFormStep(p: GymFormStepProps) {
  const { color } = usePalette();
  const t = useT();
  const edit = p.mode === "edit";
  const count = p.selectedIds.size;
  const label = p.saving
    ? t("account:profile.saving")
    : edit
      ? t("account:gym.saveChanges")
      : count > 0
        ? t("account:gym.saveCount", { items: itemLabel(count) })
        : t("account:gym.save");
  return (
    <KeyboardAvoider style={{ flex: 1 }}>
      <KeyboardAwareScroll
        style={{ flex: 1 }}
        bottomOffset={clearFooter(edit ? 96 : 73)}
        contentContainerStyle={{ padding: 16, paddingTop: 14, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        testID="gym-form"
      >
        {edit && p.scanAvailable ? (
          <FlatRow
            first
            leading={<RowIcon icon={IconCamera} />}
            title={t("account:gym.scanMore")}
            detail={t("account:gym.scanMoreBody")}
            onPress={p.onScan}
            testID="gym-form-scan"
          />
        ) : null}

        <View gap={6}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={10.5}
            lineHeight={14}
            letterSpacing={1.7}
            color="$text3"
          >
            {t("account:gym.name")}
          </Text>
          <TextInput
            value={p.name}
            onChangeText={p.onName}
            placeholder={t("account:gym.nameThis")}
            placeholderTextColor={color.$text3}
            accessibilityLabel={t("account:gym.nameThis")}
            returnKeyType="done"
            testID="gym-form-name"
            style={{
              height: 48,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: p.nameError ? color.$errorLine : color.$border2,
              backgroundColor: color.$surface2,
              paddingHorizontal: 14,
              color: color.$text,
              fontSize: 15,
            }}
          />
          {p.nameError ? (
            <Line tone="$errorText" testID="gym-form-name-error">
              {p.nameError}
            </Line>
          ) : null}
        </View>

        {p.groups.length === 0 && p.equipmentLoading ? (
          <View
            paddingVertical={24}
            alignItems="center"
            testID="gym-form-equip-loading"
          >
            <LoadingSpinner
              accessibilityLabel={t("account:gym.loadingEquipment")}
            />
          </View>
        ) : null}
        {p.groups.length === 0 && !p.equipmentLoading ? (
          <View gap={6} alignItems="flex-start">
            <Line testID="gym-form-equip-empty">
              {t("account:gym.equipmentFailed")}
            </Line>
            <TextAction
              onPress={p.onRetryEquipment}
              testID="gym-form-equip-retry"
            >
              {t("retry")}
            </TextAction>
          </View>
        ) : null}

        <EquipmentChipGrid
          groups={p.groups}
          selectedIds={p.selectedIds}
          onToggle={p.onToggle}
          headings="section"
          testIDPrefix="gym-form-equip"
        />

        {edit ? (
          <View alignItems="flex-start">
            <TextAction
              tone="danger"
              onPress={p.onDelete}
              disabled={p.saving}
              testID="gym-form-delete"
            >
              {t("account:gym.delete")}
            </TextAction>
          </View>
        ) : null}
      </KeyboardAwareScroll>
      <Footer>
        {p.formError ? (
          <Line tone="$errorText" center testID="gym-form-error">
            {p.formError}
          </Line>
        ) : null}
        <PageButton
          onPress={p.onSave}
          // A gym with nothing in it would leave every loaded exercise of a
          // workout adapted to it without a swap.
          disabled={p.saving || count === 0}
          testID="gym-form-save"
        >
          {label}
        </PageButton>
        {edit ? <Line center>{t("account:gym.readaptNote")}</Line> : null}
      </Footer>
    </KeyboardAvoider>
  );
}

// ── GY7: delete ──────────────────────────────────────────────────────────────

const DELETE_FACTS = [
  {
    icon: IconDumbbell,
    tone: "neutral" as const,
    text: "account:gym.facts.stay",
  },
  {
    icon: IconList,
    tone: "neutral" as const,
    text: "account:gym.facts.names",
  },
  {
    icon: IconCheck,
    tone: "success" as const,
    text: "account:gym.facts.original",
  },
] as const;

/** AC-7.3: the variations outlive the gym, and the sheet says so first. */
export function GymDeleteSheet(p: {
  visible: boolean;
  gymName: string;
  deleting: boolean;
  error: string | null;
  onDelete(): void;
  onClose(): void;
}) {
  const hairline = useFlatHairline();
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      title={t("account:gym.deleteTitle", { name: p.gymName })}
      height="content"
      dismissible={!p.deleting}
      testID="gym-delete-sheet"
    >
      <View gap={12}>
        <View>
          {DELETE_FACTS.map((fact, i) => (
            <View
              key={t(fact.text)}
              flexDirection="row"
              gap={10}
              paddingVertical={10}
              borderTopWidth={i === 0 ? 0 : 1}
              style={{ borderTopColor: hairline }}
            >
              <RowIcon icon={fact.icon} tone={fact.tone} />
              <Text
                flex={1}
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text2"
              >
                {t(fact.text)}
              </Text>
            </View>
          ))}
        </View>
        {p.error ? (
          <Line tone="$errorText" testID="gym-delete-error">
            {p.error}
          </Line>
        ) : null}
        <View gap={8}>
          <PageButton
            look="danger"
            onPress={p.onDelete}
            disabled={p.deleting}
            testID="gym-delete-confirm"
          >
            {t("account:gym.delete")}
          </PageButton>
          <PageButton
            look="outline"
            onPress={p.onClose}
            disabled={p.deleting}
            testID="gym-delete-cancel"
          >
            {t("cancel")}
          </PageButton>
        </View>
      </View>
    </BottomSheet>
  );
}
