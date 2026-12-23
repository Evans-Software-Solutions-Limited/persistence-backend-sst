import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Language, t } from "@persistence/i18n";
import { COACH_PLANS_PATH } from "@/lib/coachPlans";
import { languagesOffered, showLanguage } from "@/lib/language";
import { useLanguage } from "@/lib/useT";
import type { CoachProfile } from "../api/types";
import { COACH_NETWORK_MODE, coachKeys } from "../hooks/coachQueries";
import { initials } from "../lib/people";
import { useYouApi, youKeys } from "../you/api";
import { AccountMenu } from "./AccountMenu";

/** The rail footer's menu (canvas W2, PER-246). */
export function AccountMenuContainer({
  name,
  onSignOut,
}: {
  name: string;
  onSignOut: () => void;
}) {
  const api = useYouApi();
  const queryClient = useQueryClient();
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // As on the You place: no link (or a failed read) keeps the plans page.
  const management = useQuery({
    queryKey: youKeys.management,
    queryFn: () => api.management(),
    enabled: open,
    networkMode: COACH_NETWORK_MODE,
    staleTime: 5 * 60_000,
    retry: false,
  });

  // The choice being made, so a quick second one wins over the first.
  const choosing = useRef<Language | null>(null);
  const choose = async (next: Language) => {
    if (next === (choosing.current ?? language)) return;
    choosing.current = next;
    setError(null);
    try {
      if (!(await showLanguage(next))) throw new Error("not fetched");
      if (choosing.current !== next) return;
      await api.updateProfile({ language: next });
      if (choosing.current !== next) return;
      // Only once it's saved: the page follows the profile, so an unsaved
      // choice there could bring the language back after a failure.
      queryClient.setQueryData<CoachProfile>(coachKeys.profile, (old) =>
        old ? { ...old, language: next } : old,
      );
    } catch {
      if (choosing.current !== next) return;
      await showLanguage(language);
      setError(t("webCoach:menu.saveFailed"));
    } finally {
      if (choosing.current === next) choosing.current = null;
    }
  };

  return (
    <AccountMenu
      name={name}
      initials={initials(name)}
      open={open}
      onOpenChange={setOpen}
      billingHref={management.data?.managementUrl ?? COACH_PLANS_PATH}
      languages={languagesOffered()}
      selected={language}
      onChoose={(next) => void choose(next)}
      error={error}
      onSignOut={onSignOut}
    />
  );
}
