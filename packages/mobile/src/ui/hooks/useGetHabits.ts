import { useLanguage } from "@/ui/hooks/useT";
import { bootstrapSettled } from "@/application/bootstrap/gate";
import {
  BOOTSTRAP_FRESH_MS,
  recallBootstrapSection,
} from "@/application/bootstrap/freshness";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  Habit,
  HabitCompletion,
  HabitTileTone,
} from "@/domain/models/habit-completion";
import type { HabitConfigEntry } from "@/domain/ports/api.port";
import {
  HABIT_CATEGORY_META,
  habitConfigFromEntry,
  isHabitCategory,
  type HabitConfig,
} from "@/domain/models/habit-config";
import { localDayISO, weekStartMondayISO } from "@/shared/utils";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useToday } from "@/ui/hooks/useToday";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

export type HabitsState = CachedResourceState<HabitCompletion[]> & {
  /** Derived Mon→Sun grid; container maps label/tone from goals. */
  habits: Habit[];
  /** The Mon→Sun ISO window habits[*].days[i] is indexed against. Consumed by
   *  the grid header so the two halves share one source and can never drift
   *  apart (e.g. across a midnight refresh). */
  weekDates: string[];
  /**
   * Gym and Calories days are worked out by the server and never cached, so
   * before a read lands (offline, say) an unticked day proves nothing.
   */
  derivedKnown: boolean;
};

function dayISO(value: string | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  return d.toISOString().slice(0, 10);
}
function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/**
 * Sessions on each day of the week, from a habit's derived rows, which carry
 * one count a day. A row without one (an older server) makes the whole week
 * unknown: its days would undercount anyone who trained twice.
 */
function sessionsByDay(
  completions: readonly HabitCompletion[],
  goalId: string,
  weekDates: readonly string[],
): number[] | null {
  const sessions = weekDates.map(() => 0);
  for (const c of completions) {
    if (c.goalId !== goalId || !isDerivedRow(c)) continue;
    const day = weekDates.indexOf(
      c.localCompletedDate ?? dayISO(c.completedAt),
    );
    if (day === -1) continue;
    // The API sends numeric columns as text ("2").
    const count = c.value === null ? NaN : Number(c.value);
    if (!Number.isFinite(count)) return null;
    sessions[day]! += count;
  }
  return sessions;
}

/** Build the per-goal boolean grid over the supplied Mon→Sun ISO window.
 *  Now config-aware: shows ALL enabled habits even when no completions exist. */
export function buildHabitGrid(
  completions: readonly HabitCompletion[],
  weekDates: readonly string[],
  configs?: readonly (HabitConfigEntry | HabitConfig)[],
): Habit[] {
  const byGoal = new Map<string, Set<string>>();
  for (const c of completions) {
    const set = byGoal.get(c.goalId) ?? new Set<string>();
    set.add(c.localCompletedDate ?? dayISO(c.completedAt));
    byGoal.set(c.goalId, set);
  }

  // If we have configs, build from those (so all enabled habits appear). Label
  // + tone come from the canonical category metadata (T-18.7.6) — the prototype
  // tones (water=primary, gym=ember, steps=trainer, sleep=success,
  // calories=gold), replacing the earlier placeholder map that mis-toned the
  // grid (gym=success, steps=gold, sleep=primary, calories=ember).
  if (configs && configs.length > 0) {
    return (
      configs
        // Filter on the LIVE `enabled` — which is exactly "counts toward the
        // streak THIS week". A disable is deferred to next Monday (live stays
        // enabled + a pending `{enabled:false}`), so the habit keeps scoring
        // this week and MUST stay on the grid so the user can still hit it;
        // dropping it on the pending intent would strand a habit that still
        // counts (guaranteed miss). It drops on Monday when the disable goes
        // live. Symmetrically, a pending ENABLE (live off) is correctly hidden
        // until it starts counting Monday. The setup screen shows the intended
        // (off) switch + the "starts Monday" banner; the grid shows what's live.
        .filter((c) => c.enabled && c.goalId)
        .map((cfg) => {
          const completionDays = byGoal.get(cfg.goalId!) ?? new Set<string>();
          const meta = isHabitCategory(cfg.category)
            ? HABIT_CATEGORY_META[cfg.category]
            : null;
          // Regression fix: a grid tap POSTs a habit_completion whose `value`
          // must satisfy the backend's per-category validateCompletionValue —
          // threading the config's live targetValue through lets the toggle
          // command send it (a tap means "I met my target today"). Gated on
          // `completionRule === "value_gte"` (water/steps/sleep), the actual
          // server-side signal for "requires a value" — NOT the category name.
          // Gym (`count`) never requires a value: threading its target anyway
          // would send an inert `value` the server drops and the engine
          // ignores, contradicting the intended byte-identical-to-legacy wire
          // shape, so it stays targetValue=null (toggleable, no value key at
          // all). Calories is excluded entirely: the engine scores it from
          // nutrition_entries, so a habit_completions row there is meaningless
          // — the tile is read-only and deep-links to Fuel instead of toggling.
          const isCalories = cfg.category === "calories";
          const requiresValue = cfg.completionRule === "value_gte";
          return {
            id: cfg.goalId!,
            category: cfg.category,
            label: meta?.name ?? cfg.category,
            tone: (meta?.tone ?? "primary") as HabitTileTone,
            days: weekDates.map((d) => completionDays.has(d)),
            ...(cfg.category === "gym"
              ? { sessions: sessionsByDay(completions, cfg.goalId!, weekDates) }
              : {}),
            targetValue: requiresValue ? cfg.targetValue : null,
            toggleable: !isCalories,
          };
        })
    );
  }

  // Fallback: build from completions alone (legacy path, or before the
  // configs load). The category isn't known here, so any habit may be Gym.
  return [...byGoal.entries()].map(([goalId, days]) => ({
    id: goalId,
    label: goalId,
    tone: "primary" as const,
    days: weekDates.map((d) => days.has(d)),
    sessions: sessionsByDay(completions, goalId, weekDates),
  }));
}

