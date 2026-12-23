import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { SessionExercise, WorkoutSession } from "@/domain/models/session";
import type { MySubscription } from "@/domain/models/subscription";
import type { Workout } from "@/domain/models/workout";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";

export const USER = "u-1";

export function makeSub(over: Partial<MySubscription> = {}): MySubscription {
  return {
    subscriptionId: null,
    tierName: "coach_pro",
    paymentStatus: "active",
    billingCycle: null,
    startsAt: "2026-01-01T00:00:00.000Z",
    expiresAt: null,
    cancelledAt: null,
    trialEndsAt: null,
    externalSubscriptionId: null,
    tierDisplayName: "Coach Pro",
    tierDescription: null,
    workoutLimit: null,
    aiAccess: false,
    aiWorkoutLimit: 0,
    gymBuddyAccess: false,
    trainerClientLimit: 30,
    isTrainerTier: true,
    role: "personal_trainer",
    hasUsedUserTrial: false,
    hasUsedTrainerTrial: false,
    isEligibleForUserTrial: true,
    isEligibleForTrainerTrial: true,
    scheduledChange: null,
    ...over,
  };
}

export function makeWorkout(id: string, over: Partial<Workout> = {}): Workout {
  return {
    id,
    name: `Workout ${id}`,
    description: null,
    createdBy: USER,
    visibility: "private",
    estimatedDurationMinutes: 45,
    showInOwnerLibrary: true,
    exercises: [],
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...over,
  };
}

function exercise(id: string, done: boolean): SessionExercise {
  return {
    id,
    sessionId: "s-1",
    exerciseId: `ex-${id}`,
    exerciseName: id,
    sortOrder: 0,
    supersetGroup: null,
    isSubstituted: false,
    originalExerciseId: null,
    notes: null,
    sets: [
      {
        id: `set-${id}`,
        sessionExerciseId: id,
        setNumber: 1,
        weightKg: 60,
        reps: 8,
        rpe: null,
        durationSeconds: null,
        distanceMeters: null,
        isCompleted: done,
        completedAt: null,
      },
    ],
  };
}

/** Push A, 32:10 in, two of four exercises started (canvas FA8). */
export function makeSession(
  over: Partial<WorkoutSession> = {},
): WorkoutSession {
  return {
    id: "s-1",
    userId: USER,
    workoutId: "w-1",
    name: "Push A",
    status: "in_progress",
    startedAt: new Date(Date.now() - (32 * 60 + 10) * 1000).toISOString(),
    completedAt: null,
    exercises: [
      exercise("a", true),
      exercise("b", true),
      exercise("c", false),
      exercise("d", false),
    ],
    notes: null,
    ...over,
  };
}

/** Signed in, with in-memory adapters behind every hook. */
export function makeHarness(sub: MySubscription | null = makeSub()) {
  const api = new InMemoryApiAdapter();
  api.mySubscription = sub;
  const storage = new InMemoryStorageAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: USER,
    email: "x@y.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(),
  };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrap = (ui: ReactElement) => (
    <QueryClientProvider client={queryClient}>
      <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>
    </QueryClientProvider>
  );
  const { notifications } = adapters;
  return { api, storage, auth, notifications, queryClient, wrap };
}
