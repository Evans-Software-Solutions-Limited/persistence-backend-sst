/**
 * Logging water (M9; PER-247). The server keeps one total per day and a write
 * replaces it, so a total worked out from this phone's copy could wipe water
 * logged on another phone or before a reinstall. The queue therefore holds the
 * cups ADDED. Just before sending, the drain reads the server's total and
 * sends that plus the cups.
 */
import type { StoragePort, SyncQueueEntry } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";
import type { FuelToday } from "@/domain/models/nutrition";
import { setFuelWater } from "@/domain/services/nutrition.service";
import { cupsToLitres } from "@/shared/utils";
import { readFuel, type NutritionCommandDeps } from "./nutrition.command";
import { setHabitCompletion } from "./toggle-habit.command";

export const WATER_LOG_ENTITY = "water_log";
const WATER_ENDPOINT = "/nutrition/water/today";

/**
 * Answers to a write that prove nothing was saved: the gateway's (403, 404,
 * 429) come before the server runs, and the server's (400, 401, 404, 422)
 * before it writes. Never a 5xx: a 500 can come after the save (the goal is
 * read next), and the gateway's 503 is the same for "too busy" and "timed out".
 */
const REFUSED_BEFORE_SAVING: ReadonlySet<number> = new Set([
  400, 401, 403, 404, 422, 429,
]);

type WaterWrite = {
  date: string;
  /** The day's total as this phone showed it; what goes on the wire. */
  cups: number;
  /** Cups added (or taken off). Absent on rows queued by older versions. */
  add?: number;
  /**
   * The server's total that `cups` was worked out from, kept from before the
   * first send: a retry uses it to tell whether that send landed.
   */
  base?: number;
};

const parse = (entry: Pick<SyncQueueEntry, "payload">) =>
  JSON.parse(entry.payload) as WaterWrite;

/** The day's total once `write` is applied over the server's `current`. */
function totalAfter(write: WaterWrite, current: number): number {
  if (write.add === undefined) return write.cups;
  if (write.base === undefined || write.base === current)
    return Math.max(0, current + write.add);
  // Sent before, and the total has moved since: that send may have landed, so
  // adding again could count it twice. Never go below what's there.
  return write.add > 0 ? Math.max(current, write.base + write.add) : current;
}

/** Add cups to a day (negative takes some off), here and on the queue. */
export function addWaterCommand(
  deps: NutritionCommandDeps,
  date: string,
  cups: number,
): void {
  const { storage, userId } = deps;
  const fuel = readFuel(storage, userId, date);
  const before = fuel.consumed.waterCups;
  const next = Math.max(0, before + Math.trunc(cups));
  const add = next - before;
  if (add === 0) return;
  storage.cacheFuelToday(userId, date, setFuelWater(fuel, next));

  // Rapid taps share one row, unless it has been worked out for sending.
  const open = storage
    .getPendingMutations()
    .find((e) => e.entityType === WATER_LOG_ENTITY && e.entityId === date);
  const queued = open ? parse(open) : null;
  if (open && queued?.add !== undefined && queued.base === undefined) {
    storage.updateMutationPayload(open.id, {
      date,
      cups: next,
      add: queued.add + add,
    });
  } else {
    storage.enqueueMutation({
      entityType: WATER_LOG_ENTITY,
      entityId: date,
      operation: "update",
      payload: { date, cups: next, add },
      endpoint: WATER_ENDPOINT,
      method: "PATCH",
    });
  }

  // The phone may not know the whole day, so adding never un-ticks it.
  reflectWaterHabit(deps, date, next, add < 0);
}

/** The server's day with this phone's unsent water on top. */
export function withQueuedWater(
  storage: StoragePort,
  fuel: FuelToday,
  exceptId?: number,
): FuelToday {
  const cups = storage
    .getUncompletedMutations()
    .filter(
      (m) =>
        m.entityType === WATER_LOG_ENTITY &&
        m.entityId === fuel.date &&
        m.id !== exceptId &&
        isAutoResolvableSyncEntry(m),
    )
    .reduce((total, m) => totalAfter(parse(m), total), fuel.consumed.waterCups);
  return cups === fuel.consumed.waterCups ? fuel : setFuelWater(fuel, cups);
}

