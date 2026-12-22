import {
  and,
  arrayOverlaps,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { foods, type Food } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  LOCALE_OFF_TAG,
  type SupportedLocale,
} from "../nutrition/mealprint/preferences/vocabulary";
import type { OffFoodRow } from "../nutrition/services/offMapper";

/**
 * Wire shape for a food. Macros parsed to numbers at this boundary (Drizzle
 * returns `numeric` as strings) — see BACKEND_BRIEF § numeric note.
 */
export type FoodDTO = {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  servingSize: number;
  servingUnit: string;
  /** Real pack serving (grams) from OFF; null when unknown (custom foods, or a
   * pre-serving_quantity seeded row). */
  servingQuantity: number | null;
  source: string;
  createdBy: string | null;
};

export type CreateFoodInput = {
  name: string;
  brand?: string | null;
  barcode?: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  servingSize: number;
  servingUnit: string;
  servingQuantity?: number | null;
  source?: string;
};

export function toFoodDTO(row: Food): FoodDTO {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    barcode: row.barcode,
    kcal: Number(row.kcal),
    proteinG: Number(row.proteinG),
    carbsG: Number(row.carbsG),
    fatG: Number(row.fatG),
    servingSize: Number(row.servingSize),
    servingUnit: row.servingUnit,
    servingQuantity:
      row.servingQuantity == null ? null : Number(row.servingQuantity),
    source: row.source,
    createdBy: row.createdBy,
  };
}

/**
 * Invalid external rows stay in the catalogue for audit/remediation, but they
 * must never be offered, materialised into a recipe/meal, or logged. User-owned
 * foods are not external OFF data and remain visible.
 */
export function usableFoodCondition() {
  return or(
    ne(foods.source, "openfoodfacts"),
    eq(foods.nutritionDataValid, true),
  );
}

export function usableFoodForUserCondition(userId: string) {
  return and(
    usableFoodCondition(),
    or(eq(foods.createdBy, userId), eq(foods.source, "openfoodfacts")),
  );
}

export class FoodRepository {
  static readonly key = "FoodRepository";

  /**
   * Fetch one food, scoped like `search()`/`getByIds`: a shareable curated
   * row (`source='openfoodfacts'`) OR the caller's own custom food. Every
   * createdBy-owned custom is private to its creator — that includes both
   * `source='user'` and AI-fabricated `source='ai_recognized'` rows (the
   * latter created by `resolveIngredientFood`); only the curated catalogue
   * is cross-user readable. Unscoped, the macro re-derivation in the entries
   * create/update handlers would echo another user's private food macros for
   * a guessed id. Review fix (PR #124) + Recipes-AI hardening.
   */
  async getById(id: string, userId: string): Promise<FoodDTO | null> {
    const db = getDb();
    const result = await db
      .select()
      .from(foods)
      .where(and(eq(foods.id, id), usableFoodForUserCondition(userId)))
      .limit(1);
    return result[0] ? toFoodDTO(result[0]) : null;
  }

  /**
   * Batch fetch by id, scoped like `search()`: shareable (OFF/curated) rows OR
   * the caller's own custom foods. Without the scope another user's private
   * `source='user'` food would leak into a recipe/meal's materialised totals
   * if its id were supplied in the request body. Review fix (PR #124).
   */
  async getByIds(ids: string[], userId: string): Promise<FoodDTO[]> {
    if (ids.length === 0) return [];
    const db = getDb();
    const rows = await db
      .select()
      .from(foods)
      .where(and(inArray(foods.id, ids), usableFoodForUserCondition(userId)));
    return rows.map(toFoodDTO);
  }

  /**
   * Resolve a barcode to a food the caller may see: a shareable (OFF/curated)
   * row OR the caller's OWN custom food with that barcode. Another user's
   * private `source='user'` row never surfaces (leak fix), while the owner's
   * own barcoded custom food still resolves on re-scan. When both exist, the
   * caller's own row wins. Review fix (PR #124). Live OFF fallback covers a miss.
   */
  async getByBarcode(barcode: string, userId: string): Promise<FoodDTO | null> {
    const db = getDb();
    const result = await db
      .select()
      .from(foods)
      .where(
        and(
          eq(foods.barcode, barcode),
          usableFoodCondition(),
          or(eq(foods.createdBy, userId), eq(foods.source, "openfoodfacts")),
        ),
      )
      // Prefer the caller's own custom row over the shared catalogue entry.
      .orderBy(sql`(${foods.createdBy} = ${userId}) DESC`)
      .limit(1);
    return result[0] ? toFoodDTO(result[0]) : null;
  }

  /** Avoid repeatedly calling rate-limited OFF for a known quarantined row. */
  async hasInvalidOffBarcode(barcode: string): Promise<boolean> {
    const db = getDb();
    const result = await db
      .select({ id: foods.id })
      .from(foods)
      .where(
        and(
          eq(foods.barcode, barcode),
          eq(foods.source, "openfoodfacts"),
          eq(foods.nutritionDataValid, false),
        ),
      )
      .limit(1);
    return result.length > 0;
  }

  /**
   * Search by name: the caller's own foods first, then the catalogue for their
   * market (PER-246). When the market's catalogue has no match, the whole
   * catalogue is searched instead, so a product sold only elsewhere can still
   * be found. Other users' private custom rows are never returned.
   *
   * Own foods sort first so the limit can never cut them: catalogue rows are
   * loaded in bulk and would otherwise be the newest matches.
   */
  async search(
    query: string,
    userId: string,
    market: SupportedLocale,
    limit = 50,
  ): Promise<FoodDTO[]> {
    const inMarket = await this.searchByName(query, userId, limit, market);
    const marketHasMatch = inMarket.some((food) => food.createdBy !== userId);
    // A page already full of own foods has no room for the catalogue.
    if (marketHasMatch || inMarket.length >= limit) return inMarket;
    return this.searchByName(query, userId, limit, null);
  }

