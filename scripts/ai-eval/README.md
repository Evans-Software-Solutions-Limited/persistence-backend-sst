# AI model evals

Compares the current model with its replacement on the four routes whose quality
gates a model change (PER-104). It uses the API's own service functions, so the
prompts, schemas, effort and timeouts are the real ones. Every run makes billed
calls to the Claude API: two per case, one per model.

| Route    | Models                 | Changes on a pass                                               |
| -------- | ---------------------- | --------------------------------------------------------------- |
| `photo`  | Opus 4.6 vs Opus 5.5   | `AI_PHOTO_MODEL_ID`                                             |
| `text`   | Haiku 4.5 vs Haiku 5.5 | `AI_TEXT_MODEL_ID` (also recipe macros, ingredients and import) |
| `recipe` | Opus 4.6 vs Opus 5.5   | `AI_RECIPE_MODEL_ID`                                            |
| `scan`   | Opus 4.6 vs Opus 5.5   | `AI_EQUIPMENT_SCAN_MODEL_ID`                                    |

Run from the repo root with `ANTHROPIC_API_KEY` set. `--out=file.json` saves the
full result.

```bash
bun scripts/ai-eval/run.ts --route=photo --cases=/abs/photo/cases.json
bun scripts/ai-eval/run.ts --route=text --cases=/abs/text/cases.json
bun scripts/ai-eval/run.ts --route=recipe --cases=/abs/recipe/cases.json
bun scripts/ai-eval/run.ts --route=scan --photos=/abs/phase-e1-photos
```

## Cases

Keep photos and case files outside the repo. Photo paths are relative to the
case file. Use the size the app uploads (640px wide for food).

```jsonc
// photo: whole-plate totals
[{ "file": "p01.jpg", "kcal": 520, "proteinG": 32, "carbsG": 48, "fatG": 21 }]
// text
[{ "description": "...", "kcal": 0, "proteinG": 0, "carbsG": 0, "fatG": 0 }]
// recipe: the main word or words of each ingredient, and the number of steps
[{ "file": "r01.jpg", "servings": 4, "ingredients": ["red lentil"], "steps": 6 }]
```

- `photo`: the July 2026 set (22 Nutrition5k plates and 3 packaged items).
- `scan`: the seven Phase E1 photos. Their ground truth is in
  `scratchpad/loadout-phase-e/src/e1Fixtures.ts`.
- `text` and `recipe`: no set was found in the repo. About 20 cases each, with
  figures from pack labels or weighed recipes, is enough to see a large change.

## Reading the result

Failures count first: a timeout or unreadable answer is an error for the user.
Opus 5.5 always thinks before it answers, so check `latencyMaxMs` against the
route's timeout (12 s for `photo` and `recipe`, 20 s for `scan`).

For `photo` and `text`, `confidentKcalErrorMedian` covers answers at 0.7
confidence and above. The app pre-ticks those items, so it should stay well below
`kcalErrorMedian`. The July 2026 baseline for Opus 4.6 was 30% median, 72% p90
and 12% on confident answers.
