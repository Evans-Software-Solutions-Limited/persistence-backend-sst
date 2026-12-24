import { t } from "@persistence/i18n";

/** Known server states get actionable product copy; unknown backend strings stay private. */
export function togetherCloudErrorCopy(error?: string): string | null {
  if (!error) return null;
  const code = error.toLowerCase().replaceAll("_", "-");
  if (code === "session-full" || code === "full")
    return t("together:error.full");
  if (/ineligible|entitlement|subscription|paid-required/.test(code))
    return t("together:error.paidKeep");
  if (code === "invalid-schema") return t("together:error.format");
  if (/pending-approval|join-pending|approval-required/.test(code))
    return t("together:error.waitingHost");
  if (/rejected|declined/.test(code)) return t("together:error.declined");
  if (/removed/.test(code)) return t("together:error.removed");
  if (/network|timeout|offline/.test(code)) return t("together:error.internet");
  if (/conflict|stale/.test(code)) return t("together:error.changed");
  if (/unauthorized|cloud-account/.test(code))
    return t("together:error.account");
  if (/forbidden|permission/.test(code)) return t("together:error.notAllowed");
  if (/expired|invalid-invite/.test(code))
    return t("together:error.invitation");
  if (/not-found|join-unavailable|closed/.test(code))
    return t("together:error.closed");
  return null;
}