  private async searchByName(
    query: string,
    userId: string,
    limit: number,
    market: SupportedLocale | null,
  ): Promise<FoodDTO[]> {
    const db = getDb();
    const catalogue = eq(foods.source, "openfoodfacts");
    const rows = await db
      .select()
      .from(foods)
      .where(
        and(
          ilike(foods.name, `%${query}%`),
          usableFoodCondition(),
          or(
            eq(foods.createdBy, userId),
            market === null
              ? catalogue
              : and(
                  catalogue,
                  arrayOverlaps(foods.localeTags, [LOCALE_OFF_TAG[market]]),
                ),
          ),
        ),
      )
      .orderBy(
        sql`(${foods.createdBy} IS NOT DISTINCT FROM ${userId}) DESC`,
        desc(foods.createdAt),
      )
      .limit(limit);
    return rows.map(toFoodDTO);
  }

  async create(userId: string, input: CreateFoodInput): Promise<FoodDTO> {
    const db = getDb();
    const result = await db
      .insert(foods)
      .values({
        name: input.name,
        brand: input.brand ?? null,
        barcode: input.barcode ?? null,
        kcal: String(input.kcal),
        proteinG: String(input.proteinG),
        carbsG: String(input.carbsG),
        fatG: String(input.fatG),
        servingSize: String(input.servingSize),
        servingUnit: input.servingUnit,
        servingQuantity:
          input.servingQuantity != null ? String(input.servingQuantity) : null,
        source: input.source ?? "user",
        createdBy: userId,
      })
      .returning();
    return toFoodDTO(result[0]);
  }

  /**
   * Idempotent bulk upsert of Open Food Facts rows (seed + delta refresh, M9).
   * Conflict on `barcode` refreshes the cached macros so the seed/delta can be
   * re-run safely. Returns the number of rows written. OFF rows stay tagged
   * `source='openfoodfacts'` + `created_by=null` (segregable for ODbL).
   */
  async upsertManyFromOff(rows: OffFoodRow[]): Promise<number> {
    if (rows.length === 0) return 0;
    const db = getDb();
    await db
      .insert(foods)
      .values(
        rows.map((r) => ({
          name: r.name,
          brand: r.brand,
          barcode: r.barcode,
          kcal: String(r.kcal),
          proteinG: String(r.proteinG),
          carbsG: String(r.carbsG),
          fatG: String(r.fatG),
          servingSize: String(r.servingSize),
          servingUnit: r.servingUnit,
          servingQuantity:
            r.servingQuantity != null ? String(r.servingQuantity) : null,
          // Mealprint (spec-26 § 2.1). `null` is written as SQL NULL and means
          // UNKNOWN — never conflated with `[]`, which means OFF analysed an
          // ingredient list and found no taxonomy allergens. `avoidanceFilter`
          // depends on that distinction (see `mapOffAllergenTags`).
          allergenTags: r.allergenTags,
          categoryTags: r.categoryTags,
          localeTags: r.localeTags,
          ingredientsAnalysisTags: r.ingredientsAnalysisTags,
          nutritionDataValid: r.nutritionDataValid,
          nutritionDataIssue: r.nutritionDataIssue,
          source: r.source,
          createdBy: null,
        })),
      )
      // Conflict-target the PARTIAL unique index (barcode WHERE source<>'user'),
      // so this only ever dedups/updates OFF-catalogue rows and can NEVER
      // overwrite a private user food that happens to share a barcode (the High
      // finding — a user's homemade row was being silently rewritten by the OFF
      // delta cron / a concurrent resolve). PR #124 review.
      .onConflictDoUpdate({
        target: foods.barcode,
        targetWhere: sql`source <> 'user' AND barcode IS NOT NULL`,
        set: {
          name: sql`excluded.name`,
          brand: sql`excluded.brand`,
          kcal: sql`excluded.kcal`,
          proteinG: sql`excluded.protein_g`,
          carbsG: sql`excluded.carbs_g`,
          fatG: sql`excluded.fat_g`,
          servingSize: sql`excluded.serving_size`,
          servingUnit: sql`excluded.serving_unit`,
          servingQuantity: sql`excluded.serving_quantity`,
          // ⚠ These three lines ARE the Mealprint backfill. The tag columns
          // (20260803120000) land NULL on all ~144k already-seeded rows, and the
          // values exist only in the OFF dump — so the only route to populating
          // them is re-running the seed and having THIS branch refresh them.
          // Omitting them here would make the re-seed a silent no-op and leave
          // every curated food permanently excluded from allergen-filtered
          // pools. Same shape of trap as `serving_quantity` in
          // 20260714120000, which needed the same re-seed.
          allergenTags: sql`excluded.allergen_tags`,
          categoryTags: sql`excluded.category_tags`,
          localeTags: sql`excluded.locale_tags`,
          ingredientsAnalysisTags: sql`excluded.ingredients_analysis_tags`,
          nutritionDataValid: sql`excluded.nutrition_data_valid`,
          nutritionDataIssue: sql`excluded.nutrition_data_issue`,
        },
      });
    return rows.length;
  }
}
