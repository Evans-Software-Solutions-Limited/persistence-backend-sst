import { useEffect, useMemo, useRef, type ReactNode } from "react";
import type { PrHighlight } from "@/domain/models/clientDetail";
import type { SharingAreas } from "@/domain/models/sharingAreas";
import type { ActiveProgramme } from "@/domain/models/progress";
import {
  previousResponse,
  recentDay,
  responseSummary,
} from "@/domain/services/coachForms.service";
import { recordsNewestFirst } from "@/domain/services/coachClientSections.service";
import { soFarItems } from "@/domain/services/coachClientOverview.service";
import type { ApiError } from "@/shared/errors";
import type { WeightUnit } from "@/shared/utils/units";
import type { CachedResourceState } from "@/ui/hooks/useCachedResource";
import { useCoachClientPhotos } from "@/ui/hooks/useCoachClientPhotos";
import { useCoachClientSixWeek } from "@/ui/hooks/useCoachClientSixWeek";
import { useClientSettings } from "@/ui/hooks/useCoachClientProfiles";
import {
  useCoachClientChanges,
  useCoachClientTrainingWeek,
} from "@/ui/hooks/useCoachClientSections";
import { useCoachFormResponses } from "@/ui/hooks/useCoachForms";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  firstNameOf,
  photosState,
  setRowView,
  showingOffline,
} from "@/ui/containers/coachPhotos/coachPhotoViews";
import type { ClientOverviewSlots } from "@/ui/presenters/coach/ClientDetailPresenter";
import { ClientTrainingPresenter } from "@/ui/presenters/coach/ClientTrainingPresenter";
import { SoFarSection } from "@/ui/presenters/coach/ClientOverviewRowsPresenter";
import {
  CoachChangesSection,
  OverviewCheckInSection,
  OverviewPhotosSection,
  OverviewTrainingSection,
  RecordsSection,
  TrainingWeekSection,
  type SectionState,
} from "@/ui/presenters/coach/ClientSectionsPresenters";
import { useLanguage } from "@/ui/hooks/useT";

/**
 * PER-159: reads (cache first, so offline shows the last saved copy) and
 * hands PER-151's iPhone slots their sections. Slots other tickets own
 * (This week, AI summary, muscles, programmes) stay as they are.
 */

const isConnection = (e: ApiError | null) =>
  e !== null && (e.code === "network" || e.code === "timeout");

/** A cached resource (and an optional switch) as a section's state. */
export function sectionState<T, R = T>(
  r: Pick<CachedResourceState<T>, "data" | "error">,
  online: boolean,
  opts: {
    off?: boolean;
    /** PER-193: the client hasn't shared this area (PER-212). */
    notShared?: boolean;
    select?: (data: T) => R;
    asOf?: (data: T) => string | null;
  } = {},
): SectionState<R> {
  if (opts.off) return { kind: "off" };
  // Ahead of a refusal: an unshared area's read is refused with a 403 too.
  if (opts.notShared) return { kind: "notShared" };
  // A refusal wins over anything saved: a former client's data never shows.
  if (r.error?.status === 403) return { kind: "refused" };
  if (r.data != null)
    return {
      kind: "ready",
      data: opts.select ? opts.select(r.data) : (r.data as unknown as R),
      offline: !online || isConnection(r.error),
      asOf: opts.asOf ? opts.asOf(r.data) : null,
    };
  if (r.error)
    return { kind: "error", offline: !online || isConnection(r.error) };
  return { kind: "loading" };
}

/**
 * Read again in the background whenever the page's refresh key changes
 * (pull-to-refresh, re-focus, a sheet's save), not on the first render: the
 * mount read already ran. A failed re-read keeps what's loaded (the cached
 * resource keeps its data); the error shows only when nothing has loaded.
 */
