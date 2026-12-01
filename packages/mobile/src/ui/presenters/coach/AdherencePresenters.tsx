import { Text, View } from "@tamagui/core";
import type {
  AdherenceByArea,
  CalorieAdherence,
  Last7Days,
} from "@/domain/models/adherence";
import {
  NOT_TRACKED,
  areaFigures,
  areaLabel,
  calorieFigure,
  calorieSub,
  dayRows,
  daysHeading,
  trainingFigure,
  trainingStatus,
  type StatusTone,
} from "@/domain/services/adherence.service";
import {
  EyebrowHead,
  LinkButton,
  StatusPill,
  type PillTone,
} from "@/ui/presenters/coachForms/kit";

/**
 * PER-127: per-area adherence on iPhone — the C8c row figures, the C10m
 * "This week" band on Overview and the C3.2b per-day list. Every figure is
 * the server's (PER-114); areas are never blended and only tracked ones show.
 */

const TABULAR: ["tabular-nums"] = ["tabular-nums"];

const PILL_TONE: Record<StatusTone, PillTone> = {
  ok: "done",
  warn: "waiting",
  idle: "paused",
};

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
          {NOT_TRACKED}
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

function BandRow(p: {
  area: string;
  sub: string;
  value: string;
  status?: { text: string; tone: StatusTone };
  testID: string;
}) {
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={10}
      paddingVertical={10}
      borderTopWidth={1}
      borderTopColor="$border2"
      testID={p.testID}
    >
      <View flex={1} minWidth={0}>
        <Text fontFamily="$body" fontWeight="600" fontSize={14} color="$text">
          {p.area}
        </Text>
        <Text fontFamily="$body" fontSize={12} color="$text3">
          {p.sub}
        </Text>
      </View>
      <Text
        fontFamily="$mono"
        fontWeight="600"
        fontSize={15}
        color="$text"
        fontVariant={TABULAR}
      >
        {p.value}
      </Text>
      {p.status ? (
        <StatusPill tone={PILL_TONE[p.status.tone]} text={p.status.text} />
      ) : null}
    </View>
  );
}

export function ThisWeekBandPresenter(p: {
  /** The detail's `last7Days`; undefined from an older server or cache. */
  last7Days: Last7Days | undefined;
  /** Offline: "Offline · as of 09:14". */
  offlineLine: string | null;
  onOpenSettings?: () => void;
}) {
  const w = p.last7Days;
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
        This week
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
          Nothing to show yet.
        </Text>
      ) : !w.training && !w.calories ? (
        <View gap={2} testID="this-week-not-tracked">
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {`${NOT_TRACKED}. Choose what to track in Settings.`}
          </Text>
          {p.onOpenSettings ? (
            <LinkButton onPress={p.onOpenSettings} testID="this-week-settings">
              Settings
            </LinkButton>
          ) : null}
        </View>
      ) : (
        <View>
          {w.training ? (
            <BandRow
              area="Training"
              sub={w.training.label}
              value={trainingFigure(w.training)}
              status={trainingStatus(w.training.state)}
              testID="this-week-training"
            />
          ) : null}
          {w.calories ? (
            <BandRow
              area="Calories"
              sub={calorieSub(w.calories)}
              value={calorieFigure(w.calories)}
              testID="this-week-calories"
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

// ─── C3.2b per-day list ────────────────────────────────────────────────────

/** "7 days · 6 on target", then one row per day: day, kcal, vs target. */
export function CalorieDaysPresenter(p: {
  calories: Pick<CalorieAdherence, "daysOnTarget" | "daysCounted" | "perDay">;
}) {
  const rows = dayRows(p.calories.perDay ?? []);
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
            <Text
              flex={1}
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
              width={110}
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
