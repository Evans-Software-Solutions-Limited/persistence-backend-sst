import { useCallback, useMemo } from "react";
import { useRouter } from "expo-router";
import { initialsOf } from "@/shared/utils";
import {
  useClientWorkoutEdit,
  type ClientWorkoutAsk,
  type ClientWorkoutOrigin,
} from "@/state/client-workout-edit";

/**
 * PER-262: opens a client's workout (C14b) or finished workout (C14g). See
 * `state/client-workout-edit` for how the opener hears what changed.
 */

/** Where a coach runs a client's workout and logs their sets (C3.1d). */
export const clientSessionHref = (p: {
  workoutId: string;
  clientId: string;
  clientName: string | null | undefined;
  clientInitials?: string;
}) =>
  ({
    pathname: "/(app)/session",
    params: {
      workoutId: p.workoutId,
      clientId: p.clientId,
      clientName: p.clientName ?? "",
      clientInitials:
        p.clientInitials ?? (p.clientName ? initialsOf(p.clientName) : "?"),
    },
  }) as never;

type Common = {
  clientId: string;
  clientName: string | null;
  /** Where Back and a save return to. Training when left out. */
  origin?: ClientWorkoutOrigin;
  ask?: ClientWorkoutAsk | null;
  /** Carries on a visit already begun (a finished workout's Change button). */
  key?: string;
};

export type OpenClientWorkoutInput = Common & {
  /**
   * The workout to open. When the client now has their own version of it,
   * that version opens. Left out: the client's next one.
   */
  workoutId?: string;
  /** Its name, when known: said if the workout has left the client's plan. */
  workoutName?: string;
};

export type OpenFinishedWorkoutInput = Common & { sessionId: string };

export function useOpenClientWorkout() {
  const router = useRouter();
  const begin = useClientWorkoutEdit((s) => s.begin);

  const keyFor = useCallback(
    (p: Common) =>
      p.key ??
      begin({
        clientId: p.clientId,
        ask: p.ask ?? null,
        origin: p.origin ?? "training",
      }),
    [begin],
  );

  /** Returns the key to give `takeResult` once the opener is in focus again. */
  const openWorkout = useCallback(
    (p: OpenClientWorkoutInput): string => {
      const key = keyFor(p);
      router.push({
        pathname: "/(app)/clients/[id]/quick-edit",
        params: {
          id: p.clientId,
          editKey: key,
          ...(p.clientName ? { name: p.clientName } : {}),
          ...(p.workoutName ? { workoutName: p.workoutName } : {}),
          ...(p.workoutId ? { workoutId: p.workoutId } : {}),
        },
      } as never);
      return key;
    },
    [router, keyFor],
  );

  const openFinished = useCallback(
    (p: OpenFinishedWorkoutInput): string => {
      const key = keyFor(p);
      router.push({
        pathname: "/(app)/clients/[id]/finished/[sessionId]",
        params: {
          id: p.clientId,
          sessionId: p.sessionId,
          editKey: key,
          ...(p.clientName ? { name: p.clientName } : {}),
        },
      } as never);
      return key;
    },
    [router, keyFor],
  );

  return useMemo(
    () => ({ openWorkout, openFinished }),
    [openWorkout, openFinished],
  );
}