function useRefreshOnKey(
  refreshKey: number | undefined,
  refreshers: (() => unknown)[],
) {
  const latest = useRef(refreshers);
  latest.current = refreshers;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    for (const refresh of latest.current) void refresh();
  }, [refreshKey]);
}

/**
 * The Overview's Last 7 days, Latest check-in and Photos slots, and (PER-190,
 * C10n) the first week's "So far" from the same reads.
 */
export function useOverviewSectionSlots(p: {
  clientId: string;
  clientName: string | null;
  weightUnit: WeightUnit;
  onOpenTab: (tab: "training" | "check-ins" | "photos") => void;
  /** Bumped by the page's refresh paths; each bump reads the sections again. */
  refreshKey?: number;
  /** PER-193: the Client Detail `sharing`; null before it lands. */
  sharing?: SharingAreas | null;
}): Pick<
  ClientOverviewSlots,
  "lastSevenDays" | "checkIn" | "photos" | "soFar"
> {
  const language = useLanguage();
  const online = useOnlineStatus();
  const clientFirst = firstNameOf(p.clientName);
  const settings = useClientSettings(p.clientId, {
    enabled: p.clientId.length > 0,
  });
  const features = settings.data?.features;
  const checkInsOff = features?.checkIns === false;
  const week = useCoachClientTrainingWeek(p.clientId);
  const responses = useCoachFormResponses(p.clientId, {
    enabled: !checkInsOff,
  });
  // Photos re-read on its own `refreshKey` change.
  const photos = useCoachClientPhotos(p.clientId, {
    refreshKey: p.refreshKey,
  });
  useRefreshOnKey(p.refreshKey, [
    () => settings.refresh({ silent: true }),
    () => week.refresh({ silent: true }),
    () => (checkInsOff ? undefined : responses.refresh({ silent: true })),
  ]);

  const latestCheckIn = useMemo(() => {
    void language; // The text is in the language on screen.
    const all = responses.data ?? [];
    const latest = [...all].sort((a, b) =>
      b.submittedAt.localeCompare(a.submittedAt),
    )[0];
    if (!latest) return null;
    return {
      title: latest.title,
      day: recentDay(latest.submittedAt),
      summary: responseSummary(latest, previousResponse(all, latest)),
      isNew: latest.reviewedAt == null,
    };
  }, [responses.data, language]);

  // C10n: the forms sent and workouts done so far. Null while a read that
  // feeds it is still loading with nothing saved.
  const soFar = useMemo(() => {
    void language; // The text is in the language on screen.
    const all = responses.data ?? [];
    const formsLoading =
      !checkInsOff && responses.data == null && responses.error == null;
    const weekLoading = week.data == null && week.error == null;
    if (formsLoading || weekLoading) return null;
    return soFarItems(
      checkInsOff ? [] : all,
      week.data,
      (iso) => recentDay(iso),
      (id) => {
        const r = all.find((x) => x.id === id);
        return r ? responseSummary(r, previousResponse(all, r)) : "";
      },
    );
  }, [
    checkInsOff,
    responses.data,
    responses.error,
    week.data,
    week.error,
    language,
  ]);

  const photosKind = photosState(photos, online);
  const photoState: SectionState<ReturnType<typeof setRowView> | null> =
    photosKind === "photos_off" || features?.photos === false
      ? { kind: "off" }
      : photosKind === "loading"
        ? { kind: "loading" }
        : photosKind === "error" || photosKind === "offline_empty"
          ? { kind: "error", offline: photosKind === "offline_empty" }
          : {
              kind: "ready",
              data: photos.sets[0] ? setRowView(photos.sets[0]) : null,
              offline: showingOffline(photos, online),
              asOf: null,
            };

  return {
    soFar: (
      <SoFarSection
        items={soFar}
        clientFirst={clientFirst}
        onOpenForm={() => p.onOpenTab("check-ins")}
        onOpenWorkout={() => p.onOpenTab("training")}
      />
    ),
    lastSevenDays: (
      <OverviewTrainingSection
        state={sectionState(week, online, {
          notShared: p.sharing?.workouts === false,
          asOf: (w) => w.asOf,
        })}
        clientFirst={clientFirst}
        weightUnit={p.weightUnit}
        onOpenTraining={() => p.onOpenTab("training")}
        onRetry={() => void week.refresh()}
      />
    ),
    checkIn: (
      <OverviewCheckInSection
        state={sectionState(
          { data: responses.data, error: responses.error },
          online,
          { off: checkInsOff, select: () => latestCheckIn },
        )}
        clientFirst={clientFirst}
        onReview={() => p.onOpenTab("check-ins")}
        onRetry={() => void responses.refresh()}
      />
    ),
    photos: (
      <OverviewPhotosSection
        state={photoState}
        refusal={
          photosKind === "not_shared" || photosKind === "ended"
            ? photosKind
            : null
        }
        clientFirst={clientFirst}
        onCompare={() => p.onOpenTab("photos")}
        onRetry={() => void photos.refresh()}
      />
    ),
  };
}

