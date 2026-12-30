import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Language } from "@persistence/i18n";
import { COACH_PLANS_PATH } from "@/lib/coachPlans";
import { languagesOffered } from "@/lib/language";
import { useLanguage } from "@/lib/useT";
import { COACH_NETWORK_MODE } from "../hooks/coachQueries";
import { initials } from "../lib/people";
import { useYouApi, youKeys } from "../you/api";
import { AccountMenu } from "./AccountMenu";

/** The rail footer's menu (canvas W2, PER-246). */
export function AccountMenuContainer({
  name,
  onChoose,
  error,
  onSignOut,
}: {
  name: string;
  /** From `useCoachLanguage`. */
  onChoose: (language: Language) => void;
  error: string | null;
  onSignOut: () => void;
}) {
  const api = useYouApi();
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  // As on the You place: no link (or a failed read) keeps the plans page. A
  // website plan is cancelled on the You place itself.
  const management = useQuery({
    queryKey: youKeys.management,
    queryFn: () => api.management(),
    enabled: open,
    networkMode: COACH_NETWORK_MODE,
    staleTime: 5 * 60_000,
    retry: false,
  });

  return (
    <AccountMenu
      name={name}
      initials={initials(name)}
      open={open}
      onOpenChange={setOpen}
      billingHref={
        management.data?.link?.managementUrl ??
        (management.data?.webPlan ? "/coach/you" : COACH_PLANS_PATH)
      }
      languages={languagesOffered()}
      selected={language}
      onChoose={onChoose}
      error={error}
      onSignOut={onSignOut}
    />
  );
}
