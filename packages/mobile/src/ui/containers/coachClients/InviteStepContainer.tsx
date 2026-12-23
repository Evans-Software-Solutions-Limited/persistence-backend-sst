import { useEffect, useRef, useState } from "react";
import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";

import {
  daysLeft,
  expiresLine,
  firstName,
  inviteShareMessage,
  inviteState,
} from "@/domain/services/coachClientProfiles.service";
import { resolveProfileId } from "@/application/commands/coachClientProfiles.command";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { COACH_TAB_HREFS } from "@/ui/navigation/coachTabs";
import {
  INVITE_REFUSAL_COPY,
  useClientProfile,
  useInviteActions,
} from "@/ui/hooks/useCoachClientProfiles";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import {
  InviteStepPresenter,
  type InviteView,
} from "@/ui/presenters/coachClients/InviteStepPresenter";
import { DeclarationSheetContainer } from "./DeclarationSheetContainer";
import { coachClientRoutes } from "./routes";
import { useT } from "@/ui/hooks/useT";

/**
 * C11h — Add client · 3 Invite. Issues the client's personal code on
 * arrival when there isn't one, deciding from a fresh read (issuing always
 * expires the live code, so a code made on another device must not be
 * voided). Online only; offline shows the C9c state and waits. Back and
 * a finished share both move on to the invited client; Done leaves the flow
 * for Clients.
 */
export function InviteStepContainer() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ profileId: string }>();
  const rawId = params.profileId ?? "";
  const profile = useClientProfile(resolveProfileId(rawId));
  const online = useOnlineStatus();
  const actions = useInviteActions();
  const [copied, setCopied] = useState(false);
  const leaveAfterSave = useLeaveAfterSave();
  const [checked, setChecked] = useState(false);
  const tried = useRef(false);
  const detail = profile.data;
  const state = inviteState(detail?.invite);

  // A fresh read first (the create may still be draining too).
  const refresh = profile.refresh;
  useEffect(() => {
    let live = true;
    void refresh({ silent: true }).finally(() => {
      if (live) setChecked(true);
    });
    return () => {
      live = false;
    };
  }, [refresh]);

  const issue = actions.issue;
  useEffect(() => {
    if (!checked || tried.current || !detail || !online) return;
    if (detail.status !== "invited" || state !== "none") return;
    tried.current = true;
    void issue(rawId);
  }, [checked, detail, online, state, issue, rawId]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  if (detail?.status === "active" && detail.clientId) {
    return <Redirect href={`/(app)/clients/${detail.clientId}`} />;
  }

  const clientFirst = detail
    ? firstName(detail.displayName)
    : t("coach:words.yourClient");
  const live = state === "active" && detail?.invite ? detail.invite : null;
  const invite: InviteView = live
    ? {
        kind: "code",
        code: live.code,
        link: live.link,
        expires: expiresLine(daysLeft(live.expiresAt)),
      }
    : detail?.status === "cancelled"
      ? { kind: "cancelled" }
      : state === "expired"
        ? { kind: "expired" }
        : actions.busy || (!checked && online)
          ? { kind: "working" }
          : { kind: "none" };

  return (
    <InviteStepPresenter
      clientFirst={clientFirst}
      email={detail?.contactEmail ?? null}
      invite={invite}
      offline={!online}
      busy={actions.busy}
      error={actions.refusal ? INVITE_REFUSAL_COPY[actions.refusal] : null}
      copied={copied}
      onShare={() => {
        if (!live) return;
        // PER-194: a finished share moves on to the invited client. A cancel stays here; a share error (not a
        // cancel) rejects, with nothing to show for it.
        Share.share({
          message: inviteShareMessage({
            clientFirst,
            code: live.code,
            link: live.link,
          }),
        })
          .then((r) => {
            if (r.action === Share.sharedAction) {
              leaveAfterSave(() =>
                router.replace(
                  coachClientRoutes.invited(resolveProfileId(rawId)),
                ),
              );
            }
          })
          .catch(() => {});
      }}
      onCopy={() => {
        if (!live) return;
        void Clipboard.setStringAsync(live.code).then(() => setCopied(true));
      }}
      onIssue={() => void issue(rawId)}
      // PER-194: the header Back goes on to the invited client (C11i),
      // whatever the invite shows (a copied code, an expired or cancelled
      // invite, offline). The set-up stays editable there.
      onBack={() =>
        router.replace(coachClientRoutes.invited(resolveProfileId(rawId)))
      }
      // Done (Brad, Dec 2026) leaves the flow: back down to Clients, where
      // the new client shows as Invited.
      onDone={() => router.dismissTo(COACH_TAB_HREFS.clients)}
      declaration={
        <DeclarationSheetContainer
          visible={actions.declarationOpen}
          busy={actions.busy}
          onConfirm={actions.confirmDeclaration}
          onClose={actions.closeDeclaration}
        />
      }
    />
  );
}