/**
 * Habit completions + derived 7-day grid for the Home HabitsGrid
 * (06-progress-goals, Phase 06.7; STORY-004). Cache-first from
 * `cached_habit_completions`; the toggle command writes optimistically there.
 *
 * Now also fetches habit configs so the grid shows all enabled habits
 * even when no completions have been logged this week.
 *
 * BRIEF-7 QA-1..QA-4 (mobile half): fetches with `includeDerived: true` so
 * the Gym/Calories tiles — which never write a real `habit_completions` row —
 * tick from the backend's synthetic `derived-<goalId>-<date>` rows the same
 * way a real completion would (`buildHabitGrid` buckets by goalId + date
 * either way). Those synthetic rows are READ-ONLY: `cacheDerivedFiltered`
 * strips any `derived-`-id row before it reaches `cacheHabitCompletions`, so
 * they NEVER land in the offline SQLite cache and therefore can never be
 * picked up by anything that scans it (there is no such scan today, but this
 * guarantees one could never accidentally start syncing a synthetic row).
 * The toggle-habit mutation path (`setHabitCompletion`) is separately safe by
 * construction — a grid tap calls it with `{goalId, day, done}`, never a
 * completion's own `id`, so a derived row's id is never even read on that
 * path.
 */
function stripDerivedRows(rows: HabitCompletion[]): HabitCompletion[] {
  return rows.filter((r) => !r.id.startsWith("derived-"));
}

function isDerivedRow(r: HabitCompletion): boolean {
  return r.id.startsWith("derived-");
}

/** The hook's own fetch wins; otherwise the bootstrap's stash for this user. */
function derivedRows(
  fetched: HabitCompletion[],
  userId: string | null,
): HabitCompletion[] {
  if (fetched.length > 0 || !userId) return fetched;
  return (
    recallBootstrapSection<HabitCompletion[]>(
      userId,
      "habitCompletions",
      BOOTSTRAP_FRESH_MS,
    )?.value ?? []
  );
}

