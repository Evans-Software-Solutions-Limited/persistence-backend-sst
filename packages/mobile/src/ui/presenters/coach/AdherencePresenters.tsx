import type { SharingAreas } from "@/domain/models/sharingAreas";
import { Text, View } from "@tamagui/core";
import type {
  AdherenceByArea,
  CalorieAdherence,
  Last7Days,
} from "@/domain/models/adherence";
import {
  notTracked,
  areaFigures,
  areaLabel,
  bandRows,
  dayRows,
  daysHeading,
  type BandRow,
  type StatusTone,
} from "@/domain/services/adherence.service";
import { IconCheck, IconClock } from "@/ui/components/icons";
import { EyebrowHead, LinkButton } from "@/ui/presenters/coachForms/kit";
import { useT } from "@/ui/hooks/useT";
import { themed } from "@/ui/theme/ColourMode";

/**
 * PER-127: per-area adherence on iPhone — the C8c row figures, the C10m
 * "This week" band on Overview and the C3.2b per-day list. Every figure is
 * the server's (PER-114); areas are never blended and only tracked ones show.
 */

const TABULAR: ["tabular-nums"] = ["tabular-nums"];

/** C8c: "Training 4/4" / "Calories 6/7" on the right of a client row. */
export function AdherenceFigures(p: {
  byArea: AdherenceByArea | null | undefined;
  testID?: string;
}) {
  const figures = areaFigures(p.byArea);
  if (figures === null) return null;
  return (
    <View
      alignItems="flex-end"
      gap={2}
      accessible
      accessibilityLabel={areaLabel(figures)}
      testID={p.testID}
    >
      {figures.length === 0 ? (
        <Text fontFamily="$body" fontSize={11.5} color="$text3">
          {notTracked()}
        </Text>
      ) : (
        figures.map((f) => (
          <Text key={f.area} fontFamily="$body" fontSize={11.5} color="$text2">
            {`${f.area} `}
            <Text
              fontFamily="$mono"
              fontWeight="600"
              color="$text"
              fontVariant={TABULAR}
            >
              {f.value}
            </Text>
          </Text>
        ))
      )}
    </View>
  );
}

// ─── C10m "This week" band ─────────────────────────────────────────────────

/**
 * PER-222 (C10m): the canvas `.pl` with its marker — a tick when fine, a
 * clock when not, none when neutral. Words and an icon, not colour alone.
 */
function BandPill(p: { text: string; tone: StatusTone; testID: string }) {
  const c = useBandPill()[p.tone];
  const Icon =
    p.tone === "ok" ? IconCheck : p.tone === "warn" ? IconClock : null;
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={4}
      height={22}
      paddingHorizontal={8}
      borderRadius={9999}
      backgroundColor={c.bg}
      flexShrink={0}
      testID={p.testID}
    >
      {Icon ? (
        <Icon
          size={14}
          color={c.fg}
          strokeWidth={2}
          testID={`${p.testID}-icon`}
        />
      ) : null}
      <Text fontFamily="$body" fontWeight="600" fontSize={11} color={c.fg}>
        {p.text}
      </Text>
    </View>
  );
}

const useBandPill = themed(
  ({ color, line, wash }): Record<StatusTone, { bg: string; fg: string }> => ({
    ok: { bg: wash("success", 0.12), fg: color.$successText },
    warn: { bg: wash("warning", 0.12), fg: color.$warningText },
    idle: { bg: line(0.06), fg: color.$text2 },
  }),
);

/** One C10m row: label and line, then the mono figure and its pill. */
function BandRowView(p: { row: BandRow }) {
  const r = p.row;
  const testID = `this-week-${r.key}`;
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={10}
      borderBottomWidth={1}
      borderBottomColor="$border"
      testID={testID}
    >
      <View flex={1} minWidth={0}>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={12.5}
          color="$text2"
        >
          {r.area}
        </Text>
        <Text fontFamily="$body" fontSize={12} color="$text3">
          {r.sub}
        </Text>
      </View>
      <Text
        fontFamily="$mono"
        fontWeight="700"
        fontSize={20}
        color="$text"
        fontVariant={TABULAR}
        testID={`${testID}-value`}
      >
        {r.value}
      </Text>
      {r.status ? (
        <BandPill
          text={r.status.text}
          tone={r.status.tone}
          testID={`${testID}-pill`}
        />
      ) : null}
    </View>
  );
}

