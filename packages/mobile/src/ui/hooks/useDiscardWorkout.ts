import { t } from "@persistence/i18n";
import {
  type DiscardConfirmation,
  useDiscardConfirmation,
} from "@/state/discard-workout";
import { useRef, useEffect } from "react";
import { router } from "expo-router";
import { discardTogetherSession } from "@/application/commands/session/discard-together-session.command";
import { cancelSessionCommand } from "@/application/commands/session";
import { useAdapters } from "./useAdapters";
import { useActiveWorkout } from "@/state/active-workout";
import {
  captureTogetherFinishFailure,
  captureTogetherFinishStop,
} from "@/lib/sentry";
import { showPopUp } from "@/ui/components/foundation/popUpQueue";

/** Every exit binds its confirmation to this account and workout, never a newer draft. */
export function useDiscardWorkout(
  userId: string | null | undefined,
  localSessionId?: string,
) {
  const { storage, togetherLobby, togetherCloud } = useAdapters();
  const owner = useRef({ userId, localSessionId });
  owner.current = { userId, localSessionId };
  const confirmation = useRef<DiscardConfirmation | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (confirmation.current)
        useDiscardConfirmation.getState().close(confirmation.current);
    };
  }, [userId, localSessionId]);
  return () => {
    if (
      !mounted.current ||
      owner.current.userId !== userId ||
      owner.current.localSessionId !== localSessionId
    )
      return;
    const expected = owner.current;
    if (!expected.userId || !expected.localSessionId) return;
    confirmation.current = {
      ownerKey: `${expected.userId}:${expected.localSessionId}`,
      onConfirm: () => {
        if (
          !mounted.current ||
          owner.current.userId !== expected.userId ||
          owner.current.localSessionId !== expected.localSessionId
        )
          return;
        const own = storage.getActiveSession(expected.userId!);
        if (!own || own.id !== expected.localSessionId) {
          // The athlete confirmed, and nothing happens: say so somewhere.
          captureTogetherFinishStop("discard-not-current", {
            mode: "discard",
            hadWorkout: !!own,
          });
          return;
        }
        try {
          if (own.together) {
            discardTogetherSession({
              storage,
              userId: own.userId,
              localSessionId: own.id,
              workout: togetherLobby?.workout,
              cloud: togetherCloud,
            });
            if (own.together.transport !== "cloud") {
              const live = togetherLobby?.getSnapshot();
              if (live?.members.some((m) => m.userId === own.userId)) {
                const channel = togetherLobby?.shared;
                void channel
                  ?.close(live.role === "host" ? "save_own" : "leave")
                  .catch((error: unknown) =>
                    captureTogetherFinishFailure(error, "discard-close"),
                  )
                  .then(() => {
                    if (
                      live.sessionId &&
                      togetherLobby?.getSnapshot().sessionId === live.sessionId
                    )
                      return togetherLobby.cancel();
                  })
                  .catch((error: unknown) =>
                    captureTogetherFinishFailure(error, "discard-cancel"),
                  );
              }
            }
          } else {
            const result = cancelSessionCommand(
              { storage, userId: own.userId },
              {},
            );
            if (!result.ok) throw new Error("discard-unavailable");
          }
          if (useActiveWorkout.getState().active?.sessionId === own.id)
            void useActiveWorkout.getState().end();
          router.dismissAll();
        } catch (error) {
          captureTogetherFinishFailure(error, "discard");
          showPopUp(
            t("train:session.discard.keptTitle"),
            t("train:session.discard.failed"),
          );
        }
      },
    };
    useDiscardConfirmation.getState().open(confirmation.current);
  };
}
