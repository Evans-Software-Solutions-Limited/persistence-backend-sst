import { t } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import { Avatar, Btn, Card } from "@/ui/components/foundation";
import { initialsOf } from "@/shared/utils";
import { monthShort } from "@/domain/services/coachCalendar.service";
import { useT } from "@/ui/hooks/useT";

/**
 * <TrainerProgressPresenter> — the "Your trainer" block on the athlete You
 * page (10-trainer-features + Coach Mode Phase 8 — invite/QR). Shows:
 *
 *  - an ALWAYS-available "Have a coach's code?" entry point into the redeem
 *    flow (Phase 8, net-new — renders even with no trainer and no pending,
 *    per the parent `<Section>`'s loosened render condition);
 *  - when there are pending TRAINER-initiated requests (an email invite or
 *    an invite code the athlete hasn't redeemed — the athlete is the one who
 *    accepts), a prompt to review them on the Requests screen;
 *  - when the athlete has redeemed a coach's invite code and is awaiting the
 *    COACH's accept (`myPendingCoachRequests`, Phase 8 net-new), a quiet
 *    "awaiting acceptance" line per pending coach — non-interactive, there's
 *    nothing for the athlete to action;
 *  - the active coach relationship (who + since when).
 *
 * Pure presentational; trainer-tone accent to match the coach surfaces.
 */

export type TrainerProgressData = {
  name: string;
  role: string | null;
  since: string | null;
};

/** A client-initiated pending row awaiting the COACH's accept (Phase 8). */
export type MyPendingCoachRequest = {
  relationshipId: string;
  trainerName: string;
};

export type TrainerProgressProps = {
  trainer: TrainerProgressData | null;
  /** Count of pending TRAINER-initiated requests the athlete can review. */
  pendingRequestCount: number;
  /** The athlete's own client-initiated pendings, awaiting coach accept. */
  myPendingCoachRequests?: MyPendingCoachRequest[];
  onOpenRequests: () => void;
  /** Navigate to the invite-code redeem screen (Phase 8). */
  onOpenAcceptInvite: () => void;
};

function roleLabel(role: string | null): string {
  switch (role) {
    case "physiotherapist":
      return t("coach:trainer.physio");
    case "personal_trainer":
      return t("coach:trainer.personal");
    case "admin":
      return t("coach:trainer.coach");
    default:
      return t("coach:trainer.trainer");
  }
}

/** "Working together since Mar 2026", or just the role when no date. */
function sinceCaption(role: string | null, since: string | null): string {
  if (!since) return roleLabel(role);
  const d = new Date(since);
  if (Number.isNaN(d.getTime())) return roleLabel(role);
  return t("coach:trainer.since", {
    role: roleLabel(role),
    month: monthShort(new Date(2000, d.getUTCMonth(), 1)),
    year: d.getUTCFullYear(),
  });
}

export function TrainerProgressPresenter({
  trainer,
  pendingRequestCount,
  myPendingCoachRequests = [],
  onOpenRequests,
  onOpenAcceptInvite,
}: TrainerProgressProps) {
  const t = useT();
  return (
    <View gap={12} testID="you-trainer">
      <Card testID="you-accept-invite-entry">
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          gap={12}
        >
          <View flex={1}>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={15}
              color="$text"
            >
              {t("coach:trainer.haveCode")}
            </Text>
            <Text fontSize={12.5} color="$text3" marginTop={2}>
              {t("coach:trainer.enterHint")}
            </Text>
          </View>
          <Btn
            variant="outline"
            tone="trainer"
            size="sm"
            onPress={onOpenAcceptInvite}
            testID="you-accept-invite-button"
          >
            {t("coach:trainer.enterCode")}
          </Btn>
        </View>
      </Card>

      {myPendingCoachRequests.map((req) => (
        <Card
          key={req.relationshipId}
          surface={0}
          testID={`you-pending-coach-request-${req.relationshipId}`}
        >
          <Text fontFamily="$body" fontSize={13} color="$text2">
            {t("coach:trainer.requestSent", { name: req.trainerName })}
          </Text>
        </Card>
      ))}

      {pendingRequestCount > 0 ? (
        <Card accent="trainer" testID="you-trainer-pending">
          <View
            flexDirection="row"
            alignItems="center"
            justifyContent="space-between"
            gap={12}
          >
            <View flex={1}>
              <Text
                fontFamily="$display"
                fontWeight="700"
                fontSize={15}
                color="$text"
              >
                {t("coach:trainer.pending", { count: pendingRequestCount })}
              </Text>
              <Text fontSize={12.5} color="$text3" marginTop={2}>
                {t("coach:trainer.wantsToConnect")}
              </Text>
            </View>
            <Btn
              variant="filled"
              tone="trainer"
              size="sm"
              onPress={onOpenRequests}
              testID="you-trainer-review"
            >
              {t("coach:trainer.review")}
            </Btn>
          </View>
        </Card>
      ) : null}

      {trainer ? (
        <Card testID="you-trainer-active">
          <View flexDirection="row" alignItems="center" gap={12}>
            <Avatar
              size={44}
              tone="trainer"
              initials={initialsOf(trainer.name) || "?"}
            />
            <View flex={1}>
              <Text
                fontFamily="$display"
                fontWeight="700"
                fontSize={16}
                color="$text"
              >
                {trainer.name}
              </Text>
              <Text fontSize={12.5} color="$text3" marginTop={2}>
                {sinceCaption(trainer.role, trainer.since)}
              </Text>
            </View>
          </View>
        </Card>
      ) : null}
    </View>
  );
}
