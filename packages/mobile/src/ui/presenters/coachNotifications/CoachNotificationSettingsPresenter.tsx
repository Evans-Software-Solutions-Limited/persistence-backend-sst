import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ReactNode } from "react";
import { Pressable, Switch } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { IconCheck, IconChevronD, IconChevronUp } from "@/ui/components/icons";
import type { CoachChannel } from "@/domain/models/coachNotifications";
import { usePalette } from "@/ui/theme/ColourMode";
import { NoteLine } from "./kit";
import { useT } from "@/ui/hooks/useT";

/**
 * <CoachNotificationSettingsPresenter> — notification settings on iPhone
 * (canvas C6e, PER-131 part 2; matched to the canvas in PER-187). Quiet
 * hours at the top with their switch, then "Client events", one row per
 * event; tap an event to choose how it reaches the coach. Email choices
 * stay hidden while the server has no email provider. Every change saves
 * on its own; controls are off only while offline.
 */

export type SettingsRowVM = {
  kind: string;
  label: string;
  value: CoachChannel;
  valueLabel: string;
  options: { value: CoachChannel; label: string }[];
};

export type CoachNotificationSettingsPresenterProps = {
  rows: SettingsRowVM[];
  /** The event whose choices are open, if any. */
  openKind: string | null;
  quietSummary: string;
  quietOpen: boolean;
  quietEnabled: boolean;
  quietFrom: string;
  quietUntil: string;
  errors: { quietFrom?: string; quietUntil?: string };
  timeZone: string;
  emailAvailable: boolean;
  disabled: boolean;
  notice: string | null;
  error: string | null;
  isLoading: boolean;
  loadError: string | null;
  onBack(): void;
  /** The back link: "You" from Coach You (C6e), else "Notifications". */
  backLabel?: string;
  onRetry(): void;
  onToggleRow(kind: string): void;
  onChannel(kind: string, channel: CoachChannel): void;
  onToggleQuiet(): void;
  onQuietEnabled(on: boolean): void;
  onQuietTime(field: "quietFrom" | "quietUntil", value: string): void;
  onQuietTimeFocus(field: "quietFrom" | "quietUntil"): void;
  onQuietTimeDone(field: "quietFrom" | "quietUntil"): void;
};

function TimeField(p: {
  label: string;
  value: string;
  error?: string;
  disabled: boolean;
  onChange(v: string): void;
  onFocus(): void;
  onDone(): void;
  testID: string;
}) {
  const { color, pick } = usePalette();
  return (
    <View flex={1} gap={4}>
      <Text fontFamily="$body" fontSize={12} color="$text3">
        {p.label}
      </Text>
      <TextInput
        value={p.value}
        onChangeText={p.onChange}
        onFocus={p.onFocus}
        onBlur={p.onDone}
        editable={!p.disabled}
        placeholder="21:00"
        placeholderTextColor={color.$placeholder}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        accessibilityLabel={p.label}
        style={{
          height: 44,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: p.error
            ? color.$errorLine
            : pick("#2A2A33", color.$border2),
          backgroundColor: pick("#15151B", color.$surface2),
          color: color.$text,
          paddingHorizontal: 12,
          fontSize: 15,
          fontVariant: ["tabular-nums"],
        }}
        testID={p.testID}
      />
      {p.error ? (
        <Text
          fontFamily="$body"
          fontSize={12}
          color="$errorText"
          testID={`${p.testID}-error`}
        >
          {p.error}
        </Text>
      ) : null}
    </View>
  );
}

/** The canvas `.eb` eyebrow: 11px, uppercase, wide letter-spacing. */
function SectionLabel(p: { children: string }) {
  return (
    <Text
      fontFamily="$body"
      fontWeight="600"
      fontSize={11}
      lineHeight={14}
      letterSpacing={2.6}
      textTransform="uppercase"
      color="$text3"
      marginTop={16}
      marginBottom={8}
    >
      {p.children}
    </Text>
  );
}

