import type { ReactNode } from "react";
import { Pressable, ScrollView, Switch, TextInput } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { IconCheck, IconChevronR } from "@/ui/components/icons";
import type { CoachChannel } from "@/domain/models/coachNotifications";
import { BackButton, NoteLine, Title } from "./kit";

/**
 * <CoachNotificationSettingsPresenter> — notification settings on iPhone
 * (canvas C6e, PER-131 part 2). Quiet hours at the top, then one row per
 * client event; tap an event to choose how it reaches the coach. Email
 * choices stay hidden while the server has no email provider. Every change
 * saves on its own; controls are off only while offline.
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
        placeholderTextColor="#5C5C68"
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        accessibilityLabel={p.label}
        style={{
          height: 44,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: p.error ? "#F87171" : "#2A2A33",
          backgroundColor: "#15151B",
          color: "#F4F4F8",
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
          color="$error"
          testID={`${p.testID}-error`}
        >
          {p.error}
        </Text>
      ) : null}
    </View>
  );
}

function SectionLabel(p: { children: string }) {
  return (
    <Text
      fontFamily="$body"
      fontWeight="600"
      fontSize={12}
      color="$text3"
      marginTop={20}
      marginBottom={4}
    >
      {p.children}
    </Text>
  );
}

export function CoachNotificationSettingsPresenter(
  p: CoachNotificationSettingsPresenterProps,
) {
  const insets = useSafeAreaInsets();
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
        <Text fontFamily="$body" fontSize={13} color="$text3" marginTop={4}>
          Choose how each client event reaches you.
        </Text>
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

        <Pressable
          onPress={p.onToggleQuiet}
          accessibilityRole="button"
          accessibilityState={{ expanded: p.quietOpen }}
          accessibilityLabel={`Quiet hours, ${p.quietSummary}`}
          testID="coach-settings-quiet-row"
        >
          <View
            flexDirection="row"
            alignItems="center"
            gap={10}
            marginTop={16}
            padding={14}
            borderRadius={12}
            backgroundColor="$surface"
          >
            <View flex={1}>
              <Text fontFamily="$body" fontWeight="600" fontSize={15}>
                Quiet hours
              </Text>
              <Text fontFamily="$body" fontSize={12.5} color="$text3">
                {p.quietSummary}
              </Text>
            </View>
            <IconChevronR size={16} color="#5C5C68" />
          </View>
        </Pressable>
        {p.quietOpen ? (
          <View
            marginTop={8}
            padding={14}
            borderRadius={12}
            backgroundColor="$surface"
            gap={12}
            testID="coach-settings-quiet"
          >
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              {`Notifications wait until quiet hours end.${p.emailAvailable ? " Emails still arrive." : ""}`}
            </Text>
            <View flexDirection="row" alignItems="center">
              <Text flex={1} fontFamily="$body" fontSize={14.5}>
                Use quiet hours
              </Text>
              <Switch
                value={p.quietEnabled}
                onValueChange={p.onQuietEnabled}
                disabled={p.disabled}
                accessibilityLabel="Use quiet hours"
                testID="coach-settings-quiet-switch"
              />
            </View>
            {p.quietEnabled ? (
              <View flexDirection="row" gap={12}>
                <TimeField
                  label="From"
                  value={p.quietFrom}
                  error={p.errors.quietFrom}
                  disabled={p.disabled}
                  onChange={(v) => p.onQuietTime("quietFrom", v)}
                  onFocus={() => p.onQuietTimeFocus("quietFrom")}
                  onDone={() => p.onQuietTimeDone("quietFrom")}
                  testID="coach-settings-quiet-from"
                />
                <TimeField
                  label="Until"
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
              {`In your time zone (${p.timeZone}).`}
            </Text>
          </View>
        ) : null}

        <SectionLabel>Client events</SectionLabel>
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
                  gap={10}
                  minHeight={52}
                >
                  <Text flex={1} fontFamily="$body" fontSize={14.5}>
                    {r.label}
                  </Text>
                  <Text fontFamily="$body" fontSize={13} color="$text3">
                    {r.valueLabel}
                  </Text>
                  <IconChevronR size={16} color="#5C5C68" />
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
                        <Text flex={1} fontFamily="$body" fontSize={14}>
                          {o.label}
                        </Text>
                        {o.value === r.value ? (
                          <IconCheck size={18} color="#A78BFA" />
                        ) : null}
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}

        <SectionLabel>Per client</SectionLabel>
        <Text fontFamily="$body" fontSize={12.5} color="$text3">
          Mute a client, or get everything for one, from their Settings tab.
        </Text>
      </>
    );
  }

  return (
    <View
      flex={1}
      backgroundColor="$bg"
      paddingTop={insets.top}
      testID="coach-settings"
    >
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
      >
        <View marginTop={6}>
          <BackButton
            label="Notifications"
            onPress={p.onBack}
            testID="coach-settings-back"
          />
        </View>
        <Title>Notifications</Title>
        {body}
      </ScrollView>
    </View>
  );
}
