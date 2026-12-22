# @persistence/seed

Reproducible seed data for the gym app, so the DB can be rebuilt instead of
relying on what happens to be in prod. Two independent seeds:

| Seed          | Source of truth                          | Rows                   | Command                  |
| ------------- | ---------------------------------------- | ---------------------- | ------------------------ |
| **Exercises** | `data/exercises.json` + `reference.json` | ~2,281                 | `bun run seed:exercises` |
| **Foods**     | Open Food Facts dump, downloaded live    | ~148k UK, ~233k German | `bun run seed:foods`     |

`bun run seed` runs exercises and workouts. Foods are a separate, multi-gigabyte
load (below). (All commands also work from the repo root via the
`seed` / `seed:exercises` / `seed:foods` scripts.)

## Prerequisites

- `bun install` at the repo root.
- `DATABASE_URL` = the Supabase **pooled** prod URI (port 6543). Never commit it.
  ```bash
  export DATABASE_URL='postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:6543/postgres'
  ```

Both seeds are **idempotent**: re-running inserts only what's missing (exercises
are matched by name for the system user; foods upsert on barcode). Safe to re-run;
intended to be run against a fresh / reset DB.

## Exercises (`seed:exercises`)

Ported from the legacy Supabase repo's `supabase/seed.sql` + `seed_exercises.sql`.
`data/*.json` stores muscle/equipment/accessibility links as **names**, not UUIDs,
so it is DB-agnostic; `src/seedExercises.ts` resolves them to per-DB ids at seed
time. Names with no matching reference row are dropped (the legacy SQL did the same
— those were no-ops in prod too).

FK order handled by the runner: `exercises.created_by → profiles.id → auth.users.id`.
It first ensures a **system user** exists (`auth.users` + `profiles`, id
`00000000-0000-0000-0000-000000000000` — the load-bearing `SYSTEM_USER_ID` the
backend uses to mark the stock catalogue), then upserts reference data, then the
catalogue.

> Note: on a brand-new local Supabase stack, writing the `auth.users` system row
> may be restricted. The runner attempts it best-effort and continues; if the
> system profile still can't be created, the exercise insert will fail with a clear
> FK error — create the auth user first (e.g. via Supabase Studio).

## Foods (`seed:foods`)

