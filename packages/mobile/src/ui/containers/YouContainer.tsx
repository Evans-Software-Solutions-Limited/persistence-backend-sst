import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { trainPlanRoute } from "@/ui/navigation/trainPlan";
import { useScrollToTopOnTabPress } from "@/ui/hooks/useScrollToTopOnTabPress";
import { useAuth } from "@/ui/hooks/useAuth";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useGetAchievements } from "@/ui/hooks/useGetAchievements";
import { useGetRecentPRs } from "@/ui/hooks/useGetRecentPRs";
import { useGetBodyMeasurements } from "@/ui/hooks/useGetBodyMeasurements";
import { useHealthData } from "@/ui/hooks/useHealthData";
import { useHealthWeightSync } from "@/ui/hooks/useHealthWeightSync";
import { useClientRelationships } from "@/ui/hooks/useClientRelationships";
import { useMyCoaches } from "@/ui/hooks/useMyCoaches";
import { useTrainingLog } from "@/ui/hooks/useTrainingLog";
import { useDrawer } from "@/state/drawer";
import {
  initialsOf,
  KG_PER_LB,
  weightInUnit,
  type WeightUnit,
  displayLocale,
  fixedNumber,
} from "@/shared/utils";
import {
  bodyMapShading,
  lastSevenDays,
  musclesForSessions,
  sessionsBetween,
  startOfDayOffset,
  toLocalDate,
  topLifts,
  trainingTotals,
} from "@/domain/services/youPage";
import { trainNextAndRest } from "@persistence/training-metrics";
import {
  YouPresenter,
  type YouBadge,
  type YouCoach,
  type YouTile,
} from "@/ui/presenters/YouPresenter";
import {
  liftRows,
  restLine,
  totalsStrip,
  trainNextLine,
  whenLabel,
} from "@/ui/presenters/you/youFormat";
import {
  idsKey,
  needsRemote,
  remoteMuscleRows,
  serverHolds,
  type YouRemoteSource,
} from "@/application/queries/youRemote";
import type { RemoteMuscleVolume } from "@/domain/models/trainingReads";
import { useYouRemote } from "@/ui/hooks/useYouRemote";
import { buildMilestoneTiers } from "./buildMilestoneTiers";
import { tileChange } from "@/domain/services/historyChart";
import { useProgressPhotos } from "@/ui/hooks/useProgressPhotos";
import { photoDateLabel } from "@/domain/services/progressPhotos.service";
import { photoTiles } from "./progressPhotos/progressPhotoViews";
import { currentLanguage, t } from "@persistence/i18n";
import { useLanguage } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

// Re-exported so existing callers/tests keep working (the mapping lives in
// its own module, shared with <AchievementsContainer>).
export { buildMilestoneTiers };

const BADGE_ICONS: YouBadge["icon"][] = [
  "flame",
  "bolt",
  "dumbbell",
  "medal",
  "crown",
];

/**
 * "Since Mar 2026" under a coach's name. The heading already says "coach", so
 * only a physiotherapist's role is shown: "Physiotherapist · since Mar 2026".
 */
