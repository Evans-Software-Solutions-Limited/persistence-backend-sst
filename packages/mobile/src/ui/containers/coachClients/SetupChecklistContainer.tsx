import { ScreenShell } from "@/ui/components/ScreenShell";
import { useMemo } from "react";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Text } from "@tamagui/core";

import {
  IPHONE_SECTIONS,
  SECTION_TITLE,
  checklistCount,
  checklistSummary,
  firstName,
  itemsOf,
} from "@/domain/services/coachClientProfiles.service";
import { resolveProfileId } from "@/application/commands/coachClientProfiles.command";
import {
  INVITE_REFUSAL_COPY,
  useClientProfile,
  useCoachClientActions,
  useInviteActions,
} from "@/ui/hooks/useCoachClientProfiles";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { SetupChecklistPresenter } from "@/ui/presenters/coachClients/SetupChecklistPresenter";
import { coachClientRoutes, flowOf } from "./routes";
import { useSetupLibrary } from "./useSetupLibrary";
import { useT } from "@/ui/hooks/useT";
import { translator } from "@persistence/i18n";

/** The English wording, for the tests; the screen shows `copyOffline`. */
export const COPY_OFFLINE = translator("en")("coach:setup.copyOffline");

/**
 * C11g — Set up (checklist). In the add flow Back returns to Who, and Skip
 * and Next go to Invite (each replacing this step). From the invited client
 * (edit) Back just goes back.
 */
export function SetupChecklistContainer() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ profileId: string; flow?: string }>();
  const profileId = resolveProfileId(params.profileId ?? "");
  const flow = flowOf(params.flow);
  const profile = useClientProfile(profileId);
  const actions = useCoachClientActions();
  const invite = useInviteActions();
  const { library } = useSetupLibrary();
  const roster = useGetTrainerClients();
  const detail = profile.data;

  const rows = useMemo(() => {
    void t; // The text is in the language on screen.
    return detail
      ? IPHONE_SECTIONS.map((section) => {
          const items = itemsOf(detail, section);
          return {
            section,
            title: SECTION_TITLE[section],
            summary: checklistSummary(
              section,
              items,
              library,
              detail.displayName,
            ),
            added: items.length > 0,
          };
        })
      : [];
  }, [detail, library, t]);

  if (!detail) {
    return (
      <ScreenShell
        template="pushed"
        title={t("coach:setup.title")}
        onBack={() => router.back()}
        backLabel={t("coach:clients.back")}
        testID="setup-missing"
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

  const count = checklistCount(detail);
  const copySources = (roster.data ?? [])
    .filter((c) => c.status === "active")
    .map((c) => ({ id: c.id, name: c.name }));

  return (
    <SetupChecklistPresenter
      clientFirst={firstName(detail.displayName)}
      mode={flow}
      rows={rows}
      done={count.done}
      total={count.total}
      conflict={!!detail.conflictAt}
      copySources={copySources}
      copyBusy={invite.busy}
      copyError={
        invite.refusal === "offline"
          ? t("coach:setup.copyOffline")
          : invite.refusal
            ? INVITE_REFUSAL_COPY[invite.refusal]
            : null
      }
      onOpen={(section) =>
        router.push(coachClientRoutes.section(detail.id, section))
      }
      onPreview={() => router.push(coachClientRoutes.preview(detail.id))}
      onCopyFrom={(clientId) => void invite.copyFrom(detail.id, clientId)}
      onBack={() =>
        flow === "add"
          ? router.replace(coachClientRoutes.who(detail.id, "add"))
          : router.back()
      }
      onSkip={() => router.replace(coachClientRoutes.invite(detail.id))}
      onNext={() => router.replace(coachClientRoutes.invite(detail.id))}
      onDismissConflict={() => actions.dismissProfileConflict(detail.id)}
    />
  );
}
