import { Platform } from "react-native";
import { parsePolicy, type AppVersionPolicy } from "./policy";

/**
 * The server's minimum versions. Nothing is kept for later: a phone that can't
 * reach the server can't download an update either, so it isn't asked to.
 *
 * The phone's own OS version goes with the request, so the server never asks
 * for a release this phone can't install (PER-164).
 */
export async function fetchPolicy(
  environment: string,
  signal: AbortSignal,
): Promise<AppVersionPolicy> {
  const response = await fetch(`${environment.replace(/\/$/, "")}/app-policy`, {
    signal,
    headers: {
      Accept: "application/json",
      "X-App-Platform": Platform.OS,
      "X-OS-Version": String(Platform.Version),
    },
  });
  if (!response.ok) throw new Error("policy-unavailable");
  const policy = parsePolicy(await response.json());
  if (!policy || signal.aborted) throw new Error("invalid-policy");
  return policy;
}
