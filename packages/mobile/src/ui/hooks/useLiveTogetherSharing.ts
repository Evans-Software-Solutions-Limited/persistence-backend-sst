import { useEffect, useReducer } from "react";
import { applyNearbyConsent } from "@/application/together/nearbyConsent";
import type { TogetherCloudPort } from "@/domain/ports/togetherCloud.port";
import type { TogetherLobbyPort } from "@/domain/ports/togetherLobby.port";
import type { StoragePort } from "@/domain/ports/storage.port";
import {
  cloudSharingBase,
  cloudSharingWrites,
  nearbySharingBase,
  nearbySharingWrites,
  sharingPeople,
} from "@/ui/presenters/togetherSharing";
import {
  useTogetherSharing,
  type TogetherSharingSource,
} from "./useTogetherSharing";
import { t } from "@persistence/i18n";

const LIVE = ["hosting", "joined", "reconnecting"];

/** "Your session" for the host, else "Brad’s session". */
export function sessionTitle(
  userId: string,
  hostId: string | null | undefined,
  hostName: string | null | undefined,
) {
  if (hostId === userId) return t("together:session.yours");
  return hostName
    ? t("together:session.of", { name: hostName })
    : t("together:session.ofHost");
}

/**
 * Together settings' live card (canvas row 4, phone 4): the session running
 * now, read from the adapters, so it works while the workout is minimised.
 * Writes go to the session, never to the defaults. Null when nothing is live.
 */
export function useLiveTogetherSharing(p: {
  userId: string | null;
  lobby?: TogetherLobbyPort;
  cloud?: TogetherCloudPort;
  storage: Pick<StoragePort, "getActiveSession" | "getPreviousForTogether">;
}) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const shared = p.lobby?.shared;
  useEffect(() => p.lobby?.subscribe(refresh), [p.lobby]);
  useEffect(() => shared?.subscribe(refresh), [shared]);
  useEffect(() => p.cloud?.subscribe(refresh), [p.cloud]);

  let title = "";
  let source: TogetherSharingSource | null = null;
  const userId = p.userId;
  const lobby = p.lobby?.getSnapshot();
  const sharedSnapshot = shared?.getSnapshot();
  const cloud = p.cloud?.getSnapshot().snapshot;
  if (
    userId &&
    shared &&
    sharedSnapshot &&
    lobby?.sessionId &&
    LIVE.includes(lobby.phase) &&
    !sharedSnapshot.closures.some(
      (c) =>
        c.userId === userId ||
        lobby.members.some((m) => m.host && m.userId === c.userId),
    )
  ) {
    const people = sharingPeople(
      lobby.members,
      userId,
      (id, seat) =>
        sharedSnapshot.profiles[id] ??
        t("together:athlete.number", { number: seat + 1 }),
    );
    const host = lobby.members.find((m) => m.host);
    title = sessionTitle(
      userId,
      host?.userId,
      host && sharedSnapshot.profiles[host.userId],
    );
    source = {
      sessionId: lobby.sessionId,
      people,
      base: nearbySharingBase(sharedSnapshot.grants, userId, people),
      write: async (target, before) => {
        const workout = () => p.storage.getActiveSession(userId);
        await Promise.all(
          nearbySharingWrites(
            shared.getSnapshot().grants,
            userId,
            people,
            target,
            before,
          ).map((w) =>
            applyNearbyConsent({
              shared,
              accountId: userId,
              recipient: w.recipientId,
              consent: w.consent,
              // Not tied to this screen: leaving Together settings mid-send
              // must still publish the rows the grant was for. The workout,
              // account and grant checks in applyNearbyConsent stop a stale
              // publish (PER-60).
              stillCurrent: () => p.lobby?.shared === shared,
              getWorkout: workout,
              getPrevious: () => {
                const current = workout();
                if (!current) return [];
                return (
                  p.storage.getPreviousForTogether?.(
                    userId,
                    current.exercises
                      .filter((e) => !e.skipped)
                      .map((e) => e.exerciseId),
                    current.startedAt,
                  ) ?? []
                ).map((row) => ({
                  ...row,
                  recordedAt: Date.parse(row.recordedAt),
                }));
              },
            }),
          ),
        );
      },
    };
  } else if (userId && cloud?.sharingActive) {
    const own = cloud.participants.find((x) => x.userId === userId);
    // Finished their own workout: the server refuses every change from now on,
    // though the session still shares for those training.
    if (own?.status === "active") {
      const people = sharingPeople(
        cloud.participants,
        userId,
        (id, seat) =>
          cloud.participants.find((x) => x.userId === id)?.displayName ??
          t("together:athlete.number", { number: seat + 1 }),
      );
      title = sessionTitle(
        userId,
        cloud.hostId,
        cloud.participants.find((x) => x.userId === cloud.hostId)?.displayName,
      );
      const cloudPort = p.cloud!;
      source = {
        sessionId: cloud.sessionId,
        people,
        base: cloudSharingBase(own, people),
        write: async (target, before) => {
          const w = cloudSharingWrites(own, people, target, before);
          await Promise.all([
            ...(w.numbers ? [cloudPort.numbersConsent(w.numbers)] : []),
            ...(w.previous ? [cloudPort.previousConsent(w.previous)] : []),
            ...(w.logging !== undefined
              ? [cloudPort.delegation(w.logging)]
              : []),
          ]);
        },
      };
    }
  }
  const sharing = useTogetherSharing(source);
  return sharing.state
    ? { title, state: sharing.state, onChange: sharing.change }
    : null;
}
