/**
 * Loadout (spec-21) — the pure logic behind the athlete flow.
 *
 * Everything here is a pure function so it can be exhaustively tested without a
 * renderer, and three of them exist because the alternative is a container doing
 * something subtle and getting it wrong on a device:
 *
 * 1. **`describeLoadoutRow`** — the review step's copy. The backend deliberately
 *    emits NO UI strings (`engine/reasons.ts`), so the sentence is written HERE
 *    from the structured code plus `matchedOn`. The eval's arms both wrote English
 *    server-side and that is exactly what must not ship.
 * 2. **`buildVariationExercises`** — the round-trip back into
 *    `POST /workouts/:id/variations`. The save path re-verifies containment on
 *    every row NOT flagged `isUserOverride`, so a deliberate pick from the
 *    picker's incompatible list must carry that flag or the whole reviewed
 *    adaptation is lost to a 400 the user cannot act on.
 * 3. **`groupEquipmentForPicker`** — grouping driven by the API's `category`, not a
 *    hardcoded client list (AC-2.2), with an explicit "Other" bucket so an
 *    uncategorised row is still selectable rather than vanishing.
 */

import type {
  EquipmentScanDraft,
  LoadoutPreview,
  LoadoutPreviewRow,
  LoadoutVariationExerciseInput,
  RankSignal,
  SubstitutionReason,
  WorkoutVariationSummary,
} from "@/domain/models/loadout";
import type { LoadoutApiError } from "@/domain/ports/api.port";
import type { ReferenceEntry } from "@/domain/models/reference-list";
import { capText, referenceName } from "@/shared/utils";
import { t } from "@persistence/i18n";

// ─── Review-step copy (§ 7.2 — rendered FROM the code) ───────────────────────

/**
 * How a row's explanation should be weighted visually. Maps to the design's
 * KEPT (success) / SWAPPED (primary) / needs-attention (ember) treatments.
 */
export type LoadoutRowTone = "kept" | "swapped" | "attention";

export type LoadoutRowCopy = {
  /** The pill: "KEPT" / "SWAPPED" / "NO MATCH". */
  readonly badge: string;
  readonly tone: LoadoutRowTone;
  /** One line explaining the row. Never contains model prose. */
  readonly explanation: string;
  /**
   * The model's own sentence, or null.
   *
   * ⚠ **UNTRUSTED. Render as PLAIN TEXT ONLY** — never markup, never a link,
   * never anything actionable. Kept in its own field precisely so a caller cannot
   * accidentally concatenate it into `explanation` and lose track of which half is
   * ours and which half came from a model steered by an attacker-supplied workout
   * name. Empty/whitespace-only notes normalise to null so the UI never renders an
   * empty quote block.
   */
  readonly modelNote: string | null;
  /**
   * True when the exercise is right but the PRESCRIPTION is not (AC-3.5b).
   *
   * ⚠ The offered actions are accept-as-accessory / swap manually / drop the row.
   * **Never "adjust the target"** — that relaxes design § 1 rule 2 and is a Brad
   * decision with its own slice.
   */
  readonly intensityMismatch: boolean;
};

const SIGNAL_PHRASES = {
  primary_muscles: "account:loadout.match.primary",
  secondary_muscles: "account:loadout.match.secondary",
  difficulty: "account:loadout.match.difficulty",
  movement_type: "account:loadout.match.movement",
  category: "account:loadout.match.category",
  logged_before: "account:loadout.match.logged",
} as const satisfies Record<RankSignal, string>;

/**
 * Turn the ranker's signals into a phrase, in the order given.
 *
 * The backend returns these so the app can be SPECIFIC without inventing a claim —
 * "same primary muscles, you've trained it before" is checkable; "a great
 * alternative" is not. Capped at three so a row with every signal set does not
 * produce a sentence nobody reads.
 */
export function describeMatchSignals(
  matchedOn: readonly RankSignal[],
): string | null {
  const phrases = matchedOn
    // A signal from a newer server has no phrase here, so it is left out.
    .filter((signal) => Object.hasOwn(SIGNAL_PHRASES, signal))
    .slice(0, 3)
    .map((signal) => t(SIGNAL_PHRASES[signal]));
  if (phrases.length === 0) return null;
  if (phrases.length === 1) return phrases[0] as string;
  return t("account:loadout.match.list", {
    list: phrases.slice(0, -1).join(", "),
    last: phrases[phrases.length - 1],
  });
}

