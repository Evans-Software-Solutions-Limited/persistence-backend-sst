#!/usr/bin/env bash
#
# Load the Open Food Facts catalogue for one or more markets straight into
# `foods`. Downloads the current parquet dump once, filters it per market with
# DuckDB, and upserts each slice through the tested seedOpenFoodFacts.ts loader.
# No food data is kept in the repo (Brad, 21 Dec 2026).
#
#   DATABASE_URL='<session pooler URI, port 5432>' bun run seed:foods          # uk de
#   DATABASE_URL='<session pooler URI, port 5432>' bun run seed:foods de       # one market
#
# Normally run by .github/workflows/refresh-off-dump.yml. Idempotent (upsert on
# barcode), so a failed run can simply be run again. It never deletes a row.
#
# OFF_PARQUET=<path> reuses a dump that is already on disk. EXTRACT_DIR=<dir>
# writes the filtered slices there and stops BEFORE the database step, which is
# how to check the query without a DATABASE_URL.
#
# Requires: duckdb 2.x (the query uses `lambda x:` syntax) and ~12 GB free disk.
#
# Dump schema this depends on:
#   nutriments       = STRUCT(name VARCHAR, value FLOAT, "100g" FLOAT, ...)[]
#   product_name     = STRUCT(lang VARCHAR, "text" VARCHAR)[]
#   ingredients_text = STRUCT(lang VARCHAR, "text" VARCHAR)[]
#   *_tags           = VARCHAR[]
# The query reshapes those lists into what offMapper expects and dedupes on
# barcode, keeping the row with the most complete macros — a single upsert batch
# can't touch the same conflict target twice.
#
# ⚠ allergens_tags / categories_tags / ingredients_text / ingredients_analysis_tags
# are REQUIRED. Without them offMapper lands NULL tags, and avoidanceFilter
# treats NULL as unsafe → filtered candidate pools come back empty.
# ingredients_text is read (never stored) only to tell "analysed, no allergens"
# ([]) from "never analysed" (NULL).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"      # packages/seed/src
ROOT="$(cd "$HERE/../../.." && pwd)"                       # repo root
PARQUET_URL="https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet"

# market → "<OFF country tag> <fewest rows a sane dump yields>". The floors sit
# well under the 22 Dec 2026 counts (UK 151,477; Germany 240,601): a dump whose
# schema or tags changed must stop the run, not load a sliver as if it were all.
market_config() {
  case "$1" in
    uk) echo "en:united-kingdom 100000" ;;
    de) echo "en:germany 150000" ;;
    *)
      echo "ERROR: unknown market '$1' (expected: uk, de)" >&2
      return 1
      ;;
  esac
}

