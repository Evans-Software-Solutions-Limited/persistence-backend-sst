import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../../api/coachApi";
import type { RosterClient } from "../../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
} from "../../hooks/coachQueries";
import { firstName } from "../../lib/people";
import { areaOff, isNotShared } from "../../lib/sharing";
import { photosKey, usePhotosApi } from "../../photos/api";
import { denialOf, newestFirst } from "../../photos/lib";
import { finishedWorkoutLink } from "../workout/openClientWorkout";
import { useClientProgrammes } from "../AssignFromClient";
import {
  ClientOverviewView,
  type ClientOverviewSlots,
} from "../ClientOverview";
import type { ClientTab } from "../ClientTabs";
import type { SectionLink } from "../frame";
import {
  ClientTrainingView,
  type ClientTrainingSlots,
} from "../ClientTraining";
import { sectionKeys, sectionRetry, useSectionsApi } from "./api";
import {
  BodySection,
  CheckInSection,
  HabitsSection,
  NotesSection,
  OverviewTrainingSection,
  PhotosSection,
  ProgrammesSection,
} from "./OverviewSections";
import { NutritionSection } from "./NutritionSection";
import type { SectionState } from "./parts";
import {
  CoachChangesSection,
  LastSevenDaysSection,
  RecordsSection,
} from "./TrainingSections";

/**
 * PER-159: reads the data behind the Overview and Training sections and
 * hands each PER-151 slot its section. Slots other tickets own (This week,
 * AI summary, muscles) come in through `slots`. PER-219 fills Nutrition.
 */

/** A query (and an optional switch) as a section's state. */
function stateOf<T, R = T>(
  q: UseQueryResult<T, unknown>,
  online: boolean,
  opts: { off?: boolean; select?: (data: T) => R } = {},
): SectionState<R> {
  if (opts.off) return { kind: "off" };
  // PER-225: the client hasn't shared this area with the coach (PER-212).
  // Ahead of the cached data: React Query keeps `data` when a refetch fails,
  // and a revoked area must not keep showing what was read before.
  if (isNotShared(q.error)) return { kind: "notShared" };
  if (q.data !== undefined)
    return {
      kind: "ready",
      data: opts.select ? opts.select(q.data) : (q.data as unknown as R),
    };
  if (q.isPending && q.fetchStatus !== "idle") return { kind: "loading" };
  return {
    kind: "error",
    offline: !online || (isCoachApiError(q.error) && q.error.offline),
    retry: () => void q.refetch(),
  };
}

/** The coach's C3.9 settings for this client; undefined until read. */
function useClientSettings(clientId: string) {
  const api = useCoachApi();
  const q = useQuery({
    queryKey: coachKeys.settings(clientId),
    queryFn: () => api.settings(clientId),
    networkMode: COACH_NETWORK_MODE,
  });
  return q.data;
}

function useTrainingWeek(clientId: string) {
  const api = useSectionsApi();
  return useQuery({
    queryKey: sectionKeys.trainingWeek(clientId),
    queryFn: () => api.trainingWeek(clientId),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });
}

function useClientDetail(clientId: string) {
  const api = useSectionsApi();
  return useQuery({
    queryKey: sectionKeys.clientDetail(clientId),
    queryFn: () => api.clientDetail(clientId),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });
}

/** The linked tabs' names. The tab itself is what `tabHref` is asked for. */
const TAB_KEY = {
  Body: "webCoach:say.body",
  Habits: "webCoach:say.habits",
  Notes: "webCoach:say.notes",
} as const satisfies Partial<Record<ClientTab, string>>;