/** C3.1 Training with the sections this ticket fills (PER-151 frame). */
export function ClientTrainingContainer(p: {
  clientId: string;
  clientName: string | null;
  activeProgramme: ActiveProgramme | null;
  /** The Client Detail aggregate's records, or null before it lands. */
  prs: PrHighlight[] | null;
  prsError: ApiError | null;
  onRetryRecords: () => void;
  /** PER-262 (C14a → C14g): open a finished workout. */
  onOpenSession: (sessionId: string) => void;
  weightUnit: WeightUnit;
  /** PER-142's Muscles section, passed through to its slot. */
  muscles?: ReactNode;
  /** PER-140's Programmes section, passed through to its slot. */
  programmes?: ReactNode;
  /** Bumped by the page's refresh paths; each bump reads the sections again. */
  refreshKey?: number;
  /** PER-193: the Client Detail `sharing`; null before it lands. */
  sharing?: SharingAreas | null;
}) {
  useLanguage(); // The services below give text in it.
  const online = useOnlineStatus();
  const clientFirst = firstNameOf(p.clientName);
  const workoutsOff = p.sharing?.workouts === false;
  const week = useCoachClientTrainingWeek(p.clientId);
  const changes = useCoachClientChanges(p.clientId);
  // PER-191: the 6-week Training cell (re-read on each refresh bump).
  const sixWeek = useCoachClientSixWeek(p.clientId, p.refreshKey);
  // Records come from the page's Client Detail read, which refreshes itself.
  useRefreshOnKey(p.refreshKey, [
    () => week.refresh({ silent: true }),
    () => changes.refresh({ silent: true }),
  ]);
  return (
    <ClientTrainingPresenter
      activeProgramme={p.activeProgramme}
      slots={{
        muscles: p.muscles,
        programmes: p.programmes,
        lastSevenDays: (
          <TrainingWeekSection
            state={sectionState(week, online, {
              notShared: workoutsOff,
              asOf: (w) => w.asOf,
            })}
            clientFirst={clientFirst}
            weightUnit={p.weightUnit}
            onRetry={() => void week.refresh()}
            sixWeek={sixWeek}
            onOpenSession={p.onOpenSession}
          />
        ),
        records: (
          <RecordsSection
            state={sectionState({ data: p.prs, error: p.prsError }, online, {
              notShared: workoutsOff,
              select: recordsNewestFirst,
            })}
            clientFirst={clientFirst}
            weightUnit={p.weightUnit}
            onRetry={p.onRetryRecords}
          />
        ),
        coachChanges: (
          <CoachChangesSection
            state={sectionState(changes, online, { asOf: (c) => c.asOf })}
            clientFirst={clientFirst}
            programmeStart={p.activeProgramme?.startDate ?? null}
            onRetry={() => void changes.refresh()}
          />
        ),
      }}
    />
  );
}
