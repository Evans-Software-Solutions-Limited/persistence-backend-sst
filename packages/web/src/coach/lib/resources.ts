import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed, type ServerFieldMap } from "@/lib/form";
import { displayLocale, fixedNumber } from "@/lib/locale";
import { isCoachApiError } from "../api/coachApi";
import type { ClientResource, CoachResource } from "../api/types";

/**
 * Resources (PER-143: C3.7 client tab, C5b Library → Resources). Pure
 * helpers and the two react-hook-form schemas (Add link, Upload).
 *
 * Limits mirror the API (`coaching/resources/resourceRepository.ts` and the
 * `resource` upload rule in `media/privateMediaRepository.ts`): titles 1–120
 * characters, https links up to 2,000, files PDF / JPEG / PNG up to 25 MB.
 * The server keeps the final say; its 422s land on these fields.
 */

export const RESOURCE_TITLE_MAX = 120;
export const RESOURCE_URL_MAX = 2000;
export const RESOURCE_FILE_MAX_BYTES = 25 * 1024 * 1024;
export const RESOURCE_FILE_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;
export const RESOURCE_FILE_ACCEPT = RESOURCE_FILE_TYPES.join(",");

/** The library filter chips the API can answer (All · Files · Links). */
export type ResourceFilter = "all" | "file" | "link";

export function typeLabel(r: Pick<CoachResource, "kind" | "mime">): string {
  if (r.kind === "link") return t("webCoachTools:resources.link");
  if (r.mime === "application/pdf") return "PDF";
  if (r.mime?.startsWith("image/")) return t("webCoachTools:resources.image");
  return t("webCoachTools:resources.file");
}

/** "2.4 MB", "840 KB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${mb >= 10 ? Math.round(mb) : fixedNumber(mb, 1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The link's host, without `www.`; the raw text when it won't parse. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** C5b Type column: "PDF · 2.4 MB", "Image · 840 KB", "Link · studio.com". */
export function resourceMeta(r: CoachResource): string {
  if (r.kind === "link") {
    return r.url
      ? t("webCoachTools:resources.linkMeta", { host: hostOf(r.url) })
      : t("webCoachTools:resources.link");
  }
  const type = typeLabel(r);
  return r.bytes ? `${type} · ${formatBytes(r.bytes)}` : type;
}

/** "20 Oct". */
export function dayMonth(iso: string): string {
  return new Date(iso).toLocaleDateString(displayLocale("en-GB"), {
    day: "numeric",
    month: "short",
  });
}

/** C3.7 row: "PDF · shared 20 Oct". */
export function sharedLine(cr: ClientResource): string {
  return t("webCoachTools:resources.sharedLine", {
    type: typeLabel(cr.resource),
    date: dayMonth(cr.assignedAt),
  });
}

/** The C3.7 pill. The API stamps the first open only, so no count. */
export function openedLabel(cr: Pick<ClientResource, "openedAt">): string {
  return cr.openedAt
    ? t("webCoachTools:resources.opened")
    : t("webCoachTools:resources.notOpened");
}

/** How many names the C5b "Shared with" column shows before "+N". */
export const SHARED_WITH_SHOWN = 2;

/**
 * C5b "Shared with" (PER-155): "Sam, Lena +3", "Sam", or "Not shared".
 * `clientIds` come from the API newest first; `nameOf` finds a client's
 * name in the roster. Anyone the roster doesn't know (yet) still counts in
 * the "+N", and with no names at all it reads "3 clients".
 */
export function sharedWithLabel(
  clientIds: readonly string[],
  nameOf: (clientId: string) => string | null,
): string {
  if (clientIds.length === 0) return t("webCoachTools:say.notShared");
  const names = clientIds
    .map(nameOf)
    .filter((n): n is string => !!n)
    .slice(0, SHARED_WITH_SHOWN)
    .map(firstName);
  if (names.length === 0) {
    return t("webCoachTools:resources.clientCount", {
      count: clientIds.length,
    });
  }
  const more = clientIds.length - names.length;
  return more > 0 ? `${names.join(", ")} +${more}` : names.join(", ");
}

/** The side panel's "Shared with": every known full name, then "+N". */
export function sharedWithFull(
  clientIds: readonly string[],
  nameOf: (clientId: string) => string | null,
): string {
  if (clientIds.length === 0) {
    return t("webCoachTools:resources.notSharedYet");
  }
  const names = clientIds.map(nameOf).filter((n): n is string => !!n);
  const more = clientIds.length - names.length;
  if (names.length === 0) {
    return t("webCoachTools:resources.clientCount", {
      count: clientIds.length,
    });
  }
  return more > 0 ? `${names.join(", ")} +${more}` : names.join(", ");
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function matches(r: CoachResource, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    r.title.toLowerCase().includes(q) ||
    (r.url ? hostOf(r.url).toLowerCase().includes(q) : false)
  );
}

