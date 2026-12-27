import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import type { ClientSettings, RosterClient, SettingsPatch } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
  useRoster,
} from "../hooks/coachQueries";
import { conflictNotice } from "../lib/draft";
import { clockTime, firstName, initials, lastActive } from "../lib/people";
import {
  applyPatch,
  clampSessions,
  coachingDetails,
  trainingPatch,
  untouchedBy,
} from "../lib/settings";
import {
  settingsServerFields,
  settingsResolver,
  settingsValues,
  type SettingsFormValues,
} from "../lib/settingsForm";
import { applyServerErrors, applyValues, firstMessage } from "@/lib/form";
import { ScheduleFromClient } from "../calendar/ScheduleFromClient";
import { ClientSettingsView } from "../settings/ClientSettings";
import { SharesWithYou } from "../settings/SharesWithYou";
import { CheckinsContainer } from "../checkins/CheckinsContainer";
import { ClientResourcesContainer } from "../resources/ClientResourcesContainer";
import { NutritionTabContainer } from "../nutrition/NutritionTabContainer";
import { PhotosContainer } from "../photos/PhotosContainer";
import { Avatar, BackLink, LoadError, Loading } from "../ui/parts";
import { IconChat, IconPlus } from "../ui/icons";
import { ClientTabs, type ClientTab } from "./ClientTabs";
import { ClientMessagesTab } from "../chat/MessagesPage";
import { ThisWeekBandContainer } from "./Adherence";
import { MusclesContainer } from "../training/MusclesContainer";
import { ClientProgrammesContainer } from "./ClientProgrammesContainer";
import {
  ClientOverviewContainer,
  ClientTrainingContainer,
} from "./sections/ClientSectionsContainers";
import { AiSummaryContainer } from "./aiSummary/AiSummaryContainer";
import { ExpectedThisWeekContainer } from "./expected/ExpectedThisWeek";
import { useAssignFromClient } from "./AssignFromClient";
import { SavedChangeToast } from "./workout/SavedChangeToast";
import { headerMeta, unreviewedCount } from "./header";
import { sectionKeys, sectionRetry, useSectionsApi } from "./sections/api";
import {
  BodyTabContainer,
  HabitsTabContainer,
  NotesTabContainer,
} from "./tabs/ClientTabsContainers";

/** Tabs built on the web so far, by URL segment. */
const WEB_TABS: Record<string, ClientTab> = {
  "check-ins": "Check-ins", // PER-129 (C3.3)
  settings: "Settings", // PER-124 (C3.9)
  resources: "Resources", // PER-143 (C3.7)
  nutrition: "Nutrition", // PER-135 (C3.2)
  photos: "Photos", // PER-138 (C3.4)
  messages: "Messages", // PER-136 (C3.6)
  overview: "Overview", // PER-151 (C3 frame)
  training: "Training", // PER-151 (C3.1 frame)
  // oxlint-disable-next-line copy/no-hard-coded-copy -- the tab's id, not copy
  body: "Body", // PER-218 (C3.5a)
  habits: "Habits", // PER-218 (C3.5c)
  notes: "Notes", // PER-218 (C3.8a)
};
const OPEN_TABS: ClientTab[] = Object.values(WEB_TABS);
const segmentOf = (tab: ClientTab) =>
  Object.keys(WEB_TABS).find((k) => WEB_TABS[k] === tab) ?? "overview";

/**
 * An active client's page (C3, K layout). The bare client URL, or a tab not
 * on the web yet, opens Overview. Tabs not in `WEB_TABS` come with their
 * tickets.
 */
export function ClientPage() {
  const t = useT();
  const { clientId = "", tab } = useParams();
  const roster = useRoster();
  if (!tab || !WEB_TABS[tab]) {
    return <Navigate to={`/coach/clients/${clientId}/overview`} replace />;
  }
  if (roster.isPending) return <Loading />;
  const client = roster.data?.data.find(
    (c) => c.id === clientId && c.status === "active",
  );
  if (!client) {
    return (
      <>
        <BackLink to="/coach/clients" label={t("webCoach:say.clients")} />
        <LoadError
          message={
            roster.data
              ? t("webCoach:clientPage.notYours")
              : t("webCoach:say.clientLoadFailed")
          }
          onRetry={() => roster.refetch()}
        />
      </>
    );
  }
  return <ActiveClientPage key={client.id} client={client} tab={tab} />;
}

/** Open tabs as links (PER-203): a card links only to a tab that's built. */
const tabHref = (clientId: string) => (t: ClientTab) =>
  OPEN_TABS.includes(t) ? `/coach/clients/${clientId}/${segmentOf(t)}` : null;

