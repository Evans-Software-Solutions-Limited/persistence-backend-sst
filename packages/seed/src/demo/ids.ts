/**
 * Demo-row identity (staging demo seed).
 *
 * Every row the demo seed writes gets a deterministic id derived from a
 * stable key, so a re-run writes the same ids instead of new rows. The ids
 * also carry a marker that no real row can carry, so `--reset` can find
 * exactly the demo rows and nothing else:
 *
 *   dec0de00-xxxx-0xxx-8xxx-xxxxxxxxxxxx
 *
 * - The first 32 bits are the fixed prefix `dec0de00`.
 * - The version nibble is `0`. Postgres `gen_random_uuid()` and the apps'
 *   `crypto.randomUUID()` only make version-4 ids (and v7 ids carry a 7), so
 *   no id the product generates can ever match, whatever its random bits.
 * - The variant nibble is `8` (RFC 4122 variant), so the value is a valid uuid.
 *
 * The nil uuid (the catalogue's system user) has version 0 too, but not the
 * prefix, so it never matches either.
 */

import { createHash } from "node:crypto";

export const DEMO_ID_PREFIX = "dec0de00";

/** `LIKE` pattern for a demo id's text form (`_` = any single character). */
export const DEMO_ID_LIKE = "dec0de00-____-0___-8___-____________";

/** Range bounds, so the marker filter can use a primary-key index. */
export const DEMO_ID_MIN = "dec0de00-0000-0000-0000-000000000000";
export const DEMO_ID_MAX = "dec0de00-ffff-ffff-ffff-ffffffffffff";

const DEMO_ID_RE =
  /^dec0de00-[0-9a-f]{4}-0[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/;

/** The deterministic demo id for a stable key. */
export function demoId(key: string): string {
  const h = createHash("sha256")
    .update(`persistence-demo:${key}`)
    .digest("hex");
  return `${DEMO_ID_PREFIX}-${h.slice(0, 4)}-0${h.slice(4, 7)}-8${h.slice(7, 10)}-${h.slice(10, 22)}`;
}

/**
 * A stable, ordinary (version-4 shaped) uuid for a value that is not a row
 * id, such as a coach-session series id. Deliberately NOT demo-marked: the
 * runner treats every demo-marked value as a reference to a demo row.
 */
export function stableUuid(key: string): string {
  const h = createHash("sha256")
    .update(`persistence-demo-value:${key}`)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** True only for ids minted by {@link demoId}. */
export function isDemoId(value: unknown): value is string {
  return typeof value === "string" && DEMO_ID_RE.test(value);
}

/** A deterministic integer in [0, 2^32) for a key (for stable variety). */
export function hashInt(key: string): number {
  return createHash("sha256").update(key).digest().readUInt32BE(0);
}

/** A deterministic float in [0, 1) for a key. */
export function hashUnit(key: string): number {
  return hashInt(key) / 2 ** 32;
}
