import { useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";
import { router } from "expo-router";
import { randomUUID } from "expo-crypto";
import { getApiBaseUrl } from "@/adapters/api";
import { completeSessionCommand } from "@/application/commands/session";
import { processSyncQueue } from "@/application/commands/sync.command";
import type { WorkoutSession } from "@/domain/models/session";
import {
  activePartners,
  hasLoggedSets,
  ratePartner,
  toSentWorkout,
  type OnePhoneLive,
} from "@/domain/services/onePhoneSession";
import { useActiveWorkout } from "@/state/active-workout";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { useActiveSession } from "@/ui/hooks/useActiveSession";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useDiscardWorkout } from "@/ui/hooks/useDiscardWorkout";
import { useOnePhoneLive } from "@/ui/hooks/useOnePhoneSession";
import { useOwnPerson } from "@/ui/hooks/useOwnPerson";
import {
  HandOverPresenter,
  RatingBadge,
} from "@/ui/presenters/onePhone/HandOverPresenter";
import { personNames } from "@/ui/presenters/onePhone/onePhoneCopy";
import type { SummaryTogether } from "@/ui/presenters/SessionSummaryPresenter";
import { TOGETHER_PARTNER_TONES } from "@/ui/presenters/TogetherAthleteAvatar";
import { WorkoutRatingPresenter } from "@/ui/presenters/WorkoutRatingPresenter";
import { WorkoutRatingContainer } from "../WorkoutRatingContainer";
import { useT } from "@/ui/hooks/useT";
import { showPopUp } from "@/ui/components/foundation";

/**
 * The rating route. A workout logged for partners on this phone gets the
 * hand-over; anything else is the shipped screen, unchanged. Decided once, so
 * the screen can't switch under someone's thumb as the workout is saved.
 */
export function RateWorkoutContainer() {
  const { session, userId } = useActiveSession();
  const { live, ready } = useOnePhoneLive(userId ?? null, session?.id);
  const [flow, setFlow] = useState<
    | { kind: "shipped" }
    | {
        kind: "one-phone";
        userId: string;
        session: WorkoutSession;
        live: OnePhoneLive;
      }
    | null
  >(null);
  useEffect(() => {
    if (flow || !userId || !ready) return;
    setFlow(
      session && live && activePartners(live).some(hasLoggedSets)
        ? { kind: "one-phone", userId, session, live }
        : { kind: "shipped" },
    );
  }, [flow, userId, ready, session, live]);
  // Storage that can't be read must never keep someone from saving a workout.
  useEffect(() => {
    if (!userId) return;
    let current = true;
    const store = useOnePhoneSessionStore;
    void store
      .getState()
      .load(userId)
      .then(() => {
        const { userId: owner, ready: read } = store.getState();
        if (current && !(owner === userId && read))
          setFlow((now) => now ?? { kind: "shipped" });
      });
    return () => {
      current = false;
    };
  }, [userId]);
  // Another account signed in: nothing of the last one stays on screen.
  if (flow?.kind === "one-phone")
    return userId && userId !== flow.userId ? null : (
      <OnePhoneRating
        userId={flow.userId}
        session={flow.session}
        live={flow.live}
      />
    );
  return flow ? <WorkoutRatingContainer /> : null;
}

type Step = { at: "own" } | { at: "hand-over" | "rate"; index: number };

