/* eslint-disable react-refresh/only-export-components -- provider + hooks */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import type { TranslationConsent } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
} from "../hooks/coachQueries";

interface Consents {
  list: readonly TranslationConsent[];
  refresh(): void;
}

const NONE: readonly TranslationConsent[] = [];
const ConsentsContext = createContext<Consents>({
  list: NONE,
  refresh: () => undefined,
});

/**
 * PER-246 (H9): which clients have agreed to have what they and this coach
 * write to each other translated. Only the client can choose, in the app.
 * Empty while translation is switched off; until it is known, everything
 * shows as it was written.
 */
export function TranslationConsentsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const api = useCoachApi();
  const { data, refetch } = useQuery({
    queryKey: coachKeys.translationConsents,
    queryFn: () => api.translationConsents(),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  const refresh = useCallback(() => void refetch(), [refetch]);
  const value = useMemo(
    () => ({ list: data ?? NONE, refresh }),
    [data, refresh],
  );
  return (
    <ConsentsContext.Provider value={value}>
      {children}
    </ConsentsContext.Provider>
  );
}

/**
 * `on`: agreed. `off`: not agreed, and the two use different languages.
 * Null: nothing to say, or not known; nothing is translated.
 */
export type ClientConsent = "on" | "off" | null;

export function useClientConsent(
  clientId: string | null | undefined,
): ClientConsent {
  const { list } = useContext(ConsentsContext);
  const found = list.find((c) => c.role === "coach" && c.other.id === clientId);
  if (!found) return null;
  if (found.state === "on") return "on";
  return found.differs ? "off" : null;
}

export const useRefreshConsents = () => useContext(ConsentsContext).refresh;
