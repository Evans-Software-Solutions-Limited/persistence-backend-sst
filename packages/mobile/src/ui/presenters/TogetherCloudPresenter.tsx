/** Known server states get actionable product copy; unknown backend strings stay private. */
export function togetherCloudErrorCopy(error?: string): string | null {
  if (!error) return null;
  const code = error.toLowerCase().replaceAll("_", "-");
  if (code === "session-full" || code === "full")
    return "All four places are occupied. A place becomes available when an athlete leaves or the host removes them.";
  if (/ineligible|entitlement|subscription|paid-required/.test(code))
    return "Every athlete needs a qualifying paid subscription. You can keep logging your own workout.";
  if (code === "invalid-schema")
    return "This workout could not be shared in its current format. Continue personally to keep and finish your logged work.";
  if (/pending-approval|join-pending|approval-required/.test(code))
    return "Waiting for host approval. Your personal workout remains available.";
  if (/rejected|declined/.test(code))
    return "The host declined your request. Keep training on your own or ask for another session.";
  if (/removed/.test(code))
    return "You were removed from this session. Your own workout remains available for logging, review and saving.";
  if (/network|timeout|offline/.test(code))
    return "Remote sharing needs internet. Reconnect to check delivery; your changes remain on this device and personal logging is available.";
  if (/conflict|stale/.test(code))
    return "The session changed. Refresh and review the latest state before trying again. Your own workout remains on this device.";
  if (/unauthorized|cloud-account/.test(code))
    return "Sign in to the account that owns this workout to reconnect. Your local workout is retained.";
  if (/forbidden|permission/.test(code))
    return "This sharing action is no longer authorized. Refresh the session to check current permission; your own workout remains available.";
  if (/expired|invalid-invite/.test(code))
    return "This invitation is unavailable or expired. Ask the host for a new invitation.";
  if (/not-found|join-unavailable|closed/.test(code))
    return "This session is no longer available to join. Your own workout remains available.";
  return null;
}