/**
 * Send one queued row: read the day's total, then set it with this row's cups
 * added. Returns the read's own response when that fails, so the drain treats
 * it as the write failing and retries.
 */
export async function sendWaterLog(
  storage: StoragePort,
  entry: SyncQueueEntry,
  apiBaseUrl: string,
  headers: Record<string, string>,
): Promise<Response> {
  const url = `${apiBaseUrl}${entry.endpoint}`;
  const write = parse(entry);
  let cups = write.cups;
  if (write.add !== undefined) {
    const read = await fetch(`${url}?date=${encodeURIComponent(write.date)}`, {
      method: "GET",
      headers,
    });
    if (!read.ok) return read;
    const current = ((await read.json()) as { data?: { cups?: unknown } }).data
      ?.cups;
    if (typeof current !== "number")
      throw new Error("The day's water couldn't be read");
    cups = totalAfter(write, current);
    // Saved before the send, so it survives the app closing mid-request.
    storage.updateClaimedMutationPayload(entry.id, {
      date: write.date,
      cups,
      add: cups - current,
      base: current,
    });
  }
  const response = await fetch(url, {
    method: entry.method,
    headers,
    body: JSON.stringify({ date: write.date, cups }),
  });
  // Refused outright: put the row back as it was, so its cups are added in
  // full next time. Not if an earlier send went unanswered, as that one may
  // still have landed.
  if (
    write.add !== undefined &&
    write.base === undefined &&
    REFUSED_BEFORE_SAVING.has(response.status)
  ) {
    storage.updateClaimedMutationPayload(entry.id, write);
  }
  return response;
}

/** The server's answer becomes the phone's day, under anything still queued. */
export function applyWaterSynced(
  deps: NutritionCommandDeps,
  entry: SyncQueueEntry,
  serverCups: number,
): void {
  const { storage, userId } = deps;
  // Signed out meanwhile: the queue went with the account.
  if (storage.getMutationById(entry.id) === null) return;
  const { date } = parse(entry);
  const day = withQueuedWater(
    storage,
    setFuelWater(readFuel(storage, userId, date), serverCups),
    entry.id,
  );
  storage.cacheFuelToday(userId, date, day);
  reflectWaterHabit(deps, date, day.consumed.waterCups, true);
}

/**
 * Reflect the day's water log into the water HABIT completion (binary daily
 * threshold). No-op unless the user has an ACTIVE, enabled water habit with a
 * real `goalId` and a litres `targetValue`.
 *
 * - logged litres (`cups × 0.25`) ≥ target → ensure TODAY is ticked with
 *   `value = targetValue` (litres) — identical to the Home grid tile's write,
 *   so tile + log stay consistent.
 * - below target → ensure TODAY is un-ticked.
 *
 * Idempotent: only enqueues a POST when not already ticked, only a DELETE when
 * currently ticked — checked against the cached completions for today — so
 * repeated +/- taps at a steady state don't spam the queue. Invalidates Home
 * once when the tick state actually changed so the grid re-reads the new state.
 */
function reflectWaterHabit(
  deps: NutritionCommandDeps,
  date: string,
  cups: number,
  mayUntick: boolean,
): void {
  const { storage, userId } = deps;

  const water = storage
    .getHabitConfigs(userId)
    .find((c) => c.category === "water");
  if (!water || !water.enabled || !water.goalId) return;

  const goalId = water.goalId;
  const target = water.targetValue;
  const totalLitres = cupsToLitres(cups);
  const shouldTick = totalLitres >= target;

  const alreadyTicked = storage
    .getCachedHabitCompletions(userId, { goalId })
    .some((r) => (r.localCompletedDate ?? r.completedAt.slice(0, 10)) === date);

  // No state change → don't touch the cache or queue (idempotent).
  if (shouldTick === alreadyTicked) return;
  if (!shouldTick && !mayUntick) return;

  setHabitCompletion(storage, {
    userId,
    goalId,
    day: date,
    done: shouldTick,
    // value_gte habit — the completion carries the litres target, matching the
    // grid tile so the backend's onConflictDoNothing sees a constant value.
    value: shouldTick ? target : undefined,
    idFactory: deps.idFactory,
  });

  storage.invalidateHome(userId);
}
