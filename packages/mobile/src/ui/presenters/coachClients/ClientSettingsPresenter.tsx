import { t } from "@persistence/i18n";
import { useState } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

import { IconBell, IconUser } from "@/ui/components/icons";
import type {
  AlertMode,
  FeatureKey,
} from "@/domain/models/coachClientProfiles";
import { COACH_SHARE_ROWS, sharedCount } from "@/domain/models/coachSharing";
import type { SharingAreas } from "@/domain/models/sharingAreas";
import { featureOn } from "@/domain/services/coachClientProfiles.service";
import type { SettingsFormValues } from "@/ui/forms/clientProfileForms";
import { ListRow, SegRow, ToggleRow } from "@/ui/presenters/coachForms/kit";
import { Eyebrow } from "@/ui/presenters/coaching/coachingKit";
import { UpdatedElsewhere } from "./kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * C3.9b (iPhone) — client settings, as the board: the feature switches,
 * "What Sam shares with you" (PER-193, read only: the client sets it on
 * their Coach tab), Alerts and End coaching. One column. Every switch saves
 * on its own (offline too).
 */
export const FEATURES: readonly { key: FeatureKey; title: string }[] = [
  {
    key: "messages",
    get title() {
      return t("coach:today.messages");
    },
  },
  {
    key: "checkIns",
    get title() {
      return t("coach:events.checkIns");
    },
  },
  {
    key: "photos",
    get title() {
      return t("coach:share.photos");
    },
  },
  {
    key: "habits",
    get title() {
      return t("coach:clientSettings.habits");
    },
  },
  {
    key: "trainingPlan",
    get title() {
      return t("coach:clientSettings.trainingPlan");
    },
  },
  {
    key: "workoutLogging",
    get title() {
      return t("coach:clientSettings.workoutLogging");
    },
  },
  {
    key: "mealPlans",
    get title() {
      return t("coach:plans.title");
    },
  },
];

export const ALERT_OPTIONS: readonly { value: AlertMode; label: string }[] = [
  {
    value: "default",
    get label() {
      return t("coach:clientSettings.useDefaults");
    },
  },
  {
    value: "mute",
    get label() {
      return t("coach:clientSettings.muteAll");
    },
  },
  {
    value: "everything",
    get label() {
      return t("coach:clientSettings.boost");
    },
  },
];

const ALERT_SHORT: Record<AlertMode, string> = {
  get default() {
    return t("coach:clientSettings.defaults");
  },
  get mute() {
    return t("coach:clientSettings.muted");
  },
  get everything() {
    return t("coach:clientSettings.every");
  },
};

export type ClientSettingsPresenterProps = {
  clientFirst: string;
  values: SettingsFormValues | null;
  /**
   * What the client shares with this coach (PER-212), from the page's
   * Client Detail read; null before it lands or from an older server.
   */
  sharing: SharingAreas | null;
  conflict: boolean;
  loadFailed: boolean;
  ending: boolean;
  onFeature: (key: FeatureKey, on: boolean) => void;
  onAlertMode: (mode: AlertMode) => void;
  onEndCoaching: () => void;
  onDismissConflict: () => void;
};

function Section(p: {
  title: string;
  children: React.ReactNode;
  testID: string;
}) {
  return (
    <View marginTop={18} testID={p.testID}>
      <Eyebrow>{p.title}</Eyebrow>
      <View marginTop={4}>{p.children}</View>
    </View>
  );
}