function ActiveClientPage({
  client,
  tab,
}: {
  client: RosterClient;
  tab: string;
}) {
  const t = useT();
  const selected = WEB_TABS[tab]!;
  const coachApi = useCoachApi();
  const assign = useAssignFromClient(client);
  // PER-203: "Check-ins 1" counts the check-ins not reviewed yet (the same
  // read as the Check-ins tab and the Overview's Latest check-in).
  const responses = useQuery({
    queryKey: coachKeys.responses(client.id),
    queryFn: () => coachApi.responses(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  const checkIns = unreviewedCount(responses.data?.data);
  return (
    <>
      <BackLink to="/coach/clients" label={t("webCoach:say.clients")} />
      <ClientHeader client={client} onAssign={assign.start} />
      <ClientTabs
        selected={selected}
        open={OPEN_TABS}
        locked={false}
        lockedReason=""
        hrefFor={(to) => `/coach/clients/${client.id}/${segmentOf(to)}`}
        counts={{ "Check-ins": checkIns }}
      />
      {assign.element}
      {selected === "Training" && (
        <SavedChangeToast clientFirst={firstName(client.name)} />
      )}
      {selected === "Overview" ? (
        <ClientOverviewContainer
          key={client.id}
          client={client}
          tabHref={tabHref(client.id)}
          onAssign={assign.start}
          slots={{
            // PER-142: Worked map, muscles hit, "+N more", PRs.
            muscles: (
              <MusclesContainer
                clientId={client.id}
                clientName={client.name}
                place="overview"
              />
            ),
            // PER-127: the This week band (C10f).
            thisWeek: <ThisWeekBandContainer client={client} />,
            // PER-128: the AI weekly summary, made and cached on read.
            aiSummary: (
              <AiSummaryContainer
                clientId={client.id}
                clientName={client.name}
                place="overview"
              />
            ),
            // PER-221: Expected this week (C10f).
            expectedThisWeek: (
              <ExpectedThisWeekContainer
                clientId={client.id}
                clientName={client.name}
              />
            ),
          }}
        />
      ) : selected === "Training" ? (
        <ClientTrainingContainer
          key={client.id}
          client={client}
          slots={{
            // PER-142: Worked / Strength · 4 weeks, muscles hit, PRs.
            muscles: (
              <MusclesContainer
                clientId={client.id}
                clientName={client.name}
                place="training"
              />
            ),
            // PER-140: programmes in order with Next, single workouts.
            programmes: (
              <ClientProgrammesContainer
                client={client}
                onAssign={assign.start}
              />
            ),
          }}
        />
      ) : selected === "Check-ins" ? (
        <CheckinsContainer key={client.id} client={client} />
      ) : selected === "Resources" ? (
        <ClientResourcesContainer key={client.id} client={client} />
      ) : selected === "Nutrition" ? (
        <NutritionTabContainer key={client.id} client={client} />
      ) : selected === "Photos" ? (
        <PhotosContainer key={client.id} client={client} />
      ) : selected === "Messages" ? (
        <ClientMessagesTab key={client.id} client={client} />
      ) : selected === "Body" ? (
        <BodyTabContainer key={client.id} client={client} />
      ) : selected === "Habits" ? (
        <HabitsTabContainer key={client.id} client={client} />
      ) : selected === "Notes" ? (
        <NotesTabContainer key={client.id} client={client} />
      ) : (
        <ClientSettingsPage client={client} />
      )}
    </>
  );
}

function ClientHeader({
  client,
  onAssign,
}: {
  client: RosterClient;
  onAssign: () => void;
}) {
  const t = useT();
  const api = useSectionsApi();
  // PER-203: age, height and "client since" come from the Client Detail
  // read the Overview shares (same key), so the header waits for nothing.
  const detail = useQuery({
    queryKey: sectionKeys.clientDetail(client.id),
    queryFn: () => api.clientDetail(client.id),
    networkMode: COACH_NETWORK_MODE,
    // The Overview's policy for this shared key: a 5xx is tried twice more.
    retry: sectionRetry,
  });
  const sub = headerMeta(
    client.programLabel,
    detail.data?.client,
    lastActive(client.lastSeenAt),
  );
  return (
    <header className="client-head">
      <Avatar initials={client.initials || initials(client.name)} size={52} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1 className="h1 client-head-name">{client.name}</h1>
        {sub && <span className="client-head-meta">{sub}</span>}
      </div>
      {/* PER-136 (C3.6a): Message opens the client's Messages tab. */}
      <Link className="btn v sm" to={`/coach/clients/${client.id}/messages`}>
        <IconChat size={16} />
        {t("webCoach:clients.message")}
      </Link>
      {/* PER-144: header calendar button (C4c). */}
      {client.status === "active" && <ScheduleFromClient client={client} />}
      {/* PER-203 (K2a): Assign a programme to this client. */}
      <button type="button" className="btn ghost sm" onClick={onAssign}>
        <IconPlus size={16} />
        {t("webCoach:clientPage.assign")}
      </button>
    </header>
  );
}

function ClientSettingsPage({ client }: { client: RosterClient }) {
  const t = useT();
  const api = useCoachApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const key = coachKeys.settings(client.id);
  const settingsQ = useQuery({
    queryKey: key,
    queryFn: () => api.settings(client.id),
    networkMode: COACH_NETWORK_MODE,
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const clientFirst = firstName(client.name);
  // PER-208 (C3.9a "Coaching"): Client since from the Client Detail read the
  // header already makes (same key), Type and Seat from the roster.
  const sectionsApi = useSectionsApi();
  const detail = useQuery({
    queryKey: sectionKeys.clientDetail(client.id),
    queryFn: () => sectionsApi.clientDetail(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });
  const roster = useRoster();
  const details = coachingDetails({
    since: detail.data?.client?.clientSince,
    delivery: client.delivery,
    place: client.deliveryPlace,
    seatLimit: roster.data?.seatLimit,
  });
  // The settings as a react-hook-form (PER-147): each change is checked
  // against the schema before it saves. The query's data (with its
  // optimistic update and rollback) stays what the screen shows.
  const form = useForm<SettingsFormValues>({
    resolver: settingsResolver,
    values: settingsQ.data ? settingsValues(settingsQ.data) : undefined,
    resetOptions: { keepErrors: true },
  });

  async function change(patch: SettingsPatch) {
    const before = settingsQ.data;
    if (!before) return;
    applyValues(form, settingsValues(applyPatch(before, patch)));
    if (!(await form.trigger())) return;
    await save(patch);
  }

  async function save(patch: SettingsPatch) {
    const before = settingsQ.data;
    if (!before) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    queryClient.setQueryData(key, applyPatch(before, patch));
    try {
      let saved: ClientSettings;
      try {
        saved = await api.patchSettings(client.id, patch, before.revision);
      } catch (e) {
        // The revision covers every setting: a change to a different one
        // (e.g. a feature switch on the phone) also gives a 409. If what this
        // patch touches is unchanged on the server, send it once more.
        const latest =
          isCoachApiError(e) && e.code === "revision_conflict"
            ? (e.body?.current as ClientSettings | undefined)
            : undefined;
        if (!latest || !untouchedBy(patch, before, latest)) throw e;
        saved = await api.patchSettings(client.id, patch, latest.revision);
      }
      queryClient.setQueryData(key, saved);
    } catch (e) {
      if (isCoachApiError(e) && e.code === "revision_conflict") {
        const latest = e.body?.current as ClientSettings | undefined;
        queryClient.setQueryData(key, latest ?? before);
        setNotice(conflictNotice());
      } else {
        queryClient.setQueryData(key, before);
        if (applyServerErrors(e, form.setError, settingsServerFields())) return;
        setError(
          isCoachApiError(e) && e.offline
            ? t("webCoach:clientPage.settingsOffline")
            : isCoachApiError(e)
              ? e.message
              : t("webCoach:clientPage.changeFailed"),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {settingsQ.isPending ? (
        <Loading />
      ) : !settingsQ.data ? (
        <LoadError
          message={
            online
              ? t("webCoach:clientPage.settingsLoadFailed")
              : t("webCoach:clientPage.settingsLoadOffline")
          }
          onRetry={() => settingsQ.refetch()}
        />
      ) : (
        <ClientSettingsView
          clientFirst={clientFirst}
          settings={settingsQ.data}
          busy={busy}
          offlineAsOf={online ? null : clockTime(settingsQ.dataUpdatedAt)}
          notice={notice}
          error={error ?? firstMessage(form.formState.errors) ?? null}
          confirmEnd={confirmEnd}
          ending={ending}
          details={details}
          sharesSlot={
            // PER-225 (C3.9a): from the Client Detail read above.
            detail.data?.sharing ? (
              <SharesWithYou
                clientFirst={clientFirst}
                sharing={detail.data.sharing}
              />
            ) : undefined
          }
          onTrackTraining={(on) =>
            void change(trainingPatch(settingsQ.data!, on))
          }
          onTrackCalories={(on) => void change({ trackCalories: on })}
          onSessions={(n) => void change({ sessionsPerWeek: clampSessions(n) })}
          onFeature={(k, on) => void change({ features: { [k]: on } })}
          onAlert={(mode) => void change({ alertMode: mode })}
          onAskEnd={() => setConfirmEnd(true)}
          onKeep={() => setConfirmEnd(false)}
          onConfirmEnd={async () => {
            setEnding(true);
            setError(null);
            try {
              await api.endCoaching(client.id);
              await queryClient.invalidateQueries({
                queryKey: coachKeys.roster,
              });
              void navigate("/coach/clients");
            } catch (e) {
              setConfirmEnd(false);
              setError(
                isCoachApiError(e) && e.offline
                  ? t("webCoach:clientPage.endOffline")
                  : isCoachApiError(e)
                    ? e.message
                    : t("webCoach:clientPage.endFailed"),
              );
            } finally {
              setEnding(false);
            }
          }}
        />
      )}
    </>
  );
}