Products sold in the UK and Germany from [Open Food Facts](https://world.openfoodfacts.org/),
filtered to rows with an energy value and deduped by barcode. **No food data is kept
in this repo.** `src/loadOffMarkets.sh` downloads the current Parquet dump (~7.9 GB),
filters one slice per market with DuckDB, and upserts each through the tested
`microservices/core/src/scripts/seedOpenFoodFacts.ts` loader.

**Normal route:** GitHub → Actions → **Load Foods (Open Food Facts)** → pick the
environment and market. Deploy first, so the database has every column the loader
writes. It is idempotent and never deletes a row.

**By hand** (needs DuckDB 2.x and ~12 GB free disk):

```bash
bun run seed:foods          # UK and Germany
bun run seed:foods de       # one market
EXTRACT_DIR=/some/dir bun run seed:foods   # filter only, no database
```

Use the **session** pooler (port 5432) for this load. `OFF_PARQUET=<path>` reuses a
dump already on disk. To add a market, add its country tag to `market_config` in the
script and its locale to `SUPPORTED_LOCALES` / `LOCALE_OFF_TAG` in
`mealprint/preferences/vocabulary.ts`.

**ODbL:** the data is licensed under the Open Database License, see
`data/ATTRIBUTION-openfoodfacts.md`. Keep attribution on any redistribution.

## Staging demo data (`seed:demo`) — STAGING ONLY

Loads a realistic coaching world around ONE existing staging account, so every
athlete and coach screen has something to show. Source: `src/demo/`
(`builder.ts` builds plain rows, `runner.ts` writes them, `cli.ts` is the
entry). Run it from the **Seed Database** workflow, never by hand against a
shared database:

| Dataset      | What it does                                                                |
| ------------ | --------------------------------------------------------------------------- |
| `demo`       | `bun run seed:demo --stage staging --email <account>` on the session pooler |
| `demo-reset` | `bun run seed:demo --stage staging --reset` — removes every demo row        |

**Production is refused three times:** the workflow refuses any environment
but `staging` before reading a secret; the script refuses without an explicit
`--stage staging`; and it refuses any `DATABASE_URL` containing the production
project ref (`opcvjypsoivaxerahbal`), in any case or percent-encoded. It
connects with exactly the URL it checked, never an SST-linked resource.

Needs the exercise catalogue (`seed:exercises`) first. The account must
already exist (sign up in the staging app); the script fails clearly if not.

### Idempotent and reversible

- Every demo row has a deterministic id with a marker no real row can carry
  (`dec0de00-xxxx-0xxx-8xxx-…`: version nibble 0, which `gen_random_uuid()`
  and the apps never produce). Re-running deletes the previous demo rows and
  writes them again with the same ids, in one transaction, so dates roll
  forward and nothing duplicates.
- Inserts are `ON CONFLICT DO NOTHING`: a demo row never overwrites a real
  one. The owner's own targets, habits, streaks and water days are detected
  and left alone, and the owner trains on exercises they hold no real record
  for, so the database's PR trigger never raises one of their records.
- `--reset` restores the owner's role, subscription pointer and legacy usage
  counters from what the seed recorded, then deletes every demo-marked row,
  the rows the database's triggers wrote about them, and the demo users.
  Nothing else is touched.
- Demo users are real `auth.users` rows (profiles require one) with fake
  emails `demo+<name>@persistence.test`, no password (nobody can sign in as
  them) and GoTrue's token columns set to `''`.
- Tested on PGlite against **every real migration** (triggers included):
  `src/demo/__tests__/demo.integration.test.ts`.

### What it seeds, screen by screen

**The owner as an athlete** (coached by demo coach Alex Rivera):

- Train / History / Recap / muscle map / Strength / PRs: 8 weeks of sessions
  (3 own-training weeks, then 5 weeks of the coach's 4-day upper/lower block),
  25 sessions, ~370 sets with progressive loads, records (max weight, estimated 1RM,
  max volume).
- Programme with **Next**: "Strength & Size — Block 2", sequence mode, the
  done workouts linked to sessions, the next one open.
- Fuel: 14 days of meals (custom foods, a recipe "Chicken burrito bowl", a
  saved meal "Usual breakfast" built from a second recipe, a custom "Your
  meals" slot "Pre-workout"), targets set by the coach, water.
- Weight and measurements (weekly, tape every fortnight); habits (water,
  steps, sleep) with 3 weeks of completions; workout and habit streaks.
- Coach: starter form done; weekly check-ins done (one reviewed with a reply),
  missed, done, and this week's due; 3 shared resources (one opened); two
  upcoming sessions (in person accepted, video invited); a meal plan added and
  on the shopping list; notifications for the form, the plan and the booking.

**The owner as a coach** (coach role + a `coach_pro` subscription on staging,
recorded so reset can undo it; an existing real coach subscription is kept; a
real non-coach subscription is never replaced — the script stops instead):

| Client       | State              | Highlights                                                                    |
| ------------ | ------------------ | ----------------------------------------------------------------------------- |
| Sam Carter   | on track           | 3/wk, calories on target, programme ends in 5 days, cached AI summary, photos |
| Priya Shah   | behind on training | 1 of 4 sessions last week, missed check-in, `training_behind` event           |
| Marcus Bell  | over calories      | ~30% over target this week, meal plan sent                                    |
| Ellie Morgan | check-in to review | yesterday's check-in unreviewed, check-in photos                              |
| Tom Reid     | first week         | joined 3 days ago (AI-summary first-week state), starter form done            |
| Jordan Lee   | just invited       | invited profile, live invite code, set-up items                               |

Each accepted client has training history, a dated programme, 14 days of food
(Tom: 3), weight, starter and weekly check-in responses, notes and settings.
Plus: calendar sessions this week and next (incl. a weekly series and own
training), a meal-plan library (3 plans), a resources library (4 links),
forms (weekly check-in, starter) with schedules, and Today/Notifications
events (client accepted, check-in to review, form missed, training behind,
programme ending, workouts finished, a record).

### What it can't seed

- **Messages / chat:** threads live in Stream; nothing is written to Stream
  or to `chat_channels`. Opening a chat with a demo client is a live Stream
  call.
- **Progress photo images:** the photo set and photo rows are seeded with
  placeholder keys (`progress/<user>/<set>/<pose>.jpg`), but no S3 object is
  uploaded, so thumbnails don't load.
- **File resources:** only link resources (files need S3 objects).
- The coach declaration is not signed on the owner's behalf (inviting a NEW
  client asks for it, as in the real flow).
- Push: seeded notifications fire the database's push trigger like any
  insert, so a configured staging push setup may deliver the owner's three.
