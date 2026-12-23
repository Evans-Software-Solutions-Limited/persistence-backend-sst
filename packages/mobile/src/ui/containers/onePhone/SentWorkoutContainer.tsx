import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView } from "react-native";
import { View } from "@tamagui/core";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { randomUUID } from "expo-crypto";
import { useForm } from "react-hook-form";
import type {
  OnePhoneApi,
  OnePhoneError,
  SentWorkout,
} from "@/domain/ports/onePhone.port";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { useOnePhoneWaitingStore } from "@/state/one-phone-waiting";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useNow } from "@/ui/hooks/useNow";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import { useTogetherGate } from "@/ui/hooks/useTogetherGate";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { openTogether } from "@/ui/navigation/openTogether";
import type { WeightUnit } from "@/shared/utils/units";
import {
  effortOf,
  mapWeights,
  reviewedExecution,
  reviewResolver,
  reviewValues,
  type ReviewValues,
} from "@/ui/forms/onePhoneReviewForms";
import { Notice, Small } from "@/ui/presenters/onePhone/onePhoneKit";
import { SentWorkoutReviewPresenter } from "@/ui/presenters/onePhone/SentWorkoutReviewPresenter";
import {
  DeclineSheet,
  EffortSheet,
  OverlapSheet,
} from "@/ui/presenters/onePhone/SentWorkoutSheets";
import {
  NotSavedResult,
  PreviousNumbersOffer,
  RemovedResult,
  SavedResult,
} from "@/ui/presenters/onePhone/SentWorkoutResults";
import { TogetherBtn } from "@/ui/presenters/TogetherBtn";

const TRY_AGAIN = "Check your connection and try again.";
type Waiting = SentWorkout & { workout: NonNullable<SentWorkout["workout"]> };
type Ending = "offer" | "saved" | "not_saved" | "expired" | "gone";
type Read =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "gone" }
  | { kind: "read"; detail: SentWorkout };

const goBack = () => (router.canGoBack() ? router.back() : openTogether());

/** A workout a partner logged for me, from a push, the hub or Home (PER-254). */
export function SentWorkoutContainer() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = typeof params.id === "string" ? params.id : null;
  const userId = useAuth().session?.userId ?? null;
  const { api } = useAdapters();
  if (!id || !userId || !api.onePhone)
    return <RemovedResult onDone={openTogether} />;
  // Keyed, so nothing read or typed for one account or workout meets another.
  return (
    <SentWorkoutLoader
      key={`${userId}:${id}`}
      id={id}
      userId={userId}
      api={api.onePhone}
    />
  );
}

