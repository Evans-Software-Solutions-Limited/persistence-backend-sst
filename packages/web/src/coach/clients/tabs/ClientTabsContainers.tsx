import { useState } from "react";
import {
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useLanguage } from "@/lib/useT";
import { isCoachApiError } from "../../api/coachApi";
import type { RosterClient } from "../../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useCoachProfile,
  useOnline,
} from "../../hooks/coachQueries";
import { firstName } from "../../lib/people";
import { isNotShared } from "../../lib/sharing";
import { sectionKeys, sectionRetry, useSectionsApi } from "../sections/api";
import { bodyView, paceOf, weighIns } from "../sections/lib";
import type { SectionState } from "../sections/parts";
import { tabKeys, useClientTabsApi } from "./api";
import {
  BodyTabView,
  type BodyHero,
  type BodyTable,
  type MeasureDialog,
} from "./BodyTab";
import {
  type HabitFormValues,
  type MeasurementFormValues,
  measurementInput,
  typedTarget,
} from "./forms";
import { HabitsTabView } from "./HabitsTab";
import { measureTable, weeksLogged } from "./lib";
import { NotesTabView } from "./NotesTab";

/**
 * PER-218: read and save for the client's Body (C3.5a), Habits (C3.5c) and
 * Notes (C3.8a) tabs. The presenters are pure.
 */

/** A query as a tab section's state (offline and failed included). */
function stateOf<T, R = T>(
  q: UseQueryResult<T, unknown>,
  online: boolean,
  select?: (data: T) => R,
): SectionState<R> {
  // PER-225: the client hasn't shared this area with the coach (PER-212).
  // Ahead of the cached data, so a revoked area stops showing it.
  if (isNotShared(q.error)) return { kind: "notShared" };
  if (q.data !== undefined)
    return {
      kind: "ready",
      data: select ? select(q.data) : (q.data as unknown as R),
    };
  if (q.isPending && q.fetchStatus !== "idle") return { kind: "loading" };
  return {
    kind: "error",
    offline: !online || (isCoachApiError(q.error) && q.error.offline),
    retry: () => void q.refetch(),
  };
}

export function BodyTabContainer({ client }: { client: RosterClient }) {
  const api = useClientTabsApi();
  const sections = useSectionsApi();
  const queryClient = useQueryClient();
  const online = useOnline();
  const profile = useCoachProfile();
  const [dialog, setDialog] = useState<MeasureDialog>(null);
  // The table's row labels are built here, so they follow the language.
  useLanguage();
  const clientFirst = firstName(client.name);

  const measurements = useQuery({
    queryKey: tabKeys.measurements(client.id),
    queryFn: () => api.measurements(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });
  const trend = useQuery({
    queryKey: tabKeys.bodyTrend(client.id),
    queryFn: () => api.bodyTrend(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });
  // The goal (target and its date): the Client Detail read the Overview
  // and header share.
  const detail = useQuery({
    queryKey: sectionKeys.clientDetail(client.id),
    queryFn: () => sections.clientDetail(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });

  const goal = detail.data?.goal ?? null;
  const hero: SectionState<BodyHero> = stateOf(trend, online, (t) => {
    const b = bodyView(goal, t);
    const points = weighIns(t);
    return {
      weightKg: b.weightKg,
      weekChangeKg: b.weekChangeKg,
      pace: paceOf(b),
      points,
      targetKg: b.targetKg,
      targetDate: b.targetDate,
      weeks: weeksLogged(points),
    };
  });
  const table: SectionState<BodyTable> = stateOf(measurements, online, (m) => ({
    ...measureTable(m),
    history: m,
  }));

  async function save(values: MeasurementFormValues) {
    await api.logMeasurement(client.id, measurementInput(values));
    setDialog(null);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: tabKeys.measurements(client.id),
      }),
      queryClient.invalidateQueries({ queryKey: tabKeys.bodyTrend(client.id) }),
      // The Overview's Body card and the header read these too.
      queryClient.invalidateQueries({
        queryKey: sectionKeys.bodyTrend(client.id),
      }),
      queryClient.invalidateQueries({
        queryKey: sectionKeys.clientDetail(client.id),
      }),
    ]);
  }

  const coachName = profile.data?.fullName ?? null;
  return (
    <BodyTabView
      clientFirst={clientFirst}
      coachFirst={coachName ? firstName(coachName) : null}
      hero={hero}
      table={table}
      dialog={dialog}
      onOpen={setDialog}
      onClose={() => setDialog(null)}
      onSave={save}
    />
  );
}

export function HabitsTabContainer({ client }: { client: RosterClient }) {
  const api = useClientTabsApi();
  const coachApi = useCoachApi();
  const queryClient = useQueryClient();
  const online = useOnline();
  const [adding, setAdding] = useState(false);
  const clientFirst = firstName(client.name);
  const settings = useQuery({
    queryKey: coachKeys.settings(client.id),
    queryFn: () => coachApi.settings(client.id),
    networkMode: COACH_NETWORK_MODE,
  });
  const off = settings.data?.features.habits === false;
  const habits = useQuery({
    queryKey: tabKeys.habitsMonth(client.id),
    queryFn: () => api.habitsMonth(client.id),
    networkMode: COACH_NETWORK_MODE,
    // Wait for the switch: with Habits off, the habits aren't read at all.
    // A failed settings read still lets the server answer (habits_off).
    enabled: !settings.isPending && !off,
    retry: sectionRetry,
  });
  const refused =
    isCoachApiError(habits.error) && habits.error.code === "habits_off";

  async function saveHabit(values: HabitFormValues) {
    await api.setHabit(client.id, values.category, typedTarget(values));
    setAdding(false);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: tabKeys.habitsMonth(client.id),
      }),
      queryClient.invalidateQueries({
        queryKey: sectionKeys.habitsWeek(client.id),
      }),
    ]);
  }

  return (
    <HabitsTabView
      clientFirst={clientFirst}
      state={
        off || refused
          ? { kind: "off" }
          : settings.isPending && settings.fetchStatus !== "idle"
            ? { kind: "loading" }
            : stateOf(habits, online)
      }
      settingsHref={`/coach/clients/${client.id}/settings`}
      adding={adding}
      onAdd={() => setAdding(true)}
      onCancelAdd={() => setAdding(false)}
      onSaveHabit={saveHabit}
    />
  );
}

export function NotesTabContainer({ client }: { client: RosterClient }) {
  const api = useClientTabsApi();
  const queryClient = useQueryClient();
  const online = useOnline();
  const clientFirst = firstName(client.name);
  const timeline = useQuery({
    queryKey: tabKeys.notesTimeline(client.id),
    queryFn: () => api.notesTimeline(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });

  async function save(values: { mode: "private" | "brief"; text: string }) {
    const text = values.text.trim();
    if (values.mode === "brief") await api.sendBrief(client.id, text);
    else await api.addNote(client.id, text);
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: tabKeys.notesTimeline(client.id),
      }),
      // The Overview's Coach notes card reads the Client Detail notes.
      queryClient.invalidateQueries({
        queryKey: sectionKeys.clientDetail(client.id),
      }),
    ]);
  }

  return (
    <NotesTabView
      clientFirst={clientFirst}
      state={stateOf(timeline, online)}
      onSave={save}
    />
  );
}
