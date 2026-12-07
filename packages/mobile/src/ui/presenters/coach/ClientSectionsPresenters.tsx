import { notSharedLine } from "@/domain/models/coachSharing";
import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { Pill } from "@/ui/components/foundation";
import type { PrHighlight } from "@/domain/models/clientDetail";
import type {
  CoachClientChanges,
  CoachClientTrainingWeek,
} from "@/domain/models/coachClientSections";
import {
  changeText,
  changeWeek,
  clockTime,
  dayLabel,
  dayMonth,
  hoursText,
  minutesText,
  recordValue,
  sessionsCell,
  stripRecord,
  volumeText,
  weekdayOf,
} from "@/domain/services/coachClientSections.service";
import type { WeightUnit } from "@/shared/utils/units";
import { CoachPhotoTile } from "@/ui/presenters/coachPhotos/kit";
import type { PhotoSetRowView } from "@/ui/presenters/coachPhotos/ClientPhotosTabPresenter";
import { OverviewRow } from "@/ui/presenters/coach/ClientOverviewRowsPresenter";

/**
 * PER-159: the iPhone sections that fill PER-151's Overview (C3b–c) and
 * Training (C3.1c) slots: Last 7 days · training, Latest check-in, Progress
 * photos, and on Training, Last 7 days, Records and Coach changes. Each
 * draws its own heading (a filled slot replaces the placeholder). Pure.
 */

/**
 * What a section shows. `ready` may be the last saved read while offline
 * (`offline`, with the read's time when known); `error` is a failed read
 * with nothing saved.
 */
export type SectionState<T> =
  | { kind: "loading" }
  | { kind: "off" }
  /** The server refused (coaching ended): nothing saved is shown. */
  | { kind: "refused" }
  /** PER-193: the client hasn't shared this area with the coach. */
  | { kind: "notShared" }
  | { kind: "error"; offline: boolean }
  | { kind: "ready"; data: T; offline: boolean; asOf: string | null };

type Link = { label: string; onPress: () => void };