function SentWorkoutLoader(p: {
  id: string;
  userId: string;
  api: OnePhoneApi;
}) {
  const { id, userId, api } = p;
  const [state, setState] = useState<Read>({ kind: "loading" });
  const profile = useProfilePage();
  // Held from the first showing: the sets are typed in it.
  const unit = useRef<WeightUnit | null>(null);
  const mounted = useRef(true);
  const version = useRef(0);
  const load = useCallback(async () => {
    const mine = ++version.current;
    const result = await api.read(id).catch(() => null);
    if (!mounted.current || mine !== version.current) return;
    if (result?.ok) {
      if (result.value.status !== "waiting")
        useOnePhoneWaitingStore.getState().settle(userId, id);
      setState({ kind: "read", detail: result.value });
    } else if (result && result.error.togetherCode === "NOT_FOUND") {
      useOnePhoneWaitingStore.getState().settle(userId, id);
      setState({ kind: "gone" });
    } else
      // What is open stays open, edits and all.
      setState((current) =>
        current.kind === "read" ? current : { kind: "failed" },
      );
  }, [api, id, userId]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Again on each return: from subscribing, access is back.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (state.kind === "gone") return <RemovedResult onDone={openTogether} />;
  if (state.kind !== "read")
    return (
      <ScreenShell
        template="pushed"
        onBack={goBack}
        backLabel="Back to Together"
        testID="sent-workout-loading"
      >
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
          {state.kind === "loading" ? (
            <Small>Loading…</Small>
          ) : (
            <View gap={14}>
              <Notice>{`Could not load this workout. ${TRY_AGAIN}`}</Notice>
              <TogetherBtn
                variant="quiet"
                size="md"
                onPress={() => {
                  setState({ kind: "loading" });
                  void load();
                }}
              >
                Try again
              </TogetherBtn>
            </View>
          )}
        </ScrollView>
      </ScreenShell>
    );
  unit.current ??= profile.payload?.profile.weightUnit ?? "kg";
  return (
    <SentWorkoutReview
      {...p}
      detail={state.detail}
      unit={unit.current}
      reload={load}
    />
  );
}

function SentWorkoutReview(p: {
  id: string;
  userId: string;
  api: OnePhoneApi;
  detail: SentWorkout;
  unit: WeightUnit;
  reload(): Promise<void>;
}) {
  const { id, userId, api, detail, unit, reload } = p;
  const { storage } = useAdapters();
  const gate = useTogetherGate();
  const now = useNow();
  const [ending, setEnding] = useState<Ending | null>(null);
  const [sheet, setSheet] = useState<"effort" | "overlap" | "decline" | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  /** The server said access has ended since this was read. */
  const [refused, setRefused] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A fresh read (coming back from subscribing) is the newer word on access.
  useEffect(() => setRefused(false), [detail]);
  /** One key per set of corrections, so trying again never saves twice. */
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const declineKey = useRef<string | null>(null);

  // The content the form was built from; a later read never resets edits.
  const [content] = useState(detail.workout);
  const defaults = useRef<ReviewValues>(
    content ? reviewValues(content, unit) : { exercises: [], effort: null },
  );
  const form = useForm<ReviewValues>({
    resolver: reviewResolver(unit),
    defaultValues: defaults.current,
    mode: "onTouched",
  });
  // What the form started from is rewritten too, so a weight nobody touched
  // isn't marked as edited.
  useRewriteNumbers((again) => {
    const values = mapWeights(form.getValues(), again);
    defaults.current = mapWeights(defaults.current, again);
    form.reset(defaults.current, {
      keepValues: true,
      keepDirty: true,
      keepTouched: true,
      keepErrors: true,
    });
    values.exercises.forEach((e, i) =>
      e.sets.forEach((s, j) =>
        form.setValue(`exercises.${i}.sets.${j}.weight`, s.weight),
      ),
    );
  });
  const senderName = detail.sender?.displayName;

  const run = async (work: () => Promise<void>, failed: string) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setNotice("");
    try {
      await work();
    } catch {
      if (mounted.current) setNotice(failed);
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const finish = (next: Ending) => {
    useOnePhoneWaitingStore.getState().settle(userId, id);
    if (!mounted.current) return;
    setSheet(null);
    setEnding(next);
  };
  /** What a refusal means here; false when it is worth trying again as is. */
  const refusal = async (error: OnePhoneError): Promise<boolean> => {
    switch (error.togetherCode) {
      case "WORKOUT_EXPIRED":
        finish("expired");
        return true;
      case "NOT_FOUND":
        finish("gone");
        return true;
      case "NOT_WAITING":
        // Settled on another phone: the read says how.
        await reload();
        return true;
      case "PAID_REQUIRED":
        setRefused(true);
        return true;
      case "EMPTY_WORKOUT":
        setNotice("There are no completed sets to save.");
        return true;
      default:
        return false;
    }
  };

  const save = (values: ReviewValues) =>
    run(async () => {
      setSheet(null);
      const body = {
        execution: reviewedExecution(content!, values, unit),
        ratings: {
          difficultyRanking: values.effort,
          overallRpe: values.effort,
        },
      };
      const text = JSON.stringify(body);
      if (attempt.current?.body !== text)
        attempt.current = { body: text, key: randomUUID() };
      const result = await api.accept(id, attempt.current.key, body);
      if (!result.ok) {
        if (!mounted.current || (await refusal(result.error))) return;
        throw new Error(result.error.code);
      }
      storage.invalidateDashboard(userId);
      finish(result.value.offerPreviousNumbers ? "offer" : "saved");
    }, `Could not save this workout. Your changes are still here. ${TRY_AGAIN}`);
  const submit = () => {
    setNotice("");
    void form.handleSubmit((values) => {
      if (detail.overlap) setSheet("overlap");
      else void save(values);
    })();
  };
  const decline = () =>
    run(async () => {
      declineKey.current ??= randomUUID();
      const result = await api.decline(id, declineKey.current);
      if (!result.ok) {
        if (!mounted.current || (await refusal(result.error))) return;
        setSheet(null);
        throw new Error(result.error.code);
      }
      finish("not_saved");
    }, `Could not confirm that. ${TRY_AGAIN}`);
  const leaveAfterSave = useLeaveAfterSave();
  const showNumbers = () =>
    run(async () => {
      const sender = detail.sender;
      if (sender) {
        const result = await api.setPreviousNumbers(
          sender.userId,
          randomUUID(),
          true,
        );
        if (!result.ok) throw new Error(result.error.code);
      }
      leaveAfterSave(openTogether);
    }, `Could not change that. ${TRY_AGAIN}`);

  const result = {
    workoutName: detail.workoutName,
    senderName,
    onDone: openTogether,
  };
  const shown = ending ?? (detail.status === "waiting" ? null : detail.status);
  switch (shown) {
    case "offer":
      return (
        <PreviousNumbersOffer
          senderName={senderName}
          busy={busy}
          notice={notice}
          onShow={() => void showNumbers()}
          onNotNow={openTogether}
        />
      );
    case "saved":
      return <SavedResult {...result} />;
    case "not_saved":
      return <NotSavedResult {...result} />;
    case "expired":
      return <RemovedResult {...result} />;
    case "gone":
      return <RemovedResult onDone={openTogether} />;
    case null:
      break;
  }
  if (!content) return <RemovedResult onDone={openTogether} />;
  const waiting: Waiting = {
    ...detail,
    canSave: detail.canSave && !refused,
    workout: content,
  };
  return (
    <View flex={1}>
      <SentWorkoutReviewPresenter
        detail={waiting}
        form={form}
        unit={unit}
        now={now}
        busy={busy}
        notice={notice}
        onBack={goBack}
        onChangeEffort={() => setSheet("effort")}
        onSave={submit}
        onSubscribe={gate.onUpgrade}
        onDecline={() => setSheet("decline")}
      />
      <EffortSheet
        visible={sheet === "effort"}
        senderName={senderName}
        rated={effortOf(content.ratings)}
        value={form.watch("effort")}
        onUse={(value) => {
          form.setValue("effort", value, { shouldDirty: true });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <OverlapSheet
        visible={sheet === "overlap"}
        overlap={detail.overlap}
        unit={unit}
        busy={busy}
        onSave={() => void form.handleSubmit(save)()}
        onDecline={() => setSheet("decline")}
        onClose={() => setSheet(null)}
      />
      <DeclineSheet
        visible={sheet === "decline"}
        senderName={senderName}
        busy={busy}
        onDecline={() => void decline()}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}