export function ThisWeekBandPresenter(p: {
  /** The detail's `last7Days`; undefined from an older server or cache. */
  last7Days: Last7Days | undefined;
  /** PER-193: the detail's `sharing`; an unshared area reads Not shared. */
  sharing?: SharingAreas | null;
  /** Offline: "Offline · as of 09:14". */
  offlineLine: string | null;
  onOpenSettings?: () => void;
}) {
  const t = useT();
  const w = p.last7Days;
  const rows = w ? bandRows(w, p.sharing) : [];
  return (
    <View testID="this-week-band">
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={14.5}
        color="$text"
        accessibilityRole="header"
        marginBottom={4}
      >
        {t("coach:adherence.thisWeek")}
      </Text>
      {p.offlineLine ? (
        <Text
          fontFamily="$body"
          fontSize={12}
          color="$text3"
          testID="this-week-offline"
        >
          {p.offlineLine}
        </Text>
      ) : null}
      {!w ? (
        <Text fontFamily="$body" fontSize={13} color="$text3">
          {t("coach:adherence.nothingYet")}
        </Text>
      ) : rows.length === 0 ? (
        <View gap={2} testID="this-week-not-tracked">
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {t("coach:adherence.chooseTracked")}
          </Text>
          {p.onOpenSettings ? (
            <LinkButton onPress={p.onOpenSettings} testID="this-week-settings">
              {t("coach:you.settings")}
            </LinkButton>
          ) : null}
        </View>
      ) : (
        <View>
          {rows.map((row) => (
            <BandRowView key={row.key} row={row} />
          ))}
        </View>
      )}
    </View>
  );
}

// ─── C3.2b per-day list ────────────────────────────────────────────────────

/** "7 days · 6 on target", then one row per day: day, kcal, vs target. */
export function CalorieDaysPresenter(p: {
  calories: Pick<CalorieAdherence, "daysOnTarget" | "daysCounted" | "perDay">;
  /**
   * PER-191 (C3.2b): each day's plan, keyed `YYYY-MM-DD`. With it the list
   * gains a Plan column ("Training day" in violet, "No plan" in grey).
   */
  planByDate?: Record<string, string> | null;
}) {
  const t = useT();
  const rows = dayRows(p.calories.perDay ?? []);
  const plans = p.planByDate ?? null;
  return (
    <View marginTop={12} testID="client-nutrition-days">
      <EyebrowHead title={daysHeading(p.calories)} />
      {rows.map((r) => {
        const muted =
          r.result === "notLogged" ||
          r.result === "noTarget" ||
          r.result === "beforeCoaching";
        return (
          <View
            key={r.date}
            flexDirection="row"
            alignItems="center"
            gap={10}
            paddingVertical={8}
            borderTopWidth={1}
            borderTopColor="$border2"
            testID={`client-nutrition-day-${r.date}`}
          >
            <Text
              width={44}
              fontFamily="$body"
              fontWeight="600"
              fontSize={13.5}
              color="$text"
            >
              {r.day}
            </Text>
            {plans ? (
              <Text
                flex={1}
                fontFamily="$body"
                fontSize={13}
                color={plans[r.date] ? "$accentTrainerBright" : "$text3"}
                numberOfLines={1}
                testID={`client-nutrition-day-${r.date}-plan`}
              >
                {plans[r.date] ?? t("coach:adherence.noPlan")}
              </Text>
            ) : null}
            <Text
              flex={plans ? undefined : 1}
              minWidth={plans ? 64 : undefined}
              textAlign="right"
              fontFamily="$mono"
              fontWeight="600"
              fontSize={13.5}
              color={muted ? "$text3" : "$text"}
              fontVariant={TABULAR}
            >
              {r.kcal}
            </Text>
            <Text
              width={plans ? 72 : 110}
              textAlign="right"
              fontFamily="$mono"
              fontSize={12.5}
              color="$text3"
              fontVariant={TABULAR}
            >
              {r.vs}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