/**
 * Normalise the model's sentence for rendering: trim, and treat empty as absent.
 * Does NOT sanitise — the server already capped it at 300 chars and stripped
 * unpaired surrogates. The remaining control is that the caller renders it as
 * text, which is why it stays a separate field.
 */
function normaliseNote(note: string | null): string | null {
  if (note == null) return null;
  const trimmed = note.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * The review row's copy, derived from `reason.code`.
 *
 * `equipmentNameById` resolves the ids in `missingEquipment` to labels so the
 * explanation can name what is missing. An unresolved id is omitted rather than
 * rendered raw — a uuid in a sentence is worse than a vaguer sentence — and if
 * NOTHING resolves the copy falls back to a form that makes no equipment claim at
 * all, rather than saying "No  available".
 */
export function describeLoadoutRow(
  row: LoadoutPreviewRow,
  equipmentNameById: ReadonlyMap<string, string> = new Map(),
): LoadoutRowCopy {
  const { reason } = row;
  const modelNote = normaliseNote(reason.note);
  const intensityMismatch = reason.flags.includes("intensity_mismatch");

  const missingNames = reason.missingEquipment
    .map((id) => equipmentNameById.get(id))
    .filter((name): name is string => Boolean(name));
  const missingPhrase =
    missingNames.length > 0 ? missingNames.join(", ") : null;

  switch (reason.code) {
    case "kept_compatible":
      return {
        badge: t("account:loadout.row.kept"),
        tone: intensityMismatch ? "attention" : "kept",
        explanation: t("account:loadout.row.keptBody"),
        modelNote,
        intensityMismatch,
      };

    case "equipment_unavailable": {
      const signals = describeMatchSignals(reason.matchedOn);
      const lead = missingPhrase
        ? t("account:loadout.row.missing", { equipment: missingPhrase })
        : t("account:loadout.row.swappedForKit");
      return {
        badge: t("account:loadout.row.swapped"),
        tone: intensityMismatch ? "attention" : "swapped",
        explanation: signals ? `${lead} · ${signals}` : lead,
        modelNote,
        intensityMismatch,
      };
    }

    case "user_override":
      return {
        badge: t("account:loadout.row.yourPick"),
        tone: "swapped",
        // Said plainly rather than hidden: the user chose this knowing it does not
        // fit, and the row's provenance records that. Pretending otherwise would
        // make the saved variation confusing to read back later (AC-3.3).
        explanation: t("account:loadout.row.yourPickBody"),
        modelNote,
        intensityMismatch,
      };

    case "no_candidate":
      return {
        badge: t("account:loadout.row.noMatch"),
        tone: "attention",
        explanation: missingPhrase
          ? t("account:loadout.row.noMatchNeeds", { equipment: missingPhrase })
          : t("account:loadout.row.noMatchBody"),
        modelNote,
        intensityMismatch,
      };

    default: {
      // Keeps BOTH guarantees: adding a fifth `SubstitutionReasonCode` is now a
      // compile error here (so the new case gets deliberate copy), while a code
      // arriving from persisted jsonb at RUNTIME still gets neutral copy instead of
      // crashing. Without the assignment the fallback would silently absorb a new
      // union member.
      const _exhaustive: never = reason.code;
      void _exhaustive;
      // ⚠ Unreachable against today's union, and NOT redundant. `reason` is read
      // back out of `workout_exercises.substitution_reason`, which is untyped
      // jsonb, and `user_override` is already a code the CLIENT writes — so a
      // variation saved by a newer app version can hand an older one a code this
      // switch has never seen. Without this branch the function returns
      // `undefined` while typed `LoadoutRowCopy`, and the first `.badge` read
      // crashes the review screen on a provenance display (AC-3.3). A neutral copy
      // makes the round trip version-tolerant.
      return {
        badge: t("account:loadout.row.changed"),
        tone: "swapped",
        explanation: t("account:loadout.row.changedBody"),
        modelNote,
        intensityMismatch,
      };
    }
  }
}

/**
 * Rows the user must act on before the plan is worth saving (AC-3.4 / AC-3.5b).
 *
 * ⚠ **Takes `manualPicks`, and must.** Both conditions are things the user resolves
 * BY picking a replacement, so reading `preview.rows` alone would leave a row in the
 * "needs attention" set no matter what they did — and any container gating Save on
 * this being empty would deadlock the flow with no way forward. A row with a
 * manual pick is resolved by definition: the user has seen it and chosen.
 */
export function rowsNeedingAttention(
  preview: LoadoutPreview,
  // REQUIRED, not defaulted. An optional parameter would let a future container
  // call `rowsNeedingAttention(preview)`, silently get the pre-fix behaviour and
  // deadlock its Save gate with no type error — which is the exact bug this
  // parameter was added to close. Pass an empty Map when there are no picks.
  manualPicks: ReadonlyMap<number, ManualPick>,
): readonly LoadoutPreviewRow[] {
  return preview.rows.filter((row) => {
    if (manualPicks.has(row.sortOrder)) return false;
    return (
      row.status === "unresolved" ||
      row.reason.flags.includes("intensity_mismatch")
    );
  });
}

// ─── Saving the reviewed plan (§ 7.1) ────────────────────────────────────────

/** A row the user replaced by hand in the review step. */
export type ManualPick = {
  readonly exerciseId: string;
  /**
   * True when the pick came from the picker's `others` (INCOMPATIBLE) list and the
   * user explicitly acknowledged it does not fit their kit.
   *
   * ⚠ This is the flag the save path keys on. It must be set from which LIST the
   * candidate came from, never inferred from the exercise's own equipment — a
   * client-side containment re-check would drift from the server's and either
   * reject a legal pick or, worse, mark a legal pick as an override and corrupt the
   * provenance the save path reads.
   */
  readonly isUserOverride: boolean;
};

/**
 * Build the `exercises` array for `POST /workouts/:id/variations` from a reviewed
 * preview plus any manual picks, keyed by `sortOrder`.
 *
 * ## What this function is protecting
 *
 * - **Targets round-trip verbatim.** They are the parent's (design § 1 rule 2) and
 *   nothing in the review step may alter them.
 * - **`substitutionReason` round-trips**, so the saved variation can explain itself
 *   later (AC-3.3). A manual pick gets a fresh `user_override` reason instead —
 *   keeping the model's original sentence would attribute the user's choice to the
 *   model.
 * - **`isUserOverride` is carried from the pick, not recomputed.** See `ManualPick`.
 * - **Unresolved rows with no manual pick are DROPPED**, not sent with a null
 *   `exerciseId`. The wire schema requires an `exerciseId`, so sending the row
 *   would be a 422; dropping it is the "drop the row" action AC-3.4 offers, and the
 *   caller is expected to have made the user confront those rows first (see
 *   `rowsNeedingAttention`).
 */
export function buildVariationExercises(
  preview: LoadoutPreview,
  manualPicks: ReadonlyMap<number, ManualPick> = new Map(),
): LoadoutVariationExerciseInput[] {
  const rows: LoadoutVariationExerciseInput[] = [];

  for (const row of preview.rows) {
    const pick = manualPicks.get(row.sortOrder);
    const exerciseId = pick?.exerciseId ?? row.exerciseId;
    if (exerciseId == null) continue;

    const reason: SubstitutionReason = pick
      ? {
          code: "user_override",
          // The kit gap is still a fact about the row, so it survives; the
          // ranker's `matchedOn` does not, because the ranker did not choose this.
          missingEquipment: row.reason.missingEquipment,
          matchedOn: [],
          // ⚠ `flags` is DROPPED, not carried. `intensity_mismatch` is not a fact
          // about the row — `adaptWorkout` computes it against the SUBSTITUTE it
          // chose (`hasIntensityMismatch(row, row.source, chosen)`). Once the user
          // picks something else, the flag describes an exercise no longer in the
          // plan, and carrying it would persist that into `substitution_reason`
          // jsonb as durable misinformation the AC-3.3 provenance read would
          // later show back to them.
          flags: [],
          note: null,
          selectedBy: null,
        }
      : row.reason;

    // The exercise this row REPLACED. On a manual pick over a kept row there is no
    // prior substitution, so the source is the row's own original exercise —
    // otherwise the provenance would read as though nothing changed.
    const substitutedFrom = pick
      ? (row.substitutedFromExerciseId ?? row.exerciseId ?? null)
      : row.substitutedFromExerciseId;

    rows.push({
      exerciseId,
      sortOrder: row.sortOrder,
      supersetGroup: row.supersetGroup,
      targetSets: row.targetSets,
      targetRepsMin: row.targetRepsMin,
      targetRepsMax: row.targetRepsMax,
      targetDurationSeconds: row.targetDurationSeconds,
      restSeconds: row.restSeconds,
      notes: row.notes,
      substitutedFromExerciseId:
        substitutedFrom === exerciseId ? null : substitutedFrom,
      substitutionReason: reason,
      ...(pick?.isUserOverride ? { isUserOverride: true } : {}),
    });
  }

  return rows;
}

/**
 * The default name for a saved variation: the parent plus where it is for.
 *
 * Capped at the endpoint's 200-char limit so a long parent name cannot make the
 * save fail validation on a field the user never typed in.
 */
/** `POST /workouts/:id/variations` caps `name` at 200 chars. */
export const MAX_VARIATION_NAME_LENGTH = 200;

export function deriveVariationName(
  parentName: string,
  gymName: string | null,
): string {
  const base = gymName ? `${parentName} · ${gymName}` : parentName;
  // Cut on a whole CODE POINT, not a code unit. `parentName` is
  // attacker-influenceable — AC-1.2 makes a stranger's PUBLIC workout adaptable and
  // `workouts.name` is unbounded at its create handler — so a 199-char name followed
  // by an emoji would otherwise leave a lone high surrogate, which the driver
  // replaces with U+FFFD in the saved variation's name. `capModelProse` exists for
  // exactly this hazard; reusing it keeps one implementation of the rule.
  return capText(base, MAX_VARIATION_NAME_LENGTH);
}

/**
 * True only when a still-linked saved gym has a different equipment SET from
 * the frozen snapshot used for this adaptation. Order and duplicates are not
 * meaningful, and a rename-only update must not make the workout look stale.
 *
 * ⚠ **An EMPTY frozen snapshot means "not recorded", not "the kit was empty".**
 * Treating `[]` as a real snapshot compares 0 ids against the gym's N and
 * reports "Your gym equipment has changed since this setup was made" for a gym
 * nobody has touched — permanently, because no user action can ever make the
 * two sides agree. Verified on staging 2026-08-02: `Mock Gym` holds 3 ids with
 * `updated_at == created_at` (never modified), while its variation
 * `Upper · Mock Gym` has `source_equipment_type_ids = '{}'`.
 *
 * `[]` is unreachable going forward — `workoutVariationsCreateHandler` and
 * `workoutVariationsReplaceHandler` both 400 `EMPTY_EQUIPMENT_CONTEXT` and fall
 * back to the resolved gym kit when the client omits the field — so every empty
 * snapshot in the data is legacy, written before those guards existed. There is
 * no backfill that could repair one either: the kit that produced the
 * adaptation was never recorded. Claiming nothing is the only honest option.
 */
export function hasGymEquipmentChanged(
  variation: Pick<
    WorkoutVariationSummary,
    | "sourceGymId"
    | "sourceEquipmentTypeIds"
    | "currentSourceGymEquipmentTypeIds"
  >,
): boolean {
  if (
    variation.sourceGymId == null ||
    variation.sourceEquipmentTypeIds == null ||
    variation.sourceEquipmentTypeIds.length === 0 ||
    variation.currentSourceGymEquipmentTypeIds == null
  ) {
    return false;
  }
  const frozen = new Set(variation.sourceEquipmentTypeIds);
  const current = new Set(variation.currentSourceGymEquipmentTypeIds);
  if (frozen.size !== current.size) return true;
  for (const id of frozen) {
    if (!current.has(id)) return true;
  }
  return false;
}

// ─── Equipment picker (AC-2.2 — grouped from the API) ────────────────────────

export type EquipmentPickerGroup = {
  readonly category: string;
  readonly label: string;
  readonly items: readonly ReferenceEntry[];
};

/** Display order of the six seeded categories (migration 20260726120300). */
const EQUIPMENT_CATEGORIES = [
  "free_weights",
  "machines",
  "cables",
  "bodyweight",
  "cardio",
  "accessories",
] as const;

/** A piece of equipment, named in the language on screen. */
export function equipmentName(
  entry: Pick<ReferenceEntry, "name" | "displayName">,
): string {
  return referenceName(
    "equipment",
    entry.name,
    entry.displayName ?? entry.name,
  );
}

/** The bucket for a row whose `category` is null or unrecognised. */
export const EQUIPMENT_OTHER_CATEGORY = "other";

/**
 * Group the equipment catalogue for the manual picker.
 *
 * Driven by the API's `category` rather than a hardcoded client list (AC-2.2), so
 * seeding a new equipment type needs no app release. Two deliberate behaviours:
 *
 * - **Groups keep a fixed display order**, not the catalogue's, so the picker does
 *   not reshuffle when a row is added.
 * - **An uncategorised or unknown-category row lands in "Other" and stays
 *   selectable.** Dropping it would make a real piece of equipment unreachable —
 *   and silently, which is the failure mode T-E.10 already demonstrated for
 *   unmapped equipment names.
 */
export function groupEquipmentForPicker(
  entries: readonly ReferenceEntry[],
): EquipmentPickerGroup[] {
  const byCategory = new Map<string, ReferenceEntry[]>();
  const known = new Set<string>(EQUIPMENT_CATEGORIES);

  for (const entry of entries) {
    const raw = entry.category;
    const category =
      raw != null && known.has(raw) ? raw : EQUIPMENT_OTHER_CATEGORY;
    const bucket = byCategory.get(category);
    if (bucket) bucket.push(entry);
    else byCategory.set(category, [entry]);
  }

  const groups: EquipmentPickerGroup[] = [];
  for (const category of EQUIPMENT_CATEGORIES) {
    const items = byCategory.get(category);
    if (items && items.length > 0)
      groups.push({
        category,
        label: t(`reference:equipmentGroup.${category}`),
        items,
      });
  }
  const other = byCategory.get(EQUIPMENT_OTHER_CATEGORY);
  if (other && other.length > 0) {
    groups.push({
      category: EQUIPMENT_OTHER_CATEGORY,
      label: t("reference:equipmentGroup.other"),
      items: other,
    });
  }
  return groups;
}

/**
 * The equipment ids a confirmed scan draft contributes.
 *
 * Only `detected` — `unmatched` rows have no catalogue id by definition, so there
 * is nothing to select. `deselectedIds` lets the confirm step honour the user
 * unticking a false positive, which is the whole point of the draft being a draft
 * (AC-2.3): E1's recall was measured on mostly-stock photos and is a ceiling, not
 * a real-world rate.
 */
export function scanDraftToEquipmentIds(
  draft: EquipmentScanDraft,
  deselectedIds: ReadonlySet<string> = new Set(),
): string[] {
  return draft.detected
    .filter(
      (detection) =>
        // ⚠ A server-INJECTED detection is never dropped, whatever the caller's
        // deselection set says. `useLoadoutFlow.toggleScanDetection` refuses to add
        // one, but enforcing it ONLY there would leave the guarantee dependent on
        // which store a caller happens to use — and unticking `Bodyweight` makes
        // every bodyweight exercise get swapped or dropped for no reason (T-E1.7).
        detection.source === "injected" ||
        !deselectedIds.has(detection.equipmentTypeId),
    )
    .map((detection) => detection.equipmentTypeId);
}

// ─── Save failures (§ 7.1) ───────────────────────────────────────────────────

/**
 * Copy for a failed `POST`/`PUT /workouts/:id/variations`.
 *
 * ⚠ **Exists because the review step used to collapse every failure into
 * "Couldn't save this variation. Check your connection and try again."** Only
 * two of the nine `loadoutCode`s the two handlers emit had copy; everything else
 * — including plain 400s, a 404 on a deleted setup, and a 500 — was reported to
 * the user as a connectivity problem. Brad hit that message on a device with a
 * working connection on 2026-08-02, and neither the screen nor the transcript
 * could say which failure it was, because the code had already been discarded by
 * the time the string was chosen.
 *
 * Two rules, and the second is the one that was actually broken:
 *
 *  1. Every code the handlers can emit gets copy naming what to DO. A message
 *     the user cannot act on is only marginally better than no message.
 *  2. **Never blame the network for something that is not the network.** The
 *     transport's own `code` already distinguishes `network`/`timeout` from a
 *     server fault, so an unmapped failure falls back on that rather than on a
 *     guess — and a server-supplied message is preferred over a generic one,
 *     since it is the only channel left that can say anything specific.
 */
/**
 * Codes in `LOADOUT_ERROR_CODES` that these two endpoints cannot emit. Listed
 * rather than swept into the default so the exhaustiveness check below still
 * bites: adding a code to the union is a compile error here until someone
 * decides whether the save path can produce it.
 */
export const CODES_NOT_EMITTED_BY_VARIATION_SAVE = [
  // preview-only
  "EQUIPMENT_CONTEXT_REQUIRED",
  // saved-gym endpoints only
  "SAVED_GYM_NAME_TAKEN",
] as const;

export function describeVariationSaveError(
  error: LoadoutApiError,
  /**
   * True when the call was `PUT …/variations/:id`. Both endpoints answer 404
   * `not_found`, but for different things: on the CREATE path the only 404 is a
   * parent workout that has become unreadable — a coach deleting an assigned
   * workout while the athlete sits on the review step — where "that saved setup
   * no longer exists" is both wrong and unfollowable, since re-saving reissues
   * the same create and 404s again.
   */
  isReplace = false,
): string {
  switch (error.loadoutCode) {
    case "EQUIPMENT_NOT_AVAILABLE":
      return t("account:loadout.save.notAvailable");
    case "EXERCISE_NOT_VISIBLE":
      return t("account:loadout.save.notVisible");
    case "EMPTY_EQUIPMENT_CONTEXT":
      return t("account:loadout.save.noEquipment");
    case "UNKNOWN_SAVED_GYM":
      return t("account:loadout.save.noGym");
    case "UNKNOWN_EQUIPMENT_TYPE":
      return t("account:loadout.save.unknownEquipment");
    case "UNKNOWN_SUBSTITUTED_FROM_EXERCISE":
      return t("account:loadout.save.unknownSource");
    case "PARENT_IS_A_VARIATION":
      return t("account:loadout.save.isVariation");
    case "not_found":
      return isReplace
        ? t("account:loadout.save.setupGone")
        : t("account:loadout.save.workoutGone");
    case "EQUIPMENT_CONTEXT_REQUIRED":
    case "SAVED_GYM_NAME_TAKEN":
    case undefined:
      // Not emitted here — fall through to the transport branch.
      break;
    default: {
      // ⚠ Adding a member to `LOADOUT_ERROR_CODES` is a COMPILE error until it
      // is given copy or listed in `CODES_NOT_EMITTED_BY_VARIATION_SAVE`. The
      // bug this whole function replaces was seven codes quietly reaching one
      // generic string; a `default: break` would let the eighth do the same.
      const _exhaustive: never = error.loadoutCode;
      void _exhaustive;
      break;
    }
  }

  switch (error.code) {
    case "network":
    case "timeout":
      return t("account:loadout.save.network");
    case "unauthorized":
      return t("account:loadout.save.session");
    case "not_found":
      // ⚠ A 404 that carried NO `loadoutCode` is not "the setup is gone" — the
      // handlers' own 404 always carries `code: "not_found"`. This is Elysia's
      // router answering, i.e. the deployed backend has no such route, i.e. the
      // app is ahead of the API. Diagnosed exactly that way on 2026-08-02:
      // `PUT /workouts/:id/variations/:id` exists only on this branch, staging
      // deploys from `main`, and the device build rendered the framework's
      // `codeToLabel("NOT_FOUND")` — the bare string "Not found".
      //
      // Worth its own copy rather than the message passthrough because mobile
      // ships independently of the backend, so a build that is briefly ahead of
      // the deployed API is a real production window, and "Not found" tells the
      // user nothing they can act on. Waiting genuinely is the fix.
      return t("account:loadout.save.unavailable");
    case "entitlement_denied":
      return t("account:loadout.save.noPlan");
    default:
      // The handler's own message, when there is one worth showing — it is the
      // only remaining channel that can name the actual fault. Safe to render:
      // every string that reaches here is either a Loadout handler's own static
      // literal or `coreErrorHandler`'s fixed `codeToLabel`; the raw driver
      // `detail` and the dev-only stack are never read by `requestLoadout`.
      // `common:api.failed` is `requestLoadout`'s own placeholder for a body with
      // no message at all, and says nothing.
      return error.message && error.message !== t("common:api.failed")
        ? t("account:loadout.save.failedReason", { reason: error.message })
        : t("account:loadout.save.failed");
  }
}