export function CoachNotificationSettingsPresenter(
  p: CoachNotificationSettingsPresenterProps,
) {
  const { color, pick } = usePalette();
  const t = useT();
  let body: ReactNode;
  if (p.isLoading) {
    body = (
      <View
        paddingVertical={60}
        alignItems="center"
        testID="coach-settings-loader"
      >
        <PLogoDrawLoader />
      </View>
    );
  } else if (p.loadError) {
    body = (
      <View paddingTop={24} testID="coach-settings-error">
        <ErrorState message={p.loadError} onRetry={p.onRetry} />
      </View>
    );
  } else {
    body = (
      <>
        {p.notice ? (
          <NoteLine text={p.notice} testID="coach-settings-notice" />
        ) : null}
        {p.error ? (
          <NoteLine
            text={p.error}
            tone="error"
            testID="coach-settings-failed"
          />
        ) : null}

        {/* C6e: quiet hours on one hairline row with the switch. */}
        <View
          flexDirection="row"
          alignItems="center"
          gap={10}
          paddingVertical={12}
          borderBottomWidth={1}
          borderBottomColor="$hairline"
        >
          <Pressable
            style={{ flex: 1 }}
            onPress={p.onToggleQuiet}
            accessibilityRole="button"
            accessibilityState={{ expanded: p.quietOpen }}
            accessibilityLabel={t("coach:settings.quietSummary", {
              summary: p.quietSummary,
            })}
            testID="coach-settings-quiet-row"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={14.5}
              color="$text"
            >
              {t("coach:settings.quietHours")}
            </Text>
            <Text fontFamily="$body" fontSize={12} color="$text3">
              {p.quietSummary}
            </Text>
          </Pressable>
          <Switch
            value={p.quietEnabled}
            onValueChange={p.onQuietEnabled}
            disabled={p.disabled}
            trackColor={{
              false: color.$surface3,
              true: color.$accentTrainer,
            }}
            thumbColor={
              p.quietEnabled
                ? color.$accentTrainerInk
                : pick(color.$text2, color.$surface)
            }
            ios_backgroundColor={color.$surface3}
            accessibilityLabel={t("coach:settings.useQuiet")}
            testID="coach-settings-quiet-switch"
          />
        </View>
        {p.quietOpen ? (
          <View
            paddingVertical={12}
            borderBottomWidth={1}
            borderBottomColor="$border"
            gap={12}
            testID="coach-settings-quiet"
          >
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              {t(
                p.emailAvailable
                  ? "coach:settings.waitEmails"
                  : "coach:settings.wait",
              )}
            </Text>
            {p.quietEnabled ? (
              <View flexDirection="row" gap={12}>
                <TimeField
                  label={t("coach:settings.from")}
                  value={p.quietFrom}
                  error={p.errors.quietFrom}
                  disabled={p.disabled}
                  onChange={(v) => p.onQuietTime("quietFrom", v)}
                  onFocus={() => p.onQuietTimeFocus("quietFrom")}
                  onDone={() => p.onQuietTimeDone("quietFrom")}
                  testID="coach-settings-quiet-from"
                />
                <TimeField
                  label={t("coach:settings.until")}
                  value={p.quietUntil}
                  error={p.errors.quietUntil}
                  disabled={p.disabled}
                  onChange={(v) => p.onQuietTime("quietUntil", v)}
                  onFocus={() => p.onQuietTimeFocus("quietUntil")}
                  onDone={() => p.onQuietTimeDone("quietUntil")}
                  testID="coach-settings-quiet-until"
                />
              </View>
            ) : null}
            <Text fontFamily="$body" fontSize={12} color="$text3">
              {t("coach:settings.timeZone", { zone: p.timeZone })}
            </Text>
          </View>
        ) : null}

        <SectionLabel>{t("coach:settings.events")}</SectionLabel>
        {p.rows.map((r) => {
          const open = p.openKind === r.kind;
          return (
            <View
              key={r.kind}
              borderBottomWidth={1}
              borderBottomColor="$border"
            >
              <Pressable
                onPress={() => p.onToggleRow(r.kind)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={`${r.label}, ${r.valueLabel}`}
                testID={`coach-settings-row-${r.kind}`}
              >
                <View
                  flexDirection="row"
                  alignItems="center"
                  gap={12}
                  minHeight={44}
                  paddingVertical={11}
                >
                  <Text
                    flex={1}
                    fontFamily="$body"
                    fontWeight="500"
                    fontSize={14.5}
                    color="$text"
                  >
                    {r.label}
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontWeight="500"
                    fontSize={13}
                    color={
                      r.value === "off" ? "$text3" : "$accentTrainerBright"
                    }
                    testID={`coach-settings-value-${r.kind}`}
                  >
                    {r.valueLabel}
                  </Text>
                  {open ? (
                    <IconChevronUp size={16} color={color.$text3} />
                  ) : (
                    <IconChevronD size={16} color={color.$text3} />
                  )}
                </View>
              </Pressable>
              {open ? (
                <View
                  paddingBottom={8}
                  testID={`coach-settings-options-${r.kind}`}
                >
                  {r.options.map((o) => (
                    <Pressable
                      key={o.value}
                      onPress={() => p.onChannel(r.kind, o.value)}
                      disabled={p.disabled}
                      accessibilityRole="radio"
                      accessibilityState={{
                        checked: o.value === r.value,
                        disabled: p.disabled,
                      }}
                      accessibilityLabel={`${r.label}: ${o.label}`}
                      testID={`coach-settings-option-${r.kind}-${o.value}`}
                    >
                      <View
                        flexDirection="row"
                        alignItems="center"
                        minHeight={44}
                        paddingLeft={12}
                        opacity={p.disabled ? 0.5 : 1}
                      >
                        <Text
                          flex={1}
                          fontFamily="$body"
                          fontSize={14}
                          color="$text"
                        >
                          {o.label}
                        </Text>
                        {o.value === r.value ? (
                          <IconCheck
                            size={18}
                            color={color.$accentTrainerText}
                          />
                        ) : null}
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
      </>
    );
  }

  return (
    <ScreenShell
      template="pushed"
      title={t("notifications")}
      onBack={p.onBack}
      backLabel={t("coach:plans.backTo", {
        name: p.backLabel ?? t("notifications"),
      })}
      backTestID="coach-settings-back"
      testID="coach-settings"
    >
      <KeyboardAwareScroll
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 60,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {/* C6e: "You" when opened from Coach You (PER-216). Notifications'
            settings button still opens it until PER-187 removes it. */}

        {body}
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}