# Validate everything before a 7.9 GB download.
MARKETS=("$@")
[[ ${#MARKETS[@]} -gt 0 ]] || MARKETS=(uk de)
for market in "${MARKETS[@]}"; do market_config "$market" >/dev/null; done
command -v duckdb >/dev/null || { echo "ERROR: duckdb is not installed" >&2; exit 1; }
if [[ -z "${EXTRACT_DIR:-}" && -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is not set" >&2
  exit 1
fi

WORK="$(mktemp -d -t off-load.XXXXXX)"
trap 'rm -rf "$WORK"' EXIT

PARQUET="${OFF_PARQUET:-}"
if [[ -z "$PARQUET" ]]; then
  PARQUET="$WORK/food.parquet"
  echo "[seed:foods] downloading food.parquet (~7.9 GB)…"
  curl -L --fail --retry 3 -o "$PARQUET" "$PARQUET_URL"
fi

extract_market() {
  local country_tag="$1" out="$2"
  duckdb -c "
COPY (
  SELECT
    code,
    coalesce(
      list_extract(list_transform(list_filter(product_name, lambda p: p.lang = lang AND trim(coalesce(p['text'],'')) <> ''), lambda p: p['text']), 1),
      list_extract(list_transform(list_filter(product_name, lambda p: p.lang = 'en'  AND trim(coalesce(p['text'],'')) <> ''), lambda p: p['text']), 1),
      list_extract(list_transform(list_filter(product_name, lambda p: trim(coalesce(p['text'],'')) <> ''),                    lambda p: p['text']), 1)
    ) AS product_name,
    brands,
    countries_tags,
    -- Mealprint (spec-26 § 2.1): plain VARCHAR[] lists, passed through as-is.
    allergens_tags,
    categories_tags,
    -- PER-246: language-independent vegan / vegetarian verdicts.
    ingredients_analysis_tags,
    -- The API calls this combined field data_quality_tags; the Parquet dump
    -- calls its informational component data_quality_info_tags. Alias it to
    -- the API shape so both ingestion paths share one mapper.
    data_quality_info_tags AS data_quality_tags,
    data_quality_errors_tags,
    data_quality_warnings_tags,
    -- ingredients_text is a multilingual STRUCT(lang,text)[] like product_name;
    -- collapse to one string (row lang → en → any non-empty). offMapper reads it
    -- ONLY to disambiguate empty vs never-analysed allergens (it is not stored).
    coalesce(
      list_extract(list_transform(list_filter(ingredients_text, lambda p: p.lang = lang AND trim(coalesce(p['text'],'')) <> ''), lambda p: p['text']), 1),
      list_extract(list_transform(list_filter(ingredients_text, lambda p: p.lang = 'en'  AND trim(coalesce(p['text'],'')) <> ''), lambda p: p['text']), 1),
      list_extract(list_transform(list_filter(ingredients_text, lambda p: trim(coalesce(p['text'],'')) <> ''),                    lambda p: p['text']), 1)
    ) AS ingredients_text,
    -- Real pack serving (grams) → offMapper reads top-level serving_quantity
    -- (positive → value, else NULL). Without this the seed lands serving_quantity
    -- NULL and the mobile Serving tab falls back to servingSize=100g. TRY_CAST
    -- coerces a non-numeric VARCHAR value to NULL; if OFF ever drops/renames the
    -- column the query fails loudly at bind time (that's intended — see the
    -- market floors above).
    TRY_CAST(serving_quantity AS DOUBLE) AS serving_quantity,
    map(
      ['energy-kcal_100g','energy-kj_100g','energy_100g','proteins_100g','carbohydrates_100g','fat_100g'],
      [ list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'energy-kcal'),   lambda x: x['100g']), 1),
        list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'energy-kj'),     lambda x: x['100g']), 1),
        list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'energy'),        lambda x: x['100g']), 1),
        list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'proteins'),      lambda x: x['100g']), 1),
        list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'carbohydrates'), lambda x: x['100g']), 1),
        list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'fat'),           lambda x: x['100g']), 1) ]
    ) AS nutriments
  FROM read_parquet('$PARQUET')
  WHERE code IS NOT NULL
    AND list_contains(countries_tags, '$country_tag')
    AND coalesce(
      list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'energy-kcal'), lambda x: x['100g']), 1),
      list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'energy-kj'),   lambda x: x['100g']), 1),
      list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'energy'),      lambda x: x['100g']), 1)
    ) IS NOT NULL
  QUALIFY row_number() OVER (
    PARTITION BY trim(code)
    ORDER BY ( (list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'proteins'),      lambda x: x['100g']), 1) IS NOT NULL)::int
             + (list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'carbohydrates'), lambda x: x['100g']), 1) IS NOT NULL)::int
             + (list_extract(list_transform(list_filter(nutriments, lambda x: x.name = 'fat'),           lambda x: x['100g']), 1) IS NOT NULL)::int ) DESC
  ) = 1
) TO '$out' (FORMAT JSON);
"
}

for market in "${MARKETS[@]}"; do
  read -r country_tag min_rows <<<"$(market_config "$market")"
  out="${EXTRACT_DIR:-$WORK}/off-$market.jsonl"
  echo "[seed:foods] $market: filtering $country_tag…"
  extract_market "$country_tag" "$out"
  rows="$(wc -l <"$out" | tr -d ' ')"
  echo "[seed:foods] $market: rows=$rows"
  if ((rows < min_rows)); then
    echo "ERROR: $market yielded $rows rows, expected at least $min_rows. Nothing loaded for it." >&2
    exit 1
  fi
  [[ -z "${EXTRACT_DIR:-}" ]] || continue
  (cd "$ROOT" && bun run microservices/core/src/scripts/seedOpenFoodFacts.ts "$out")
  rm -f "$out"
done
