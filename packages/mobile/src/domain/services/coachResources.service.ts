import { currentLanguage, formatNumber, t } from "@persistence/i18n";
import type {
  AthleteResource,
  ClientResource,
  CoachResource,
  ResourceKind,
} from "@/domain/models/coachResources";
import { dayAndMonth } from "@/domain/services/coachForms.service";

/**
 * PER-143: pure helpers for the resources screens (coach C3.7b/c, Library →
 * Resources, the athlete's Coach tab). Limits mirror the API: titles 1–120,
 * https links up to 2,000, files PDF / JPEG / PNG up to 25 MB (the phone
 * uploads images only, through the app's photo picker).
 */

export const RESOURCE_TITLE_MAX = 120;
export const RESOURCE_URL_MAX = 2000;
export const RESOURCE_FILE_MAX_BYTES = 25 * 1024 * 1024;

export function isLocalResourceId(id: string): boolean {
  return id.startsWith("local-");
}

export function typeLabel(r: { kind: ResourceKind; mime: string | null }) {
  if (r.kind === "link") return t("coachTools:resources.type.link");
  if (r.mime === "application/pdf") return "PDF";
  if (r.mime?.startsWith("image/")) return t("coachTools:resources.type.image");
  // PER-191 (C3.7b "Video · shared 20 Oct"): a video file reads Video.
  if (r.mime?.startsWith("video/")) return t("coachTools:resources.type.video");
  return t("coachTools:resources.type.file");
}

/** "2.4 MB", "840 KB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    const digits = mb >= 10 ? 0 : 1;
    return `${formatNumber(mb, currentLanguage(), {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The link's host without `www.`; the raw text when it won't parse. */
export function hostOf(url: string): string {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(url.trim());
  return m ? m[1]!.replace(/^www\./i, "").toLowerCase() : url;
}

/** "PDF · 2.4 MB", "Image · 840 KB", "Link · studio.com". */
export function resourceMeta(r: {
  kind: ResourceKind;
  mime: string | null;
  bytes: number | null;
  url: string | null;
}): string {
  const type = typeLabel(r);
  if (r.kind === "link") return r.url ? `${type} · ${hostOf(r.url)}` : type;
  return r.bytes ? `${type} · ${formatBytes(r.bytes)}` : type;
}

/** "20 Oct". */
export function dayMonth(iso: string): string {
  return dayAndMonth(new Date(iso));
}

/** C3.7b row: "PDF · shared 20 Oct". */
export function sharedLine(cr: ClientResource): string {
  return t("coachTools:resources.shared", {
    type: typeLabel(cr.resource),
    date: dayMonth(cr.assignedAt),
  });
}

/**
 * C3.7b's pill: "Not opened", "Opened", or "Opened 3 times" once the client
 * opened it more than once (PER-191; an older server sends no count).
 */
export function openedLabel(r: {
  openedAt: string | null;
  openCount?: number;
}): string {
  if (!r.openedAt) return t("coachTools:resources.notOpened");
  const n = r.openCount ?? 1;
  return n > 1
    ? t("coachTools:resources.openedTimes", { number: n })
    : t("coachTools:resources.opened");
}

export function matchesQuery(
  r: { title: string; url: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    r.title.toLowerCase().includes(q) ||
    (r.url ? hostOf(r.url).includes(q) : false)
  );
}

/** The C3.7c picker: library resources this client doesn't have yet. */
export function pickable(
  library: readonly CoachResource[],
  assigned: readonly ClientResource[],
  query: string,
): CoachResource[] {
  const have = new Set(assigned.map((a) => a.resource.id));
  return library.filter((r) => !have.has(r.id) && matchesQuery(r, query));
}

/** The athlete's resources from one coach, newest first. */
export function resourcesFromCoach(
  all: readonly AthleteResource[],
  trainerId: string,
): AthleteResource[] {
  return all
    .filter((r) => r.coach.id === trainerId)
    .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
}

/** A file link the API gave out is still good for another 30 s. */
export function fileLinkUsable(r: AthleteResource, now: Date): boolean {
  if (!r.url) return false;
  if (r.kind === "link" || !r.urlExpiresAt) return true;
  return new Date(r.urlExpiresAt).getTime() - now.getTime() > 30_000;
}

export function resourcesOffMessage(clientFirst: string | null): string {
  return clientFirst
    ? t("coachTools:resources.offNamed", { name: clientFirst })
    : t("coachTools:resources.offSome");
}

/** The file name without its extension, else "Image 26 Nov". */
export function defaultImageTitle(fileName: string | null, now: Date): string {
  const base = fileName?.replace(/\.[^.]+$/, "").trim();
  return (
    base ||
    t("coachTools:resources.imageDated", { date: dayMonth(now.toISOString()) })
  ).slice(0, RESOURCE_TITLE_MAX);
}

/** How many names Library → Resources shows before "+N" (PER-155). */
export const SHARED_WITH_SHOWN = 2;

/**
 * Library → Resources "Shared with" (PER-155): "Shared with Sam, Lena +3",
 * or "Not shared yet". `clientIds` come newest first; `nameOf` finds a
 * client's name in the cached client list. Anyone it doesn't know yet still
 * counts in the "+N". No open counts (Brad, 29 Nov).
 */
export function sharedWithLine(
  clientIds: readonly string[],
  nameOf: (clientId: string) => string | null,
): string {
  if (clientIds.length === 0) return t("coachTools:resources.notShared");
  const names = clientIds
    .map(nameOf)
    .filter((n): n is string => !!n)
    .slice(0, SHARED_WITH_SHOWN)
    .map((n) => n.trim().split(/\s+/)[0] || n);
  if (names.length === 0) {
    return t("coachTools:resources.sharedWithCount", {
      count: clientIds.length,
    });
  }
  const more = clientIds.length - names.length;
  const list = names.join(", ");
  return more > 0
    ? t("coachTools:resources.sharedWithMore", { names: list, number: more })
    : t("coachTools:resources.sharedWith", { names: list });
}
