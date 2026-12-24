import { useEffect, useMemo, useState, type ReactNode } from "react";
import { router } from "expo-router";
import { randomUUID } from "expo-crypto";
import type { WorkoutSession } from "@/domain/models/session";
import {
  activePartners,
  addRow,
  editRow,
  followWorkout,
  halfFilled,
  onePhoneSnapshot,
  previousToRead,
  setPrevious,
  type OnePhoneLive,
} from "@/domain/services/onePhoneSession";
import type { WeightUnit } from "@/shared/utils";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAppForeground } from "@/ui/hooks/useAppForeground";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useOwnPerson } from "@/ui/hooks/useOwnPerson";
import type { TogetherPartnerOutbox } from "@/ui/hooks/useTogetherPartnerOutbox";
import { personNames } from "@/ui/presenters/onePhone/onePhoneCopy";
import { OnePhoneRow } from "@/ui/presenters/onePhone/OnePhoneRow";
import { TOGETHER_PARTNER_TONES } from "@/ui/presenters/TogetherAthleteAvatar";
import { TogetherPartnerPresenter } from "@/ui/presenters/TogetherPartnerPresenter";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

type Target = {
  targetRepsMin?: number;
  targetRepsMax?: number;
  targetSetReps?: readonly (string | number)[] | null;
};
/** "8–10 reps", as the athlete's own card words the plan. */
export function repsText(target: Target | undefined): string {
  if (target?.targetSetReps?.length)
    return t("together:onePhone.reps", {
      reps: target.targetSetReps.join(", "),
    });
  if (target?.targetRepsMin == null) return "";
  return target.targetRepsMax == null ||
    target.targetRepsMax === target.targetRepsMin
    ? t("together:onePhone.reps", { reps: target.targetRepsMin })
    : t("together:onePhone.reps", {
        reps: `${target.targetRepsMin}–${target.targetRepsMax}`,
      });
}

/**
 * Canvas A8: the shipped logging screen with every partner's sets kept on this
 * phone. It stands where the Together lobby stands for a shared session, and
 * hands the same strip and partner view to the screen.
 */
export function OnePhoneLoggingContainer(p: {
  userId: string;
  live: OnePhoneLive;
  session: WorkoutSession;
  targets: Readonly<Record<string, Target | undefined>>;
  weightUnit?: WeightUnit;
  children(row: ReactNode, partnerView?: ReactNode): ReactNode;
}) {
  const t = useT();
  const { api } = useAdapters();
  const onePhone = api.onePhone;
  const online = useOnlineStatus();
  const foreground = useAppForeground();
  const own = useOwnPerson(p.userId);
  const { live, session, userId } = p;
  const [selectedId, setSelectedId] = useState(userId);
  const localId = live.localSessionId;

  // An exercise added, swapped or removed in the athlete's workout.
  useEffect(() => {
    void useOnePhoneSessionStore
      .getState()
      .update(userId, localId, (l) => followWorkout(l, session, randomUUID));
  }, [userId, localId, session]);

  // Previous numbers, for this workout's exercises only, while online.
  const wanted = JSON.stringify(
    activePartners(live)
      .map((partner) => [partner.userId, previousToRead(live, partner)])
      .filter(([, ids]) => ids!.length > 0),
  );
  useEffect(() => {
    if (!onePhone || !online || !foreground) return;
    let current = true;
    for (const [ownerId, exerciseIds] of JSON.parse(wanted) as [
      string,
      string[],
    ][])
      void onePhone
        .previousValues(ownerId, exerciseIds)
        .then((result) => {
          if (!current) return;
          // Anything but a clear no is a fault: ask again another time.
          if (!result.ok && result.error.togetherCode !== "FORBIDDEN") return;
          return useOnePhoneSessionStore
            .getState()
            .update(userId, localId, (l) =>
              setPrevious(
                l,
                ownerId,
                result.ok ? { exerciseIds, values: result.value.values } : null,
              ),
            );
        })
        .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [wanted, onePhone, online, foreground, userId, localId]);

  const partners = activePartners(live);
  const people = [
    {
      userId,
      name: own.name,
      avatarUrl: own.avatarUrl,
      tone: "primary" as const,
      own: true,
    },
    ...partners.map((partner, i) => ({
      userId: partner.userId,
      name: personNames(partner.displayName).full,
      avatarUrl: partner.avatarUrl,
      tone: TOGETHER_PARTNER_TONES[i]!,
      own: false,
    })),
  ];
  // Whoever was showing may have been taken out from the partner list.
  const shown = people.some((x) => x.userId === selectedId)
    ? selectedId
    : userId;
  const partner = partners.find((x) => x.userId === shown);
  const snapshot = useMemo(
    () => onePhoneSnapshot(live, userId),
    [live, userId],
  );
  const update = (change: (l: OnePhoneLive) => OnePhoneLive) =>
    void useOnePhoneSessionStore.getState().update(userId, localId, change);

  const row = (
    <OnePhoneRow
      people={people}
      selectedId={shown}
      onSelect={setSelectedId}
      onPartners={() => router.push("/(app)/together/one-phone" as never)}
    />
  );
  if (!partner) return p.children(row);
  // Every row already has its id and its place on this phone, and each
  // keystroke is kept, so there is nothing to mint, queue or deliver.
  const outbox: TogetherPartnerOutbox = {
    drafts: halfFilled(partner),
    delivery: {},
    failed: false,
    added: {},
    rowId: (planExerciseId, index) => `${planExerciseId}-${index}`,
    minted: () => 0,
    edit: (setId, values) =>
      update((l) => editRow(l, partner.userId, setId, values)),
    commit: () => undefined,
    addRow: (planExerciseId) =>
      update((l) => addRow(l, partner.userId, planExerciseId, randomUUID)),
  };
  const { first } = personNames(partner.displayName);
  return p.children(
    row,
    <TogetherPartnerPresenter
      key={partner.userId}
      snapshot={snapshot}
      ownerId={partner.userId}
      accountId={userId}
      exerciseNames={Object.fromEntries([
        ...live.exercises.map((e) => [e.exerciseId, e.name]),
        // The partner's copy is kept in English; the workout's own names are
        // in the language on screen (PER-246).
        ...session.exercises.map((e) => [e.exerciseId, e.exerciseName]),
      ])}
      tone={people.find((x) => x.userId === partner.userId)!.tone}
      editable
      sharesEmptyRows
      weightUnit={p.weightUnit}
      outbox={outbox}
      onePhone={{
        reps: Object.fromEntries(
          live.exercises.map((e) => [
            e.planExerciseId,
            repsText(p.targets[e.sessionExerciseId]),
          ]),
        ),
        note: partner.sharesPrevious
          ? undefined
          : t("together:onePhone.noPrevious", { name: first }),
      }}
    />,
  );
}
