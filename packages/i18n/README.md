# Text and languages

- `catalogues/<language>/<area>.json`: the text. English is the source.
- `reviewed/<language>/<area>.json`: what a native speaker has approved. For tools and tests only.
- `src/areas.ts`: the areas, and which app carries which (`APP_AREAS`).

## What gets loaded

English always, as the fallback. Any other language only when it is needed.

| App             | Import                        | Another language                                   |
| --------------- | ----------------------------- | -------------------------------------------------- |
| Web, every page | `@persistence/i18n/web`       | One file, fetched before it is shown               |
| Web coach       | `@persistence/i18n/web-coach` | One more file, fetched with the workspace          |
| Mobile          | `@persistence/i18n/mobile`    | In the app for offline use, read when first chosen |
| Server          | `@persistence/i18n/server`    | All of them, `notifications` and `errors` only     |

Each import is made once per app. Everything else imports `t`, `translator` and
the rest from `@persistence/i18n`, which holds no text. The web build fails if
a page brings text it doesn't need.

## Adding a language

1. `src/languages.ts`: add it to `SUPPORTED_LANGUAGES` and `LOCALES`. Type checking and the tests then name most of what is missing.
2. `src/plurals.ts`: add its rule to `PLURALS`. Don't assume "one" and "other": Polish has four forms.
3. `src/parseNumber.ts`: its thousands separator.
4. `catalogues/<language>/` and `reviewed/<language>/`: a file per area, listed in `src/catalogues.ts`. Counted text needs every form from step 2.
5. Load it: `src/text/web.<language>.ts` and `webCoach.<language>.ts`, and a line in `web.ts`, `webCoach.ts`, `mobile.ts` and `server.ts`.
6. Its own name and description, wherever a language is listed: `common:language.<language>`, mobile's `LanguagePresenter` and the web's `AccountMenu`.
   Two places also name the languages by hand and would drop a new one: `profileRepository.ts` in core and `profile-page.query.ts` in mobile.
7. `src/release.ts` and `release.json`: the switch there is for German only. A second language needs its own before it is merged, or production offers it as soon as German is out.
8. Database: a migration that adds it to the `profiles.language` CHECK.
9. Exercises: the same for the `exercise_translations.language` CHECK, a search index for the language, its `data/exercises.<language>.json`, and a line in the seed.
10. The phone's permission prompts: `packages/mobile/app.config.ts`.