export function useGetHabits(): HabitsState {
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const [configs, setConfigs] = useState<
    readonly (HabitConfigEntry | HabitConfig)[]
  >([]);

  // Derived Gym/Calories rows are STRIPPED from the SQLite cache (write, below),
  // so they live only in-memory. `useCachedResource.reload()` — fired after
  // every optimistic grid toggle — re-points `res.data` at the (stripped)
  // cache, which would blank the Gym/Calories tiles until the next network
  // refresh (Inspector Brad 🟠). Hold the last-fetched derived rows in a ref
  // that survives `reload`, and re-merge them into the grid. The fetcher
  // captures them on EVERY fetch (including an empty capture when a fetch
  // genuinely returns none, so a habit that stops qualifying clears), while a
  // reload leaves the ref untouched — a toggle on water/steps/sleep doesn't
  // change calorie/gym derivation, so persisting them across the reload is
  // correct. `refresh()` reconciles with the server.
  const derivedRowsRef = useRef<HabitCompletion[]>([]);
  // The week (its Monday) they were last read for.
  const derivedReadRef = useRef<string | null>(null);

  // Drop a prior user's derived rows on a session change so they can't flash
  // under the newly signed-in user before their first fetch lands.
  const derivedUserRef = useRef<string | null>(userId);
  if (derivedUserRef.current !== userId) {
    derivedUserRef.current = userId;
    derivedRowsRef.current = [];
    derivedReadRef.current = null;
  }

  const res = useCachedResource<HabitCompletion[]>({
    bootstrapSection: "habitCompletions",
    read: (storage, userId) => {
      const since = weekStartMondayISO(localDayISO());
      return {
        value: storage.getCachedHabitCompletions(userId, { since }),
        isStale: true,
      };
    },
    fetcher: async (api) => {
      const result = await api.getHabitCompletions({
        window: "7d",
        includeDerived: true,
      });
      // Capture derived rows into the ref on every fetch (empty when none), so
      // they survive the cache-backed reload() the toggle path triggers.
      if (result.ok) {
        derivedRowsRef.current = result.value.filter(isDerivedRow);
        derivedReadRef.current = weekStartMondayISO(localDayISO());
      }
      return result;
    },
    // Only REAL completions get persisted to the offline cache — derived
    // rows are recomputed server-side every request and must never be
    // written locally (see the READ-ONLY note above).
    write: (storage, userId, value) =>
      storage.cacheHabitCompletions(userId, stripDerivedRows(value)),
  });

  // Fetch habit configs (fire-and-forget; non-blocking). The phone's own copy
  // shows first, so the rows are there offline too.
  useEffect(() => {
    if (!userId) return;
    setConfigs(storage.getHabitConfigs(userId));
    let cancelled = false;
    void (async () => {
      await bootstrapSettled(userId);
      if (cancelled) return;
      const fresh = recallBootstrapSection<HabitConfigEntry[]>(
        userId,
        "habitConfig",
        BOOTSTRAP_FRESH_MS,
      );
      if (fresh?.value) {
        setConfigs(fresh.value);
        return;
      }
      const result = await api.getHabitConfigs();
      if (cancelled || !result.ok) return;
      setConfigs(result.value);
      // Logging ticks a habit from the phone's copy, so a phone without one
      // needs it. An existing copy may hold edits that haven't been sent.
      if (storage.getHabitConfigs(userId).length === 0) {
        storage.cacheHabitConfigs(
          userId,
          result.value
            .map(habitConfigFromEntry)
            .filter((c): c is HabitConfig => c !== null),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, storage, userId]);

  // The Mon→Sun ISO window, recomputed only when the device-local day actually
  // changes (todayISO is a primitive, so ordinary re-renders are stable). Both
  // `weekDates` and `habits` derive from it, so the grid header and the
  // completion columns are always built from the same week — they can't drift
  // apart, including across a midnight refresh or a Home→You→Home round trip.
  const todayISO = useToday();
  const weekDates = useMemo(() => {
    const monday = weekStartMondayISO(todayISO);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [todayISO]);

  // Build from REAL cached completions (res.data, with any derived rows a fresh
  // fetch left in it stripped out to avoid double-counting) PLUS the persisted
  // derived rows from the ref — so the Gym/Calories tiles stay ticked across a
  // reload() and only change on a real refresh. `res.data` identity changing on
  // fetch/reload drives the recompute; the ref is read at that point.
  const language = useLanguage();
  const habits = useMemo(() => {
    void language; // The habits' names follow the language.
    const realRows = (res.data ?? []).filter((r) => !isDerivedRow(r));
    return buildHabitGrid(
      [...realRows, ...derivedRows(derivedRowsRef.current, userId)],
      weekDates,
      configs,
    );
  }, [res.data, weekDates, configs, userId, language]);
  const derivedKnown =
    derivedReadRef.current === weekDates[0] ||
    (userId !== null &&
      recallBootstrapSection(userId, "habitCompletions", BOOTSTRAP_FRESH_MS) !=
        null);
  return { ...res, habits, weekDates, derivedKnown };
}