export function coachSubtitle(
  role: string | null,
  since: string | null,
): string | undefined {
  const physio =
    role === "physiotherapist" ? t("train:you.role.physio") : undefined;
  const d = since ? new Date(since) : null;
  if (!d || Number.isNaN(d.getTime())) return physio;
  const date = d.toLocaleDateString(displayLocale("en-US"), {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return physio
    ? t("train:you.roleSince", { role: physio, date })
    : t("train:you.since", { date });
}

export type DatedReading = { date: string; value: number };

/**
 * A body tile from dated readings, oldest first: the latest value, when it
 * was taken, the change across the last `windowDays` ("▼ 1.2 kg · 30
 * days") and the readings that change covers, for the mini chart (the
 * last few readings when there is nothing recent to compare).
 */
export function bodyTile(
  readings: readonly DatedReading[],
  p: {
    unit: string;
    now: Date;
    windowDays: number;
    lowerIsBetter: boolean | null;
    convert?: (v: number) => number;
  },
): YouTile {
  const convert = p.convert ?? ((v: number) => v);
  const at = (r: DatedReading) => toLocalDate(r.date).getTime();
  const series = [...readings]
    .sort((a, b) => at(a) - at(b))
    .map((r) => ({ t: at(r), value: convert(r.value) }));
  const last = series[series.length - 1];
  const lastReading = readings.find((r) => at(r) === last?.t);
  if (!last || !lastReading)
    return {
      value: null,
      unit: p.unit,
      detail: null,
      change: null,
      series: [],
    };
  const since = p.now.getTime() - p.windowDays * 86_400_000;
  const before = series.filter((r) => r.t < since).at(-1);
  const recent = series.filter((r) => r.t >= since);
  // The chart draws what the change covers; with nothing recent to
  // compare, the last few readings still show the shape.
  const window = before ? [before, ...recent] : recent;
  return {
    value: fixedNumber(last.value, 1),
    unit: p.unit,
    detail: whenLabel(lastReading.date, p.now),
    change: tileChange(series, p.now, {
      unit: p.unit,
      windowDays: p.windowDays,
      lowerIsBetter: p.lowerIsBetter,
    }),
    series: window.length > 1 ? window : series.slice(-10),
  };
}

/** Add a Health reading when it's newer than the app's latest. */
function withHealth(
  readings: DatedReading[],
  health: DatedReading | null,
): DatedReading[] {
  if (!health) return readings;
  const latest = Math.max(
    ...readings.map((r) => toLocalDate(r.date).getTime()),
    -Infinity,
  );
  return toLocalDate(health.date).getTime() > latest
    ? [...readings, health]
    : readings;
}

/**
 * <YouContainer> — athlete You page (PER-141, canvas Y1). Offline-first:
 * muscles, last 7 days and top lifts come from the phone's training log;
 * tiles from the cached body trend and Health; coaches from the cached
 * `GET /users/me/coaching` (PER-126). Coach You is `CoachYouContainer`.
 */
export function YouContainer({
  remote: remoteProp,
}: { remote?: YouRemoteSource } = {}) {
  const live = useYouRemote();
  const remote = remoteProp ?? live;
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const profile = useProfilePage();
  const weightUnit: WeightUnit = profile.payload?.profile.weightUnit ?? "kg";
  const gender =
    profile.payload?.profile.gender === "female" ? "female" : "male";
  const openDrawer = useDrawer((s) => s.openDrawer);
  const router = useRouter();
  const language = useLanguage();

  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTopOnTabPress(scrollRef);
  // Pull any coach-logged weights into HealthKit on open (weight-sync flow).
  useHealthWeightSync();

  const achievements = useGetAchievements();
  const recentPRs = useGetRecentPRs();
  const body = useGetBodyMeasurements(30);
  const health = useHealthData();
  const relationships = useClientRelationships();
  // PER-126: the coaches list reads cached_my_coaches, so it shows offline.
  const myCoaches = useMyCoaches();
  // The 7-day window moves with the date; the log reads only that window.
  const dayKeyNow = new Date().toDateString();
  const window7 = useMemo(
    () => ({
      from: lastSevenDays(new Date()).from,
      // To the end of today, so a workout finished later today still counts.
      to: new Date(startOfDayOffset(new Date(), 1).getTime() - 1),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKeyNow],
  );
  const log = useTrainingLog(userId, window7);
  // A week that starts before the phone's log began isn't all on the phone:
  // ask the BE-H1 seam (PER-113). Until it answers, or with no connection
  // and nothing cached, the page shows what the phone holds (Y1 has no
  // coverage note on the canvas).
  // Only once signed in: before auth resolves there's no log to judge.
  const weekPartial = userId != null && needsRemote(log.since, window7.from);
  const weekIds = idsKey(
    sessionsBetween(log.sessions, window7.from, window7.to),
  );
  // Stamped with the day it was asked for: after midnight yesterday's week
  // is never shown, whether the new ask is still out or came back empty.
  const [remoteAnswer, setRemoteAnswer] = useState<{
    day: string;
    data: RemoteMuscleVolume | null;
  } | null>(null);
  useEffect(() => {
    if (!weekPartial) return;
    let alive = true;
    const day = dayKeyNow;
    void remote.lastSevenDays().then((r) => {
      if (alive)
        setRemoteAnswer({ day, data: r.status === "ok" ? r.data : null });
    });
    return () => {
      alive = false;
    };
    // Ask again when the week's workouts change: a new one, or a sync
    // swapping a `local-…` id for the server's.
  }, [remote, weekPartial, dayKeyNow, weekIds]);
  const remoteWeek = remoteAnswer?.day === dayKeyNow ? remoteAnswer.data : null;
  // Each workout's own records (the PR cache keeps only the latest best).
  const records = log.records;

  const week = useMemo(() => {
    void language; // Its text follows the language.
    const w = window7;
    const sessions = sessionsBetween(log.sessions, w.from, w.to);
    // The server's week, only when it counts every workout the phone holds
    // (one finished offline and still queued would otherwise vanish).
    const server =
      weekPartial && remoteWeek && serverHolds(remoteWeek.sessionIds, sessions)
        ? remoteWeek
        : null;
    const rows = server
      ? remoteMuscleRows(server.muscles)
      : musclesForSessions(sessions, log.musclesOf);
    const split = trainNextAndRest(rows);
    const trainNext = trainNextLine(split.trainNext);
    const rest = restLine(split.rest);
    // German nouns keep their capitals.
    const inSentence = (text: string) =>
      currentLanguage() === "en" ? text.toLowerCase() : text;
    return {
      totals: server?.totals ?? trainingTotals(sessions),
      lifts: server?.topLifts ?? topLifts(sessions, records, w.from),
      muscles: {
        shading: bodyMapShading(
          rows,
          [
            t("train:you.mapLabel"),
            trainNext
              ? t("train:you.mapTrainNext", {
                  muscles: inSentence(trainNext.text),
                })
              : null,
            rest
              ? t("train:you.mapRest", { muscles: inSentence(rest.text) })
              : null,
          ]
            .filter(Boolean)
            .join(" "),
        ),
        gender,
        trainNext,
        rest,
      } as const,
    };
  }, [
    log.sessions,
    log.musclesOf,
    records,
    gender,
    window7,
    weekPartial,
    remoteWeek,
    language,
  ]);

  const coaches = useMemo<YouCoach[]>(() => {
    void language;
    // PER-126: GET /users/me/coaching (cached). Until it has been read once
    // (first launch after the update, offline), fall back to the active
    // relationships. The role still comes from the relationship row.
    if (myCoaches.data === null) {
      return relationships.data
        .filter((r) => r.status === "active")
        .map((r) => ({
          id: r.relationshipId,
          initials: initialsOf(r.trainerName) || "?",
          name: r.trainerName,
          subtitle: coachSubtitle(r.trainerRole, r.since),
        }));
    }
    const roleOf = new Map(
      relationships.data.map((r) => [r.relationshipId, r.trainerRole]),
    );
    return myCoaches.coaches.map((c) => ({
      id: c.relationshipId,
      initials: initialsOf(c.name) || "?",
      name: c.name,
      subtitle: coachSubtitle(roleOf.get(c.relationshipId) ?? null, c.since),
    }));
  }, [myCoaches.data, myCoaches.coaches, relationships.data, language]);
  const palette = usePalette();
  const badges = useMemo<YouBadge[]>(
    () =>
      buildMilestoneTiers(achievements.data ?? [], palette).map((tier, i) => ({
        label: tier.label,
        earned: tier.earned,
        icon: BADGE_ICONS[i] ?? "flame",
      })),
    // oxlint-disable-next-line react/exhaustive-deps -- re-read in the new language
    [achievements.data, palette, language],
  );

  const tiles = useMemo(() => {
    void language;
    const at = new Date();
    const pts = body.data ?? [];
    const healthWeight = health.latestBodyWeight
      ? {
          date: health.latestBodyWeight.date,
          value:
            health.latestBodyWeight.unit === "lbs"
              ? health.latestBodyWeight.value * KG_PER_LB
              : health.latestBodyWeight.value,
        }
      : null;
    const weights = withHealth(
      pts.flatMap((p) =>
        p.weightKg != null ? [{ date: p.date, value: p.weightKg }] : [],
      ),
      healthWeight,
    );
    const fats = withHealth(
      pts.flatMap((p) =>
        p.bodyFat != null ? [{ date: p.date, value: p.bodyFat }] : [],
      ),
      health.latestBodyFat,
    );
    const days = health.stepsHistory.slice(-7).map((d) => d.steps);
    const known = days.filter((d) => d > 0);
    const avg = known.length
      ? Math.round(known.reduce((a, b) => a + b, 0) / known.length)
      : null;
    return {
      weight: bodyTile(weights, {
        unit: weightUnit,
        now: at,
        windowDays: 30,
        lowerIsBetter: null,
        convert: (kg) => weightInUnit(kg, weightUnit),
      }),
      bodyFat: bodyTile(fats, {
        unit: "%",
        now: at,
        windowDays: 30,
        lowerIsBetter: true,
      }),
      steps: {
        today:
          health.stepsToday != null
            ? health.stepsToday.toLocaleString(displayLocale("en-GB"))
            : null,
        detail:
          avg != null
            ? t("train:you.stepsDetail", {
                average: avg.toLocaleString(displayLocale("en-GB")),
              })
            : null,
        average: avg,
        days: Array.from({ length: 7 }, (_, i) => {
          const v = days[days.length - 7 + i];
          return v == null || v <= 0 ? null : v;
        }),
        accessibilityLabel: t("train:you.stepsLabel", {
          days: days.length
            ? days
                .map((d) => d.toLocaleString(displayLocale("en-GB")))
                .join(", ")
            : t("train:you.none"),
        }),
      },
    };
  }, [
    body.data,
    health.latestBodyWeight,
    health.latestBodyFat,
    health.stepsHistory,
    health.stepsToday,
    weightUnit,
    language,
  ]);

  const push = useCallback(
    (path: string) => router.push(path as never),
    [router],
  );

  const refreshAchievements = achievements.refresh;
  const refreshPRs = recentPRs.refresh;
  const refreshBody = body.refresh;
  const reloadBody = body.reload;
  const refreshHealth = health.refresh;
  const refreshRelationships = relationships.refresh;
  const refreshMyCoaches = myCoaches.refresh;
  const reloadLog = log.reload;
  // PER-137 (APP-F1): the latest set of progress photos.
  const photos = useProgressPhotos();
  const latestPhotos = photos.sets[0] ?? null;
  const gallery = useMemo(() => {
    void language;
    return latestPhotos
      ? {
          setId: latestPhotos.id,
          dateLabel: photoDateLabel(latestPhotos.takenOn),
          photos: photoTiles(latestPhotos),
        }
      : { setId: null, dateLabel: null, photos: [] };
  }, [latestPhotos, language]);
  const refreshPhotos = photos.refresh;
  const reloadPhotos = photos.reloadAll;
  const onRefresh = useCallback(() => {
    reloadLog();
    void Promise.all([
      refreshAchievements(),
      refreshPRs(),
      refreshBody(),
      refreshHealth(),
      refreshRelationships(),
      refreshMyCoaches(),
      refreshPhotos(),
    ]);
  }, [
    reloadLog,
    refreshAchievements,
    refreshPRs,
    refreshBody,
    refreshHealth,
    refreshRelationships,
    refreshMyCoaches,
    refreshPhotos,
  ]);

  // Tab screens stay mounted, so re-read on focus: the training log and body
  // trend are local (instant, offline); the rest refresh silently.
  useFocusEffect(
    useCallback(() => {
      reloadLog();
      reloadBody();
      void refreshRelationships({ silent: true });
      void refreshMyCoaches({ silent: true });
      void refreshAchievements({ silent: true });
      void refreshPRs({ silent: true });
      reloadPhotos();
      void refreshPhotos({ silent: true });
    }, [
      reloadLog,
      reloadBody,
      refreshRelationships,
      refreshMyCoaches,
      refreshAchievements,
      refreshPRs,
      reloadPhotos,
      refreshPhotos,
    ]),
  );

  return (
    <YouPresenter
      scrollRef={scrollRef}
      coaches={coaches}
      gallery={gallery}
      badges={badges}
      muscles={week.muscles}
      lastSevenDays={totalsStrip(week.totals, weightUnit)}
      recentPRs={recentPRs.data ?? []}
      weightUnit={weightUnit}
      weight={tiles.weight}
      bodyFat={tiles.bodyFat}
      steps={tiles.steps}
      topLifts={liftRows(week.lifts, weightUnit)}
      // The training log is local, so the page always has something to draw
      // once auth resolves; the loader only covers the first profile read.
      hasData={userId != null}
      isLoading={userId == null}
      isRefreshing={achievements.isRefreshing}
      error={null}
      onRefresh={onRefresh}
      onOpenSettings={openDrawer}
      // Only once the coaching list is cached: before that
      // Train › Plan has no coach to show.
      onOpenCoach={
        myCoaches.data === null
          ? undefined
          : (id) => push(trainPlanRoute({ coachId: id }))
      }
      onOpenAcceptInvite={() => push("/(app)/accept-invite")}
      onOpenBadges={() => push("/(app)/achievements")}
      onOpenPRHistory={() => push("/(app)/achievements")}
      onOpenWeight={() => push("/(app)/weight-history")}
      onOpenBodyFat={() => push("/(app)/body-fat-history")}
      onOpenSteps={() => push("/(app)/steps-history")}
      onOpenHistory={() => push("/(app)/history")}
      onOpenRecap={() => push("/(app)/recap")}
      onOpenGallery={() => push("/(app)/progress-photos")}
      onOpenGalleryPhoto={(setId, pose) =>
        push(
          `/(app)/progress-photo-viewer?setId=${encodeURIComponent(setId)}&pose=${pose.toLowerCase()}`,
        )
      }
      onAddPhotos={() => push("/(app)/progress-photos-add")}
    />
  );
}