/** A K-layout section: hairline, title (and one link), then the body. */
export function SectionShell(p: {
  id: string;
  title: string;
  link?: Link;
  /** Beside the title: a "New" pill. */
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View
      borderTopWidth={1}
      borderTopColor="$border"
      paddingTop={12}
      gap={8}
      testID={`section-${p.id}`}
    >
      <View flexDirection="row" alignItems="center" gap={8}>
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="600"
          fontSize={15}
          color="$text"
          accessibilityRole="header"
        >
          {p.title}
        </Text>
        {p.badge}
        {p.link ? (
          <Pressable
            onPress={p.link.onPress}
            accessibilityRole="link"
            hitSlop={12}
            testID={`section-${p.id}-link`}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              color="$accentTrainer"
            >
              {p.link.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {p.children}
    </View>
  );
}

function Line(p: { children: ReactNode; testID?: string }) {
  return (
    <Text
      fontFamily="$body"
      fontSize={13}
      lineHeight={18}
      color="$text3"
      testID={p.testID}
    >
      {p.children}
    </Text>
  );
}

/** The non-ready states as one line, or the offline "as of" note. */
function StateLine<T>(p: {
  id: string;
  state: SectionState<T>;
  what: string;
  clientFirst: string;
  off?: string;
  onRetry?: () => void;
}) {
  const s = p.state;
  if (s.kind === "ready") {
    if (!s.offline) return null;
    const at = s.asOf ? clockTime(s.asOf) : "";
    return (
      <Line testID={`section-${p.id}-offline`}>
        {at ? `Offline · as of ${at}` : "Offline · showing the last saved copy"}
      </Line>
    );
  }
  if (s.kind === "loading")
    return <Line testID={`section-${p.id}-loading`}>Loading…</Line>;
  if (s.kind === "off")
    return <Line testID={`section-${p.id}-off`}>{p.off}</Line>;
  if (s.kind === "notShared")
    return (
      <Line testID={`section-${p.id}-not-shared`}>
        {notSharedLine(p.clientFirst)}
      </Line>
    );
  if (s.kind === "refused")
    return (
      <Line testID={`section-${p.id}-refused`}>
        {`You no longer have access to ${p.clientFirst}'s ${p.what}.`}
      </Line>
    );
  return (
    <View gap={6}>
      <Line testID={`section-${p.id}-error`}>
        {s.offline
          ? `You're offline. ${p.clientFirst}'s ${p.what} will show when you're back online.`
          : `We couldn't load ${p.clientFirst}'s ${p.what}.`}
      </Line>
      {p.onRetry ? (
        <Pressable
          onPress={p.onRetry}
          accessibilityRole="button"
          hitSlop={10}
          style={{ alignSelf: "flex-start" }}
          testID={`section-${p.id}-retry`}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color="$accentTrainer"
          >
            Try again
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A stat strip cell: "18.6 t" over "Volume". */
function Stat(p: {
  value: string;
  of?: string | null;
  label: string;
  testID?: string;
}) {
  return (
    <View flex={1} gap={2} testID={p.testID}>
      <Text fontFamily="$mono" fontWeight="700" fontSize={18} color="$text">
        {p.value}
        {p.of != null ? (
          <Text fontFamily="$mono" fontSize={12} color="$text3">
            /{p.of}
          </Text>
        ) : null}
      </Text>
      <Text fontFamily="$body" fontSize={11} color="$text3">
        {p.label}
      </Text>
    </View>
  );
}

/** The 7-day strip: each day, its workouts (or "Rest") and record in gold. */
function WeekStrip(p: {
  week: CoachClientTrainingWeek;
  weightUnit: WeightUnit;
}) {
  return (
    <View gap={4} testID="week-strip">
      {p.week.days.map((d) => (
        <View key={d.date} flexDirection="row" gap={10} alignItems="center">
          <Text width={34} fontFamily="$body" fontSize={12} color="$text3">
            {weekdayOf(d.date)}
          </Text>
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={13}
            color={d.sessions.length > 0 ? "$text" : "$text3"}
          >
            {d.sessions.length > 0
              ? d.sessions.map((s) => s.name).join(", ")
              : "– Rest"}
          </Text>
          {d.record ? (
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={12}
              color="$gold"
            >
              {stripRecord(d.record, p.weightUnit)}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/**
 * PER-191 (C3.1c "6-wk"): Training over the last 6 weeks, done out of this
 * coach's target. Training only, never blended with another area (Brad,
 * 3 Dec), so it reads x/y like Sessions, not the canvas's percentage.
 */
export type SixWeekTraining = { done: number; target: number | null };

function StatStrip(p: {
  week: CoachClientTrainingWeek;
  withPrs: boolean;
  sixWeek?: SixWeekTraining | null;
}) {
  const sessions = sessionsCell(p.week);
  return (
    <View
      flexDirection="row"
      paddingVertical={10}
      borderTopWidth={1}
      borderBottomWidth={1}
      borderColor="$border"
      testID="week-stats"
    >
      <Stat value={sessions.value} of={sessions.of} label="Sessions" />
      <Stat value={volumeText(p.week.totals.volumeKg)} label="Volume" />
      <Stat value={hoursText(p.week.totals.durationSeconds)} label="Time" />
      {p.withPrs ? (
        <Stat
          value={String(p.week.prs)}
          label={p.week.prs === 1 ? "PR" : "PRs"}
        />
      ) : null}
      {p.sixWeek ? (
        <Stat
          value={String(p.sixWeek.done)}
          of={p.sixWeek.target != null ? String(p.sixWeek.target) : null}
          label="6-wk"
          testID="week-stats-6wk"
        />
      ) : null}
    </View>
  );
}

interface Common {
  clientFirst: string;
  onRetry?: () => void;
}

/** Overview · Last 7 days · training (C3c). */
export function OverviewTrainingSection(
  p: Common & {
    state: SectionState<CoachClientTrainingWeek>;
    weightUnit?: WeightUnit;
    onOpenTraining?: () => void;
  },
) {
  const s = p.state;
  return (
    <SectionShell
      id="last-7-days"
      title="Last 7 days · training"
      link={
        p.onOpenTraining
          ? { label: "Training", onPress: p.onOpenTraining }
          : undefined
      }
    >
      <StateLine
        id="last-7-days"
        state={s}
        what="training"
        clientFirst={p.clientFirst}
        onRetry={p.onRetry}
      />
      {s.kind === "ready" ? (
        s.data.totals.workouts === 0 ? (
          <Line testID="section-last-7-days-empty">
            No workouts from {p.clientFirst} in the last 7 days.
          </Line>
        ) : (
          <>
            <WeekStrip week={s.data} weightUnit={p.weightUnit ?? "kg"} />
            <StatStrip week={s.data} withPrs />
          </>
        )
      ) : null}
    </SectionShell>
  );
}

/**
 * Overview · Weekly check-in (C3c, PER-190): the `.eb` eyebrow "Weekly
 * check-in · Sun" with New, the summary line and a violet Review button.
 */
export function OverviewCheckInSection(
  p: Common & {
    state: SectionState<{
      title: string;
      /** "Sun" */
      day: string;
      summary: string;
      isNew: boolean;
    } | null>;
    onReview: () => void;
  },
) {
  const s = p.state;
  const latest = s.kind === "ready" ? s.data : null;
  return (
    <OverviewRow
      id="check-in"
      title={latest ? `${latest.title} · ${latest.day}` : "Latest check-in"}
      badge={
        latest?.isNew ? (
          <Pill tone="trainer" size="xs" testID="section-check-in-new">
            New
          </Pill>
        ) : null
      }
      link={latest ? undefined : { label: "Check-ins", onPress: p.onReview }}
    >
      <StateLine
        id="check-in"
        state={s}
        what="check-ins"
        clientFirst={p.clientFirst}
        off={`Check-ins are switched off for ${p.clientFirst}.`}
        onRetry={p.onRetry}
      />
      {s.kind === "ready" ? (
        latest ? (
          <View flexDirection="row" alignItems="center" gap={10}>
            <Text
              flex={1}
              fontFamily="$body"
              fontSize={13}
              lineHeight={18}
              color="$text2"
            >
              {latest.summary}
            </Text>
            <Pressable
              onPress={p.onReview}
              accessibilityRole="button"
              accessibilityLabel={`Review ${latest.title}`}
              testID="section-check-in-link"
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <View
                height={38}
                paddingHorizontal={18}
                borderRadius={14}
                backgroundColor="$accentTrainer"
                alignItems="center"
                justifyContent="center"
              >
                <Text
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={14}
                  color="$accentTrainerInk"
                >
                  Review
                </Text>
              </View>
            </Pressable>
          </View>
        ) : (
          <Line testID="section-check-in-empty">
            No check-ins from {p.clientFirst} yet.
          </Line>
        )
      ) : null}
    </OverviewRow>
  );
}

/** Why the server won't show the photos (PER-138's denials). */
export type PhotosRefusal = "not_shared" | "ended";

/**
 * Overview · Photos (C3c, PER-190): the `.eb` eyebrow "Photos · 26 Oct"
 * with Compare, and the set as small 56 × 72 thumbs labelled underneath.
 */
export function OverviewPhotosSection(
  p: Common & {
    state: SectionState<PhotoSetRowView | null>;
    refusal: PhotosRefusal | null;
    onCompare: () => void;
  },
) {
  const s = p.state;
  const latest = s.kind === "ready" ? s.data : null;
  return (
    <OverviewRow
      id="photos"
      title={latest ? `Photos · ${latest.dateLabel}` : "Progress photos"}
      link={{ label: "Compare", onPress: p.onCompare }}
    >
      {p.refusal ? (
        <Line testID={`section-photos-${p.refusal}`}>
          {p.refusal === "not_shared"
            ? `${p.clientFirst} hasn't shared progress photos with you.`
            : `Coaching with ${p.clientFirst} has ended.`}
        </Line>
      ) : (
        <>
          <StateLine
            id="photos"
            state={s}
            what="photos"
            clientFirst={p.clientFirst}
            off={`Progress photos are switched off for ${p.clientFirst}.`}
            onRetry={p.onRetry}
          />
          {s.kind === "ready" ? (
            latest ? (
              <View flexDirection="row" gap={8}>
                {latest.photos.map(({ pose, photo }) => (
                  <View key={pose} alignItems="center" gap={4}>
                    <CoachPhotoTile
                      photo={photo}
                      label={`${pose} photo, ${latest.dateLabel}`}
                      width={56}
                      height={72}
                      radius={12}
                      bare
                      testID={`section-photos-${pose.toLowerCase()}`}
                    />
                    <Text
                      fontFamily="$body"
                      fontWeight="500"
                      fontSize={10.5}
                      color="$text3"
                    >
                      {pose}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Line testID="section-photos-empty">
                No progress photos from {p.clientFirst} yet.
              </Line>
            )
          ) : null}
        </>
      )}
    </OverviewRow>
  );
}

/** Training · Last 7 days (C3.1c): strip, each workout, totals. */
export function TrainingWeekSection(
  p: Common & {
    state: SectionState<CoachClientTrainingWeek>;
    weightUnit?: WeightUnit;
    /** PER-191: the 6-week Training cell, when it has loaded. */
    sixWeek?: SixWeekTraining | null;
  },
) {
  const s = p.state;
  return (
    <SectionShell id="training-last-7-days" title="Last 7 days">
      <StateLine
        id="training-last-7-days"
        state={s}
        what="training"
        clientFirst={p.clientFirst}
        onRetry={p.onRetry}
      />
      {s.kind === "ready" ? (
        <>
          {s.data.totals.workouts === 0 ? (
            <Line testID="section-training-last-7-days-empty">
              No workouts from {p.clientFirst} in the last 7 days.
            </Line>
          ) : (
            <>
              <WeekStrip week={s.data} weightUnit={p.weightUnit ?? "kg"} />
              {s.data.sessions.map((w) => (
                <View
                  key={w.id}
                  flexDirection="row"
                  alignItems="center"
                  gap={8}
                  paddingVertical={6}
                  testID={`session-${w.id}`}
                >
                  <View flex={1} gap={2}>
                    <Text fontFamily="$body" fontSize={14} color="$text">
                      {dayLabel(w.date)} · {w.name}
                    </Text>
                    <Text fontFamily="$body" fontSize={12} color="$text3">
                      {minutesText(w.durationSeconds)} ·{" "}
                      {volumeText(w.volumeKg)} · {w.sets}{" "}
                      {w.sets === 1 ? "set" : "sets"}
                    </Text>
                  </View>
                  {w.record ? (
                    <Pill tone="gold" size="xs">
                      Record
                    </Pill>
                  ) : (
                    <Pill tone="success" size="xs">
                      Done
                    </Pill>
                  )}
                </View>
              ))}
            </>
          )}
          <StatStrip week={s.data} withPrs={false} sixWeek={p.sixWeek} />
        </>
      ) : null}
    </SectionShell>
  );
}

/** Training · Records (C3.1c): recent personal records, newest first. */
export function RecordsSection(
  p: Common & {
    state: SectionState<PrHighlight[]>;
    weightUnit?: WeightUnit;
  },
) {
  const s = p.state;
  return (
    <SectionShell id="training-records" title="Records">
      <StateLine
        id="training-records"
        state={s}
        what="records"
        clientFirst={p.clientFirst}
        onRetry={p.onRetry}
      />
      {s.kind === "ready" ? (
        s.data.length === 0 ? (
          <Line testID="section-training-records-empty">
            No records from {p.clientFirst} yet.
          </Line>
        ) : (
          s.data.map((r, i) => (
            <View
              key={`${r.exerciseName}-${r.type}-${i}`}
              flexDirection="row"
              alignItems="center"
              gap={8}
            >
              <Text flex={1} fontFamily="$body" fontSize={14} color="$text">
                {r.exerciseName}
              </Text>
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$gold"
              >
                {recordValue(r.type, r.value, p.weightUnit)}
              </Text>
              {r.achievedAt ? (
                <Text fontFamily="$body" fontSize={12} color="$text3">
                  {dayMonth(r.achievedAt)}
                </Text>
              ) : null}
            </View>
          ))
        )
      ) : null}
    </SectionShell>
  );
}

/**
 * Training · Coach changes (C3.1c): what this coach changed. PER-191: each
 * reads "Wk 4 · Upper A → Upper B", the week of the client's programme it
 * fell in; with no programme (or before it started) it keeps its date.
 */
export function CoachChangesSection(
  p: Common & {
    state: SectionState<CoachClientChanges>;
    /** The live programme's start date (`YYYY-MM-DD`), or null. */
    programmeStart?: string | null;
  },
) {
  const s = p.state;
  return (
    <SectionShell id="training-coach-changes" title="Coach changes">
      <StateLine
        id="training-coach-changes"
        state={s}
        what="coach changes"
        clientFirst={p.clientFirst}
        onRetry={p.onRetry}
      />
      {s.kind === "ready" ? (
        s.data.changes.length === 0 ? (
          <Line testID="section-training-coach-changes-empty">
            {`You haven't changed ${p.clientFirst}'s training yet.`}
          </Line>
        ) : (
          s.data.changes.map((c, i) => {
            const week = changeWeek(c.at, p.programmeStart);
            return (
              <View
                key={`${c.at}-${i}`}
                flexDirection="row"
                alignItems="center"
                gap={8}
                testID={`coach-change-${i}`}
              >
                <Text flex={1} fontFamily="$body" fontSize={14} color="$text">
                  {week != null ? (
                    <Text color="$text3">{`Wk ${week} · `}</Text>
                  ) : null}
                  {changeText(c)}
                </Text>
                {week == null ? (
                  <Text fontFamily="$body" fontSize={12} color="$text3">
                    {dayMonth(c.at)}
                  </Text>
                ) : null}
              </View>
            );
          })
        )
      ) : null}
    </SectionShell>
  );
}
