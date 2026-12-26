import { isOsVersion } from "./versions";

/**
 * The iOS release each Darwin kernel shipped with. From iOS 16 their minor
 * versions match too: Darwin 22.4 is iOS 16.4.
 * https://en.wikipedia.org/wiki/Darwin_(operating_system)
 */
const IOS_BY_DARWIN: Record<number, number> = {
  22: 16,
  23: 17,
  24: 18,
  25: 26,
  27: 27,
};

/**
 * The iOS version of the phone asking, or null when it isn't an iPhone or
 * can't be told (PER-164).
 *
 * 1.4.0 and later say so. 1.1.3 to 1.3.0 send only iOS's own User-Agent,
 * "Persistence/1 CFNetwork/3826.500.131 Darwin/24.5.0". Kernels not listed
 * above count as unknown; the older ones can't run 1.4.0 anyway.
 */
export function iosVersionOf(headers: Headers): string | null {
  const platform = headers.get("x-app-platform");
  if (platform !== null) {
    const version = headers.get("x-os-version");
    return platform === "ios" && isOsVersion(version) ? version : null;
  }
  const kernel = /\bCFNetwork\/[\d.]+ Darwin\/(\d{1,3})\.(\d{1,3})\b/.exec(
    headers.get("user-agent") ?? "",
  );
  const ios = kernel && IOS_BY_DARWIN[Number(kernel[1])];
  return ios ? `${ios}.${Number(kernel[2])}` : null;
}
