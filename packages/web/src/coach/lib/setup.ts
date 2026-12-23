import { t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import type {
  ClientProfileDetail,
  CoachForm,
  CoachResource,
  FormSchedule,
  Invite,
  MealPlan,
  RuleOverride,
  SetupItem,
  SetupSection,
} from "../api/types";
import { firstName } from "./people";
import {
  effectiveRule,
  ruleDetail,
  ruleSummary,
  type WEEKDAYS,
} from "./schedule";

/**
 * The C11 set-up checklist: which sections the web shows, their labels and
 * the one-line summaries used on the checklist (C11b) and on the invited
 * client's Overview (C11d). Pure functions over the profile and the coach's
 * library.
 */

/**
 * Sections with a web editor, in the canvas order (C11b "6 of 7"). Programme
 * has one since PER-152; Resources since PER-209, picking from the coach's
 * Resources library (PER-143). A section that still answers 422
 * `section_unavailable` is hidden at run time too.
 */
export const WEB_SECTIONS: readonly SetupSection[] = [
  "starter_form",
  "repeating_form",
  "programme",
  "nutrition_target",
  "meal_plan",
  "resource",
  "welcome_message",
];

const SECTION_TITLE_KEY = {
  starter_form: "webCoach:setup.sectionTitle.starterForm",
  repeating_form: "webCoach:setup.sectionTitle.repeatingForm",
  programme: "webCoach:say.programme",
  nutrition_target: "webCoach:setup.sectionTitle.nutritionTarget",
  meal_plan: "webCoach:say.mealPlan",
  resource: "webCoach:say.resources",
  welcome_message: "webCoach:setup.sectionTitle.welcomeMessage",
} as const satisfies Record<SetupSection, string>;

export function sectionTitle(section: SetupSection): string {
  return t(SECTION_TITLE_KEY[section]);
}

// The Resources editor's states (PER-209).
export const libraryLoading = () => t("webCoach:setup.libraryLoading");
export const libraryFailedText = () => t("webCoach:setup.libraryFailed");
export const resourceStale = () => t("webCoach:setup.resourceStale");

/** The coach's library, looked up by id. */
export interface Library {
  forms: Map<string, CoachForm>;
  schedules: Map<string, FormSchedule>;
  plans: Map<string, MealPlan>;
  /** PER-152: the coach's programmes, for the Programme section. */
  programmes?: Map<string, SetupProgramme>;
  /** PER-209: the coach's resources, for the Resources section. */
  resources?: Map<string, CoachResource>;
}

/** What the set-up step shows of a programme. */
export interface SetupProgramme {
  id: string;
  name: string;
  durationWeeks: number | null;
  daysPerWeek: number;
  workoutCount: number;
}

export function emptyLibrary(): Library {
  return { forms: new Map(), schedules: new Map(), plans: new Map() };
}

export function buildLibrary(
  forms: CoachForm[] | undefined,
  schedules: FormSchedule[] | undefined,
  plans: MealPlan[] | undefined,
  programmes?: SetupProgramme[],
  resources?: CoachResource[],
): Library {
  return {
    forms: new Map((forms ?? []).map((f) => [f.id, f])),
    schedules: new Map((schedules ?? []).map((s) => [s.id, s])),
    plans: new Map((plans ?? []).map((p) => [p.id, p])),
    programmes: new Map((programmes ?? []).map((p) => [p.id, p])),
    // Left out until the library has loaded, so "not loaded" never reads as
    // "gone from the library".
    resources: resources && new Map(resources.map((r) => [r.id, r])),
  };
}

/** A set-up resource's title; "Resource" once it has left the library. */
export function resourceTitle(lib: Library, id: string | null): string {
  return (id && lib.resources?.get(id)?.title) || t("webCoach:setup.resource");
}

/**
 * The set-up resources the API still accepts: the coach's own, not archived.
 * The server rejects the whole section for one archived or deleted refId, so
 * a save sends only these (renumbered). Call only once the library has
 * loaded.
 */
export function liveResourceItems(
  items: SetupItem[],
  resources: readonly CoachResource[],
): SetupItem[] {
  const live = new Set(resources.filter((r) => !r.archivedAt).map((r) => r.id));
  return items
    .filter((i) => i.refId !== null && live.has(i.refId))
    .map((i, n) => ({ ...i, sortOrder: n }));
}

/**
 * The set-up resources that will reach the client: once the library has
 * loaded, an item no longer in it (archived or deleted) is left out, as the
 * save and `materialise` leave it out. Before then, all of them.
 */
export function sendableResources(
  items: SetupItem[],
  lib: Library,
): SetupItem[] {
  const library = lib.resources;
  return library
    ? items.filter(
        (i) =>
          i.refId !== null &&
          !!library.get(i.refId) &&
          !library.get(i.refId)?.archivedAt,
      )
    : items;
}

/**
 * A section's items that count as set: for Resources, only the picks that
 * will reach the client (`sendableResources`), so a row of stale picks reads
 * as not added everywhere (tick, count, Overview "+ Add").
 */
export function setItems(
  section: SetupSection,
  items: SetupItem[],
  lib: Library,
): SetupItem[] {
  return section === "resource" ? sendableResources(items, lib) : items;
}

export function programmeTitle(lib: Library, id: string | null): string {
  return (id && lib.programmes?.get(id)?.name) || t("webCoach:say.programme");
}

/** "12 wk · 4 a week · 4 workouts" / "Ongoing · 3 a week · 3 workouts". */
export function programmeMeta(p: SetupProgramme | undefined): string {
  if (!p) return "";
  const length =
    p.durationWeeks === null
      ? t("webCoach:say.ongoing")
      : t("webCoach:setup.weeksShort", { weeks: p.durationWeeks });
  return [
    length,
    t("webCoach:setup.aWeek", { days: p.daysPerWeek }),
    t("webCoach:setup.workoutCount", { count: p.workoutCount }),
  ].join(" · ");
}

export function itemsOf(
  detail: Pick<ClientProfileDetail, "setup">,
  section: SetupSection,
): SetupItem[] {
  return [...(detail.setup[section] ?? [])].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
}

export const formatKcal = (n: number) =>
  new Intl.NumberFormat(displayLocale("en-GB"), {
    maximumFractionDigits: 0,
  }).format(n);

function truncate(text: string, max: number): string {
  const flat = text.trim().replace(/\s+/g, " ");
  return flat.length <= max ? flat : `${flat.slice(0, max).trimEnd()}…`;
}

/** The welcome message, cut short, in quotes. */
function quotedWelcome(item: SetupItem, max: number): string {
  const text = String((item.config.text as string | undefined) ?? "");
  return t("webCoach:setup.quoted", { text: truncate(text, max) });
}

export function formTitle(lib: Library, formId: string | null): string {
  return (formId && lib.forms.get(formId)?.title) || t("webCoach:setup.form");
}

export function scheduleTitle(lib: Library, scheduleId: string | null): string {
  const schedule = scheduleId ? lib.schedules.get(scheduleId) : undefined;
  return schedule ? formTitle(lib, schedule.formId) : t("webCoach:say.checkIn");
}

export function targetNumbers(item: SetupItem | undefined) {
  if (!item) return null;
  const c = item.config;
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  const kcal = num(c.dailyKcal);
  if (kcal === null) return null;
  return {
    dailyKcal: kcal,
    proteinG: num(c.proteinG) ?? 0,
    carbsG: num(c.carbsG) ?? 0,
    fatG: num(c.fatG) ?? 0,
  };
}

/** The checklist line under each section (C11b). */
export function checklistSummary(
  section: SetupSection,
  items: SetupItem[],
  lib: Library,
  clientName: string,
): string {
  if (items.length === 0) return t("webCoach:setup.notAdded");
  const name = firstName(clientName);
  switch (section) {
    case "starter_form":
      return t("webCoach:setup.formsOnJoin", { count: items.length, name });
    case "repeating_form": {
      if (items.length > 1)
        return t("webCoach:setup.checkinCount", { count: items.length });
      const schedule = items[0].refId
        ? lib.schedules.get(items[0].refId)
        : undefined;
      return schedule
        ? ruleSummary(
            effectiveRule(schedule, items[0].config.override as RuleOverride),
          )
        : scheduleTitle(lib, items[0].refId);
    }
    case "nutrition_target": {
      const target = targetNumbers(items[0]);
      return target
        ? t("webCoach:setup.targetsShort", {
            kcal: formatKcal(target.dailyKcal),
            protein: formatKcal(target.proteinG),
          })
        : t("webCoach:setup.targetsAdded");
    }
    case "meal_plan":
      return items.length === 1
        ? (lib.plans.get(items[0].refId ?? "")?.name ??
            t("webCoach:setup.planCount", { count: 1 }))
        : t("webCoach:setup.planCount", { count: items.length });
    case "programme":
      return items.length === 1
        ? programmeTitle(lib, items[0].refId)
        : t("webCoach:setup.programmeCount", { count: items.length });
    case "resource": {
      const live = sendableResources(items, lib).length;
      return live > 0
        ? t("webCoach:setup.resourceCount", { count: live })
        : t("webCoach:setup.notAdded");
    }
    case "welcome_message":
      return quotedWelcome(items[0], 25);
  }
}

/** The fuller line on the invited client's Overview (C11d). */
export function overviewSummary(
  section: SetupSection,
  items: SetupItem[],
  lib: Library,
): string {
  if (items.length === 0) return t("webCoach:setup.notAdded");
  switch (section) {
    case "starter_form":
      return items.map((i) => formTitle(lib, i.refId)).join(" · ");
    case "repeating_form":
      return items
        .map((i) => {
          const s = i.refId ? lib.schedules.get(i.refId) : undefined;
          return s
            ? ruleDetail(effectiveRule(s, i.config.override as RuleOverride))
            : scheduleTitle(lib, i.refId);
        })
        .join(" · ");
    case "nutrition_target": {
      const target = targetNumbers(items[0]);
      return target
        ? t("webCoach:setup.targetsFull", {
            kcal: formatKcal(target.dailyKcal),
            protein: formatKcal(target.proteinG),
            carbs: formatKcal(target.carbsG),
            fat: formatKcal(target.fatG),
          })
        : t("webCoach:setup.targetsAdded");
    }
    case "meal_plan":
      return items
        .map(
          (i) =>
            lib.plans.get(i.refId ?? "")?.name ?? t("webCoach:say.mealPlan"),
        )
        .join(" · ");
    case "programme":
      return items.map((i) => programmeTitle(lib, i.refId)).join(" · ");
    case "resource":
      // Library not loaded yet (or failed): count them rather than guess.
      return lib.resources
        ? sendableResources(items, lib)
            .map((i) => resourceTitle(lib, i.refId))
            .join(" · ") || t("webCoach:setup.notAdded")
        : t("webCoach:setup.resourceCount", { count: items.length });
    case "welcome_message":
      return quotedWelcome(items[0], 48);
  }
}

/** Overview row title: a single check-in shows its form's name. */
export function overviewTitle(
  section: SetupSection,
  items: SetupItem[],
  lib: Library,
): string {
  if (section === "repeating_form" && items.length === 1) {
    return scheduleTitle(lib, items[0].refId);
  }
  return sectionTitle(section);
}

export function checklistCount(
  detail: Pick<ClientProfileDetail, "setup">,
  sections: readonly SetupSection[],
  lib: Library = emptyLibrary(),
): { done: number; total: number } {
  return {
    done: sections.filter(
      (s) => setItems(s, detail.setup[s] ?? [], lib).length > 0,
    ).length,
    total: sections.length,
  };
}

// ─── Invite state ────────────────────────────────────────────────────────────

export type InviteState = "none" | "active" | "expired" | "used";

export function inviteState(
  invite: Pick<Invite, "status" | "expiresAt"> | null | undefined,
  now: number = Date.now(),
): InviteState {
  if (!invite) return "none";
  if (invite.status === "used") return "used";
  if (invite.status === "expired") return "expired";
  const t = new Date(invite.expiresAt).getTime();
  return !Number.isNaN(t) && t <= now ? "expired" : "active";
}

/** Same rule for the roster's summary rows. */
export function summaryInviteState(
  status: "active" | "used" | "expired" | "not_sent",
  expiresAt: string | null,
  now: number = Date.now(),
): InviteState {
  if (status === "not_sent") return "none";
  return inviteState({ status, expiresAt: expiresAt ?? "" }, now);
}

// ─── Forms ───────────────────────────────────────────────────────────────────

const QUESTION_TYPE_KEY = {
  short_text: "webCoach:setup.questionType.shortText",
  long_text: "webCoach:setup.questionType.longText",
  number: "webCoach:setup.questionType.number",
  scale: "webCoach:setup.questionType.scale",
  single_choice: "webCoach:setup.questionType.singleChoice",
  multiple_choice: "webCoach:setup.questionType.multipleChoice",
  photo: "webCoach:setup.questionType.photo",
  yes_no: "webCoach:setup.questionType.yesNo",
} as const;

export function questionTypeLabel(type: string): string {
  return Object.hasOwn(QUESTION_TYPE_KEY, type)
    ? t(QUESTION_TYPE_KEY[type as keyof typeof QUESTION_TYPE_KEY])
    : type;
}

export function questionCount(form: CoachForm | undefined): number {
  return form?.version?.questions.length ?? 0;
}

/** "14 questions · about 7 min": roughly 30 seconds a question. */
export function formMeta(form: CoachForm | undefined): string {
  const n = questionCount(form);
  const mins = Math.max(1, Math.round(n / 2));
  return [
    t("webCoach:setup.questionCount", { count: n }),
    t("webCoach:setup.aboutMinutes", { minutes: mins }),
  ].join(" · ");
}

export function planMeta(plan: MealPlan | undefined): string {
  if (!plan) return "";
  return [
    t("webCoach:setup.mealCount", { count: plan.meals.length }),
    t("webCoach:setup.aboutKcal", { kcal: formatKcal(plan.totals.kcal) }),
  ].join(" · ");
}

// ─── Invite step (C11c) ──────────────────────────────────────────────────────

/** "When Lena accepts, they get": one line per thing that is ready. */
export function readyLines(
  detail: Pick<ClientProfileDetail, "setup">,
  lib: Library,
): string[] {
  const lines: string[] = [];
  if (itemsOf(detail, "welcome_message").length > 0) {
    lines.push(t("webCoach:setup.ready.welcome"));
  }
  const forms = itemsOf(detail, "starter_form").length;
  if (forms > 0) lines.push(t("webCoach:setup.ready.forms", { count: forms }));
  const target = targetNumbers(itemsOf(detail, "nutrition_target")[0]);
  if (target) {
    lines.push(
      t("webCoach:setup.ready.targets", {
        kcal: formatKcal(target.dailyKcal),
        protein: formatKcal(target.proteinG),
      }),
    );
  }
  for (const item of itemsOf(detail, "programme")) {
    lines.push(programmeTitle(lib, item.refId));
  }
  for (const item of itemsOf(detail, "meal_plan")) {
    lines.push(
      lib.plans.get(item.refId ?? "")?.name ??
        t("webCoach:setup.ready.mealPlan"),
    );
  }
  for (const item of itemsOf(detail, "repeating_form")) {
    const s = item.refId ? lib.schedules.get(item.refId) : undefined;
    const title = scheduleTitle(lib, item.refId);
    if (!s) {
      lines.push(title);
      continue;
    }
    const r = effectiveRule(s, item.config.override as RuleOverride);
    const when =
      r.trigger === "weekly" && r.weekday && r.timeLocal
        ? `${t(`webCoach:weekday.every.${r.weekday as (typeof WEEKDAYS)[number]}`)} ${r.timeLocal}`
        : r.trigger === "daily" && r.timeLocal
          ? t("webCoach:setup.ready.daily", { time: r.timeLocal })
          : t("webCoach:setup.ready.once");
    lines.push(`${title}, ${when}`);
  }
  // C11c ends the list with "2 resources".
  const resources = sendableResources(itemsOf(detail, "resource"), lib).length;
  if (resources > 0) {
    lines.push(t("webCoach:setup.resourceCount", { count: resources }));
  }
  return lines;
}

/** Whole days left on a code (rounded up), never below 0. */
export function daysLeft(expiresAt: string, now: number = Date.now()): number {
  const t = new Date(expiresAt).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.ceil((t - now) / 86_400_000));
}

/** A ready-written email for "Email Lena" (opens the coach's mail app). */
export function inviteMailto(opts: {
  email: string;
  clientFirst: string;
  coachName: string;
  code: string;
  link: string;
  days: number;
}): string {
  const subject = t("webCoach:setup.email.subject", { name: opts.coachName });
  const body = [
    t("webCoach:setup.email.greeting", { name: opts.clientFirst }),
    "",
    t("webCoach:setup.email.join"),
    "",
    opts.code,
    "",
    t("webCoach:setup.email.link", { link: opts.link }),
    "",
    t("webCoach:setup.email.works", { count: opts.days }),
    "",
    opts.coachName,
  ].join("\n");
  return `mailto:${encodeURIComponent(opts.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
