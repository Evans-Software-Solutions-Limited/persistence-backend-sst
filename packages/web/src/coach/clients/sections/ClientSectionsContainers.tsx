import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { isCoachApiError } from "../../api/coachApi";
import type { RosterClient } from "../../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
} from "../../hooks/coachQueries";
import { firstName } from "../../lib/people";
import { photosKey, usePhotosApi } from "../../photos/api";
import { denialOf, newestFirst } from "../../photos/lib";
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
import type { SectionState } from "./parts";
import {
  CoachChangesSection,
  LastSevenDaysSection,
  RecordsSection,
} from "./TrainingSections";

/**
 * PER-159: reads the data behind the Overview and Training sections and
 * hands each PER-151 slot its section. Slots other tickets own (This week,
 * AI summary, muscles, programmes, nutrition) stay empty here.
 */

/** A query (and an optional switch) as a section's state. */
function stateOf<T, R = T>(
  q: UseQueryResult<T, unknown>,
  online: boolean,
  opts: { off?: boolean; select?: (data: T) => R } = {},
): SectionState<R> {
  if (opts.off) return { kind: "off" };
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

/** The coach's C3.9 switches for this client; undefined until read. */
function useFeatures(clientId: string) {
  const api = useCoachApi();
  const q = useQuery({
    queryKey: coachKeys.settings(clientId),
    queryFn: () => api.settings(clientId),
    networkMode: COACH_NETWORK_MODE,
  });
  return q.data?.features;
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
  const coachApi = useCoachApi();
  const api = useSectionsApi();
  const photosApi = usePhotosApi();
  const online = useOnline();
  const clientFirst = firstName(client.name);
  const tab = (segment: string) => `/coach/clients/${client.id}/${segment}`;
  const settingsHref = tab("settings");
  const features = useFeatures(client.id);
  const checkInsOff = features?.checkIns === false;
  const habitsOff = features?.habits === false;
  const photosOff = features?.photos === false;

  const linkTo = (tabName: ClientTab): SectionLink | undefined => {
    const to = tabHref(tabName);
    return to ? { label: tabName, to } : undefined;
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

  const habitsRefused =
    isCoachApiError(habits.error) && habits.error.code === "habits_off";
  const photoDenial = denialOf(photos.error);

  const bodyState: SectionState<{
    goal: NonNullable<typeof detail.data>["goal"];
    trend: NonNullable<typeof trend.data>;
  }> =
    detail.data !== undefined && trend.data !== undefined
      ? { kind: "ready", data: { goal: detail.data.goal, trend: trend.data } }
      : detail.data === undefined
        ? stateOf(detail, online, { select: () => ({ goal: null, trend: [] }) })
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
            link={{ label: "Training", to: tab("training") }}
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
            state={stateOf(responses, online, {
              off: checkInsOff,
              select: (page) => page.data,
            })}
            clientFirst={clientFirst}
            link={{ label: "Check-ins", to: tab("check-ins") }}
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
            link={{ label: "Compare", to: tab("photos") }}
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
  // PER-204: coach changes read "Wk N · …" from the start day of the
  // programme live at the change. The Programmes slot fetches; this only
  // reads the same cached queries.
  const programmes = useClientProgrammes(client.id, { fetch: false });
  const programmeStarts = programmes.programmes.map((p) => p.startDate);
  return (
    <ClientTrainingView
      client={client}
      slots={{
        ...slots,
        lastSevenDays: (
          <LastSevenDaysSection
            state={stateOf(week, online)}
            clientFirst={clientFirst}
          />
        ),
        records: (
          <RecordsSection
            state={stateOf(detail, online, { select: (d) => d.prs })}
            clientFirst={clientFirst}
          />
        ),
        coachChanges: (
          <CoachChangesSection
            state={stateOf(changes, online)}
            clientFirst={clientFirst}
            programmeStarts={programmeStarts}
          />
        ),
      }}
    />
  );
}