export function filterLibrary(
  library: readonly CoachResource[],
  query: string,
  filter: ResourceFilter,
): CoachResource[] {
  return library.filter(
    (r) => (filter === "all" || r.kind === filter) && matches(r, query),
  );
}

export function countByKind(library: readonly CoachResource[]) {
  return {
    all: library.length,
    file: library.filter((r) => r.kind === "file").length,
    link: library.filter((r) => r.kind === "link").length,
  };
}

/** The picker (C3.7a/c): library resources this client doesn't have yet. */
export function pickable(
  library: readonly CoachResource[],
  assigned: readonly ClientResource[],
  query: string,
): CoachResource[] {
  const have = new Set(assigned.map((a) => a.resource.id));
  return library.filter((r) => !have.has(r.id) && matches(r, query));
}

/** A file's name without its extension, as a starting title. */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").trim();
  return (base || name).slice(0, RESOURCE_TITLE_MAX);
}

/**
 * The API's answer as one line for a banner. 403 `resources_off` (C3.9
 * switched off, PER-150) says so plainly; offline says a connection is
 * needed.
 */
export function resourceError(
  e: unknown,
  clientFirst: string | null,
  fallback: string,
): string {
  if (isCoachApiError(e)) {
    if (e.code === "resources_off") {
      return clientFirst
        ? t("webCoachTools:resources.offNamed", { name: clientFirst })
        : t("webCoachTools:resources.offSome");
    }
    if (e.offline) return t("webCoachTools:say.offlineRetry");
    return e.message;
  }
  return fallback;
}

// ─── Add link (react-hook-form) ──────────────────────────────────────────────

export interface LinkFormValues {
  title: string;
  url: string;
}

// Called when a message is shown, so it is in the language in use then.
export const titleMessage = () =>
  t("webCoachTools:resources.titleMessage", { max: RESOURCE_TITLE_MAX });
export const urlMessage = () => t("webCoachTools:resources.urlMessage");

export const linkSchema = Type.Object({
  title: Type.String({
    minLength: 1,
    maxLength: RESOURCE_TITLE_MAX,
    errorMessage: titleMessage,
  }),
  url: Type.String({
    pattern: String.raw`^[Hh][Tt][Tt][Pp][Ss]://[^\s/?#]+\S*$`,
    maxLength: RESOURCE_URL_MAX,
    errorMessage: urlMessage,
  }),
});

export const linkResolver = schemaResolver<LinkFormValues>(linkSchema, {
  prepare: trimmed,
});

export const linkServerFields = (): ServerFieldMap<LinkFormValues> => ({
  title: { field: "title", message: titleMessage() },
  url: { field: "url", message: urlMessage() },
});

// ─── Upload (react-hook-form) ────────────────────────────────────────────────

export interface UploadFormValues {
  title: string;
  file: File | null;
}

export const fileMissing = () => t("webCoachTools:resources.fileMissing");
export const fileTypeMessage = () => t("webCoachTools:resources.fileType");
export const fileSizeMessage = () => t("webCoachTools:resources.fileSize");

export const uploadSchema = Type.Object({
  title: Type.String({
    minLength: 1,
    maxLength: RESOURCE_TITLE_MAX,
    errorMessage: titleMessage,
  }),
  file: Type.Unknown(),
});

/** The file rules a JSON schema can't say about a `File`. */
export function fileProblem(file: File | null): string | undefined {
  if (!file) return fileMissing();
  if (!(RESOURCE_FILE_TYPES as readonly string[]).includes(file.type)) {
    return fileTypeMessage();
  }
  if (file.size < 1 || file.size > RESOURCE_FILE_MAX_BYTES) {
    return fileSizeMessage();
  }
  return undefined;
}

export const uploadResolver = schemaResolver<UploadFormValues>(uploadSchema, {
  prepare: trimmed,
  refine: (v: UploadFormValues) => ({ file: fileProblem(v.file) }),
});

export const uploadServerFields = (): ServerFieldMap<UploadFormValues> => ({
  title: { field: "title", message: titleMessage() },
  contentType: { field: "file", message: fileTypeMessage() },
  bytes: { field: "file", message: fileSizeMessage() },
  mediaId: {
    field: "file",
    message: t("webCoachTools:resources.uploadUnfinished"),
  },
});