/** C3 Overview with the sections this ticket fills. */
export function ClientOverviewContainer({
  client,
  slots,
  tabHref = () => null,
  onAssign = () => {},
}: {
  client: RosterClient;
  /** Slots other tickets fill (PER-142 muscles, …), passed through. */
  slots?: ClientOverviewSlots;
  /**
   * PER-203: a tab's URL, or null while it isn't on the web. Body, Habits
   * and Notes link to their tabs once those are built (PER-218).
   */
  tabHref?: (tab: ClientTab) => string | null;
  /** PER-203: the Programmes card's Assign (the header's flow). */
  onAssign?: () => void;
}) {
  const t = useT();
  const coachApi = useCoachApi();
  const api = useSectionsApi();
  const photosApi = usePhotosApi();
  const online = useOnline();
  const clientFirst = firstName(client.name);
  const tab = (segment: string) => `/coach/clients/${client.id}/${segment}`;
  const settingsHref = tab("settings");
  const clientSettings = useClientSettings(client.id);
  const features = clientSettings?.features;
  const checkInsOff = features?.checkIns === false;
  const habitsOff = features?.habits === false;
  const photosOff = features?.photos === false;
  // PER-219: the Nutrition switch hides the card; Track calories only the
  // figure and chart (the plans still show).
  const nutritionOff = features?.nutrition === false;
  const caloriesOff = clientSettings?.trackCalories === false;

  const linkTo = (tabName: keyof typeof TAB_KEY): SectionLink | undefined => {
    const to = tabHref(tabName);
    return to ? { label: t(TAB_KEY[tabName]), to } : undefined;
  };
  const programmes = useClientProgrammes(client.id);

  const week = useTrainingWeek(client.id);
  const detail = useClientDetail(client.id);
  const trend = useQuery({
    queryKey: sectionKeys.bodyTrend(client.id),
    queryFn: () => api.bodyTrend(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });
  const habits = useQuery({
    queryKey: sectionKeys.habitsWeek(client.id),
    queryFn: () => api.habitsWeek(client.id),
    networkMode: COACH_NETWORK_MODE,
    enabled: !habitsOff,
    retry: sectionRetry,
  });
  const responses = useQuery({
    queryKey: coachKeys.responses(client.id),
    queryFn: () => coachApi.responses(client.id),
    networkMode: COACH_NETWORK_MODE,
    enabled: !checkInsOff,
    retry: sectionRetry,
  });
  const photos = useQuery({
    queryKey: photosKey(client.id),
    queryFn: () => photosApi.clientPhotos(client.id),
    networkMode: COACH_NETWORK_MODE,
    enabled: !photosOff,
    retry: sectionRetry,
  });

  // PER-219: the same reads (and keys) as the This week band and the
  // Nutrition tab, so the page asks once.
  const adherence = useQuery({
    queryKey: coachKeys.clientAdherence(client.id),
    queryFn: () => coachApi.clientAdherence(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  const mealPlans = useQuery({
    queryKey: coachKeys.clientMealPlans(client.id),
    queryFn: () => coachApi.clientMealPlans(client.id),
    networkMode: COACH_NETWORK_MODE,
    enabled: !nutritionOff,
    retry: sectionRetry,
  });

  const habitsRefused =
    isCoachApiError(habits.error) && habits.error.code === "habits_off";
  const photoDenial = denialOf(photos.error);

  // PER-225: what the client shares with this coach (PER-212), from the
  // Client Detail read; the adherence report carries the same map.
  const sharing = detail.data?.sharing ?? adherence.data?.sharing;

  const bodyState: SectionState<{
    goal: NonNullable<typeof detail.data>["goal"];
    trend: NonNullable<typeof trend.data>;
  }> =
    // A refused refetch wins over a kept trend (React Query keeps `data`).
    areaOff(sharing, "body") || isNotShared(trend.error)
      ? { kind: "notShared" }
      : detail.data !== undefined && trend.data !== undefined
        ? { kind: "ready", data: { goal: detail.data.goal, trend: trend.data } }
        : detail.data === undefined
          ? stateOf(detail, online, {
              select: () => ({ goal: null, trend: [] }),
            })
          : stateOf(trend, online, {
              select: (t) => ({ goal: detail.data!.goal, trend: t }),
            });

  return (
    <ClientOverviewView
      client={client}
      slots={{
        ...slots,
        lastSevenDays: (
          <OverviewTrainingSection
            state={stateOf(week, online)}
            clientFirst={clientFirst}
            link={{ label: t("webCoach:say.training"), to: tab("training") }}
            map={slots?.muscles}
          />
        ),
        programmes: (
          <ProgrammesSection
            status={programmes.status}
            programmes={programmes.programmes}
            clientFirst={clientFirst}
            fallbackLine={client.programLabel}
            onAssign={onAssign}
            onRetry={programmes.retry}
          />
        ),
        body: (
          <BodySection
            state={bodyState}
            clientFirst={clientFirst}
            link={linkTo("Body")}
          />
        ),
        nutrition: (
          <NutritionSection
            nutritionOff={nutritionOff}
            calories={
              // PER-225: Food not shared reads "Not shared", ahead of the
              // tracked check (an unshared area is left out of the report).
              areaOff(sharing, "food")
                ? { kind: "notShared" }
                : // No `calories` in the report: the coach doesn't track them.
                  caloriesOff ||
                    (adherence.data !== undefined && !adherence.data.calories)
                  ? { kind: "off" }
                  : stateOf(adherence, online, {
                      select: (r) => r.calories!,
                    })
            }
            plans={stateOf(mealPlans, online)}
            clientFirst={clientFirst}
            link={{
              label: t("webCoach:say.nutrition"),
              to: tab("nutrition"),
            }}
            settingsHref={settingsHref}
          />
        ),
        habits: (
          <HabitsSection
            state={stateOf(habits, online, {
              off: habitsOff || habitsRefused,
            })}
            clientFirst={clientFirst}
            settingsHref={settingsHref}
            link={linkTo("Habits")}
          />
        ),
        notes: (
          <NotesSection
            state={stateOf(detail, online, { select: (d) => d.notes })}
            clientFirst={clientFirst}
            link={linkTo("Notes")}
          />
        ),
        checkIn: (
          <CheckInSection
            clientId={client.id}
            state={stateOf(responses, online, {
              off: checkInsOff,
              select: (page) => page.data,
            })}
            clientFirst={clientFirst}
            link={{
              label: t("webCoach:say.checkIns"),
              to: tab("check-ins"),
            }}
            settingsHref={settingsHref}
          />
        ),
        photos: (
          <PhotosSection
            state={stateOf(photos, online, {
              off: photosOff || photoDenial === "photos_off",
              select: (p) => newestFirst(p.sets),
            })}
            refusal={
              photoDenial && photoDenial !== "photos_off" ? photoDenial : null
            }
            clientFirst={clientFirst}
            link={{ label: t("webCoach:overview.compare"), to: tab("photos") }}
            settingsHref={settingsHref}
          />
        ),
      }}
    />
  );
}

/** C3.1 Training with the sections this ticket fills. */
export function ClientTrainingContainer({
  client,
  slots,
}: {
  client: RosterClient;
  /** Slots other tickets fill (PER-142 muscles, …), passed through. */
  slots?: ClientTrainingSlots;
}) {
  const api = useSectionsApi();
  const online = useOnline();
  const clientFirst = firstName(client.name);
  const week = useTrainingWeek(client.id);
  const detail = useClientDetail(client.id);
  const changes = useQuery({
    queryKey: sectionKeys.coachChanges(client.id),
    queryFn: () => api.coachChanges(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });
  // PER-204: coach changes read "Wk N · …" for a dated programme and the
  // day for a sequence one (see changeWhen). The Programmes slot fetches;
  // this only reads the same cached queries.
  const programmes = useClientProgrammes(client.id, { fetch: false });
  return (
    <ClientTrainingView
      client={client}
      slots={{
        ...slots,
        lastSevenDays: (
          <LastSevenDaysSection
            state={stateOf(week, online)}
            clientFirst={clientFirst}
            linkFor={(s) =>
              finishedWorkoutLink({
                clientId: client.id,
                sessionId: s.id,
                workoutName: s.name,
              })
            }
          />
        ),
        records: (
          <RecordsSection
            state={
              // PER-225: records are emptied when Workouts isn't shared.
              areaOff(detail.data?.sharing, "workouts")
                ? { kind: "notShared" }
                : stateOf(detail, online, { select: (d) => d.prs })
            }
            clientFirst={clientFirst}
          />
        ),
        coachChanges: (
          <CoachChangesSection
            state={stateOf(changes, online)}
            clientFirst={clientFirst}
            programmes={programmes.programmes}
          />
        ),
      }}
    />
  );
}
