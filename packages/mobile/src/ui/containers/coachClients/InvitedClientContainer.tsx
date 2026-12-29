import { t } from "@persistence/i18n";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { useEffect, useMemo, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Text } from "@tamagui/core";

import {
  checklistCount,
  daysLeft,
  expiresLine,
  firstName,
  inviteState,
  profileInitials,
  readyRows,
} from "@/domain/services/coachClientProfiles.service";
import { resolveProfileId } from "@/application/commands/coachClientProfiles.command";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  INVITE_REFUSAL_COPY,
  useClientProfile,
  useCoachClientActions,
  useInviteActions,
} from "@/ui/hooks/useCoachClientProfiles";
import { InvitedClientPresenter } from "@/ui/presenters/coachClients/InvitedClientPresenter";
import { DeclarationSheetContainer } from "./DeclarationSheetContainer";
import { coachClientRoutes } from "./routes";
import { useSetupLibrary } from "./useSetupLibrary";
import { useT } from "@/ui/hooks/useT";
import { showPopUp } from "@/ui/components/foundation";

/** The line under Resend / Copy link: the code's state. */
export function inviteLine(
  invite: Parameters<typeof inviteState>[0],
  status: string,
  now: number = Date.now(),
): string {
  if (status === "cancelled") return t("coach:invite.cancelledLine");
  const state = inviteState(invite, now);
  if (state === "active" && invite) {
    return t("coach:invite.codeLine", {
      code: (invite as { code?: string }).code ?? "",
      expires: expiresLine(daysLeft(invite.expiresAt, now)),
    });
  }
  if (state === "expired") return t("coach:invite.expiredLine");
  return t("coach:invite.noCode");
}

/**
 * C11i — the invited client. Only Overview is open until they accept (Brad,
 * 18 Nov). Rows open the same section pages as set-up; Resend, Copy link and
 * Cancel invite need a connection. When the client accepts, this becomes
 * their client page.
 */
export function InvitedClientContainer() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ profileId: string }>();
  const rawId = params.profileId ?? "";
  const profile = useClientProfile(resolveProfileId(rawId));
  const online = useOnlineStatus();
  const actions = useCoachClientActions();
  const invite = useInviteActions();
  const { library } = useSetupLibrary();
  const [copied, setCopied] = useState(false);
  const detail = profile.data;

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  const rows = useMemo(() => {
    void t; // The text is in the language on screen.
    return detail ? readyRows(detail, library) : [];
  }, [detail, library, t]);

  if (!detail) {
    return (
      <ScreenShell
        template="pushed"
        title={t("coach:calendar.client")}
        onBack={() => router.back()}
        backLabel={t("coach:clients.back")}
        testID="invited-missing"
      >
        <Text
          paddingHorizontal={20}
          paddingTop={12}
          fontFamily="$body"
          fontSize={14}
          color="$text3"
        >
          {profile.isRefreshing
            ? t("loadingEllipsis")
            : t("coach:refusal.notFound")}
        </Text>
      </ScreenShell>
    );
  }
  if (detail.status === "active" && detail.clientId) {
    return <Redirect href={`/(app)/clients/${detail.clientId}`} />;
  }

  const id = detail.id;
  const cancelled = detail.status === "cancelled";
  const live = inviteState(detail.invite) === "active" ? detail.invite : null;
  const count = checklistCount(detail);

  const confirmCancel = () =>
    showPopUp(
      t("coach:invite.cancelTitle", { name: firstName(detail.displayName) }),
      t("coach:invite.cancelBody"),
      [
        { text: t("coach:invite.keep"), style: "cancel" },
        {
          text: t("coach:invite.cancel"),
          style: "destructive",
          onPress: () => void invite.cancel(id),
        },
      ],
    );

  return (
    <InvitedClientPresenter
      name={detail.displayName}
      initials={profileInitials(detail.displayName)}
      goal={detail.goal}
      clientFirst={firstName(detail.displayName)}
      rows={rows}
      canAddMore={count.done < count.total}
      inviteLine={inviteLine(detail.invite, detail.status)}
      cancelled={cancelled}
      offline={!online}
      busy={invite.busy}
      error={invite.refusal ? INVITE_REFUSAL_COPY[invite.refusal] : null}
      linkCopied={copied}
      conflict={!!detail.conflictAt}
      isRefreshing={profile.isRefreshing}
      onRefresh={() => void profile.refresh()}
      onBack={() => router.back()}
      onOpen={(section) => router.push(coachClientRoutes.section(id, section))}
      onAddMore={() => router.push(coachClientRoutes.setup(id, "edit"))}
      onEditDetails={() => router.push(coachClientRoutes.who(id, "edit"))}
      onResend={() => void invite.issue(id)}
      onCopyLink={() => {
        if (!live) return;
        void Clipboard.setStringAsync(live.link).then(() => setCopied(true));
      }}
      onCancelInvite={confirmCancel}
      onDismissConflict={() => actions.dismissProfileConflict(id)}
      declaration={
        <DeclarationSheetContainer
          visible={invite.declarationOpen}
          busy={invite.busy}
          onConfirm={invite.confirmDeclaration}
          onClose={invite.closeDeclaration}
        />
      }
    />
  );
}
