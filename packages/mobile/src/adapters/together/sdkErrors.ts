import type { TogetherLanEvent } from "../../../modules/together-lan";

/** One failure in the native SDK's own terms: an NSError or a Play services status. */
export interface TogetherSdkError {
  /** `lan` or `nearby`. */
  transport: string;
  /** "com.google.nearby…", "Network.NWError", "NearbyConnections.Status" … */
  domain: string;
  code: number | string;
}

export interface TogetherSdkErrors {
  /** Errors since the last `clear`, oldest first. */
  recent(): readonly TogetherSdkError[];
  clear(): void;
}

const LIMIT = 6;

/**
 * Remembers what the SDKs said while an attempt runs, so a failed join can be
 * reported with the SDK's domain and code and not only this app's own word
 * for it (PER-249). Both native modules put `domain` and `errorCode` on the
 * `log` event of a failure; nothing else is kept.
 */
export class TogetherSdkErrorLog implements TogetherSdkErrors {
  private entries: TogetherSdkError[] = [];
  observe(
    transport: string,
    event: Extract<TogetherLanEvent, { type: "log" }>,
  ): void {
    const domain = event.data?.domain;
    const code = event.data?.errorCode;
    if (
      typeof domain !== "string" ||
      (typeof code !== "number" && typeof code !== "string")
    )
      return;
    this.entries.push({ transport, domain, code });
    if (this.entries.length > LIMIT) this.entries.shift();
  }
  recent() {
    return [...this.entries];
  }
  clear() {
    this.entries = [];
  }
}