function OnePhoneRating({
  userId,
  session,
  live: started,
}: {
  userId: string;
  session: WorkoutSession;
  live: OnePhoneLive;
}) {
  const t = useT();
  const { storage, auth } = useAdapters();
  const own = useOwnPerson(userId);
  const [step, setStep] = useState<Step>({ at: "own" });
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const discard = useDiscardWorkout(userId, session.id);
  // Colours follow the strip; partners with nothing logged have no rating.
  const [partners] = useState(() =>
    activePartners(started)
      .map((partner, seat) => ({
        ...partner,
        ...personNames(partner.displayName),
        tone: TOGETHER_PARTNER_TONES[seat]!,
      }))
      .filter(hasLoggedSets),
  );
  const [ownRating, setOwnRating] = useState(started.own);
  const [ratings, setRatings] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(partners.map((x) => [x.userId, x.rating])),
  );

  const back = () => {
    if (submitting.current) return;
    if (step.at === "own") router.back();
    else if (step.at === "rate")
      setStep({ at: "hand-over", index: step.index });
    else if (step.index === 0) setStep({ at: "own" });
    else setStep({ at: "rate", index: step.index - 1 });
  };
  const latestBack = useRef(back);
  latestBack.current = back;
  useEffect(() => {
    // Android's Back steps back a person, never out of the hand-over.
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      latestBack.current();
      return true;
    });
    return () => listener.remove();
  }, []);

  const finish = async (mine: { rating: number; notes: string }) => {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    const store = useOnePhoneSessionStore.getState();
    // Marked first: killed from here on, the next launch still sends the
    // partners' halves once the athlete's own workout is saved.
    await store.update(userId, session.id, (l) => ({
      ...l,
      finishingAt: new Date().toISOString(),
    }));
    const result = completeSessionCommand(
      { storage, userId },
      {
        rating: mine.rating,
        notes: mine.notes.trim() || null,
        onBehalfClientId: null,
      },
    );
    if (!result.ok) {
      await store.update(userId, session.id, (l) => ({
        ...l,
        finishingAt: undefined,
      }));
      submitting.current = false;
      setSaving(false);
      showPopUp(t("together:onePhone.keptTitle"), result.error.message);
      return;
    }
    const saved = result.value.session;
    const live = useOnePhoneSessionStore.getState().live;
    await store.finish(
      userId,
      session.id,
      live
        ? toSentWorkout(
            live,
            {
              startedAt: saved.startedAt,
              completedAt: saved.completedAt ?? new Date().toISOString(),
            },
            randomUUID,
          )
        : null,
    );
    void useActiveWorkout.getState().end();
    void processSyncQueue(storage, auth, getApiBaseUrl()).catch(() => {});
    const together: SummaryTogether = {
      self: own.name,
      names: partners.map((x) => x.full),
      connection: "One phone",
    };
    router.replace({
      pathname: "/(app)/session/summary",
      params: {
        rating: String(mine.rating),
        together: JSON.stringify(together),
      },
    } as never);
  };

  /** Keeps this partner's answer, then the next person or the end. */
  const answered = async (index: number, rating: number | null) => {
    if (submitting.current) return;
    const partner = partners[index]!;
    setRatings((all) => ({ ...all, [partner.userId]: rating }));
    await useOnePhoneSessionStore
      .getState()
      .update(userId, session.id, (l) =>
        ratePartner(l, partner.userId, rating),
      );
    if (index + 1 < partners.length)
      setStep({ at: "hand-over", index: index + 1 });
    else await finish(ownRating ?? { rating: 1, notes: "" });
  };

  if (step.at === "own") {
    return (
      <WorkoutRatingPresenter
        key="own"
        group={[
          {
            id: userId,
            name: own.name || t("together:you"),
            avatarName: own.name,
            own: true,
            tone: "primary",
            avatarUrl: own.avatarUrl,
          },
          ...partners.map((x) => ({
            id: x.userId,
            name: x.full,
            own: false,
            tone: x.tone,
            avatarUrl: x.avatarUrl,
          })),
        ]}
        initialRating={ownRating?.rating}
        initialNotes={ownRating?.notes ?? session.notes ?? ""}
        onBack={back}
        onDiscard={discard}
        onSubmit={(rating, notes) => {
          const mine = { rating, notes };
          setOwnRating(mine);
          void useOnePhoneSessionStore
            .getState()
            .update(userId, session.id, (l) => ({ ...l, own: mine }));
          setStep({ at: "hand-over", index: 0 });
        }}
        onePhone={{
          partnerNote: t("together:onePhone.rate.partnerNote"),
          groupNote: t("together:onePhone.rate.groupNote"),
          submitLabel: t("together:onePhone.rate.nextRating", {
            name: partners[0]!.first,
          }),
        }}
      />
    );
  }
  const partner = partners[step.index]!;
  const next = partners[step.index + 1];
  if (step.at === "hand-over")
    return (
      <HandOverPresenter
        name={partner.full}
        first={partner.first}
        avatarUrl={partner.avatarUrl}
        tone={partner.tone}
        index={step.index + 1}
        total={partners.length}
        busy={saving}
        onReady={() => setStep({ at: "rate", index: step.index })}
        onSkip={() => void answered(step.index, null)}
      />
    );
  return (
    <WorkoutRatingPresenter
      key={partner.userId}
      isLoading={saving}
      initialRating={ratings[partner.userId] ?? undefined}
      onBack={back}
      onSubmit={(rating) => void answered(step.index, rating)}
      onePhone={{
        title: t("together:onePhone.rate.title", { name: partner.first }),
        subtitle: t("together:onePhone.rate.how", { name: partner.first }),
        backLabel: t("together:onePhone.rate.back", { name: partner.first }),
        badge: (
          <RatingBadge
            name={partner.full}
            first={partner.first}
            avatarUrl={partner.avatarUrl}
            tone={partner.tone}
          />
        ),
        submitLabel: next
          ? t("together:onePhone.rate.next", { name: next.first })
          : undefined,
        hideNotes: true,
        onSkip: () => void answered(step.index, null),
      }}
    />
  );
}