export function ClientSettingsPresenter(p: ClientSettingsPresenterProps) {
  const { color, pick } = usePalette();
  const t = useT();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [sharesOpen, setSharesOpen] = useState(false);
  if (!p.values) {
    return (
      <View
        paddingHorizontal={20}
        paddingTop={16}
        testID="client-settings-empty"
      >
        <Text fontFamily="$body" fontSize={13} color="$text3">
          {p.loadFailed
            ? t("coach:clientSettings.failed")
            : t("coach:clientSettings.loading")}
        </Text>
      </View>
    );
  }
  const v = p.values;
  return (
    <View paddingHorizontal={20} testID="client-settings">
      {p.conflict ? (
        <UpdatedElsewhere
          onDismiss={p.onDismissConflict}
          testID="settings-conflict"
        />
      ) : null}
      <Section
        title={t("coach:clientSettings.features", { name: p.clientFirst })}
        testID="settings-features"
      >
        {FEATURES.map((f) => (
          <ToggleRow
            key={f.key}
            label={f.title}
            value={featureOn(v.features, f.key)}
            onChange={(on) => p.onFeature(f.key, on)}
            testID={`settings-feature-${f.key}`}
          />
        ))}
      </Section>
      <View marginTop={12}>
        {p.sharing ? (
          <>
            <ListRow
              title={t("coach:clientSettings.shares", { name: p.clientFirst })}
              subtitle={t("coach:clientSettings.shared", {
                done: sharedCount(p.sharing),
                total: COACH_SHARE_ROWS.length,
                name: p.clientFirst,
              })}
              leading={<IconUser size={18} color={color.$primaryText} />}
              onPress={() => setSharesOpen(!sharesOpen)}
              testID="settings-shares"
            />
            {sharesOpen ? (
              <SharesList clientFirst={p.clientFirst} sharing={p.sharing} />
            ) : null}
          </>
        ) : null}
        <ListRow
          title={t("coach:clientSettings.alerts", { name: p.clientFirst })}
          subtitle={ALERT_SHORT[v.alertMode]}
          leading={<IconBell size={18} color={color.$accentTrainerText} />}
          onPress={() => setAlertsOpen(!alertsOpen)}
          testID="settings-alerts"
        />
        {alertsOpen ? (
          <View marginTop={10}>
            <SegRow
              label={t("coach:clientSettings.alerts", { name: p.clientFirst })}
              value={v.alertMode}
              onChange={p.onAlertMode}
              options={ALERT_OPTIONS}
              testID="settings-alert-mode"
            />
          </View>
        ) : null}
      </View>
      <Pressable
        onPress={p.onEndCoaching}
        disabled={p.ending}
        accessibilityRole="button"
        testID="settings-end"
        style={{ minHeight: 44, justifyContent: "center", marginTop: 12 }}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={14}
          color={pick("#FCA5A5", color.$errorText)}
        >
          {p.ending
            ? t("coach:clientSettings.ending")
            : t("coach:clientSettings.end", { name: p.clientFirst })}
        </Text>
      </Pressable>
    </View>
  );
}

/** The five areas, Shared or Not shared, as C3.9a lists them. Read only. */
function SharesList(p: { clientFirst: string; sharing: SharingAreas }) {
  const t = useT();
  return (
    <View paddingVertical={6} testID="settings-shares-list">
      {COACH_SHARE_ROWS.map((row) => {
        const on = p.sharing[row.area];
        return (
          <View
            key={row.area}
            flexDirection="row"
            justifyContent="space-between"
            gap={12}
            paddingVertical={8}
            borderBottomWidth={1}
            borderBottomColor="$border"
            testID={`settings-share-${row.area}`}
          >
            <Text fontFamily="$body" fontSize={13} color="$text3">
              {row.label}
            </Text>
            <Text
              fontFamily="$mono"
              fontWeight="600"
              fontSize={13}
              color={on ? "$successText" : "$text3"}
            >
              {on
                ? t("coach:clientSettings.isShared")
                : t("coach:words.notShared")}
            </Text>
          </View>
        );
      })}
      <Text
        fontFamily="$body"
        fontSize={11.5}
        lineHeight={16}
        color="$text3"
        marginTop={6}
      >
        {t("coach:clientSettings.onlyThey", { name: p.clientFirst })}
      </Text>
    </View>
  );
}
