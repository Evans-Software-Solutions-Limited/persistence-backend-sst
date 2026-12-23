import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { useT } from "@/lib/useT";
import {
  useClientProfile,
  useCoachProfile,
  useLibrary,
  useResourceLibrary,
} from "../hooks/coachQueries";
import { firstName } from "../lib/people";
import {
  buildLibrary,
  daysLeft,
  inviteMailto,
  inviteState,
  readyLines,
} from "../lib/setup";
import { LoadError, Loading } from "../ui/parts";
import { usePreview } from "../setup/usePreview";
import { InviteStepView } from "./InviteStep";
import { useInviteActions } from "./useInviteActions";
import { useProgrammes } from "../library/queries";

/** Add client · 3 Invite. Issues the code on arrival when there isn't one. */
export function InviteContainer() {
  const t = useT();
  const { profileId = "" } = useParams();
  const navigate = useNavigate();
  const detailQ = useClientProfile(profileId);
  const library = useLibrary();
  const coach = useCoachProfile();
  const actions = useInviteActions();
  const tried = useRef(false);
  const [copied, setCopied] = useState(false);
  const programmes = useProgrammes();
  // PER-209: so the ready list leaves out archived or deleted resources.
  const resources = useResourceLibrary();
  const lib = useMemo(
    () =>
      buildLibrary(
        library.forms,
        library.schedules,
        library.plans,
        programmes.data,
        resources.data,
      ),
    [
      library.forms,
      library.schedules,
      library.plans,
      programmes.data,
      resources.data,
    ],
  );
  const preview = usePreview(detailQ.data, lib);
  const detail = detailQ.data;
  const state = inviteState(detail?.invite);
  const live = state === "active" ? detail!.invite : null;

  useEffect(() => {
    if (!detail || detail.status !== "invited" || tried.current) return;
    // Issuing always expires the live code, so decide from a fresh read,
    // never from data cached on another page (a code issued on another
    // device would otherwise be voided).
    // A failed refetch also counts as "fetched after mount": still cached.
    if (!detailQ.isFetchedAfterMount || detailQ.isFetching || detailQ.isError) {
      return;
    }
    if (state !== "none" || !actions.online) return;
    tried.current = true;
    void actions.issue(detail.id);
  }, [
    detail,
    state,
    actions,
    detailQ.isFetchedAfterMount,
    detailQ.isFetching,
    detailQ.isError,
  ]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  if (detailQ.isPending) return <Loading />;
  if (!detail) {
    return (
      <LoadError
        message={t("webCoach:say.clientLoadFailed")}
        onRetry={() => detailQ.refetch()}
      />
    );
  }
  if (detail.status === "active" && detail.clientId) {
    return <Navigate to={`/coach/clients/${detail.clientId}`} replace />;
  }

  const clientFirst = firstName(detail.displayName);
  const base = `/coach/clients/invited/${detail.id}`;
  const coachName = coach.data?.fullName ?? t("webCoach:invite.yourCoach");
  const days = live ? daysLeft(live.expiresAt) : null;

  return (
    <>
      <InviteStepView
        clientFirst={clientFirst}
        backTo={{ to: "/coach/clients", label: t("webCoach:say.clients") }}
        code={live?.code ?? null}
        state={state}
        daysLeft={days}
        email={detail.contactEmail}
        mailtoHref={
          live && detail.contactEmail
            ? inviteMailto({
                email: detail.contactEmail,
                clientFirst,
                coachName,
                code: live.code,
                link: live.link,
                days: days ?? 7,
              })
            : null
        }
        ready={readyLines(detail, lib)}
        copied={copied}
        busy={actions.busyId === detail.id}
        offline={!actions.online}
        error={
          actions.error ??
          (detail.status === "cancelled"
            ? t("webCoach:invite.cancelledNotice")
            : null)
        }
        onCopyLink={async () => {
          if (!live) return;
          try {
            await navigator.clipboard.writeText(live.link);
            setCopied(true);
          } catch {
            // Clipboard refused (permissions); the code is on screen to copy.
          }
        }}
        onIssue={() => void actions.issue(detail.id)}
        onPreview={preview.open}
        onBack={() => navigate(`${base}/setup`)}
        onDone={() => navigate("/coach/clients")}
      />
      {preview.panel}
      {actions.dialog}
    </>
  );
}
