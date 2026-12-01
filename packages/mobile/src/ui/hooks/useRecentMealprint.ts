import { useEffect, useRef, useState } from "react";
import type {
  RecentMealprint,
  RecentMealprintKind,
} from "@/domain/models/mealprint";
import { useAdapters } from "./useAdapters";

export type RecentMealprintOf<K extends RecentMealprintKind> = Extract<
  RecentMealprint,
  { kind: K }
>;

/**
 * PER-157 — when Mealprint opens, ask the server for the last result of this
 * kind for the day (`GET /nutrition/ai/mealprint/recent`), including a call
 * the person cancelled, and hand it to `onFound` once so the screen can show
 * it again. Costs nothing: no AI call.
 *
 * Asks once per kind and day, and only while `enabled` (online). `checking`
 * is true while the answer is out, so the screen can hold its first frame
 * instead of flashing the setup screen. Any failure just means "nothing to
 * show": the person carries on from the setup screen as before.
 */
export function useRecentMealprint<K extends RecentMealprintKind>(
  kind: K,
  date: string,
  enabled: boolean,
  onFound: (recent: RecentMealprintOf<K>) => void,
): { readonly checking: boolean } {
  const { api } = useAdapters();
  const [checking, setChecking] = useState(enabled);
  const askedFor = useRef<string | null>(null);
  const onFoundRef = useRef(onFound);
  onFoundRef.current = onFound;

  useEffect(() => {
    const key = `${kind}:${date}`;
    if (!enabled) {
      setChecking(false);
      return;
    }
    if (askedFor.current === key) return;
    askedFor.current = key;
    let live = true;
    let settled = false;
    setChecking(true);
    void api
      .getRecentMealprint(kind, date)
      .then((res) => {
        if (!live) return;
        if (res.ok && res.value !== null && res.value.kind === kind) {
          onFoundRef.current(res.value as RecentMealprintOf<K>);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        settled = true;
        if (live) setChecking(false);
      });
    return () => {
      live = false;
      // Torn down before the answer came: ask again next time, or
      // `checking` would never clear.
      if (!settled) askedFor.current = null;
    };
  }, [api, kind, date, enabled]);

  return { checking };
}
