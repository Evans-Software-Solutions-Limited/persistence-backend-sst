import { langParam } from "@/adapters/api/langParam";
import type { OnePhoneApi, OnePhoneError } from "@/domain/ports/onePhone.port";
import type { Result } from "@/shared/errors";
import { flag, person, record } from "@/adapters/together/cloudSchema";
import {
  recoveryExecution,
  recoveryPlan,
} from "@/adapters/together/recoverySchema";
import { integer, uuid } from "@/adapters/together/security/schema";

type Request = <T>(
  path: string,
  options?: {
    method?: "GET" | "POST" | "PUT";
    body?: unknown;
    params?: Record<string, string>;
    idempotencyKey?: string;
    timeoutMs?: number;
    validateResponse?: (value: unknown) => boolean;
  },
) => Promise<Result<T, OnePhoneError>>;

const when = (v: unknown) =>
  typeof v === "string" && Number.isFinite(Date.parse(v));
const orNull = (check: (v: unknown) => boolean) => (v: unknown) =>
  v === null || check(v);
const list = (check: (v: unknown) => boolean, max: number) => (v: unknown) =>
  Array.isArray(v) && v.length <= max && v.every(check);
const text = (v: unknown) => typeof v === "string";
const rating = (v: unknown) => integer(v) && v >= 1 && v <= 10;

/** The times and names every sent workout carries. */
const summary = (v: unknown): v is Record<string, unknown> =>
  record(v) &&
  uuid(v.id) &&
  text(v.workoutName) &&
  when(v.startedAt) &&
  when(v.completedAt) &&
  when(v.receivedAt) &&
  when(v.expiresAt);
const waiting = (v: unknown) => summary(v) && person(v.sender);
const exercise = (v: unknown) =>
  record(v) &&
  text(v.name) &&
  orNull(text)(v.category) &&
  list(text, 100)(v.primaryMuscles) &&
  orNull(text)(v.thumbnailUrl);
const content = (v: unknown) =>
  record(v) &&
  recoveryPlan(v.plan) &&
  recoveryExecution(v.execution) &&
  record(v.exercises) &&
  Object.values(v.exercises).every(exercise) &&
  record(v.ratings) &&
  orNull(rating)(v.ratings.difficultyRanking) &&
  orNull(rating)(v.ratings.overallRpe);
const overlap = (v: unknown) =>
  record(v) &&
  uuid(v.historyId) &&
  orNull(text)(v.name) &&
  when(v.startedAt) &&
  when(v.completedAt) &&
  integer(v.exerciseCount) &&
  typeof v.volumeKg === "number" &&
  Number.isFinite(v.volumeKg);
const sentWorkout = (v: unknown) =>
  summary(v) &&
  ["waiting", "saved", "not_saved", "expired"].includes(String(v.status)) &&
  orNull(person)(v.sender) &&
  orNull(uuid)(v.historyId) &&
  typeof v.canSave === "boolean" &&
  // A waiting workout always has its content; a settled one never does.
  (v.status === "waiting" ? content(v.workout) : v.workout === null) &&
  orNull(overlap)(v.overlap);
const settled = (status: string) => (v: unknown) =>
  record(v) && uuid(v.id) && v.status === status;

const senderStatus = (v: unknown) =>
  record(v) &&
  uuid(v.id) &&
  ["waiting", "saved", "not_saved", "expired"].includes(String(v.status)) &&
  // Waiting always has its removal time; anything else has when it settled.
  (v.status === "waiting"
    ? when(v.expiresAt) && v.resolvedAt === null
    : v.expiresAt === null && when(v.resolvedAt));
const previousRow = (v: unknown) =>
  record(v) &&
  uuid(v.exerciseId) &&
  integer(v.setNumber) &&
  integer(v.reps) &&
  typeof v.weightKg === "number" &&
  Number.isFinite(v.weightKg) &&
  when(v.recordedAt);

const segment = encodeURIComponent;

/** One-phone partner workouts over the app's own request pipeline (PER-254). */
export function createOnePhoneApi(request: Request): OnePhoneApi {
  const call = <T>(
    method: "GET" | "POST" | "PUT",
    path: string,
    validateResponse: (v: unknown) => boolean,
    idempotencyKey?: string,
    body?: unknown,
    params?: Record<string, string>,
  ) =>
    request<T>(path, {
      method,
      params,
      body,
      idempotencyKey,
      timeoutMs: 15_000,
      validateResponse,
    });
  const sent = (id: string) => `/together/sent-workouts/${segment(id)}`;
  return {
    send: (key, body) =>
      call("POST", "/together/sent-workouts", senderStatus, key, body),
    sentStatus: (clientWorkoutId) =>
      call(
        "GET",
        `/together/sent-workouts/sent/${segment(clientWorkoutId)}`,
        list(senderStatus, 3),
      ),
    previousValues: (userId, exerciseIds) =>
      call(
        "POST",
        `/together/one-phone/previous-numbers/${segment(userId)}/values`,
        (v) =>
          record(v) &&
          v.ownerId === userId &&
          list(previousRow, 10_000)(v.values),
        undefined,
        { exerciseIds },
      ),
    waiting: () => call("GET", "/together/sent-workouts", list(waiting, 100)),
    read: (id) =>
      call("GET", sent(id), sentWorkout, undefined, undefined, langParam()),
    accept: (id, key, body) =>
      call(
        "POST",
        `${sent(id)}/accept`,
        (v) =>
          settled("saved")(v) &&
          flag(v, "offerPreviousNumbers") &&
          record(v) &&
          orNull(uuid)(v.historyId),
        key,
        body,
      ),
    decline: (id, key) =>
      call("POST", `${sent(id)}/decline`, settled("not_saved"), key, {}),
    settings: () =>
      call(
        "GET",
        "/together/one-phone/settings",
        (v) =>
          flag(v, "partnersCanLogForMe") &&
          record(v) &&
          list(
            (m) => record(m) && person(m.person) && when(m.mutedSince),
            10_000,
          )(v.muted),
      ),
    setPartnersCanLog: (key, partnersCanLogForMe) =>
      call(
        "PUT",
        "/together/one-phone/settings",
        (v) => flag(v, "partnersCanLogForMe"),
        key,
        { partnersCanLogForMe },
      ),
    setMuted: (userId, key, muted) =>
      call(
        "PUT",
        `/together/one-phone/muted/${segment(userId)}`,
        (v) => flag(v, "muted") && record(v) && uuid(v.userId),
        key,
        { muted },
      ),
    previousNumbers: () =>
      call(
        "GET",
        "/together/one-phone/previous-numbers",
        list(
          (v) =>
            flag(v, "allowed") &&
            flag(v, "sharesWithMe") &&
            record(v) &&
            person(v.person) &&
            orNull(when)(v.allowedSince),
          10_000,
        ),
      ),
    setPreviousNumbers: (userId, key, allowed) =>
      call(
        "PUT",
        `/together/one-phone/previous-numbers/${segment(userId)}`,
        (v) =>
          flag(v, "allowed") &&
          record(v) &&
          uuid(v.userId) &&
          orNull(when)(v.allowedSince),
        key,
        { allowed },
      ),
  };
}
