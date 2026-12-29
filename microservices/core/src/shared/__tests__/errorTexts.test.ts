import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { describe, expect, it } from "vitest";
import english from "../../../../../packages/i18n/catalogues/en/errors.json";

/**
 * PER-246: the apps show their own text for a refused request, found by its
 * code in `errors.json`. This reads every error body the server writes and
 * fails when one a person can see has no code, no text, or a message that has
 * moved away from its text.
 */
const SRC = fileURLToPath(new URL("../..", import.meta.url));
const ERRORS: Record<string, string | Record<string, string>> = english;
const CODE = /^[a-z0-9]+(_[a-z0-9]+)+$/;

/** Not shown in the app or the coach workspace: these keep their English. */
const ELSEWHERE =
  /__tests__|\.test\.|[/\\](admin|together|blc|founding|leads|social|coachCheckout|redemption|places|revenuecat|stripe)[/\\]|streamWebhookHandler|resendWebhookHandler/;

/** Sent when an app sends something wrong, or never shown as a sentence. */
const NO_TEXT = new Set([
  "EQUIPMENT_CONTEXT_REQUIRED",
  "UNKNOWN_SUBSTITUTED_FROM_EXERCISE",
  "chat_push_coach",
  "cups_or_delta_required",
  "device_not_found",
  "invalid_body",
  "invalid_client_request_id",
  "invalid_device",
  "invalid_logged_at",
  "invalid_query",
  "invalid_since",
  "invalid_source",
  "invalid_status",
  // Repository results; the handler answers `PROGRAM_EMPTY`.
  "empty_program",
  // Why a loadout row changed: not errors.
  "equipment_unavailable",
  "kept_compatible",
  "no_candidate",
  // A job's record of what went wrong, for the log.
  "step_failed",
  "unknown_kind",
  // The screens say this themselves, and mobile's Habits tab compares it.
  "not_shared",
  // PER-266: the Email updates switch shows its own "couldn't save" line
  // (canvas 2c) for any refusal, so these are never shown as a sentence.
  "email_not_confirmed",
  // PER-266: the website's unsubscribe page shows its own "That link didn't
  // work" (canvas 6c) for any refusal.
  "invalid_link",
  "no_email",
]);

/** One text stands for every message these send. */
const ONE_TEXT = new Set([
  "EMPTY_EQUIPMENT_CONTEXT",
  "INVALID_PREFERENCE",
  "consent_required",
  "exercise_name_required",
  "form_not_found",
  "habit_target_invalid",
  "habit_value_invalid",
  "invalid_date",
  "invalid_range",
  "invalid_schedule",
  "invalid_session",
  "invalid_settings",
  "invalid_setup",
  "invalid_workout",
  "not_a_trainer",
  "nothing_to_update",
  "profile_not_editable",
  "profile_not_found",
  "same_workout",
  "section_unavailable",
  "stale",
  "subscription_cancel_failed",
  "subscription_change_failed",
  "subscription_create_failed",
  "subscription_payment_method_failed",
  "subscription_record_failed",
  "workout_name_required",
]);

/** Sentences without a code that only a developer meets. */
const NO_CODE = new Set([
  "A meal plan needs refId (one of your plans)",
  "A nutrition target has no refId",
  "A programme needs refId (one of your programmes)",
  "A resource needs refId (one of yours)",
  "A welcome message has no refId",
  "Add workouts to the programme before setting it up",
  "App version policy is unavailable",
  "Body must be an object",
  "Cannot create subscription for free tier. Free tier is the default state.",
  "Duplicate refId",
  "Failed to generate a unique invite code",
  "Invalid created_by value: …",
  "Invalid cursor",
  "Malformed Expo ticket",
  "Provide between 1 and 100 exercise IDs",
  "Stripe price id not configured for …",
  "Unknown bootstrap section: …",
  "Unknown notification type: …",
  "Unknown section …",
  "Value for …",
  // Not errors: what accepting an invite answers.
  "You're now connected with …",
  "Training request sent to …",
]);

interface Node {
  type: string;
  [key: string]: unknown;
}

/** A string, the start of a template, or null for anything computed. */
function literal(node: Node | undefined): string | null | undefined {
  if (!node) return undefined;
  if (node.type === "TSAsExpression") return literal(node.expression as Node);
  if (node.type === "StringLiteral") return node.value as string;
  if (node.type === "TemplateLiteral") {
    const parts = node.quasis as { value: { cooked: string } }[];
    const start = parts[0]!.value.cooked.replace(/"$/, "");
    return parts.length > 1 ? `${start}…` : start;
  }
  return null;
}

interface Body {
  at: string;
  code: string | null | undefined;
  said: string | null | undefined;
}

/** Every `{ code, error, message }` object written in one source file. */
function bodiesIn(source: string, at: string): Body[] {
  const found: Body[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (typeof value !== "object" || value === null) return;
    const node = value as Node;
    if (node.type === "ObjectExpression") {
      const fields = Object.fromEntries(
        (node.properties as Node[])
          .filter((p) => p.type === "ObjectProperty")
          .map((p) => [(p.key as Node).name, literal(p.value as Node)]),
      ) as Record<string, string | null | undefined>;
      const bare =
        fields.error && CODE.test(fields.error) ? fields.error : undefined;
      const code =
        "code" in fields ? fields.code : fields.error === null ? null : bare;
      const said = fields.message ?? (bare ? undefined : fields.error);
      if ("error" in fields || "message" in fields)
        found.push({ at, code, said });
    }
    for (const key of Object.keys(node)) if (key !== "loc") visit(node[key]);
  };
  visit(parse(source, { sourceType: "module", plugins: ["typescript"] }));
  return found;
}

function problem({ code, said }: Body): string | null {
  if (code === null) return null; // Computed: its literal is checked where it is.
  if (code === undefined)
    return said && /^[A-Z]/.test(said) && !NO_CODE.has(said)
      ? `“${said}” has no code`
      : null;
  if (NO_TEXT.has(code)) return null;
  const text = Object.hasOwn(ERRORS, code) ? ERRORS[code]! : undefined;
  if (text === undefined) return `${code} has no text in errors.json`;
  if (said === undefined || said === null || ONE_TEXT.has(code)) return null;
  const texts = typeof text === "string" ? [text] : Object.values(text);
  return texts.includes(said) ? null : `${code} has no text for “${said}”`;
}

describe("error texts", () => {
  const bodies = readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && !ELSEWHERE.test(file))
    .flatMap((file) =>
      bodiesIn(readFileSync(path.join(SRC, file), "utf8"), file),
    );

  it("has a code and a text for every error a person can see", () => {
    expect(bodies.length).toBeGreaterThan(300);
    const problems = bodies.flatMap((body) => {
      const found = problem(body);
      return found ? [`${body.at}: ${found}`] : [];
    });
    expect(problems).toEqual([]);
  });

  it("notices a missing code, a missing text and a changed message", () => {
    const check = (source: string) => bodiesIn(source, "x.ts").map(problem);
    expect(check(`x = { error: "Something broke" }`)).toEqual([
      "“Something broke” has no code",
    ]);
    expect(check(`x = { error: "brand_new_code" }`)).toEqual([
      "brand_new_code has no text in errors.json",
    ]);
    expect(
      check(`x = { code: "goal_not_found", error: "No goal here" }`),
    ).toEqual(["goal_not_found has no text for “No goal here”"]);
    expect(
      check(`x = { code: "goal_not_found", error: "Goal not found" }`),
    ).toEqual([null]);
  });
});
