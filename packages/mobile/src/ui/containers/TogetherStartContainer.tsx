import { useEffect, useMemo, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { randomUUID } from "expo-crypto";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import { useGetHome } from "@/ui/hooks/useGetHome";
import { useTogetherGate } from "@/ui/hooks/useTogetherGate";
import { startSessionCommand } from "@/application/commands/session";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { useTogetherSettings } from "@/state/together-settings";
import { TOGETHER_NEARBY_ENABLED } from "@/domain/models/togetherNearby";
import {
  TogetherPickWorkoutPresenter,
  type TogetherWorkoutOption,
} from "@/ui/presenters/TogetherPickWorkoutPresenter";
import { TogetherStartSessionPresenter } from "@/ui/presenters/TogetherStartSessionPresenter";
import { TogetherStartSheet } from "@/ui/presenters/TogetherStartSheet";
import { canLogForPartners } from "@/domain/services/onePhoneSession";
import { Btn, Card } from "@/ui/components/foundation";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type {
  TogetherLobbyAudience,
  TogetherLobbySnapshot,
} from "@/domain/ports/togetherLobby.port";
import type { TogetherConnection } from "@/ui/presenters/TogetherConnectionChoice";

/**
 * Lobby phases with nothing running: an attempt that failed, or a session
 * picked on Join and never joined. Starting a session replaces them.
 */
const OVER: readonly TogetherLobbySnapshot["phase"][] = [
  "unavailable",
  "full",
  "selected",
];

export function workoutMeta(
  exerciseCount: number,
  minutes?: number | null,
): string {
  const exercises = `${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"}`;
  return minutes && minutes > 0
    ? `${exercises} · about ${minutes} min`
    : exercises;
}

/** The shipped line for a workout Train together can't take (TogetherLobbyContainer). */
export const ONE_PHONE_UNSUPPORTED =
  "This workout can’t be shared yet. Use a strength workout with weights and reps, without supersets, substitutions or RPE. You can keep logging personally.";

/** Canvas row 1c: Pick a workout → Start a shared session; mode and audience asked once, preset from settings. */
export function TogetherStartContainer() {
  const { storage, togetherLobby: lobby, togetherCloud: cloud } = useAdapters();
  const { session: auth } = useAuth();
  const userId = auth?.userId;
  const gate = useTogetherGate();
  const workouts = useWorkouts();
  const home = useGetHome();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ workoutId?: string }>();
  const settings = useTogetherSettings();
  const [selected, setSelected] = useState<string | null>(
    params.workoutId ?? null,
  );
  const [step, setStep] = useState<"pick" | "setup">(
    params.workoutId ? "setup" : "pick",
  );
  const [audience, setAudience] = useState<TogetherLobbyAudience>(
    settings.audience,
  );
  const [connection, setConnection] = useState<TogetherConnection>(
    settings.connection,
  );
  const [sheet, setSheet] = useState(false);
  const [onePhone, setOnePhone] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const owner = useRef(userId);
  owner.current = userId;
  useEffect(() => {
    if (userId && settings.userId !== userId) void settings.rehydrate(userId);
    // The store rehydrates once per account.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  // Presets follow the settings once they have loaded for this account.
  useEffect(() => {
    if (settings.userId !== userId) return;
    setAudience(settings.audience);
    setConnection(settings.connection);
  }, [settings.userId, settings.audience, settings.connection, userId]);
  useEffect(() => {
    setSelected(params.workoutId ?? null);
    setStep(params.workoutId ? "setup" : "pick");
    setError("");
  }, [userId, params.workoutId]);
  const choices = useMemo(
    () => [
      ...new Map(
        [
          ...workouts.mine.workouts,
          ...workouts.assigned.workouts,
          ...workouts.default.workouts,
        ]
          .filter((w) => w.variationKind !== "loadout")
          .map((w) => [w.id, w]),
      ).values(),
    ],
    [
      workouts.mine.workouts,
      workouts.assigned.workouts,
      workouts.default.workouts,
    ],
  );
  const todayIds = useMemo(
    () => new Set((home.data?.todaysTraining ?? []).map((t) => t.workoutId)),
    [home.data?.todaysTraining],
  );
  const option = (w: (typeof choices)[number]): TogetherWorkoutOption => ({
    id: w.id,
    name: w.name,
    meta: workoutMeta(w.exercises.length, w.estimatedDurationMinutes),
  });
  const today = choices.filter((w) => todayIds.has(w.id)).map(option);
  const others = choices.filter((w) => !todayIds.has(w.id)).map(option);
  const chosen = choices.find((w) => w.id === selected);
  const active = userId ? storage.getActiveSession(userId) : null;
  const continuing =
    !!active &&
    !active.together &&
    !active.withClient &&
    !active.retrospectiveCompletedAt;
  // Nearby off: Online, Training partners join straight in (no choices shown).
  const hostConnection: TogetherConnection = TOGETHER_NEARBY_ENABLED
    ? connection
    : "online";
  const hostAudience: TogetherLobbyAudience = TOGETHER_NEARBY_ENABLED
    ? audience
    : "friends";
  const start = () => {
    if (!userId || !gate.allowed || locked.current || (!chosen && !continuing))
      return;
    locked.current = true;
    try {
      const fresh = storage.getActiveSession(userId);
      if (fresh?.together) {
        router.replace("/(app)/session" as never);
        return;
      }
      if (fresh?.withClient || fresh?.retrospectiveCompletedAt)
        throw new Error("personal-workout-required");
      // The workout screen is this phone's partners' too, and opens no lobby.
      const onePhone = useOnePhoneSessionStore.getState();
      if (
        fresh &&
        onePhone.userId === userId &&
        onePhone.live?.localSessionId === fresh.id
      )
        throw new Error("one-phone-workout");
      const phase = lobby?.getSnapshot().phase;
      const over = !!phase && OVER.includes(phase);
      if (phase && !over && !["idle", "disabled"].includes(phase))
        throw new Error("connection-busy");
      if (hostConnection === "local") {
        if (!lobby) throw new Error("local-unavailable");
      } else if (!cloud) throw new Error("online-unavailable");
      const result = fresh
        ? { ok: true as const, value: fresh }
        : startSessionCommand(
            { storage, userId, generateId: randomUUID },
            { workout: chosen },
          );
      if (!result.ok || owner.current !== userId)
        throw new Error("workout-changed");
      // Idle at once, which the workout screen needs before it hosts.
      if (over) void lobby!.cancel().catch(() => {});
      router.replace({
        pathname: "/(app)/session",
        params: {
          togetherAccountId: userId,
          togetherAudience: hostAudience,
          togetherConnection: hostConnection,
        },
      } as never);
    } catch {
      setError(
        "Could not start sharing. Your workout has been kept. Return to it or try again.",
      );
    } finally {
      locked.current = false;
    }
  };
  /** Canvas A1: One phone goes to the partner list, which starts the workout. */
  const choosePartners = () => {
    if (!userId || (!chosen && !continuing)) return;
    const categories = new Map(
      storage.getCachedExercises().map((e) => [e.id, e.category] as const),
    );
    const exercises = (continuing ? active! : chosen!).exercises.map((e) => ({
      exerciseId: e.exerciseId,
      supersetGroup: e.supersetGroup,
      category: categories.get(e.exerciseId),
    }));
    if (!canLogForPartners(exercises)) {
      setError(ONE_PHONE_UNSUPPORTED);
      return;
    }
    setError("");
    router.push({
      pathname: "/(app)/together/one-phone",
      params: continuing ? {} : { workoutId: chosen!.id },
    } as never);
  };
  const chooseConnection = (next: TogetherConnection) => {
    setOnePhone(false);
    setError("");
    setConnection(next);
    if (next === "online" && audience === "open") setAudience("friends");
  };
  const chooseAudience = (next: typeof audience) => {
    if (online && next === "open") return;
    setAudience(next);
  };
  const onePhoneChoice = {
    selected: onePhone,
    onSelect: () => {
      setError("");
      setOnePhone(true);
    },
  };
  if (!gate.allowed) {
    const lockedOut = gate.state === "locked";
    return (
      <View flex={1} paddingTop={insets.top} padding={20} gap={16}>
        <Card surface={0}>
          <View gap={12}>
            <Text color="$text2" fontFamily="$body">
              {lockedOut
                ? "Every athlete needs a qualifying paid subscription."
                : "Checking your Together access…"}
            </Text>
            <Btn onPress={lockedOut ? gate.onUpgrade : gate.retry}>
              {lockedOut ? "View subscriptions" : "Check access"}
            </Btn>
            <Btn variant="ghost" onPress={() => router.back()}>
              Back
            </Btn>
          </View>
        </Card>
      </View>
    );
  }
  const online = connection === "online";
  // An open solo workout is the workout: there is nothing to pick.
  if ((step === "setup" || continuing) && (chosen || continuing)) {
    // Planned sets start as empty rows; only completed rows count as logged.
    const loggedSets =
      active?.exercises.reduce(
        (n, e) => n + e.sets.filter((s) => s.isCompleted).length,
        0,
      ) ?? 0;
    return (
      <TogetherStartSessionPresenter
        workoutName={continuing ? active!.name : chosen!.name}
        workoutMeta={
          continuing
            ? loggedSets
              ? `Your current workout · keeps your ${loggedSets} logged ${loggedSets === 1 ? "set" : "sets"}`
              : "Your current workout"
            : workoutMeta(
                chosen!.exercises.length,
                chosen!.estimatedDurationMinutes,
              )
        }
        onChangeWorkout={() => {
          if (continuing) router.back();
          else setStep("pick");
        }}
        choices={{
          connection: hostConnection,
          onConnectionChange: chooseConnection,
          onlineAvailable: !!cloud,
          audience,
          onAudienceChange: chooseAudience,
          nearbyAvailable: TOGETHER_NEARBY_ENABLED,
          onePhone: onePhoneChoice,
        }}
        notice={error}
        onStart={onePhone ? choosePartners : start}
        onBack={() =>
          continuing || params.workoutId ? router.back() : setStep("pick")
        }
      />
    );
  }
  return (
    <>
      <TogetherPickWorkoutPresenter
        today={today}
        others={others}
        selectedId={selected}
        loading={workouts.isRefreshing}
        onSelect={(id) => {
          setSelected(id);
          setError("");
          setSheet(true);
        }}
        onCreate={() => router.push("/(app)/workouts/create" as never)}
        onBack={() => router.back()}
      />
      <TogetherStartSheet
        visible={sheet && !!chosen}
        onClose={() => setSheet(false)}
        connection={hostConnection}
        onConnectionChange={chooseConnection}
        onlineAvailable={!!cloud}
        audience={audience}
        onAudienceChange={chooseAudience}
        notice={error}
        onStart={start}
        picked={{
          workoutName: chosen?.name ?? "",
          nearbyAvailable: TOGETHER_NEARBY_ENABLED,
          onePhone: onePhoneChoice,
          onChoosePartners: choosePartners,
        }}
      />
    </>
  );
}
