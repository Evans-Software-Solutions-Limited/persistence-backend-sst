# Project memory · persistence-backend-sst

### 2026-12-04 — PR #610 Inspector Brad follow-ups (PER-170)

Mobile only. Merged origin/main (#609; only STATE.md conflicted, both
entries kept).

- **All done offline:** `programmeRow(…, { fullOrder })`. On the
  relationship path (every open workout), an empty `inOrder` is "All done"
  even when the read still names a Next finished offline. The Home-cache
  path (Next only) leaves it off.
- **Failed read:** `Known` "unknown" carries `failed` (online and the
  relationship read or plans read errored). The section shows "Couldn't
  load your programme / meal plan. Pull to try again." instead of an empty
  heading (PER-159's "couldn't load" line in the section, not a hidden
  section). The plans' cold-start retries (~5.5 s) run before theirs shows.
  Offline keeps the back-online line.
- **Capped read (Inspector Brad, medium):** the relationship read is cut
  at 20 open workouts per coach, dated first
  (`listOpenAssignmentsForRelationships`). `fullOrder` is now
  `upcomingWorkouts.length < RELATIONSHIP_UPCOMING_WORKOUTS_CAP` (new
  constant in `domain/models/clientRelationship.ts`, mirroring the server's
  `limitPerTrainer = 20`; the server exports none). Tests: 20 dated rows,
  and 15 dated + 5 sequence all finished offline, are not "All done"; 19
  rows still are.
- **Unsettled read:** `useCoachTabPlan` re-reads relationships once when
  `isUnsettledRead(finished, readAt)` (as Train, #598).
- **Checks:** focused jest (CoachTabContainer, coachTabPlan.service,
  CoachingPresenters: 62 pass; the 3 new container tests and 2 service tests
  failed before the fix), mobile typecheck, oxlint (0 errors), prettier.
  Coverage: service 97/98/92/97, hook 99/96/100/100.

### 2026-12-03 — Athlete Coach tab "Your plan from <coach>" and no blended adherence on coach iPhone Overview ([PER-170](https://linear.app/evans-software-solutions/issue/PER-170), [PER-171](https://linear.app/evans-software-solutions/issue/PER-171); branch `claude/per-170-171-coach-tab-overview`)

Mobile only (`packages/mobile`). No backend, endpoint, migration, native,
package or app.json change. Canvas is the source of truth (Brad, 2 Dec).

- **PER-170 (C2e / C11k):** the dashed "Programme and meal plans — In
  development" placeholder is gone (`inDevelopmentSections` /
  `InDevelopmentRow` removed). New `domain/services/coachTabPlan.service.ts`
  (row text, plan pick, view state) and `ui/containers/coachTab/useCoachTabPlan.ts`.
  Programme row: name · "Week 6 of 12 · Next: Upper B" (no weekday, per the
  "no dates on assigned work" rule; "All done" when nothing is left; a dated
  programme shows its week only) → Train on the Training segment
  (`useTrainSegment` pending + set). Data: that coach's relationship
  `assignment` (`useClientRelationships("active")`), Next worked out with
  PER-140's `programmeOrder` (read rows minus workouts finished on this phone
  since the read was sent). Offline after a restart the relationship read is
  absent, so the cached Home payload stands in only when its programme's
  `assignedByName` is this coach. Meal-plan row: the coach's newest added
  plan, else newest waiting one (never dismissed/removed/archived), "2,500
  kcal · 180 g protein" → Fuel → Plan on that plan (`usePlanSheets.select` +
  `showFuelSection("plan")`; a waiting plan's C6 sheet opens there). Empty
  rows are left out (as C11k); with both read and empty: "No programme or
  meal plan from Ellie yet."; offline and unread: "Your programme / meal plan
  shows here when you're back online." Refreshes on focus and pull.
- **PER-171:** the blended "Adherence 86% Strong" card (`AdherenceBreakdown`,
  `BAND_TONE`/`BAND_LABEL`) is removed from `ClientDetailPresenter`; the
  per-area This week band (PER-127) carries adherence. No other blended
  figure renders on the iPhone client detail. `ClientDetail.adherence` stays
  in the payload model (unused on screen).
- **Not changed (flag):** the canvas programme title "Lean bulk · Upper /
  Lower" has no separate split field in the app's data; the row shows the
  programme name as named by the coach. Train shows only the first coach's
  programme (`relationships.data[0]`, PER-140), so with two coaches the
  second's row still opens Train on the first's. The Clients roster
  (`ClientRow`) keeps its blended-bar fallback for payloads without
  `adherenceByArea` (older server/cache only, PER-127).
- **Tests:** container (rows, Next moving offline, both navigations, plan
  pick per coach, C11k, empty, all done, offline unread, offline cached,
  other coach's cached programme ignored, refresh), presenter, service, and
  ClientDetailPresenter no-blended tests (fail on main). Changed files ≥ 90%
  lines and branches; `CoachTabPresenter` functions 86% (the pre-existing
  `onOpenResource ?? (() => {})` fallback).
- **Unverified:** on device (needs a build or OTA). Harness render only.
### 2026-12-04 — Coach iPhone Today matches C2b ([PER-186](https://linear.app/evans-software-solutions/issue/PER-186); branch `claude/per-186-coach-today-c2b`)

Mobile only (`packages/mobile`). No backend, endpoint, migration, native or
new-package change. Canvas is the source of truth (Brad, 2 Dec); no
per-screen glow and no opaque `$bg` root (PER-167's shared background).

- **Header:** 44px round buttons (rgba white .06 fill, hairline border; the
  invite button violet .14/.40). Search ("Search clients") is new and first;
  it opens the Clients tab, whose search bar is at the top. The bell stays
  (C10k says "Bell on Today") with its badge; Calendar stays until PER-195
  gives Today the C4b Queue | Calendar tabs. Without these two, Notifications
  and Calendar would have no way in.
- **Strip:** no card; hairline rules above and below and between cells, mono
  700 20px numbers, mono 12px "/y", uppercase 10px eyebrows (1.6
  letter-spacing). The canvas "Adherence" cell stays per area: Training x/y
  and Calories x/y (Brad's rule, 3 Dec). Clients now shows the seat cap
  ("14/20") from `useMySubscription` + `computeClientSeatVerdict`, the same
  cap the Clients tab shows; no cap when the plan is loading, lapsed or
  uncapped. `stripCells` takes an optional `clientLimit`.
- **Queue row:** uppercase 10px letter-spaced eyebrow in violet/ember; a
  20px type badge on the avatar (`todayBadge(kind)`: clipboard-check for
  answers, calendar for a missed form, dumbbell, layers, user, message in
  blue). Facts line is one line with ellipsis; action is a 36px pill.
  "+N more" is left-aligned violet.
- **Next line:** a hairline row (camera icon for a video call, else
  calendar) with a chevron; it opens the Calendar page. `NextSession` gains
  `video`.
- **Icons:** `IconClipboardCheck` and `IconVideo` added at the end of
  `icons.ts` (Lucide, already installed).
- **Tests:** new `CoachTodayPresenter.test.tsx` (strip styles, uppercase
  eyebrows, mono numbers, no "Adherence", 44px round header, badges, Next
  row with and without a handler); container test covers the seat cap,
  Search and Next routes and badges; service tests for `todayBadge`, the cap
  and `video`. Coverage on changed files: service 100%, presenter 100% lines,
  container 98% lines.
- **Checks:** jest on the five affected files only (`--maxWorkers=2`),
  mobile typecheck, mobile oxlint (0 errors), prettier on changed files.
  Full suite not run (memory).
- **Unverified:** device check. The web harness can't load Geist and
  centres text, so the screenshots show layout, not type.

### 2026-12-04 — One shared screen background with the canvas glow ([PER-167](https://linear.app/evans-software-solutions/issue/PER-167); branch `claude/per-167-shared-screen-glow`)

Mobile only (`packages/mobile`). No backend, migration, native, new-package or
app.json change. Canvas is the source of truth (Brad, 2 Dec).

- **Shared background:** `ui/components/ScreenBackground.tsx`. Every navigator
  passes `screenLayout={screenBackgroundLayout(tone?)}` — the (app) stack, the
  (tabs) navigator, the exercise-filters stack and (onboarding) (fixed to
  `athlete`) — so each scene, and any new route, draws `ScreenGlow`
  once. (auth) uses `authScreenLayout`: sign-in, sign-up, forgot-password
  and set-new-password are fixed to athlete; subscription-selection and
  success follow the mode (a signed-in coach reaches them from the drawer
  and the upgrade gates, so they glow violet). `useAuth.signOut()` already
  resets the mode to athlete.
  The root layout wraps `AuthGate` in one more `<ScreenBackground>` for
  root-level screens (bootstrap loader, auth callback, not found).
- **Tone:** follows `useUserMode` — athlete cyan (`$primary` at 9%), coach
  violet (`$accentTrainer` #A78BFA at 11%). `ScreenGlow` takes `tone`;
  colours live in `SCREEN_GLOW_TONES`.
- **One glow only:** nested backgrounds register with their nearest ancestor
  via context (layout effect); an ancestor with a background inside draws
  none, so tabs inside the stack, filters inside the stack and screens inside
  the root each show exactly one glow.
- **Base colour:** (app), (auth), (onboarding) and filters `contentStyle`
  `neutral1000` → `$bg` (tabs `sceneStyle` was already `$bg`).
- **Removed:** every per-screen `ScreenGlow`, the Sign in / Sign up / Forgot
  password two-layer `LinearGradient`, and the opaque `$bg` roots listed on
  the ticket (MealprintChrome, PlansShoppingList, ClientsContainer wrappers,
  coach Notifications + settings, chat inbox/thread, coach Calendar, Plan
  editor, Workout library) plus other full-screen `$bg` roots. Footers,
  avatar rings and inputs keep `$bg`.
- **No glow by design:** bottom sheets, the profile drawer, the full-screen
  photo viewer (`ProgressPhotoViewerPresenter`, opaque by intent), and
  `RequiredUpdatePresenter` / the `ErrorBoundary` fallback (both mount
  outside the navigators).
- **Tests:** `ScreenBackground.test.tsx` (cyan/violet, fixed tone, nested →
  one glow, unmount restores), `sharedScreenGlow.screens.test.tsx` (Coach tab,
  Mealprint, Shopping list, Sign in, a former own-glow screen, coach Today,
  Clients), plus Home and Fuel presenter tests. `test-utils` gains
  `inScreenLayout` and `expectOneVisibleGlow` (exactly one glow, right tone,
  nothing opaque over it). 100% coverage on `ScreenBackground` + `ScreenGlow`.
- **Follow-up risk:** screens must not paint a full-screen `$bg` root again —
  use `expectOneVisibleGlow` in tests for new screens.
### 2026-12-03 — Coach web: Nutrition plan detail in the page, neutral buttons, left-aligned rows, fixed-size glow ([PER-168](https://linear.app/evans-software-solutions/issue/PER-168), [PER-169](https://linear.app/evans-software-solutions/issue/PER-169); branch `claude/per-168-169-coach-web-fixes`)

Web only (`packages/web/src/coach`). No backend, endpoint, migration or
mobile change. Canvas is the source of truth (Brad, 2 Dec).

- **PER-168 (C3.2a):** `NutritionTab` no longer renders the plan detail as
  `aside.side` (position: fixed, z-index 40, over the header and tab strip).
  The tab is now `.nut-grid`, three in-flow columns: `.nut-plans` (target +
  meal plans), `aside.nut-plan` (the opened plan, middle, with a left rule)
  and `.nut-ate` (What Sam ate / calories line). At ≤1200px it is two
  columns with "What they ate" below; at ≤960px one column. `.side` itself
  is unchanged because the Check-ins form panel (`ClientFormPanel`) is a
  deliberate dismissible drawer. Plan cards and per-plan targets stay with
  the separate Nutrition tab ticket.
- **PER-169 buttons:** base `.btn` is now the canvas neutral outline
  (transparent, 1px rgba(255,255,255,.16), ink); `.v` (violet) and `.dang`
  clear the border. Cyan has no coach class any more. The 14 bare `btn sm`
  call sites are now `btn ghost sm`, except the two destructive confirms
  (Resources library "Delete", client Resources "Remove"), which are now
  `btn dang sm` like every other coach delete confirm. `.mkt .btn` overrides
  border/background, so the global rule doesn't change marketing buttons.
- **PER-169 rows:** `.row .tx` sets `align-items: flex-start; text-align:
  left` (the `.lk` button class was centring the name/subline column), and
  caps `.n`/`.s` at 100% so ellipsis still works. Inline `textAlign` hacks
  removed from the meal-plan library, Nutrition and Programme detail rows.
- **PER-169 glow:** the `.persistence-coach` radial glow is a
  `0 0 / 100% 900px no-repeat` layer (canvas frame 1280×900) instead of a
  percentage of the growing root.
- **Tests:** new `coach/__tests__/designFixes.test.tsx` injects the real
  `coach.css` (custom properties resolved, since jsdom can't) and checks:
  the Nutrition panel and its ancestors are in flow, nothing on the tab is
  fixed, the three-column order after the tab strip; `.btn` variants'
  computed colours; a source scan that no coach `.tsx` uses a variant-less
  `btn`; Workouts / Programme detail / Resources buttons; row alignment on
  the three list types; the glow rule. Note: vitest stubs CSS imports (even
  `?raw`) to "", so the test reads the file from disk; jsdom's UA
  `button { text-align: center }` outranks author rules, so text-align is
  read from the sheet.
- **Checks:** web vitest 2544 tests (one `isolation.test.tsx` timing failure
  under full-suite load, passes alone), typecheck, oxlint (0 errors),
  prettier, build.
- **Unverified:** staging browser check.

### 2026-12-02 — Snap AI: one tap from the camera button to Take photo / Choose from library ([PER-165](https://linear.app/evans-software-solutions/issue/PER-165); branch `claude/per-165-snap-one-tap`)

Mobile only (`packages/mobile`). No backend, endpoint, migration, native,
new-package or app.json change. Deliberate UI change from legacy, approved
by Brad (staging feedback, 2 Dec).

- **New flow:** tapping Snap shows the native choice straight away
  (iOS `ActionSheetIOS`; Android an `Alert` with the same three buttons, the
  app's existing pattern in `imagePicker.ts`): Take photo / Choose from photo
  library / Cancel. The camera or library opens, the photo is downscaled
  (`resizeToLongEdge` 1080, JPEG 0.7), and only then does the Snap sheet open,
  straight at analysing → confirm. Cancel at the choice, camera or picker
  opens nothing.
- **Shared hook:** `ui/hooks/useSnapPhotoCapture.ts` (choice, permission via
  `pickImage` + the native permission queue, camera/library, downscale) feeds
  `openSnap(start, slot, userMealId)`. `fuel-sheets.ts` gains `snapStart`
  (`photo` / `cameraDenied` / `cameraUnavailable`), cleared on close.
- **Entry points:** `useMealQuickActions.onSnap` (Fuel quick actions and Add to
  a meal) and `QuickAddSheetContainer.onSnap`. Quick-add now closes itself
  before the choice (so Cancel leaves nothing open) and carries its meal over
  explicitly. Offline and AI-gate checks are unchanged and run before the
  choice: offline does nothing (button already shows "Snap needs a
  connection"), a gate refusal calls `gateProps.onUpgrade()`.
- **Sheet:** the capture stage (camera frame, shutter, library button,
  "Frame your plate…" hint) is removed. A refused camera opens the existing
  denied stage (copy unchanged; Enable camera re-asks then opens the camera;
  Choose from library instead). A camera that can't open shows the existing
  error copy. Retry re-sends `lastPhotoRef`; "Choose another photo" re-runs
  the choice over the sheet (offline: the existing offline copy, no camera).
  `expo-camera`'s `useCameraPermissions` is no longer used by Snap.
- **Tests:** new `useSnapPhotoCapture.test.tsx`; rewritten
  `SnapAISheetContainer.test.tsx`; updated presenter, fuel-sheets, Quick-add
  and fuelLogContainers suites. 100% statements/branches/functions/lines on
  the hook, Snap container and presenter.
- **Recipe Snap (Brad: "yes change Recipe Snap the same way"):** the
  Add-recipe menu's "Snap a recipe photo" runs the same choice via
  `useSnapPhotoCapture().capture()` (online + AI gate first, unchanged), hands
  the outcome to the screen through `useAddRecipeMenu().snapStart`, and pushes
  `fuel/recipe-snap` only when there is something to show. The screen's
  capture stage (inline `CameraView`, shutter, library button, hint) is gone:
  a photo goes straight to "Reading recipe…" → the create form; camera refused
  → the existing denied stage; Retry re-sends the photo. `expo-camera` is no
  longer used by Recipe Snap. Its downscale is now the shared long-edge cap
  (was width-only 1080, which upscaled small images and over-sized portraits).
- **Inspector Brad leads on #608:** (1) every open, close and estimate call
  bumps a request id in `SnapAISheetContainer`, and a stale response is dropped
  (no more photo A's food on photo B's confirm); Recipe Snap does the same and
  also drops on unmount, so a late extraction can't seed or navigate. (2) A
  throw from `manipulateAsync` is caught as `photoUnreadable` ("Couldn't read
  this photo — try another one.") and opens the sheet or screen at the error
  stage instead of an unhandled rejection. (3) Quick-add → Snap carries the
  meal over only while the slot is unchanged, matching `keptMeal` for Scan.
- **Unverified:** on device (needs a build or OTA).

### 2026-12-02 — Staging launch crash: Metro loads TypeBox's CJS build (branch `claude/fix-staging-launch-crash`)

Mobile config only (`packages/mobile/metro.config.js` plus a test). No native,
package, version, app.json, backend or migration change. No EAS build or OTA
was run.

- **Crash:** iOS staging builds 33 and 34, plus builds 29 and 32 once they
  downloaded staging OTA `389de9f1-…`, abort about 250 ms after launch. The
  .ips shows expo-updates `ErrorRecovery.crash()` re-raising a fatal JS error.
  Sentry PERSISTENCE-MOBILE-E has it: `TypeError: Cannot read property
  'defineProperty' of undefined`, thrown at module init from
  `assignProgramForms.ts` → `@sinclair/typebox` → `build/esm/type/object/object.mjs`.
- **Cause:** with package exports, Metro resolves an ESM `import` through the
  `import` condition, which for TypeBox is `build/esm`. `object.mjs` declares
  `export var Object = _Object`. After Babel's ESM-to-CJS transform, the
  module's first line, `Object.defineProperty(exports, "__esModule", …)`,
  reads the hoisted local `var Object`, which is still undefined. Jest uses
  the `require` condition (`build/cjs`), so CI never saw it. The bug arrived
  with PER-147 (#566, react-hook-form + TypeBox) and is not in production
  build 55.
- **Fix:** a `resolver.resolveRequest` rule resolves every
  `@sinclair/typebox[/…]` specifier with `isESMImport: false`, so Metro takes
  the `require` (CJS) export. The bundle now holds a single copy of TypeBox;
  `@hookform/resolvers/typebox` already reached the CJS build.
- **Evidence:** release export (`expo export --platform ios --no-bytecode`) at
  333028e, evaluated in Node:
  - Before the fix, requiring `assignProgramForms` threw the Sentry TypeError,
    and 15 of the 16 bundle modules that import TypeBox threw.
  - After the fix, `assignProgramForms` builds `assignProgramSchema`, and all
    16 TypeBox-importing modules evaluate.
  - The `var Object = _Object` ESM module is gone from the bundle.
- **Test:** `__tests__/metro.typebox.test.ts` collects every TypeBox
  specifier used by `src/`, `app/` and `@hookform/resolvers/typebox`. It
  asserts each one is re-resolved as a `require` and that its `require` export
  is a `build/cjs` file, and that other modules pass through untouched. Without
  the rule, the 4 re-resolve cases and the pass-through case fail.
- **Still open:**
  - Every build shares runtime `1.2.0` (`runtimeVersion: appVersion`), and the
    native screen-orientation module shipped without a version bump. Any 1.2.0
    staging OTA reaches all of these binaries.
  - Phones that downloaded OTA `389de9f1` keep launching it, because it is
    newer than their embedded bundle, until a fixed OTA or build replaces it
    or the app is deleted.
  - A device build is needed to confirm launch.

### 2026-12-01 — Mobile performance: FlashList sweep, row memo, expo-image, ≤ 800 KB uploads, spec 12.5 + 12.6 ([PER-163](https://linear.app/evans-software-solutions/issue/PER-163); branch `claude/per-163-mobile-performance`)

Mobile only (`packages/mobile`). No backend, endpoint, migration, native,
new-package or app.json change. No UI change: same layouts, copy, testIDs
and labels; only list/image components and upload plumbing moved.

Most of 12.5/12.6 shipped in July (#237 expo-image, #238 FlashList sweep +
`React.memo` on ClientRow / PRCard / NotificationRow; ExerciseCard already
was). This closes what was left.

- **FlashList (12.5):**
  - `FilterAxisDetailPresenter` (exercise filter axes: muscles, equipment,
    difficulty, created-by): FlatList → FlashList v2 with `extraData`. Rows
    are a new memoised `FilterAxisRow`; a ref-backed stable toggle means the
    axis screens' inline `onToggle` arrows don't defeat the memo.
  - `AddExerciseList` (Add Exercises + Add to Superset popovers): was the
    whole exercise library (2,000+ rows with thumbnails) mapped inside a
    `ScrollView`. Now a FlashList that owns its scroll; the popovers drop
    their ScrollView wrapper. Loading / "No exercises found" still render in
    the same ScrollView (FlashList v2 ignores `flexGrow`), with each
    popover's old content style passed through (`contentContainerStyle`).
    Rows are a memoised `AddExerciseRow` (stable ref-backed callbacks,
    Set lookups instead of `includes`). The thumbnail gets
    `recyclingKey={exercise.id}` so a recycled cell never flashes the
    previous row's photo.
- **Memo actually working (12.5):** `ClientsListPresenter` defaulted
  `now = Date.now()` on every render (the container passes none), handing
  each memoised ClientRow a new `now` and re-rendering the whole roster on
  every keystroke / refresh. Now one clock per roster read
  (`useMemo(() => Date.now(), [clients])`); "seen Nd ago" re-stamps when the
  roster is re-read. Test fails on the old code.
- **Left as ScrollView + .map, on purpose:** ClientsList (Brad-approved July
  exemption: bounded by client slots, rows inside one Card, SearchBar in the
  scroll), ProgramsList (1–20, SearchBar + Card in the scroll), PRHistory /
  MealsTab / MealLog (nested in the You / Fuel ScrollView), WorkoutsList
  (two sections + scrollRef), History and BodyHistory (nested under charts
  and a calendar in one scroll), ChatThread (scroll-to-end + keyboard
  composer), ChatInbox and PlanAddFood (TextInput inside the scroll),
  EquipmentAwareSwapSheet (gorhom BottomSheet, documented in-file),
  ResourcesLibrary / FormsLibrary / CoachMealPlansLibrary /
  CoachWorkoutLibrary / CoachNotifications (light text rows under header
  controls, authored-volume bounded), ProgressPhotosGallery (sectioned photo
  grid; images already expo-image + cached).
- **expo-image (12.6):** `TogetherPartnersPresenter`'s two partner avatars
  (44 px row, 72 px sheet) were the last RN `<Image>` user photos. Same
  style/size/radius/label, `contentFit="cover"` (RN's default),
  `cachePolicy="memory-disk"`, no transition (RN Image had none on iOS).
  `git grep "<Image"` now only finds expo-image imports.
- **≤ 800 KB uploads (12.6):** new `src/shared/utils/uploadImage.ts`
  `compressImageForUpload(source, { maxEdge, quality, fit? })`: first encode
  is exactly the path's old size/quality (via `resizeToLongEdge`, never
  upscaling when size is known); if the file is over 800,000 bytes it steps
  quality −0.1 to a 0.5 floor, then the long edge ×0.8, always re-encoding
  from the original, max 12 encodes, then throws
  `UploadImageTooLargeError`. Wired into: avatar (`useAvatarUpload`, square
  512, q0.8), progress photos (`prepareProgressPhoto`, 2048, q0.85; bytes
  from the helper's read), resource images (`useResourceImagePicker`, 2048,
  q0.85), form photos (`readFormPhoto`, 1600, q0.8), **chat photos**
  (`ChatThreadContainer.addPhoto`: previously uploaded the camera original
  to Stream, uncompressed and possibly HEIC labelled JPEG; now 1600, q0.8;
  a photo that can't be converted isn't attached). AI photo calls (Snap AI,
  Recipe Snap, Equipment scan: 1080 px q0.7 base64, well under 800 KB) are
  unchanged as briefed. No exercise / recipe / meal photo upload path
  exists in the app.
- **Not measured:** 60fps (T-12.5.3) needs a device / simulator; it is a
  device check on the staging checklist ("PER-163 Mobile performance"),
  not claimed here.
- **Tests:** `uploadImage.test.ts` (reaches ≤ 800 KB, never upscales,
  square fit, fallback, budget, bounded throw, defaults), path tests for
  avatar / progress / resource (new `useResourceImagePicker.test.tsx`) /
  form / chat, `FilterAxisDetailPresenter.memo.test.tsx`,
  `AddExerciseList.test.tsx`, `rowMemo.test.tsx` (ClientRow via the roster,
  PRCard, NotificationRow skip re-render on unrelated parent updates),
  TogetherPartners photo props, `AddExerciseListItem.test.tsx`, extra
  avatar fallback / re-entrancy tests. Memo tests fail with `memo` removed
  (and the ClientRow one on the old `now` default). One existing test
  changed setup only: `clientResources.test.tsx`'s "file gone at Save" step
  now lets the picker's new size read succeed first.
- **Fix round (#605 Inspector leads on 5a3e68a):** (1) chat photos pass the
  picker's width/height (`pickFormPhotoAsset`; `pickFormPhoto` wraps it for
  forms), and the helper's unknown-size path no longer blind-caps the width:
  it encodes once with no resize, takes the manipulator's reported size, uses
  that encode when already inside cap + budget, else runs the long-edge steps
  from the original (form photos, kept as bare URIs in drafts, rely on this).
  A 750×1334 screenshot is no longer upscaled; a 3024×4032 photo is 1200×1600.
  Width cap only if the manipulator reports no size either. (2) chat: a photo
  that fails compression warns + "We couldn't use that photo." alert (was a
  silent drop). (3) `useResourceImagePicker.pick()` catches compression
  failures (unreadable file, `UploadImageTooLargeError`) with the same alert
  and resolves null (was an unhandled rejection via `void startUpload()`).
  New tests failed on 5a3e68a.
- **Checks (mobile, local):** prettier, typecheck, lint (0 errors), build,
  test:unit 797/800 suites: only the known local-only
  SubscriptionSelectionContainer and SavedGymsContainer (timeout) fail, plus
  clientResources, fixed and re-run green. Coverage all files 96.7 / 92.3 /
  96.7 / 97.9. Changed files ≥ 90 % except ChatThreadContainer branches
  (86.8 %: the uncovered branches are untouched defensive submit-refusal
  paths; the new photo lines are covered).

### 2026-12-01 — APP-B2: AI weekly summary on client detail and the C8 row, web + iPhone ([PER-128](https://linear.app/evans-software-solutions/issue/PER-128); branch `claude/per-128-ai-summary-grid`)

App only, on PER-156's read as merged (#585). No backend, endpoint,
migration or native change.

- **Read:** `GET /trainers/me/clients/:clientId/ai-summary`. Reading is what
  makes it (Brad, 29 Nov): no Generate or Regenerate button anywhere. iPhone
  drops the 1.2.0 lazy `POST …/ai-summary` and its Regenerate path
  (`ClientDetailContainer`), and the old `AISummaryCard`; the Overview slot is
  a normal `FrameSlot` until filled. `generateClientAiSummary` stays on the
  port for 1.2.0 parity, unused.
- **Renders:** the C3a/C3b grid (headline, one line per area with its dot,
  "Worth a check-in:"), areas in canvas order Training · Nutrition
  (`calories`) · Meal plan · Check-in; dots good green / check amber / info
  violet, status spoken for screen readers. A pre-PER-115 cached row (no
  headline) shows its paragraph alone.
  - Web Overview: C10f header "AI weekly summary · 21–27 Oct" + "Week 6 of
    12 · updated 3h ago". Web C8a row: violet eyebrow + sparkle + "Updated".
  - iPhone Overview: C10m/C10n section (title, "Updated", "21–27 Oct · week
    6 of 12"). iPhone C8c row: tinted box, headline and compact lines, no ask
    (the canvas row has none).
- **States:** loading (C1 skeleton), generating ("Generating today's
  summary…", re-read after 5 s), first week ("First week, too early to say.
  The first one comes on Mon 9 Nov."), no evidence (C1 "No summary yet — …"),
  unavailable (402 / 429 / 503: "The AI summary isn't available right now."
  + Try again), refused (403: "You no longer have access to Sam's AI
  summary."), error / offline-empty with Try again, offline with the saved
  copy and its "as of" time.
- **iPhone cache:** new table `cached_coach_client_weekly_summary` (per coach
  + client, cleared on sign-out), `useCoachClientWeeklySummary`
  (`useCachedResource` + `useDropOnRefusal`, as PER-159). The adapter stamps
  `readAt` for "as of" and maps 503 to `code: "unknown"` so cold-start retries
  don't call the AI again. Re-reads on the sections refresh key (pull,
  re-focus, sheet saves).
- **Web:** one query per client (`["coach","ai-summary",id]`) shared by the
  row and Overview; a 403/404 becomes the query's data (sticks, like
  PER-142/160); no retry on 402/429/503/offline.
- C3.9 switches and AI gating are the server's (switched-off areas are never
  sent; 402 shows unavailable).
- **Fix round (#604 Inspector leads on c6d2a7a):** web stops the 5 s
  "generating" poll once a read fails (`query.state.status === "error"`),
  so a failing re-read can't keep calling the AI, and shows unavailable /
  error with Try again instead of "Generating…". iPhone never saves a
  "generating" answer (nor shows one saved by an older build), and
  `weeklySummaryView` turns generating + an error into unavailable / error
  (offline line when offline). Tests failed first on c6d2a7a.
- Tests: web `aiSummary.test.tsx`, `aiSummaryApi.test.ts`, `clientFrames`
  NOT_YET counts (Overview 2 → 1, row 1 → 0); iPhone presenter, container
  (loading, offline cache, refusal, 503, refresh key, generating re-read,
  row), service, sst adapter, ClientsContainer row, ClientDetail slot wiring.

### 2026-12-01 — Coach website sign in: password, forgot password, branded magic-link email ([PER-162](https://linear.app/evans-software-solutions/issue/PER-162); branch `claude/per-162-coach-sign-in`)

Web only (`packages/web/src/coach`), plus a template test and docs. No
backend, endpoint, migration, native or Supabase project change.

- **Password sign in** on `/coach/login`, alongside the magic link: Email,
  Password, "Forgot password?", **Sign In**, "or", **Email me a sign-in link**.
  One react-hook-form; the resolver checks email + password for Sign In and
  only the email for the magic link (a ref records which button submitted).
  Calls GoTrue directly like the magic link (`coachAuth.ts`):
  `signInWithPassword` → `POST /auth/v1/token?grant_type=password`. Refusals
  are `CoachAuthError { field }`: `invalid_credentials`/`invalid_grant` → the
  Password field, `email_not_confirmed`/`validation_failed`/`email_address_invalid`
  → the Email field, anything else → the banner, always with GoTrue's own
  message (what the app shows). Success saves the session and opens Today;
  `CoachLayout` still gates role + coach subscription (PER-146).
- **Forgot password** (`shell/CoachPasswordReset.tsx`), the app's flow and
  copy: `/coach/forgot-password` → `POST /auth/v1/recover?redirect_to=…/coach/callback`;
  the callback reads `type=recovery` (`parseCallbackHash().recovery`) and goes
  to `/coach/reset-password` (new + confirm, min 6, must match) →
  `PUT /auth/v1/user` → Today. Reset page without a session → forgot password.
  `weak_password`/`same_password` → the New password field.
- **Magic-link email:** the branded template already existed in the repo
  (`supabase/templates/magic_link.html`, generated from `emailShell.ts` by
  `bun run email:templates`, in sync), but hosted Supabase still sends its
  default. Paste steps for staging + production (Magic link and Reset
  password templates) are in `docs/transactional-emails.md` § "Pasting the
  sign-in emails into Supabase". New `scripts/__tests__/magic-link-template.test.ts`
  checks the magic-link and recovery header/footer equal a real founding
  invite email's, plus the brand pieces and `{{ .ConfirmationURL }}`.
- **Brad, by hand:** paste the two templates per project; confirm hosted
  email OTP expiry is 1 hour; `/coach/callback` is already allow-listed for
  the magic link (reset reuses it).
- **Checks:** prettier; web typecheck, lint, build, test:unit (125 files,
  2473 tests); scripts typecheck, lint, test:unit.

### 2026-12-01 — Push from scratch: Stream push configs per build, Android FCM config (branch `feat/stream-push-providers`)

Push (Stream chat + Expo) set up from scratch on iOS and Android. Core +
mobile; no migration. **Needs new native builds on both platforms; OTA
won't carry it.**

- **Dashboards (done, by hand):** Firebase project `persistence-94007` with
  Android apps for `com.bradleyevans96.persistence`, `.staging` and `.dev`.
  APNs key `6GZ6G3UV3W` in Stream. Six named Stream push configs, all with
  `message.new` push on: Prod app `ios-production`, `android-production`;
  Dev app `ios-staging`, `android-staging`, `ios-development`,
  `android-development`. EAS FCM V1 key on `com.bradleyevans96.persistence`;
  iOS push key `G465KW83FM` already on prod and staging.
- **Push provider name, through the server:** PER-153 (#587) moved Stream
  `addDevice` to the server, so the name travels there. `POST /chat/devices`
  takes an optional `pushProviderName`; core accepts only the provider's own
  three names (`CHAT_PUSH_PROVIDER_NAMES`, else 422) and sends it to Stream as
  `push_provider_name`. Omitted (phones built before this) → no name, Stream's
  default config. The phone's `SSTApiAdapter.registerChatDevice` sends
  `pushProviderName(provider, extra.appVariant)` (`domain/models/chat.ts`:
  `ios|android` + `-production|-staging|-development`). Stream only pushes to
  a device through the config it registered under.
- Inspector Brad round 1 (7243569, 1 high): a build whose `appVariant`
  defaulted to production (local `expo start`, a laptop-published OTA) talks
  to staging, whose Dev Stream app has no `*-production` configs, so Stream
  would have refused every registration. Core now passes the name only when
  its own Stream app has it (`pushProviderNameForStage`: `SST_STAGE ===
  "production"` ↔ `*-production`); otherwise it registers with no name, as
  before.
- **Firebase file at PER-149's paths:** the single download (all three
  packages) is committed as `packages/mobile/firebase/google-services.{production,staging,development}.json`.
  `app.config.ts` now maps the development variant too, so `.dev` Android
  builds get push. (The original brief used `packages/mobile/google-services.json`
  via `app.json`; `app.config.ts` overrides that and Android EAS builds would
  still have failed. Brad chose the PER-149 paths, and chose sending the name
  through the server after the PER-153 conflict.)
- **Open:** first Android staging/dev build creates `.staging`/`.dev` in EAS
  credentials, and the saved FCM V1 key needs assigning there. iOS
  `play-testing` builds get `appVariant: "staging"` and so register as
  `ios-staging`, but carry the prod bundle ID, which no config covers.
- Not verified: any device push (needs the new builds); the full mobile jest
  run hangs locally (0% CPU, no output), so only related suites were run.

### 2026-11-30 — APP-G2: programmes in order with Next on athlete Train and coach C3.1, Assign with no start date ([PER-140](https://linear.app/evans-software-solutions/issue/PER-140); branch `claude/per-140-programmes-next`)

Design G part 2 on the app (uses BE-G1b #564, PER-151 #586 slots, PER-152
#591 Assign dialog and `next` read). Web + mobile only: no backend,
endpoint, migration or native change, so 1.2.0 phones are unaffected.

- **iPhone coach Assign programme sheet (C2d):** no start date (Brad, 29 Nov
  on PER-152). The client call sends no `startDate` (sequence mode); "Me" is
  listed first (cyan) in the programme-anchored sheet and uses
  `POST /users/me/program-assignments` (`api.assignProgramToMe`). Now
  react-hook-form + TypeBox (`ui/forms/assignProgramForms.ts`); refusals map
  to copy (`planning_not_available`, `coach_subscription_required` added).
  Still one pick at a time on iPhone (web does several).
- **Athlete Train · Training (C2f):** models read `scheduleMode`,
  `nextAssignmentId`, `weekOfProgramme`, `sequenceIndex`. A sequence
  programme shows `ProgrammeInOrderPresenter` ("From Ellie · Lean bulk ·
  week 6 of 12", Next + Start, then the next three in order); its workouts
  leave Today's training, which keeps dated (older) and single workouts as
  before. `domain/services/programmeOrder.service.ts`: Next = lowest open
  `sequenceIndex` after taking off workouts this phone finished since the
  read (training log; `local-…` ids always count, synced ones only when
  finished after the read), mirroring the server's `linkCompletedSession`
  order. Read time: first sighting of the relationships array, else
  `getHomeAge`. Start goes straight to the session behind the free-tier
  lock. Train shows the Training segment also when the cached Home payload
  has a live programme ("Me" lands in the coach's own Train).
- **Coach C3.1 Programmes slot (web + iPhone):** every programme from this
  coach with the client live on it, from the programme list + each live
  programme's detail (`next` from PER-152), "Week 6 of 12 · 4 a week ·
  workout 23 of 48", workouts in cycle order marked Done (before Next in
  the round) / Next; dated assignments keep their calendar week, no Next.
  Single workouts from the open workout assignments ("Any time", older ones
  keep their due date). iPhone: dropdown per programme, Start session on
  each workout (existing on-behalf session), "+ Assign" → Assign programme /
  workout sheets. Web: open blocks, "+ Assign" → programme picker (RHF) →
  PER-152's `AssignProgrammeContainer` with `initialClientIds`; no Start
  session (the web has no session runner). `libraryApi.clientAssignments`
  added (existing GET route).
- Not verified: any device or browser run, staging data.
- **Fix round 1 Dec (#598, Inspector Brad):** one additive backend change
  (Brad approved 1 Dec on PER-140): `GET /trainers/me/clients/:id/workout-assignments?scope=single`
  lists only single workouts (`program_assignment_id IS NULL`,
  `listOpenAssignmentsForClient(..., { singlesOnly })`), same coach gate;
  no param = unchanged response for 1.2.0 phones. Web
  (`libraryApi.clientSingleWorkouts`, replaces `clientAssignments`) and
  iPhone (`api.getClientSingleWorkouts`; the Programmes slot reads its own
  singles, Assign workout there bumps `refreshKey`) use it, so a 20+ row
  sequence programme can't hide singles (PGlite test: 28 sequence rows +
  1 single). Train's Next: read time is now when the read was SENT
  (`noteReadSent` in `useClientRelationships`, `useGetHome`, bootstrap's
  Home writer → `noteHomeReadSent`), and the sync layer notes each session's
  sync as it renames it (`noteSessionSynced` in `sync.command.ts`), replacing
  the container's `SyncTracker`/first-sighting times. App-lifetime only: a
  session synced in an earlier run is judged by finish time.
- **Fix round 2 (#598):** the iPhone Programmes slot re-reads singles and
  programme details when Client Detail regains focus (`useRefreshOnFocus`).
  The sync layer also notes when the session POST left (`syncSentAt`); a
  read sent while it was in flight is unsettled (`isUnsettledRead`), so Train
  reads once more instead of guessing. The server's answer to a read sent
  after the sync is the truth.
- **Fix round 3 (#598):** `syncSentAt` is the session record's FIRST
  dispatch, kept across replays (`noteSessionDispatched`; a replay with no
  note from this run counts from `createdAt`). A failed background re-read
  of the Programmes slot keeps what's loaded; the error shows only when
  nothing has loaded. The `createdAt` fallback (SQLite `datetime('now')`,
  zone-less UTC) is normalised to ISO UTC first.

### 2026-11-29 — Athlete forms follow-ups: push opens the form, Done and missed, Filled for you ([PER-154](https://linear.app/evans-software-solutions/issue/PER-154); branch `claude/per-154-forms-followups`)

Finishes PER-130 (#571). Backend and mobile; no migration, no native change.
Backend changes are additive (1.2.0 never calls the new route).

- **Form pushes:** `form_request` and `form_reminder` pushes add
  `data.deepLink = persistencemobile://forms/<requestId>`
  (`formDeepLink`, `scheduler/jobs/formRequests.ts`). A custom-scheme link
  on purpose: the 1.2.0 resolver maps an unknown scheme host to Home, while
  a bare `/(app)/forms/<id>` would pass through to a route 1.2.0 doesn't
  have (the PER-96 not-found loop). Mobile `deep-link.ts` maps
  `forms/<id>` (plain id only) to `/(app)/forms/<id>`.
- **`GET /users/me/form-history?cursor=&limit=`** (`listAthleteHistory`,
  `listAthletePausedForms` in `requestsRepository.ts`): the caller's own
  completed requests (response answers, its version's questions, reply,
  reviewedAt) and missed ones past the 7-day late window (same rule as
  `answerable`), newest sent first, keyset `(sent_at, id)`, limit ≤ 50.
  `replaced` = a later non-cancelled request of the same form on the same
  relationship. `paused`: weekly/daily forms (effective trigger) from
  ACTIVE coaches where every reaching rule is paused (whole rule or this
  client), archived forms left out. Pauses have no end date, so there is
  no "until".
- **Mobile:** `cached_form_history` (one JSON row per user, cleared on
  sign-out), `useAthleteFormHistory`. `coachFormsView` merges this phone's
  rows with the server's (server wins per request), five newest, then
  paused. Section is "Done and missed". Past response:
  `app/(app)/forms/past/[id].tsx` from the cache (offline); photos via
  `GET /users/me/media/:id` when online (`getMyMediaView`).
- **Filled for you:** `formPrefill.service.ts`. `sessions_done` = training
  log over today (daily) or the last 7 days, only when the log reaches back
  that far; `weight` = latest Body weigh-in within 7 days, kg or lb. Never
  over a saved draft answer. `progress_photos` photo questions take front /
  side / back (`useProgressPhotoCapture`); the front is the form answer
  (backend takes one photo per question) and all three save to Photos
  through `savePendingProgressPhotosCommand` after the form sends.
- **Weight synced to Body (orchestrator call, 30 Nov; C4d "Synced to
  Body"):** server-side, in `submitResponse`'s transaction
  (`formBodySync.ts`, `MeasurementRepository.create`). The first answered
  `prefill: "weight"` number question (kg/no unit or lb; other units
  skipped) becomes one `body_measurements` row at submit time, then
  `safeEvaluateStreaks(measurement_logged)`. A replay returns before the
  insert and a resubmit is 409, so the offline queue can't duplicate it.
  A kept "Filled for you" weight isn't saved again: the phone sends the
  ids of kept filled answers as optional body `prefilled: string[]`
  (`prefilledIds`, queue payload and direct send), and the server skips the
  weight question when its id is listed. No server-side guess from recent
  weigh-ins (06246ba's `sent_at` window could drop a real weigh-in on a
  long-open form). Phones without prefill (1.2.0) omit it, so every weight
  they send is saved. The draft (`LocalFormState.prefilled`, field → value)
  remembers what each open filled in (`filledInValues`), so a draft resumed
  after the weigh-in aged out, or after a newer one, still sends a kept value
  as filled in (Inspector Brad, 2af88dd). The record is also written by
  the send itself (queue and photo send), so a form sent untouched and sent
  again after a dead row, a 422 or a failed send keeps it (0c3b613). Body refetches `/body-trend` when
  shown.
- **Pause has no "until":** kept as "Paused by Ellie" (orchestrator call).
- **Copy:** `HEALTH_SCREENING_COPY` set (Brad, 29 Nov) with
  `healthScreeningCopy(firstName)`; coach declaration draft markers removed
  (text and version unchanged).
- **Inspector Brad fixes (709e95f, 3 low; 06246ba, 1 low):** the
  unchanged-weight check is the phone's `prefilled` list (above), so neither
  a late offline submit nor a long-open form gets it wrong; a history cursor whose id isn't a UUID, or whose year is outside 1–9999,
  reads from the start instead of a 500; prefill still fills a question the
  saved draft left blank (`""`/`null`), only a real answer blocks it.
- Not verified: device, staging, a real push tap.

### 2026-12-01 — Core API answers every CORS preflight with 204 ([PER-161](https://linear.app/evans-software-solutions/issue/PER-161); branch `claude/per-161-options-preflight`)

Urgent bug: the coach web on staging showed "You're offline" because every
authenticated preflight (`OPTIONS /profile`, `/trainers/me/clients`,
`/health`…) got 404 from Elysia, so browsers never sent the real request. The
gateway sends `OPTIONS` to the Lambda through `$default` and adds the CORS
headers itself, but nothing answered the preflight on routes without an
explicit `.options()`.

- **Fix:** `microservices/core/src/shared/corsPreflight.ts`
  (`installCorsPreflight(app)`): an app-level `onRequest` hook that answers
  any `OPTIONS` with an empty 204 before routing and auth. No headers (the
  gateway owns CORS; gateway config unchanged). Called in `src/api.ts` AFTER
  the route chain (so `adminCors` / `vouchersHandler` onRequest hooks run
  first and keep their own answers) and BEFORE `honoApp.mount` reads
  `app.fetch`. Paths with an explicit `.options()` route (leads, founding,
  BLC, subscription-tiers, store-click) are read off `app.routes` and skipped,
  so they keep answering themselves. `CoreApi` type unchanged.
- **Not covered:** the Hono-forwarded `/together/*`, `/social/*`, `/places/*`
  and `/app-policy` never reach the Elysia root app; the web does not call
  them (mobile only, no preflight).
- **Tests:** `src/shared/__tests__/corsPreflight.test.ts` (real route modules
  in api.ts order: `OPTIONS /profile` no auth → 204 empty, `GET /profile` no
  auth → 401, admin/voucher/leads/founding/BLC/tiers preflights unchanged,
  source-order check in api.ts). Also smoke-tested the real Lambda `handler`
  with API Gateway v2 events locally.
- **Checks:** core prettier, typecheck, lint, test:unit (456 files, 6872
  tests, coverage 97.7/93.48/98.11/98.2). Staging: open the coach web after
  deploy and confirm it loads.

### 2026-11-30 — APP-B1 per-area adherence on coach web + iPhone ([PER-127](https://linear.app/evans-software-solutions/issue/PER-127); branch `claude/per-127-per-area-adherence`)

Screens only, reading PER-114's one calculation (`computeAdherence`). No
backend, endpoint, migration or native change; every new wire field is
optional, so older servers, older caches and 1.2.0 phones are unaffected.
Nothing is recalculated on the device; areas are never blended; only tracked
areas show (the server leaves the others out, `{}` = "Not tracked").

- **Web:** `coach/lib/adherence.ts` (pure display helpers),
  `clients/Adherence.tsx` (`AdherenceCell`, `ThisWeekBand(Container)`,
  `RowThisWeek`, `RowFacts(Container)`), `nutrition/WhatTheyAte.tsx`.
  C8 table gains an Adherence column from roster `adherenceByArea`. C3
  Overview `thisWeek` slot = band from `GET …/adherence?window=7d` (same
  query key as the Nutrition tab), offline "as of". `ClientRowSlots` gains
  `thisWeek` + `facts` (appended): This week lines from the roster; Next
  session from the PER-123 calendar (next 28 days, not cancelled/declined);
  Weight from `GET /clients/:id/body-trend?window=7d` (latest, change over
  the 7 days). Nutrition tab: "What {first} ate · 7 days" from
  `calories.perDay` replaces the one-line calories section when days exist.
- **iPhone:** `domain/models/adherence.ts`, `domain/services/adherence.service.ts`,
  `presenters/coach/AdherencePresenters.tsx`. `ClientRow` shows per-area
  figures in place of the flag pills and the blended % bar when the payload
  has `adherenceByArea` (old cached payloads keep the old look). Overview
  `thisWeek` slot from the cached detail's `last7Days` (offline "as of" from
  `getClientDetailAge`). C3.2b per-day list from `perDay` (adapter passes it
  through). The C8c expanded row has no PER-127 lines on the canvas.
- **Checks:** prettier, web typecheck/lint/build/test:unit, mobile
  typecheck/lint/test:unit (see the PR).

### 2026-11-30 — Mealprint: show the last result on reopen; "Add to shopping list" says it saves a plan ([PER-157](https://linear.app/evans-software-solutions/issue/PER-157); branch `claude/per-157-mealprint-cache`)

Brad's 29 Nov decisions on the PER-134 canvas differences, then his 30 Nov
ruling: **an explicit Generate always makes a fresh AI call**; the store is
only for showing a result again when Mealprint is reopened. Backend + mobile,
additive, no native change. Migration `20261130101500_mealprint_result_cache.sql`
(not run; rollback in `supabase/rollbacks/`).

- **Table** `mealprint_result_cache`: one row per (user, kind, input hash);
  kind `meal_suggest` | `plan_generate`; `state_hash`, `local_date`,
  `request` and `result` (the response `data`). Drizzle in
  `packages/db/src/mealprintCacheSchema.ts`. Rows past the window are pruned
  on write (the writer's own rows only).
- **Hashes** (`nutrition/mealprint/ai/resultCache.ts`): sha256 of canonical
  JSON. State = target + preferences (+ the day's logged food for One meal;
  plan-generate never reads the log). Input = state + request options.
- **Window:** same phone day (`date` / `planDate`; server UTC day when an old
  phone omits planDate) and under 3 hours (`MEALPRINT_CACHE_TTL_MS`).
- **Handlers:** meal-suggest and plan-generate keep every successful model
  result before replying (so a cancelled call that finished is kept) and
  never answer from the store. The write is bounded by
  `KEEP_RESULT_TIMEOUT_MS` (1 s, Inspector Brad #593) so it can't push a
  charged answer past the gateway timeout; failures are logged only. A write
  slower than 1 s is usually lost (Lambda freezes after the reply) and is
  logged as `[mealprint-cache] event=write_abandoned` for a metric filter.
- **Route** `GET /nutrition/ai/mealprint/recent?kind=&date=` (end of
  `nutritionRoutes`): newest fresh row for the day while its state hash still
  matches; `meal_ai`-gated; no AI call; `{ data: null }` otherwise.
- **Mobile:** on open (online) `useRecentMealprint` fetches the last result and
  `restore`s it into `useMealSuggest` / `usePlanGenerate` with its options (a
  loader frame while checking). Whole day restores only when the stored day's
  Your meals equal what Generate would send now (both none, or the same names
  and slots). Suggest / Generate / Try again send no cache flag. The builder
  has a line under "Add to shopping list": "Saves this day as a plan, then
  adds it to your list".
- Not verified: Lambda finishing after the phone disconnects (expected for
  API Gateway + Lambda, not tested on staging), any device run, staging.

### 2026-11-29 — Chat push devices through the server; release after offline sign-out ([PER-153](https://linear.app/evans-software-solutions/issue/PER-153); branch `claude/per-153-chat-device-release`)

Fixes the #584 gap: a phone that signed out offline (or before chat
connected) kept its Stream push device under the old athlete.

- **Migration** `20261129224153_chat_push_devices.sql` (+ rollback): one row
  per push token → holder `user_id`, provider `apn|firebase`, RLS on, no
  policies. Additive, idempotent. **Not run anywhere.**
- **Backend** (`chat/chatDevices.ts`, routes in `chatHandlers.ts`):
  `POST /chat/devices {token, provider}` (JWT; coaches = trainer side of any
  `chat_channels` row → 403 `chat_push_coach`; no chat → 403; takes the token
  off any other holder in Stream + our table, then Stream `addDevice` with the
  secret), `POST /chat/devices/remove {token}` (JWT; own device only, another
  user's → 404), `POST /chat/devices/release {token}` (no auth; in-memory
  60/hour per trusted source IP; removes from whoever holds it; unknown
  token → same 200). Tokens only in bodies; handlers parse bodies themselves
  (no `t.Object`, whose 422 echoes values) and log `safeErrorSummary` only.
  `StreamChatClient.addDevice/removeDevice` (REST `/devices`; query string
  kept out of error messages).
- **Mobile:** `application/commands/chat-device.command.ts` runs every device
  call in one serial queue. The phone no longer calls Stream `addDevice` (port
  method removed). `useChatSession` registers through the server; on sign-out
  / account switch it queues `releaseChatDeviceOnSignOutCommand` (writes the
  token to AsyncStorage `persistence.chatPushRelease`, which survives
  `storage.clearAll()`, then calls release); the client `removeDevice` stays
  as a fallback. Root `ChatDeviceReleaseBootstrap` (`useChatDeviceRelease`)
  retries a pending release when online/foreground, signed in or not. A
  successful registration of the same token clears the record.
- Not verified: real Stream device API responses, any device run, staging.
- **Inspector Brad round 1 (#587):** (1) a successful registration also stores
  `{userId, token}` in AsyncStorage `persistence.chatPushRegistered`; sign-out
  writes the release record from it (this launch or an earlier one) with no
  permission check or native call, and only falls back to the native token
  under a 2 s deadline (`NATIVE_TOKEN_LOOKUP_MS`), so a hanging APNs/FCM call
  can't stall the serial queue. (2) `registerChatDevice` upserts the
  `chat_push_devices` row before Stream `addDevice`. (3) `chat_push_devices.user_id`
  now `REFERENCES profiles(id) ON DELETE CASCADE` (migration edited in place,
  still not run): the purge hard-deletes the profile as its final step, so an
  erased account's rows and raw tokens go with it.
- **Inspector Brad round 2 (#587):** the "theirs now" skip in
  `releaseChatDeviceOnSignOutCommand` applies only to this launch's in-memory
  registration. A stored registration naming another account is stale (that
  session ended with the app closed) and is now released on sign-out, so a
  coach or an unregistered athlete signing out no longer leaves the earlier
  athlete holding the phone. Merged main (#586) first; STATE.md conflict only.
- **Inspector Brad round 3 (#587):** a stale stored registration is no longer
  released only at the next sign-out. `releaseStaleChatDeviceCommand` (serial
  queue) releases it when this launch registered nothing and the stored record
  names someone other than the signed-in user, or anyone when nobody is signed
  in. `useChatDeviceRelease` calls it once auth has settled (never while a
  session is still restoring), online or not; offline it leaves the release
  record for the reconnect retry. CI's one failure (`ClientsContainer` PER-77
  Retry test) was a 1 s `waitFor` timing out on a loaded runner; it passes
  locally 3/3 and now waits up to 5 s. Merged main (#588): mobile `api.port.ts`,
  `sst-api.adapter.ts` and the in-memory API adapter resolved by hand, both
  sides kept. Migration timestamp unchanged (`20261129224153`).

### 2026-11-30 — APP-H2 coach muscle map: Worked, Strength · 4 weeks, PRs hit, web + iPhone ([PER-142](https://linear.app/evans-software-solutions/issue/PER-142); branch `claude/per-142-coach-muscle-map`)

Fills PER-151's muscle slots from `GET /trainers/me/clients/:clientId/
training-review?window=7d` (PER-113). No backend, endpoint, migration or
native change; the Records slot on C3.1 is left for PER-159.

- **Web:** new `coach/training/` module (own `TrainingApiContext`, like
  photos): `MusclesContainer` (one React Query key per client, shared by
  Overview, Training and the C8 row; offline keeps the last answer with "as
  of") → `MusclesView` (Worked | Strength tabs, map, "Muscles hit" rows,
  "+N more" hover list, PRs carousel; the row variant is map + top 4 only).
  Body art: `bodyPaths.ts` is react-native-body-highlighter 3.2.0's MIT path
  data (male/female, front/back, hair dropped), generated from its
  `dist/assets` and loaded with a dynamic import (own 88 KB chunk), so no
  new dependency. Rules in `review.ts`. Wired in `ClientPage` (overview +
  training slots) and `ClientsListContainer` (`rowSlots`). Test helper
  `renderCoach` takes `training` (empty week by default).
- **iPhone:** `ApiPort.getCoachClientTrainingReview`, cache
  `cached_coach_client_training` (new table, `StoragePort` get/cache/clear,
  wiped on sign-out), `useCoachTrainingReview` (cache-first, refresh on
  open / pull-to-refresh, 403/404 drops the cache), `ClientMusclesContainer`
  → `ClientMusclesPresenter` (tabs, map, rows, "+N more" drawer C3.1e, PRs
  carousel; row variant has map, top 3 and PRs). `MuscleMap` gained optional
  `colors` and per-region `fill` (defaults unchanged for the You page).
  Rules in `domain/services/coachTrainingReview.service.ts`. Wired in
  `ClientDetailContainer` (overview + training slots) and `ClientsContainer`
  (`rowSlots`).
- **Rules:** gold = a PR this week on a lift training the muscle; Strength
  tones gold record / green ≥ +1.5 % / red ≤ −1.5 % / grey otherwise or one
  workout; one PR card per lift (strongest record type); top rows per board
  (web 5/5/4, iPhone 5/4/3).
### 2026-11-30 — APP-I2 part 2: iPhone calendar (C4b), schedule sheet (C4c), athlete upcoming sessions, offline ([PER-144](https://linear.app/evans-software-solutions/issue/PER-144), 2 of 2; branch `claude/per-144-iphone-calendar`)

Mobile only, on the merged BE-I2 routes (PER-123, #568). No backend,
migration, native or app-version change. Brad, 29 Nov: Calendar is an icon
in the coach Today header that opens its own page.

- **Domain:** `domain/models/coachCalendar.ts` (wire shapes 1:1 with #568),
  `domain/services/coachCalendar.service.ts` (ported from the web's
  `coach/calendar/lib.ts`: labels, five-colour key, C4b agenda with
  Done / Next / Declined / Cancelled, forms due per day and form, week-strip
  dots, the visible week ± 2 weeks window, optimistic create / edit / cancel,
  athlete upcoming rows).
- **Offline:** new SQLite tables `cached_coach_calendar` (one range per
  coach + a `conflict` note) and `cached_my_coach_sessions` (cleared on
  sign-out). `application/commands/coachCalendar.command.ts`: entity
  `coach_session` (POST keyed with the online attempt's Idempotency-Key;
  PATCH `?scope=` + `expectedRevision`, folded into a never-sent edit of the
  same session and scope; DELETE `?scope=`) and `my_coach_session_answer`
  (POST respond, newest unsent answer wins). A session booked offline has a
  `local-…` id (repeats `<id>-2`…); until it syncs it can only be cancelled
  as a whole (drops the queued create), never edited, so no queued row ever
  carries a local id in its endpoint. Sync success swaps the create's local
  sessions for the server series; an edit's success rebases later queued
  edits (target: from the sent revision; other series members: only when the
  server moved them by exactly one). `sync.command.ts` gained three blocks:
  409 / 404 on a session edit or cancel (cache takes `current`, queued edits
  dropped, calendar says "changed on another device"), the success capture,
  and a settled answer refusal (409 / 404 → resolved). Reads overlay queued
  intent (`reconcileCoachCalendar`, `reconcileMySessions`).
- **Screens:** `/coach-calendar` (`CoachCalendarContainer`, C4b: back to
  Today, selected day eyebrow, week label with prev / next, week strip with
  dots, agenda rows, forms due expand to clients → Check-ins tab, violet +
  FAB). Session sheet (details, answers, Edit, Cancel / this and later).
  `ScheduleSheetContainer` (C4c, react-hook-form + TypeBox in
  `ui/forms/scheduleSessionForms.ts`, ported from the web form): from the
  calendar (Who + Your training) and from Client Detail (new header calendar
  button, this client only). Online writes go straight to the API so 422 /
  404 land on fields and 409 shows the latest copy; offline / no answer →
  queued. Athlete: `useMyCoachSessionsSection` renders "Upcoming sessions"
  with Accept / Decline in the Coach tab (selected coach, after the forms)
  and on Home (every coach, "With Ellie"; only while coached, coaches read
  from the cache only).
- **Session pushes open the session** (Brad: pushes open what they're
  about): the `coach_session` push already carries `data.sessionId` and
  `relatedEntityId`, so no backend change. `resolveNotificationRoute`
  maps `coach_session` → `/(app)/(tabs)/coach?sessionId=…` (no id → the
  Coach tab); the Expo adapter does the same for warm and cold (killed-app)
  taps. The Coach tab selects that session's coach and picks the row out
  (shown even past the first five); a session that's gone just opens the
  tab. The push has no `deepLink`, so 1.2.0 still lands Home; pinned by
  `coaching/sessions/__tests__/sessionPushContract.test.ts`.
- **Shared files:** appended only at list ends (ports, adapters, tables,
  `sync.command.ts` imports / blocks).
- **Inspector Brad on 4cd13e0, fixed:** (1) the #594 hand merge dropped
  the `);` closing `cached_coach_client_training`, so init failed on every
  launch; restored, and the new `sqliteInitDdl.test.ts` runs the real
  `initialize()` + `clearAll()` on Node's `node:sqlite` (expo-sqlite mocked
  onto it), so a broken init statement now fails CI. (2) An online edit
  with no answer is queued "maybe sent" (dispatched, never folded into);
  a replay 409 `revision_conflict` whose `current` is exactly one revision
  on and holds every sent field counts as synced, and later edits rebase.
  (3) Online edit / cancel queue behind a queued write of the same session
  (or one a "this and later" write reaches) instead of racing it
  (`hasQueuedWrites`). (4) Reads keep the later occurrences a queued
  "this and later" edit or cancel already changed.
- **Inspector Brad on a8580e8, fixed:** a timed-out "this and later" edit
  counted as synced now also moves the later, uncancelled occurrences one
  revision on (cache and their queued edits), since the 409 carries only
  the named session.
- **Inspector Brad on ae317ad, fixed:** no more guessing which
  occurrences moved. A maybe-sent series row notes, in the calendar cache
  (`seriesBases`, keyed by queue row id, carried through reads, dropped
  when the row settles), the later occurrences the phone held and their
  revisions. If the replay is ours, only those still at the noted
  revision move on by one; anything a read brought in since is already
  the server's copy.
- **Inspector Brad on 141a6bd, fixed:** every new "this and later" PATCH
  row now gets its note, not only the online-timeout one, so a drain send
  that commits without an answer is covered too. Notes move on when an
  earlier edit syncs (same rule as queued revisions), and a read before
  the row is first sent notes the occurrences it brings in. Series
  cancels need no note (DELETE replays are idempotent and cancelled
  sessions can't be edited).
- **Inspector Brad on cbda8aa, fixed:** a 409 counts as this phone's own
  edit only when an earlier send got no answer (`dispatchCount > 0` on
  the drain's pre-send copy: maybe-sent or sent before). A first send's
  409 is a real conflict, even when the server's copy matches.
- Not verified: any device or staging run.

### 2026-11-30 — Coach Photos: a refusal sticks through later failed reads, web + iPhone ([PER-160](https://linear.app/evans-software-solutions/issue/PER-160); branch `claude/per-160-photos-denied`)

Mirrors #594's muscle-map fixes (PER-142) for the PER-138 Photos tab. Web +
mobile only; no backend, migration or native change. Refusal = the coded
403s `denialOf` / `denialFromResponse` already map (`photos_off`,
`photo_sharing_not_granted`, `not_your_client`); this route sends no 404,
and `account_deleted` stays a plain failure.

- **Web (`PhotosContainer.tsx`):** the query function turns a refusal into
  data (`{ denied }`), so it shows at once (not retried), replaces loaded
  photos, and React Query keeps it through later offline/server failures
  until a read succeeds. Other failures still retry 3 times. Before, the
  denial lived in `q.error`, so an offline refetch replaced it and the old
  `q.data` photos came back.
- **iPhone (`useCoachClientPhotos.ts`):** latest read wins (per-hook read
  counter), a refusal always applies, and a module-level refusal count per
  coach+client drops any success from a read that started before a refusal
  — including the tab's slow 4-minute read landing after compare's refusal,
  which used to re-cache the photos. Round 1 (Inspector Brad on #597): the
  cache clear and refusal count run right after the read, before the
  mounted/client check, so a 403 landing after compare closed, the page
  closed or the client switched still clears and counts; only the state
  updates sit behind the check.
- **Tests:** web `photos.test.tsx` and mobile `coachPhotos.test.tsx`, new
  "a refusal sticks (PER-160)" blocks. Fail before the fix: web loaded →
  refused → offline; iPhone older 200 after compare's refusal, and older 200
  after a same-screen refusal (client switch overlap). The web older-200 and
  iPhone loaded → refused → offline cases already held (React Query cancels
  the older read; the hook already kept the denial) and are now locked in.


### 2026-11-30 — Web coach Library: Programmes and Workouts, C12a–h and S1–S16 ([PER-152](https://linear.app/evans-software-solutions/issue/PER-152); branch `claude/per-152-web-coach-library`)

Web build of Brad's signed-off C12 boards (29 Nov decisions on PER-152),
plus one small additive backend read. No migration, no native change, no
mobile change.

- **Backend (additive):** `GET /trainers/me/programs/:id` assignments gain
  `next: { workoutId, workoutName, number, of } | null` (sequence
  assignments only; `of` = workouts created for the assignment, null when
  the programme is ongoing). One extra grouped query
  (`loadNextWorkouts` in `programs/sequenceProgress.ts`) and only when a
  sequence assignment has a Next; the ownership check is the existing
  `created_by = trainerId` on the programme row. 1.2.0 phones ignore it.
- **form-limits:** `PROGRAM_LIMITS` appended (name 120, description 2000,
  1–104 weeks or Ongoing, 1–7 days, 50 workouts) — the values the programme
  routes already enforced; the create/update handlers now read them.
- **Web:** `packages/web/src/coach/library/` with its own `LibraryApiContext`
  (programme routes, `/workouts?type=mine&limit=200`, workout create/update,
  `workout-assignments`, `/exercises`, muscle groups, equipment). Routes
  appended at the end of `CoachApp`'s list. Library tabs: Workouts ·
  Programmes are live links in the shipped order. Programme list/detail/
  builder (drag + arrow-key reorder, How it runs, Brad's builder note), Assign
  dialog for several clients (one assign call per client, no `startDate`, the
  two Show in… switches, per-client S10 refusals), Duplicate = read + create
  "Copy of …" with the same workout ids, delete keeps the 409 (S11). Workout
  list/preview/builder with the C5 set editor (`workoutBuilder.ts` mirrors
  PER-139's rules: old ranges stay as saved until a set changes), Add
  exercises (chip → muscle groups by name), Create a workout in place from
  the programme builder. Single workout assign from Workouts (no due date).
  Set-up step's Programme section (`WEB_SECTIONS`, `ProgrammeEditor`).
  Forms: react-hook-form + TypeBox (`programmeForm.ts`, `workoutForm.ts`,
  `assignForm.ts`), server 400/422 mapped to fields.
- Inspector Brad round 1 (5f8eb85, 2 low): programme Duplicate now ignores a
  second click while a copy is in flight (ref guard in
  `useDuplicateProgramme` + both buttons disabled on `busy`); the workout
  builder keeps a saved null `targetSets` / `restSeconds` as null on save
  and only applies 3 sets / 90 s when the set editor or rest stepper first
  touches the exercise (collapsed rest shows "—").
- Inspector Brad round 2 (029163d, 1 low): the server kept rewriting a sent
  `restSeconds: null` as 90. `WorkoutRepository.toWorkoutExerciseInsert`
  now defaults only an omitted rest (`=== undefined ? 90`); an explicit null
  is stored as null. Phones always send a number (`?? 90` in the mobile
  commands), so nothing changes for them. Loadout variations copy the
  parent's rest through the same helper, so a null rest now stays null there too.
- Not verified: any browser run, staging data, the `next` read against a real
  database (unit-tested with stubs only).

### 2026-11-30 — Coach meal plans read "Assigned"; Library → Resources "Shared with" ([PER-155](https://linear.app/evans-software-solutions/issue/PER-155); branch `claude/per-155-assigned-shared-with`)

Brad's 29 Nov decisions on top of PER-135 (#577) and PER-143 (#580). No
migration, no native change; backend change is one additive read.

- **Backend:** `GET /trainers/me/resources/shared-with` (trainer role, behind
  the coach subscription guard like the other `/trainers/me/*` routes) →
  `{ data: { sharedWith: [{ resourceId, clientIds }], asOf } }`.
  `listResourceShares` in `coaching/resources/resourceRepository.ts`: the
  caller's own live assignments of their own live resources, on an ACTIVE
  relationship whose trainer is the caller, client account not deleted;
  newest assignment first; resources nobody has are absent. It does not
  filter on the C3.9 Resources switch (same rows as the C3.7 client tab).
  Tests in `resources.integration.test.ts` (PER-155 block): order, dedupe,
  two coaches of one athlete, a forged cross-coach row, removed / archived /
  inactive / ended / deleted-client cases, 403 athlete, 401 anonymous.
- **Meal plans (web + iPhone):** a sent plan's status reads `Assigned` (was
  "Sent N days ago"); the editor line reads "Sam Patel · Assigned · edits
  reach Sam automatically". `daysAgo` / `sentWords` removed from
  `web/src/coach/lib/mealPlans.ts` and `mobile/.../coachMealPlans.service.ts`;
  `assignmentStatus` no longer takes `now`. "In Sam's plans · used N days",
  "Sam chose Not now" and the "Sent to Sam" send confirmation are unchanged.
  The client's notification is untouched.
- **Resources web:** Library → Resources table gains a Shared with column
  (first names, up to 2, then "+N"; "Not shared"; "—" if the read failed) and
  a Shared with row in the side panel (full names). Names come from the
  roster. `coachKeys.resourceShares` is invalidated by Share, Delete and the
  client tab's add / remove.
- **Resources iPhone:** each Library → Resources row has a second line
  "Shared with Sam, Priya +1" / "Not shared yet". New SQLite cache
  `cached_coach_resource_shares` (wiped with the other caches),
  `useCoachResourceShares`, `ApiPort.getCoachResourceShares`. Refreshed after
  Share, Delete and pull to refresh.
- No "Opens" / "Opened N times" existed in code (they were canvas-only), so
  nothing to remove there. The C3.7 client tab's Opened / Not opened pill is
  kept (not named in the decision; flagged to Brad).

### 2026-11-30 — C3 Overview / C3.1 Training sections filled, web + iPhone ([PER-159](https://linear.app/evans-software-solutions/issue/PER-159); branch `claude/per-159-overview-training-sections`)

Fills PER-151's slots that no other ticket owns. PER-142 (muscles, PRs
carousel), PER-127 (This week, adherence), PER-128 (AI summary) and PER-140
(programmes) slots untouched. No migration, no native change; 1.2.0 phones
unaffected (new paths only).

- **Backend (additive):** `coaching/clientSections/` mounted at the end of
  `coachingRoutes`. `GET /trainers/me/clients/:clientId/training-week` (last
  7 local days: day strip with first record, sessions newest first with
  length/volume/sets/record, totals, prs, this coach's `sessionsPerWeek`),
  `…/habits-week` (non-calorie habits, days done of 7; 403 `habits_off` on
  the coach's C3.9 switch), `…/coach-changes` (this coach's programme
  assignments + audited workout assigned/swapped/removed, newest first,
  max 20). All `resolveCoachScope` first; reads audited as `training_week` /
  `habits`. PGlite tests cover two-coach and two-client isolation, ended
  relationship, non-coach, the habits switch per coach.
- **Web:** `coach/clients/sections/` (`SectionsApiContext`, containers,
  presenters). Overview: Training · last 7 days, Body (aggregate goal +
  `/clients/:id/body-trend?window=30d`), Habits · 7 days, Coach notes
  (aggregate, latest 2), Latest check-in (`form-responses`, `compareRows`),
  Progress photos (photos query + `PhotoTile`). Training: Last 7 days,
  Records (aggregate `prs`), Coach changes. Switches: settings query
  (`checkIns`/`habits`/`photos`) plus server refusals. `renderCoach` takes
  `sections` / `photos` fakes (quiet defaults).
- **iPhone:** `useCoachClientTrainingWeek` / `useCoachClientChanges`
  (`useCachedResource`, new tables `cached_coach_client_training_week`,
  `cached_coach_client_changes`, appended), `ClientSectionsPresenters`,
  `containers/coachClients/ClientSectionsContainers` (`useOverviewSectionSlots`
  → lastSevenDays / checkIn / photos; `ClientTrainingContainer` → Last 7 days,
  Records from the aggregate, Coach changes). Offline shows the saved copy
  with "Offline · as of HH:MM". iPhone Body / Habits / Coach notes stay the
  existing cards (no slot on the iPhone frame).


### 2026-11-30 — Coach Photos follow-up: date pickers from the start, "other coaches" copy ([PER-158](https://linear.app/evans-software-solutions/issue/PER-158); branch `claude/per-158-photos-compare-pickers`)

Brad's 29 Nov decisions on PER-138's canvas differences. Web + mobile only;
no backend, migration or native change.

- **Date pickers from the start:** both compares already render the Earlier
  and Later pickers on first render with two or more sets (web `<select>`s
  under the photos; iPhone `15 Sep ▾` / `26 Oct ▾` dropdowns). No behaviour
  change; new tests on both lock that in with no interaction first. With one
  set, there is still no picker ("Compare needs two dates").
- **Copy:** iPhone compare footnote is now "Only {first name} and your other
  coaches see these. They disappear for you if coaching ends."
  (`PhotoComparePresenter.tsx`). The web Photos tab never had this line
  (C3.4a doesn't draw it), so nothing changes there.

### 2026-11-29 — APP-C3 part 2: iPhone coach Today, Notifications and settings, offline marks; web opens on Today ([PER-131](https://linear.app/evans-software-solutions/issue/PER-131), 2 of 2; branch `claude/per-131-iphone-notifications`)

Brad, 29 Nov: Notifications (and later Calendar, PER-144 part 2) are icons
in the coach header that open their own pages. No backend, migration or
native change; uses the merged BE-C2 routes (#548).

- **Mobile:** pure rules in `domain/services/coachNotifications.service.ts`
  (ported from the web's `coach/notifications/lib.ts`; iPhone differences:
  C10k pill "Not done", message-type Today actions open the client's thread,
  Plan next opens the client). New SQLite tables `cached_coach_notifications`
  (latest 200), `cached_coach_today`, `cached_coach_notification_settings`
  (cleared on sign-out). Queue (`coachNotifications.command.ts`): read marks
  (`coach_event_read`, `{ids}` ≤500 per body or `{all:true}`; ids a waiting
  mark covers aren't re-queued) and Today done marks
  (`coach_today_actioned`, one per event). Reads overlay queued marks
  (`reconcileCoachFeed` / `reconcileCoachToday`). `sync.command.ts` gained
  one refusal block: a done mark answered 404 `event_not_found` is resolved.
  Settings saves are online only (design C D6 queues only marks).
- **Screens:** Today tab = `CoachTodayContainer` (C2b; replaces the old
  roster-derived `CoachHomeContainer`, deleted with its sub-presenters):
  header bell with unread count + Invite client; strip Need you · Clients ·
  Training · Calories (per area); Next booking line; chips; five rows then
  "+N more". `/coach-notifications` (C10k, gear → settings, C10l filter kept
  in `state/coach-notifications-filter.ts`), `/coach-notifications/settings`
  (C6e; react-hook-form + TypeBox in `ui/forms/coachNotificationSettingsForms.ts`,
  the web's queued-save design with `desired` + per-field newest job).
- **Web:** workspace index, catch-all and magic-link callback land on
  `/coach/today` (absolute: a relative target under the splat kept appending);
  Today header has Queue | Calendar tabs → `/coach/today/calendar`.
- Not verified: any device or browser run, staging.

### 2026-11-29 — C3 Overview / C3.1 Training frames and C8 expandable client rows, web + iPhone ([PER-151](https://linear.app/evans-software-solutions/issue/PER-151); branch `claude/per-151-coach-client-frames`)

Frames only, with typed slots that PER-127 / PER-128 / PER-142 / PER-140
fill. No backend, endpoint, migration or native change. A filled slot replaces
its whole placeholder section, heading included; an empty slot shows the
section title plus a neutral line (web "Not on the web yet.", iPhone dashed
"In development (PER-x). Not in this build yet.").

- **Web:** `coach/clients/frame.tsx` (`FrameSection`, `Slot`, `NOT_YET`).
  `ClientOverview.tsx` (`ClientOverviewSlots`: thisWeek PER-127, aiSummary
  PER-128, lastSevenDays, muscles PER-142, body, nutrition, checkIn, photos,
  habits, notes) as K2a/C3a: band then `grid-3`. `ClientTraining.tsx`
  (`ClientTrainingSlots`: programmes PER-140, lastSevenDays, coachChanges,
  muscles PER-142, records) in `grid-2`. `ClientPage` opens the Overview and
  Training tabs; the bare client URL and unknown tabs now go to Overview
  (was Settings). Programmes shows the roster `programLabel` meanwhile.
  `ClientsList`: row click opens the client, a chevron button
  (`aria-expanded`) opens the row's area below (one at a time, state in the
  container): `ClientRowSlots` (aiSummary PER-128, muscles PER-142) + "Open
  {first}". CSS appended at the end of `coach.css`.
- **iPhone:** `presenters/coach/FrameSlot.tsx`. `ClientDetailPresenter`
  Overview reordered to the C3 order with `overviewSlots`
  (`ClientOverviewSlots`: thisWeek, aiSummary — today's `AISummaryCard`
  until PER-128 passes the grid — lastSevenDays, muscles, checkIn, photos)
  and `onOpenTab` (check-in / photos links). Existing cards unchanged. The
  Training tab renders `ClientTrainingPresenter` (`ClientTrainingSlots`;
  programmes shows the live programme meanwhile). `ClientRow` takes
  `onToggleExpand` / `expanded` / `expandedArea`; `ClientsListPresenter`
  keeps one expanded id and renders `ClientRowArea` (`ClientRowSlots`) for
  active rows via `rowSlots`.
- **Checks:** prettier, web typecheck/lint/build/test:unit, mobile
  typecheck/lint/test:unit (see the PR).

### 2026-11-29 — BE: AI weekly summary as a shared cache, generated on read ([PER-156](https://linear.app/evans-software-solutions/issue/PER-156); branch `claude/per-156-ai-summary-cache`)

Backend only, additive. Builds on PER-115 (#576). Brad's 29 Nov decisions.

- **Read:** new `GET /trainers/me/clients/:clientId/ai-summary`; the 1.2.0
  `POST` (same path, `{ manual? }`) runs the same `readWeeklySummary`
  (`trainers/services/weeklySummaryRead.ts`). Gates: `resolveCoachScope`
  (403) → `ai_access` (402) → first week → read-audit → cache.
- **First week:** now 7 days after the relationship's `activated_at`
  (`firstSummaryOn = start + 7`), replacing PER-115's "Monday after the first
  full week". `state: 'firstWeek'` + `firstSummaryOn`, no reads, no AI.
- **Cache:** the latest `client_ai_summaries` row in the current coaching
  cycle (`getLatest` joins the active relationship, `generated_at >=
  activated_at`). Every device and the client-detail aggregate (module g, now
  `getLatest`) see it. New column `evidence_key` (`v1:` + sha256 of the
  key-sorted evidence).
- **Rule** (`weeklySummaryCache.ts`): (1) a row already generated for today's
  concluded client-local day → serve (daily cap, UNIQUE(trainer, client,
  covers_date)); (2) under 24h old → serve without reading evidence
  (`manual` skips only this); (3) load evidence, same key → serve; different →
  regenerate. Switched-off areas are never loaded, so they can't trigger one.
  No evidence → cached row kept, or `summary: null` with no AI call.
- **One AI call:** lease table `client_ai_summary_claims` (PK trainer+client,
  `claim_token`, `claimed_until`), claimed by one `INSERT … ON CONFLICT DO
  UPDATE … WHERE claimed_until < now`. Losers serve the cache with
  `refreshing: true`, or (no cache) poll for the winner's row up to 15s then
  `state: 'generating'`. With a cache, the holder waits 8s for the AI, else
  serves the cache `refreshing: true` (no background work in Lambda; an
  unfinished lease expires after 60s). AI failure / ceiling / budget → cache
  if any, else the old 503/429s.
- **Response additions:** `state` gains `'generating'`; new `refreshing`.
  `coversDate` is now the cached row's day. `canManualRefresh` = today's
  generation unspent and under the per-coach ceiling. `updateRefresh`/
  `getForDay` removed; manual refresh no longer gets a second call per day.
- **Migration:** `20261129231500_client_ai_summary_cache.sql` (+ rollback).
  Not run anywhere.
- Tests: `weeklySummaryCache.integration.test.ts` (PGlite: first week, two
  devices, concurrent reads = 1 call, regeneration, 24h, daily cap, switch
  gating, 403/isolation, lease expiry, migration up/down/up), handler unit
  suite rewritten, `weeklySummaryCache.test.ts`.
- Not verified: real Bedrock, staging, Lambda behaviour of the timed-out
  generation.
- **Fix round (#585 Inspector leads, 30 Nov):**
  - 1.2.0 contract: the aggregate (module g) shows the cached row only while
    the read would serve it as it is (generated today, under 24h old, or kept
    by today's evidence check, `aggregateShowsCached`); otherwise
    `summary: null`, so the 1.2.0 lazy POST fires and the read decides.
    New nullable column `client_ai_summaries.confirmed_covers_date` (same
    migration, not run), set when the read reuses a row because the evidence
    still matched or there was none, so the aggregate keeps showing it that
    day instead of re-POSTing on every open. The read's own rule is unchanged
    (it still checks evidence past 24h, so a switch flip still regenerates).
  - After winning the lease the read calls `getLatest` again; a row generated
    today or with the same evidence key is served and the lease released (no
    second AI call or usage charge).
  - `canManualRefresh` is false on both reads once today's check has kept the
    row (`regenerateCouldRun`). Reverted in the second round below.
- **Fix round 2 (#585 Inspector leads on 78f595c, 30 Nov):**
  - `keptToday` no longer hides Regenerate: evidence changes during the day (a
    check-in submitted today is inside the rolling 7 days; late-synced logs).
    `regenerateCouldRun` is now only "today's generation unspent"; a tap with
    unchanged evidence keeps the row and spends nothing. `confirmed_covers_date`
    now only stops the 1.2.0 aggregate hiding the row.
  - Every read answer that returns the cached row records it as shown today
    (`confirmShown`): the daily ceiling, the AI budget, a lost lease, the 8s
    inline-wait timeout and an AI failure, as well as the evidence keep. A
    1.2.0 card (which ignores the POST response) now shows the cached summary
    on those fallbacks instead of going blank and re-POSTing on every open.
    A peer's new row still replaces it (generated today wins). Trade-off: after
    an AI failure the 1.2.0 phone doesn't auto-retry that day; Regenerate is
    offered.
  - Tests: integration cases for a check-in after today's keep (Regenerate
    offered, regenerates) and for each fallback on 1.2.0 (ceiling, budget,
    lease, AI failure); all failed on 78f595c.
- **Fix round 3 (#585 Inspector lead on 049d52d, 30 Nov):** Regenerate is
  withdrawn when the coach's #525 AI budget is spent: `hasAiBudget` added to
  the aggregate's `coachCanSpendOnSummary` and to the read's `serve()` (a tap
  would only hit the budget gate). The cached row is still served. The budget
  integration case now asserts `canManualRefresh === false` (failed on
  049d52d).

### 2026-11-29 — APP-E1 coach–client messages: web + iPhone + athlete, offline outbox ([PER-136](https://linear.app/evans-software-solutions/issue/PER-136); branch `claude/per-136-coach-messages`)

Screens for design E on PER-120's backend (#570). Plain `stream-chat@9.55.0`
JS client only (pure JS, added to mobile and web; no Stream RN SDK, no native
module, no app.json change). Channel type `coaching`, queried with
`type: "coaching"`; the app never creates channels or changes members. No
backend, migration or native change.

- **Mobile:** `ChatTransportPort` (`domain/ports/chat.port.ts`) +
  `StreamChatAdapter` (`adapters/chat/`, optional `chat` adapter in
  `providers.tsx`). Pure rules in `domain/services/chat.service.ts`; commands
  in `application/commands/chat.command.ts`. New SQLite tables
  `cached_chat_threads` (per channel), `cached_chat_messages` (last 100 per
  channel, one JSON row) and `chat_outbox` (per message, client-made id);
  all wiped with the other caches. A message is queued first, then
  `flushChatOutboxCommand` sends oldest-first with the stored id (single
  flight per user; stops at the first network failure to keep order).
  Stream "already exists" = sent; 4xx (frozen, no access) = `failed` with
  Retry / Delete; 5xx/network = stays pending. Photos upload once
  (`uploadedImageUrl` kept). `GET /chat/channels` drops threads the server no
  longer lists (athlete after coaching ends) with their messages and outbox.
- **Session:** `useChatSession` in the tabs layout (coach, or coached
  athlete): token → connect → live events → refresh → flush; disconnects in
  the background. Athletes who aren't trainer-eligible register the native
  APNs/FCM token with Stream (`addDevice`, only when notifications are already
  granted); coaches never do (their pushes come from coach events, Brad 26 Nov).
- **Push taps:** `chatPushRoute.ts`. Stream payload (`sender: stream.chat`,
  `channel_id`/`cid`, top level or under `stream`) → `/chat/<channelId>`;
  coach event `kind: message_received` + `clientId` → `/chat/client-<id>`.
- **iPhone screens:** coach Messages tab = inbox (C6c); thread route
  `app/(app)/chat/[channelId].tsx` (C6d / C3.6b); client detail header
  message button and Messages tab open the thread (back to the client);
  Messages badge = threads with unread. Athlete Coach tab: Message button by
  the coach's name + latest-message card (hidden when the coach switched
  Messages off). Composer = react-hook-form + TypeBox (`ui/forms/chatForms.ts`);
  coach can attach a photo (phone camera / library via the shared picker)
  and link a workout, meal plan or form.
- **Web:** `/coach/messages/:channelId?` (C6a) and the client Messages tab
  (C3.6a) under `ChatProvider` (in `CoachLayout`); rail Messages link live with
  the unread count; header Message button. Composer = react-hook-form +
  TypeBox (`coach/chat/chatForm.ts`). No offline outbox on the web: a failed
  send shows "Not sent" with Retry (same id) / Delete.
- Not verified: real Stream (grants, push payload shape, duplicate-id error
  text), any device or browser run, staging.

### 2026-11-27 — APP-A2: iPhone add client (C11f–s), invited client (C11i), C3.9 settings, offline caches ([PER-125](https://linear.app/evans-software-solutions/issue/PER-125); branch `claude/per-125-iphone-add-client`)

Mobile only, over the air on 1.2.0: no backend, migration or native change.
Uses the merged BE-A1 routes (#540, PER-108); web reference was #549.

- **Caches:** `cached_coach_client_profiles` (one row per profile: profile +
  set-up + code, plus `conflictAt`) and `cached_coach_client_settings` (per
  client, plus `conflictAt`). New tables, `CREATE TABLE IF NOT EXISTS`,
  cleared on sign-out.
- **Queue** (`coachClientProfiles.command.ts`): `coach_client_profile`
  (POST keyed / PATCH + `expectedRevision` / DELETE), `coach_client_setup`
  (PUT per section, the unsent row for a section takes the newer items) and
  `coach_client_settings` (PATCH, unsent changes merge). Every profile or
  set-up write moves the revision on, so later queued writes are rebased
  from the revision just sent (or 0 = not created yet) to the server's.
  409 `revision_conflict` → the cache takes `current`, queued writes for it
  are dropped, the screens say "Updated on another device"; 409
  `profile_not_editable` → queued writes dropped, status taken. A profile
  made offline swaps its `local-…` id everywhere on sync
  (`swapLocalCoachClientProfileId`); a set-up item naming a form, send rule
  or plan made offline is rewritten by `remapCoachClientSetupRefs`, called
  from `swapLocalCoachFormId`, `swapLocalCoachFormScheduleId` and
  `swapLocalNutritionPlanId`. `sync.command.ts` gained one 409 block and one
  success block (appended after PER-129's / PER-130's).
- **Online only** (`useInviteActions`): issue/resend (stable
  `Idempotency-Key` per profile until it succeeds), cancel, copy-from, and
  the coach declaration (asked before the first invite or on a 403
  `declaration_required`; DRAFT wording copied from web, same version).
- **Screens** (`app/(app)/coach-clients/*`, containers/presenters under
  `coachClients/`): C11f Who (react-hook-form + TypeBox, same rules as web),
  C11g checklist (Copy from a client, Preview), C11l–r one page per section
  (react-hook-form over the section's items; Back saves only a real change,
  Cancel drops), C11s preview (built from the phone's set-up, works
  offline), C11h invite (code, QR, Share invite, Copy code), C11i invited
  client (only Overview open; Resend, Copy link, Cancel invite), C3.9 in
  the client page's Settings tab. Clients tab: `+` opens C11f; an Invited
  section above the roster.
- **Reads added to ApiPort** (appended): invited list, detail, issue/cancel
  invite, copy-from, declaration get/accept, settings, and the coach's meal
  plans (`/trainers/me/meal-plans`) and resources (`/trainers/me/resources`)
  for the C11p/q pickers — PER-135 (#577) and PER-143 (#580) add their own
  readers of those two routes; fold them together once both merge.

### 2026-11-27 — APP-F2: coach client Photos tab and compare, web + iPhone ([PER-138](https://linear.app/evans-software-solutions/issue/PER-138); branch `claude/per-138-coach-photos-tab`)

Web + mobile, over the air on 1.2.0: no backend, migration or native change.
Reads the merged BE-F1 coach route `GET /trainers/me/clients/:clientId/progress-photos` (#553).

- **Access:** the server decides. Its 403 codes map to states:
  `photos_off`, `photo_sharing_not_granted` → "not shared",
  `not_your_client` → "coaching ended". A refusal replaces anything
  already shown, isn't retried (web), and on mobile drops the cached list.
  `account_deleted` (the coach's own account pending deletion) is NOT a
  refusal: generic failure, cache kept (Inspector Brad, #582). The mobile
  tab re-reads cache + server on refocus, so a refusal compare got shows
  on the tab too.
- **Links and images:** coach view links last 5 minutes, so both clients
  read again on every open and every 4 minutes. Images are cached by photo
  id, never by link: mobile through `PhotoImage` (`expo-image`
  `cacheKey` = photo id, disk); web through `photos/usePhotoSrc.ts`
  (fetch → object URL per photo id, 150 kept per session, falls back to
  the link itself if the fetch fails).
- **Web (C3.4a):** `coach/photos/` (own API context, lib, CSS, so the
  shared coach API files are untouched). `ClientPage` gets `photos` at the
  end of `WEB_TABS`. Sets by date (clicking one compares it with the
  latest), pose tabs, side by side or wipe (range input), earlier/later
  date selects, strip (weight kg, body fat %, weeks apart).
- **Mobile (C3.4b/c):** `ClientDetailContainer` renders
  `ClientPhotosContainer` for the Photos tab; compare is
  `/clients/[id]/photos-compare`. New port method
  `getCoachClientProgressPhotos` (via `requestRaw` so the 403 `code`
  survives, as `denial`); cache `cached_coach_client_photos` (per coach and
  client, new table, cleared on sign-out). Wipe = responder drag plus
  accessibility increment/decrement. Weight in the coach's unit.
- **Not on the canvas (flagged on the PR):** the five state messages,
  "Compare needs two dates", the offline note, web wipe/date selects.

### 2026-11-27 — APP-C3 web: coach Today, Notifications and notification settings ([PER-131](https://linear.app/evans-software-solutions/issue/PER-131), 1 of 2; branch `claude/per-131-coach-notifications`)

- **Web only.** The iPhone part waits for Brad's answer on where the Notifications entry goes (ticket asks to confirm; question posted on PER-131, 26 Nov).
- New folder `packages/web/src/coach/notifications/` (own api/context, types, queries, pure `lib.ts`, CSS) so the shared `coachApi.ts`/`types.ts`/`coach.css` are untouched.
  - `/coach/today` (C2a): strip (Need you, Active clients, per-area Training and Calories, never blended), queue with chips and one action per row, today's schedule from `GET /trainers/me/today`. Review → client Check-ins tab and Resend → invited page also mark the item actioned; actions whose tool isn't on the web yet (message, plan next, check in) are a plain Done.
  - `/coach/notifications` (C10e): latest 200 events, type chips with unread counts, client filter, By client / Latest, per-client and all read marks, quiet clients collapsed.
  - `/coach/notifications/settings` (C6b): react-hook-form + TypeBox (`settingsForm.ts`), one dropdown per server event kind, email hidden while `emailAvailable` is false, quiet hours with the coach's time zone; 409 loads the server copy, 400 lands on the time field.
- Rail: Today and Notifications are live links with counts (`shell/places.ts` picks the active place). `renderCoach` provides a quiet fake notifications API.
- Tests: `__tests__/notifications.test.tsx`, `__tests__/notificationsScreens.test.tsx`.
- Inspector Brad #578 fixes (27 Nov): quiet-hours times save on blur, never disabled mid-save, and saves run one at a time with the revision the last one returned; programme end dates (`YYYY-MM-DD`) parse on the local calendar (`calendarDate`); Mark all read sends the loaded unread ids, not `{all: true}`; Today's filter falls back to All when its chip disappears.
- Inspector Brad #578, second pass (27 Nov): the settings form resets to the server copy whenever it changes (save, refetch, 409), keeping only the time field being typed in, so nothing stays dirty or gets re-sent stale. Mark all read sends ids when every unread event is loaded, else `{all: true}` (over-200 case; server `asOf` bound is Brad's call).
- Inspector Brad #578, round 3 (27 Nov): a channel change validates and saves only `channels`; the field "being typed in" is the focused ref only while its input is `document.activeElement` (an unmounted field follows the server again); the error-path reset keeps that field, and a 409 relies on the cache-driven reset.
- Inspector Brad #578, round 4 (29 Nov): a reset clears the stale error on a refused (never sent) time unless it's still being typed in; settings controls are disabled only offline, not while a save runs (the save queue keeps order), so a click right after a time field's blur registers.
- Inspector Brad #578, round 5 (29 Nov): settings saves redesigned around a `desired` ref (latest value per field) and a pending count. Each change holds a pending slot before its async check, updates `desired` and queues a job; a job builds its body from `desired` when sent, with the latest revision. The form resets to the server copy (and `desired` with it) only when nothing is pending: on drain, or a refetch. A 409 sets `desired` to the server copy; a failed save reverts only its own fields.
- Inspector Brad #578, round 6 (29 Nov): notice and error clear when the coach makes a change (`hold()`), not when a job is sent, so a failure's message survives queued jobs. A failed job reverts its fields only if it's still the newest job queued for them (per-field job ids), so a newer choice, even one already coalesced into the failed body, is sent by the later job.

### 2026-11-27 — APP-I2 part 1: web coach calendar and schedule sheet ([PER-144](https://linear.app/evans-software-solutions/issue/PER-144); branch `claude/per-144-coach-calendar`)

Web only (part 1 of 2; the iPhone and athlete screens follow). Uses BE-I2
(#568). No backend, mobile, native or migration change.

- **Calendar (C4a)** at `/coach/today/calendar`: a week grid (Mon–Sun,
  `?week=YYYY-MM-DD`), the five-colour key, sessions laid side by side when
  they overlap, forms due grouped per day and form ("Weekly check-in due ·
  11 clients", opens who and links their Check-ins tab), cancelled sessions
  faded, a now line, empty / failed / offline states. Queue | Calendar tabs;
  Queue links to PER-131's `/coach/today` (not on main until #578 merges).
- **Session dialog:** kind, when, where / video link, workout, weekly,
  reminder, notes, each attendee's answer. Edit and Cancel for sessions that
  haven't started; a repeating session cancels "this one" or "this and
  later" (`?scope=series`).
- **Schedule sheet (C4c)**, react-hook-form + TypeBox
  (`calendar/scheduleForm.ts`): kind tabs, date, time, length, where or video
  link, workout (`GET /workouts?type=mine`), weekly repeat (up to 26), and
  "Sam gets: Invite + reminder …". From Client Detail's header (new
  Schedule button, `ScheduleFromClient`) it books that client only; from
  the calendar it adds a client picker and Your training. Edits send only
  changed fields with `expectedRevision`; 422 `invalid_session` / 404
  `workout_not_found` land on fields; 409 `revision_conflict` reloads and
  says so. `Idempotency-Key` per sheet.
- **Shared files:** all new code in `packages/web/src/coach/calendar/` with
  its own API context, queries and CSS. `CoachApp.tsx` gets one route before
  the catch-all; `ClientPage.tsx` one import and one line in the header.
  After a write it invalidates the calendar and `["coach","notifications",
  "today"]` (PER-131's Today key) by literal key.
- **Tests:** `calendarLib.test.ts`, `calendar.test.tsx` (new files ≈98%
  lines).

### 2026-11-27 — Coach resources screens, web + iPhone + athlete ([PER-143](https://linear.app/evans-software-solutions/issue/PER-143); branch `claude/per-143-resources`)

App only, on the merged BE-I1 routes (PER-122 #563, PER-150 #574). No
backend, migration, native or app-version change.

- **Web** (`packages/web/src/coach/resources/`): client tab C3.7a at
  `/coach/clients/:id/resources` (list with Opened / Not opened, Remove,
  "Add resources for {name}" picker: search, multi-select, Upload new, Link,
  "Add N for {name}"); Library → Resources C5b at `/coach/library/resources`
  (search, All · Files · Links, detail panel, Share with several clients,
  Delete = removed from every client). Upload = presigned
  `POST /trainers/me/media/uploads` → PUT → `POST /trainers/me/resources`.
  Link and Upload are react-hook-form + TypeBox (`lib/resources.ts`), 422s
  mapped onto fields. 403 `resources_off` shown in words; the tab also reads
  C3.9 settings and says up front when Resources is off (remove still works).
- **iPhone coach** (`packages/mobile/src/ui/{containers,presenters}/coachResources/`):
  C3.7b tab (replaces the placeholder), C3.7c Add resources sheet, Link sheet
  and photo-name sheet (RHF), Library → Resources segment with Share and
  Delete. Upload uses the shared `imagePicker.ts` flow + JPEG conversion,
  online only, no expo-file-system, no document picker (PDF upload is web
  only).
- **Athlete**: Coach tab "Resources" section (replaces the placeholder),
  filtered to the selected coach, opens links / short-lived file links via
  `Linking`; expired file links are re-fetched (needs a connection).
- **Offline** (`application/commands/coachResources.command.ts`): caches
  `cached_coach_resources`, `cached_coach_client_resources`,
  `cached_my_resources`. Queued: link create (keyed), assign, opened stamp.
  An offline link's `local-…` id is swapped in the library, client tabs and
  queued assigns on sync (`applyCoachResourcesSyncSuccess`, hooked in
  `sync.command.ts`). Online link/assign go direct so 422 / 403 show at once;
  a queued assign later refused with `resources_off` shows a dismissable note.
- Shared-file touches (appended): mobile ports/adapters/in-memory doubles,
  `tables.ts`, `sync.command.ts`, sqlite schema; `requestRaw` now sends an
  `Idempotency-Key` when given. Web `coachApi`, `helpers.tsx`, `coach.css`,
  `icons.tsx`, `ClientPage` WEB_TABS, `FormsLibrary` LibraryTabs (Resources
  link).
- Differences from the canvas (API has no data for them): no "Opened 3
  times" counts (opened stamped once), no Video type / durations, no C5b
  "Shared with" / "Opens" columns or "Also in" / "Replace file", no
  Collections chip.

### 2026-11-27 — APP-D4: coach meal-plan library, edit plan, send to client, Nutrition tab ([PER-135](https://linear.app/evans-software-solutions/issue/PER-135); branch `claude/per-135-coach-meal-plans`)

Web + iPhone, over the merged PER-118 routes (and PER-114's adherence read).
No backend route, migration, native change or local-DB schema change.

- **Shared limits:** `MEAL_PLAN_LIMITS` gains `storedNameMax` 80,
  `storedMealNameMax` 40 and `noteMax` 500 (what the API already enforced
  after trimming); pinned in `form-limits/src/index.test.ts`. Core untouched.
- **Web** (`packages/web/src/coach/nutrition/`, `lib/mealPlans.ts`,
  `lib/planForm.ts`): Library → Meal plans (C2: Plans / Recipes / Meals,
  delete, send, share a recipe), editor at `/coach/library/meal-plans/new`
  and `/:planId/edit[?client=]` (C3: wheel + Target · Planned · To plan vs
  the client's own target, portion steppers ×0.25, add / rename / remove
  meals, full replace with `expectedRevision`, 409 → server copy + notice),
  Add to a meal dialog (C4: foods search, your recipes, saved meals), Send /
  Change the note (C5, `Idempotency-Key` per dialog), client Nutrition tab
  `/coach/clients/:id/nutrition` (C3.2: target, plans with status + usage,
  ⋯ Edit / Change the note / Remove, calorie line from PER-114, `?send=`
  after building a plan for the client). `nutrition` appended to
  `WEB_TABS`; Library sub-nav links Meal plans. Offline: banners, edits kept
  on screen, writes wait (no web queue, same as the forms editor).
- **iPhone** (`src/ui/{containers,presenters}/coachMealPlans/`): the coach
  library IS the coach's own plans, so it reuses the PER-133 plans cache and
  queue (`useNutritionPlans` create / save / remove, revision-checked, 409
  conflict notice) and the plan draft + `fuel/plan-add` page for C4. Library
  → Meals segment, editor route `/(app)/coach-meal-plans/edit`, client
  Nutrition tab (C3.2b) with the plan-opened sheet (C3.2c), send / note /
  remove / share sheets. Port methods appended: `getCoachClientMealPlans`,
  `assignCoachMealPlan`, `updateCoachPlanNote`, `removeCoachPlanAssignment`,
  `shareCoachRecipe`, `getCoachClientCalorieAdherence` (online only; last
  read stays on screen offline, no cache table).
- **Differences from the canvas** (17 Nov decisions win): no per-plan
  targets ("Days without a plan" card is the client's target card); no
  "can't receive plans yet" state; no "Send a nudge" (no backend); the C3.2
  per-day "What Sam ate" list is PER-127's, so only the calorie summary line
  shows here; library rows don't say "With N clients" (no API field); no
  "Import a recipe from a link" on the web library; pronouns use the name.
- **Not verified:** no device run, nothing against staging.

### 2026-11-26 — BE-B2: AI weekly summary by area, with the first-week rule ([PER-115](https://linear.app/evans-software-solutions/issue/PER-115); branch `claude/per-115-ai-weekly-summary`)

Design B D4. Backend only, additive, no `/v2`.

- **Migration** `20261126120402_client_ai_summary_areas.sql` (+ rollback):
  nullable `client_ai_summaries.headline`, `areas` jsonb, `ask`,
  `week_of_programme` jsonb. Mirrored in schema.ts. `summary` still written
  (headline + area lines joined) for 1.2.0 bundles.
- **Route** `POST /trainers/me/clients/:clientId/ai-summary`: now gated by
  `resolveCoachScope`. `data` gains `state: 'ready'|'firstWeek'`,
  `firstSummaryOn?`, `headline`, `areas[]`, `ask`, `weekOfProgramme`.
  First week (until the Monday after the first full Mon–Sun week from
  `activated_at`, client tz; null `activated_at` = no wait): `summary: null`,
  no AI call, no quota check, no data read. No area with evidence → no AI call,
  `summary: null`. Parse/provider failure → 503 `{error:'ai_unavailable', facts}`.
  Cache key and once-a-day refresh unchanged.
- **Evidence** (`trainers/services/weeklySummaryEvidenceRepository.ts`, pure
  rules in `weeklySummary.ts`): `clientAdherenceReport` 7d counts (tracked
  areas), PER-112 `weekOfProgramme` (this coach's live programme), latest 3
  form responses from this coach's current cycle in the last 7 days (photo
  questions dropped; only when `features.checkIns`), plan meals logged from
  this coach's live plans over the last 7 completed days (only when
  `features.nutrition`). No photos, notes or food rows. The old modules a–f
  input (PRs, volume, goal, habits) is no longer sent. Compact JSON prompt.
- **Output:** forced tool `{headline, areas[], ask}`, `area` enum limited to
  areas with evidence; `parseWeeklySummary` is strict (unknown area/status,
  empty or > 400 chars = failure), drops areas without evidence and repeats.
- **Photo guard:** the evidence code must not import `coaching/forms/*`
  (they import media code); `media/__tests__/noAiPhotos.test.ts` now points at
  the new evidence module.
- **Not changed:** the client detail GET `aiSummary` module still returns only
  the 1.2.0 fields (D3 lists the POST only).
- Tests: `weeklySummary.test.ts`, `weeklySummary.integration.test.ts` (PGlite,
  real migrations; D6 test 6 first week Mon/Wed/Sun with zero SDK calls; 1.2.0
  contract fixture `fixtures/contract-1.2.0-ai-summary.json`; two-coach
  scoping; migration forward ×2/down/up), handler and adapter suites updated.

### 2026-11-25 — BE-E1b Stream chat: tokens, channels per relationship, freeze on end, webhook ([PER-120](https://linear.app/evans-software-solutions/issue/PER-120); branch `claude/per-120-stream-chat-backend`)

Backend design E (C3.6, C6). Additive; no existing route changes, no native
change, no new dependency (native `fetch` + HS256 via `jose` in api-utils).
Migration `20261125162525_chat_channels.sql` (rollback in
`supabase/rollbacks/`): `chat_channels` (PK `relationship_id` → relationships
CASCADE, `coaching` / `coach-<relationshipId>`, state
`pending|active|frozen`, `frozen_at`). Drizzle in
`packages/db/src/chatSchema.ts` (re-exported from `schema.ts`).

- **Production gate:** Stream DPA, privacy policy and data region are Brad's
  to finish before this reaches production. Merging deploys staging only.
- Code: `microservices/core/src/application/chat/` (`streamClient.ts` REST
  client + config, `chatChannels.ts` provisioning/freeze/reconcile/list,
  `chatHandlers.ts`, `streamWebhookHandler.ts`). Keys: optional
  `StreamApiKey`/`StreamApiSecret` (#560) passed as `STREAM_API_KEY` /
  `STREAM_API_SECRET` to the API route and the coach-scheduler cron. **Empty =
  chat not configured:** `POST /chat/token` 503 `chat_not_configured`, webhook
  503, every hook and the job no-op without touching the DB or Stream.
- Routes (coach and athlete, explicit auth, not under `/trainers/me`):
  `POST /chat/token` (24 h token for the caller's own Stream user only; upserts
  the user; 403 `chat_not_available` without an active/frozen channel; 502
  `chat_unavailable`), `GET /chat/channels` (coach: active + frozen; athlete:
  active and relationship active). `POST /chat/stream-webhook` on the raw Hono
  app (Stream signs with the API secret: hex HMAC-SHA256 `X-Signature`; no new
  secret). Client `message.new` → `message_received` coach event deduped on the
  message id (quiet hours/mute/channel via `recordCoachEvent`); text never
  stored; push "<name> sent you a message".
- Provisioning after commit on: personal-code accept (`afterCommit`), athlete
  accepting an invite, coach accepting a request. Posts the set-up welcome
  message as the first message (`welcome-<setupItemId>`, idempotent). The
  coach_brief notification is kept for 1.2.0. Offboarding step 5 (after the
  commit): remove client + freeze. `chat_channels` scheduler job (last in the
  list) converges both ways, 50 per tick: provisions active relationships
  without an `active` channel (also backfills pre-chat relationships once keys
  are set; a revived relationship re-adds the client and unfreezes) and freezes
  `active` channels whose relationship ended.
- **Own channel type `coaching`** (Inspector Brad, #570): Stream's default
  `messaging` type lets any token holder create channels and pick members.
  `ensureChannelType` (once per container, on first provisioning, retried on
  failure) creates `coaching` and sets grants: `channel_member` read/write only
  (`COACHING_MEMBER_GRANTS`), `user`/`guest`/`anonymous` nothing. Channel
  creation and membership are server-only. **PER-136 must use channel type
  `coaching`.** Grant ids are from Stream's permission reference; confirm on
  staging that members can send, react, upload and see typing.
- **Account purge** (Inspector Brad, #570, two rounds): nothing irreversible
  before the purge commits. Stream erasure rides PER-121's existing durable
  queue: the sweep queues every account in `private_media_purges` before
  `purgeUserData`; `drainPrivateMediaPurges(eraseAfterPurge)`
  (`account/purge/eraseAfterPurge.ts`: bucket objects, then `eraseChatUser`)
  runs only once the profile is gone, drops the row untouched for a restored
  account, and keeps it on failure (next night retries). `eraseChatUser` finds
  the user's `coaching` channels in Stream itself (rows cascaded), removes them
  and freezes each, then `POST /users/delete` (user + messages hard,
  conversations keep). No new table. The purge cron gets the Stream env.
- **Bounded drain** (round 3): `eraseAfterPurge({startedAt})` starts no chat
  erasure after 120 s of the run, past 20 per run, or after 2 Stream failures;
  those rows return `"deferred"` (kept, counted as `waiting`) untouched.
  Without keys a row is bucket-only as on main. A Stream delete task still
  running throws `StreamDeletePendingError` → deferred (row kept; next night a
  missing user counts as done). Task polling is 2 (no sleep before the first).
- **Failed provisioning always leaves `pending`** (round 9): the provisioning
  catch and the ended_meanwhile freeze failure set the row to `pending`
  (unless `active`), so a concurrent freeze that wrote `frozen` mid-reopen
  can't hide an open channel; the tick re-provisions or re-freezes
  (idempotent, keeps `frozen_at`; a never-had channel still ends `frozen`
  with `frozen_at` NULL).
- **Revival goes through `pending`** (round 8): provisioning moves a
  `frozen` row to `pending` (`frozen_at` NULL) before any Stream call, so a
  revive that fails after reopening the channel leaves a row the freeze
  retry still closes once coaching ends.
- **Never-created channels hidden** (round 7, no migration): a channel
  Stream never had is marked `frozen` with `frozen_at` NULL; `frozen_at` is
  set only when Stream really froze it. `listChannelsFor` (and so the token
  check) shows the coach frozen rows only with `frozen_at` set.
- **Freeze retry covers pending rows** (round 6): the tick freezes every row
  not yet `frozen` whose relationship ended, so a half-provisioned `pending`
  channel (created in Stream, a later step failed) can't stay writable; one
  Stream never created is just marked frozen.
- **Scheduler job time-bounded** (round 5): `reconcileChatChannels` starts
  no Stream work 90 s after the tick start or after 2 Stream failures (ensure
  included); the rest is `deferred` (in the job summary) and stays pending, so
  `sessionRemindersJob` (after it) always gets time. No channel is created in
  a tick whose ensure failed or wasn't reached.
- **Bucket outside the budget** (round 4): `eraseAfterPurge` always runs
  `deleteAllUserMedia` first (no budget, as on main); only the Stream step is
  budgeted/deferred. The drain moves a FAILED row to the back (`queued_at` =
  now) so rows that keep failing can't starve the queue; deferred rows keep
  their place.
- **Ensure on token + every tick** (round 3): `POST /chat/token` runs the
  memoised ensure first and fails closed (503 `chat_unavailable`, no token);
  `reconcileChatChannels` ensures at the start of each tick (failure skips
  provisioning, freezing still runs), so a deploy locks existing stages.
- **Built-in types locked too** (round 2): `ensureChannelType` also strips
  `user`/`guest`/`anonymous` grants on `messaging`, `team`, `livestream`,
  `gaming`, `commerce` (a missing type is skipped). PER-136 queries channels
  with `type: "coaching"`.
- Not done (out of brief): Stream user re-upsert on profile edit (it happens on
  the next token instead); moderation (PER-21); coach Stream-device push config
  (app, PER-136).
- Tests: `chat/__tests__/chat.integration.test.ts` (PGlite, real migrations,
  fake Stream behind the real client; design E tests 1–4, not-configured,
  migration twice/rollback), `streamClient.test.ts`, api-utils
  `signHs256.test.ts`.

### 2026-11-27 — APP-D3: athlete Mealprint redesign N15–N27 ([PER-134](https://linear.app/evans-software-solutions/issue/PER-134); branch `claude/per-134-mealprint-redesign`)

Mobile only. Uses BE-D3 (PER-119, #562). No backend, migration, native or
version change. Ships in the next store release, reviewed on staging.

- **One page:** route `/(app)/fuel/mealprint?mode=meal|day&slot=&userMealId=`
  (`ui/containers/mealprint/*`, `openMealprint` / `mealprintHref`). It is the
  locked page (N26) without Premium+. The root sheets
  `MealprintSuggestSheet*`, `MealprintPlanSheet*` and `SuggestLockedSheet*`
  are gone, and so are `useFuelSheets` `openMealprintSuggest` /
  `openMealprintPlan` / `openSuggestLocked`. Every entry point (Log Suggest,
  Add to a meal Suggest, Plan gap row, Plan empty state, Your plans sheet,
  New plan → Let Mealprint fill it) pushes the route.
- **One meal (N15 → N16 → N17 → N18):** `useMealSuggest` unchanged. Log to
  any of Your meals; the ticked items are logged through `logEntryCommand`
  and drained once (batch replay).
- **Whole day (N15 → N19/N20):** plan-generate sends Your meals (`meals`,
  first six; fewer than two → `mealsPerDay`). Swap asks `count: 3`; "Show 3
  others" adds the shown options to `notWantedMeals`; feedback + steer chips
  go in `steer`. `usePlanFlow` gained `swappedFrom` (Undo swap), `portions`
  (0.25–2, capped so every item stays in the server's 0.25–2 servings band)
  and a `logged` step; a swap keeps the meal's `label`.
- **Save as a plan (N21):** accept (dated plan, labels = Your meals) →
  `ApiPort.savePlanFromMealprint` (`POST /nutrition/meal-plans
{fromMealprintPlanId}`, key `mealprint-save-<datedId>`) → plan into the
  Mine cache → the dated plan is archived so nothing shows as "today's plan"
  in Log. No weekdays. Name editable on N21 (react-hook-form, plan name
  schema; saved through `savePlanCommand`). A 409 `active_plan_exists` offers
  "Replace it".
- **Log all today (N22):** `planLogAll` (skips meals that already have food
  today), `logAllTodayCommand`, one drain → one `/nutrition/entries/batch`.
  Undo deletes by id, or by content after the id swapped to the server's
  (`resolveLoggedEntryIds`).
- **Preferences (N24–25):** legal copy moved under the allergens; Meals shows
  Your meals (Edit opens the Your meals sheet) instead of the meals-a-day
  stepper (value still saved unchanged); cooking is a radio list.
- **Forms:** N15 steer and N20 feedback use react-hook-form + TypeBox
  (`ui/forms/mealprintForms.ts`).
- **Fuel:** `usePlanSheets.fuelSection` lets View in Plan / View in Log pick
  the Fuel section on return.
- **Tests:** service, command (real in-memory storage, Undo after id swap),
  plan-flow, presenters (one per state, caveat on every AI screen), and
  containers against the in-memory API.
- **Not verified:** nothing on a device or against staging.

### 2026-11-26 — APP-C2: athlete due forms, offline filling, joining forms ([PER-130](https://linear.app/evans-software-solutions/issue/PER-130); branch `claude/per-130-athlete-forms`)

Mobile only, over the air on 1.2.0: no backend, migration or native change.
Uses the merged BE-C1 athlete routes (#543) and BE-F1 uploads (#553).

- **Cache:** `cached_form_requests` (one payload per user, `GET
  /users/me/form-requests` with questions) and `form_request_local` (per
  request: draft answers + step, submitted/sent/closed, a 422 body, keys,
  C10q seen). New tables, `CREATE TABLE IF NOT EXISTS`. Done/closed rows
  are pruned after 14 days; drafts of requests the server no longer lists
  go on the next read; a form waiting to send is never pruned.
- **Send:** no photos → queued `form_response` (`athleteForms.command.ts`;
  the queue's `Idempotency-Key`). Photos → needs a connection: upload each
  (`POST /users/me/media/uploads`, presigned PUT; key per field+file, media
  id saved into the draft) then `POST …/response` straight away with a kept
  key, so 422s land on the questions. `sync.command.ts`: success marks it
  sent; 409 `request_closed` / 404 → "This check-in is no longer needed";
  422 → back to To fill in with the errors stored for when it reopens.
  `requestRaw` now sends `Idempotency-Key` when given.
- **Form:** react-hook-form + TypeBox (`src/ui/forms/formAnswerForms.ts`),
  schema built from the request's questions, fields `q0…` by index, required
  as a `refine` rule, 422 `errors[].at` (question id) mapped with
  `applyServerErrors`.
- **Screens:** Coach tab forms section (C10p/r; replaces the PER-130
  placeholder), `/forms/[id]` fill-in (C4f), `/forms/joining` (C10q, opened
  once per coach while untouched). Tab badge = local count once read
  (`/users/me/coaching` `due.forms` is still 0 on the server). In-app
  notification rows for `form_request`/`form_reminder` open the form.
- **Not built (flagged on the PR):** push taps (no deep link in the push
  data; needs a backend `deepLink` or an adapter change after #569), coach
  replies / past responses in "Done", "paused" and expired-missed rows (no
  athlete endpoint), "Filled for you" prefill. `formPhotoPicker.ts` uses
  PER-137's shared `imagePicker.ts` (merged main in after #567).

### 2026-11-26 — APP-G1 set editor with reps per set + active workout pre-fill, mobile only ([PER-139](https://linear.app/evans-software-solutions/issue/PER-139); branch `claude/per-139-set-editor`)

Mobile only (Brad, 26 Nov: the web builder is PER-152). Uses BE-G1a (#552).
No native change, no backend behaviour change.

- **Set editor (C5f):** `ExerciseConfigCard` in Create / Edit workout (and
  the coach via `?ctx=coach`): Set 1…n each with − reps +, Add set, "Same
  reps for all", Rest − m:ss +; collapsed card reads "3 sets · 12, 10, 10".
  Last time's weights are a hint from the `recent_sets` cache
  (`useLastTimeHints`, offline), built only from each exercise's newest
  `recorded_at` rows (`latestSessionSets` via the new port method
  `getRecentSetRows`; the cache keeps older sessions' higher set numbers),
  and hidden in coach context (`?ctx=coach` / create-and-assign), where
  they'd be the coach's own lifts (Inspector Brad on #575). Additions not on the canvas: a × to remove
  a set, a chevron to collapse/expand, Rest steppers (±15 s).
- **Form state:** `useWorkoutForm` gains `set_reps: number[] | null` (null
  = old range, sent without `setTargets` so the server's keep-the-rows rule
  applies; changing a set's reps converts it, stepping from the range top).
  New exercises start 3 × 10. Set count stays shared across a superset.
- **Save on react-hook-form** (`ui/forms/workoutForms.ts`, PER-147 pattern,
  reducer state as `context`): name, ≥1 exercise, 1–20 sets, 1–100 reps.
  Limits from `@persistence/form-limits` `SET_TARGET_LIMITS` (appended);
  core's `MAX_SET_TARGETS` / `MAX_SET_TARGET_REPS` now read it, pinned at
  20 / 100 in both packages' tests (no behaviour change).
- **Reads:** workout page "3 sets · 10, 8, 8 reps"; active workout caption
  and superset badge the same; `createSessionFromWorkout` pre-fills each
  set's reps (lifts only — plyometric/cardio keep empty sets, since reps
  alone would count them as logged). Without `setTargets` everything reads
  as before.
- **Offline:** `setTargets` rides in the cached workout JSON and the queued
  POST/PATCH; the update command mirrors the server's preservation rule
  (`setTargetsAfterUpdate`). No new SQLite table.

### 2026-11-25 — Android push: Firebase config per variant ([PER-149](https://linear.app/evans-software-solutions/issue/PER-149); branch `claude/per-149-android-push`)

Native change approved by Brad on PER-149 (25 Nov). Needs a new Android
build; no build started by an agent. No new package, no Firebase JS SDK.

- `packages/mobile/app.config.ts` sets `android.googleServicesFile` per
  variant: staging → `firebase/google-services.staging.json`; production and
  play-testing (same package) → `firebase/google-services.production.json`;
  dev → none. `GOOGLE_SERVICES_JSON` (EAS file env var) overrides. Files are
  meant to be committed (client identifiers, not secrets); Brad adds them, none
  are in the repo yet.
- Missing file: an Android EAS build (`EAS_BUILD_PLATFORM=android`) throws a
  clear error; everything else (iOS builds, `expo start`, `eas update`, jest)
  only warns.
- Registration path checked: POST_NOTIFICATIONS is in the expo-notifications
  manifest and requested via `requestPermissionsAsync`; the "default" channel
  is created in `app/_layout.tsx` and matches the backend's `channelId`;
  `getExpoPushTokenAsync` passes the EAS projectId; the hook registers with
  `platform: "android"`; the tap handler is platform-neutral. No code fix was
  needed for Android itself.
- Raw-token fix (Brad, 25 Nov: in this ticket). Expo's `addPushTokenListener`
  hands back the raw APNs/FCM token, which the app was registering (prod: 64
  raw iOS rows, 53 active, next to 56 Expo rows).
  - `ExpoNotificationsAdapter.addPushTokenListener` now fetches the Expo token
    again and emits that. It guards the echo: `getExpoPushTokenAsync` fires
    the native event again, so it re-fetches only when the native token
    changes.
  - Core `POST /devices/register` returns 200
    `{ data: { id: null, registered: false } }` for a non-Expo token without
    storing it (1.2.0 phones). It uses `isExpoPushToken` in `expoPushClient.ts`
    (same rule as expo-server-sdk).
  - Migration `20261125160203_user_devices_drop_non_expo_tokens.sql` deletes
    the non-Expo rows. A read-only count on prod: 64 would go, 0 Expo-like
    rows hit. The rollback is a documented no-op. Not run anywhere.
  - Inspector Brad follow-ups:
    - Deploy-window rows: `db push` runs before `sst deploy`, so the old
      Lambda can still write raw rows. On a raw-token register the handler
      now also calls `UserDeviceRepository.deleteForUserAndToken(userId,
token)`, scoped to the caller. It's best-effort and the response stays 200.
    - Stale Expo token: the adapter records a native token as handled only
      after its Expo fetch succeeds. A failure retries on back-off
      (`TOKEN_RETRY_DELAYS_MS` 30 s, 2 min, 10 min) and on app foreground.
      The native echo of an in-flight or failed token is ignored, so there's
      no loop.
- Tests: `__tests__/app.config.test.ts` (per-variant file, override, missing
  file warn/throw), Android cases in `usePushNotifications.test.tsx` and
  `expo-notifications.adapter.test.ts`. Brad's steps:
  `docs/android-push-setup.md`.

### 2026-11-25 — BE-I2: coach calendar, bookings and session reminders ([PER-123](https://linear.app/evans-software-solutions/issue/PER-123); branch `claude/per-123-coach-calendar`)

Backend design I, calendar part (C4). Additive; nothing existing changes for
1.2.0. Migration `20261125123634_coach_sessions_calendar.sql` (sessions half
of migration 10; PER-122 owns the resources half) with a rollback.

- **Tables:** `coach_sessions` (one row per occurrence; weekly repeats are up
  to 26 rows sharing `series_id`; `revision`, `client_request_id` unique per
  trainer, `cancelled_at`, `reminder_minutes`, `workout_id` SET NULL) and
  `coach_session_attendees` (PK `(session_id, relationship_id)`, status
  invited/accepted/declined/cancelled, `reminded_at`). Drizzle in
  `packages/db/src/coachSessionsSchema.ts`, re-exported from `schema.ts`.
- **Push type:** `notification_type` `coach_session` (`ADD VALUE IF NOT
EXISTS`), `data.action` = booked | moved | cancelled | reminder, plus
  `sessionId`, `startsAt`, `seriesId` (Brad, 25 Nov: one athlete type). Off
  the `/notifications/preferences` list so that contract is unchanged.
- **Routes** (`coaching/sessions/sessionsHandlers.ts`, mounted in
  `coachingRoutes.ts`): `GET /trainers/me/calendar?from=&to=` (≤ 62 days;
  `{sessions, formsDue, from, to, asOf}`), `POST /trainers/me/sessions`
  (`repeat: {frequency:'weekly', count ≤ 26}`, `Idempotency-Key`; returns
  `{data: first, series}`), `PATCH/DELETE /trainers/me/sessions/:id?scope=this|series`
  (`expectedRevision?` → 409 `revision_conflict`; `series` = this occurrence
  and the later live ones; a move shifts each the same way in the coach's
  local time), `GET /users/me/coach-sessions?from=&to=` (default next 62
  days; own booking only, no notes or other attendees), `POST
/users/me/coach-sessions/:id/respond`. `GET /trainers/me/today`'s
  `schedule` is now today's live bookings in the coach's zone.
- **Events:** create/move/cancel writes one `session_booked` coach event per
  attendee, `noPush` (feed only); an athlete's accept/decline writes none
  (Brad, 25 Nov).
- **Reminders:** `sessionRemindersJob` appended to `COACH_SCHEDULER_JOBS`
  (15-minute `coachSchedulerCron`, no new infra): claim `reminded_at` then
  push, once per booked attendee from `starts_at − reminder_minutes` until
  the start; a move or reminder change clears `reminded_at`.
- **Offboarding:** step 4b in `endCoachClientRelationship` cancels the
  relationship's bookings on sessions that haven't started (sessions stay).
- **Tests:** `coaching/sessions/__tests__/coachSessions.integration.test.ts`
  (design I tests 1, 3, 4 on PGlite with the real migrations) and
  `sessionTimes.test.ts`. The other PGlite suites that run offboarding or the
  scheduler create the two tables in `BASE_TABLES`.
- **Not done here:** the coach-subscription guard for these `/trainers/me/*`
  routes comes from PER-146 (#565). App side is PER-144.

### 2026-11-26 — PER-137 follow-up: landscape-only photo viewer, final photo-sharing copy ([PER-137](https://linear.app/evans-software-solutions/issue/PER-137); branch `claude/per-137-landscape-viewer`)

- **Native change (Brad approved, 26 Nov; needs the new store build):**
  `expo-screen-orientation@~55.0.16` (not in 1.2.0), `app.json`
  `orientation: "default"` and the plugin with `initialOrientation:
"PORTRAIT_UP"` (commit 498f05d).
- `src/lib/screenOrientation.ts`: `lockPortrait` / `lockLandscape`, guarded
  with `requireOptionalNativeModule("ExpoScreenOrientation")`. On a 1.2.0
  binary (OTA) they're no-ops, and the binary stays portrait natively.
- The root layout locks portrait at start. The Y3c viewer locks landscape on
  focus and portrait on blur/unmount, and its layout is the canvas's single
  landscape bar (Close, pose · date, weight / body fat / vs latest, Delete,
  Add). iPadOS ignores orientation locks with multitasking on.
- `PHOTO_SHARING_COPY` is Brad's approved wording (placeholder prefix
  dropped); `PHOTO_SHARING_CONSENT_VERSION` → `photos-v1`. The version is
  only stamped on new grants. Grants are matched on action, source and
  coaching cycle, so `photos-v0-placeholder` grants still count (integration
  test).

### 2026-11-25 — Coach resources follow-ups ([PER-150](https://linear.app/evans-software-solutions/issue/PER-150); branch `claude/per-150-resources-follow-ups`)

Follow-ups to PER-122. Backend only; no migration, no route added or removed,
no native change.

- **Count:** `/users/me/coaching` `resources` is now the per-coach count of
  what `GET /users/me/resources` shows (`countAthleteResources`). The list,
  the opened stamp and the count share one rule, `visibleToAthlete()` in
  `coaching/resources/resourceRepository.ts`.
- **C3.9 switch:** enforced like `photos_off`. With a coach's `resources`
  switch off for a client (stored `false`; missing = on), the athlete's list,
  `?since=` delta (reports them in `deletedIds`; settings `updated_at` is a
  delta trigger, so switching on brings them back), opened stamp (404) and
  count leave that coach out; `POST /trainers/me/resources/assign` answers
  403 `resources_off` with `clientIds` and assigns nothing. Assignments are
  kept, not removed. Other coaches of the same athlete are unaffected. The
  coach still sees the client's list and can remove items (Brad, 26 Nov:
  option a).
- **Purge:** the nightly `purgeStaleMedia` (account purge cron, no new
  schedule) also deletes `resource` uploads no `coach_resources` row points
  at once 7 days old (never saved, or replaced by a newer file), rows then
  objects in one transaction. Archived resources keep their files.
- **Tests:** `resources.integration.test.ts` PER-150 blocks (PGlite, real
  migrations); `coaching.integration` and `progressPhotos.integration` now
  apply the resources migration. Core suite 437 files / 6412 tests pass;
  lines 98.1%, branches 93.25%.

### 2026-11-25 — BE-G1b: programmes in order with Next, no dates ([PER-112](https://linear.app/evans-software-solutions/issue/PER-112); branch `claude/per-112-programmes-next`)

Design G part 2 (C3.1, Assign with no start date). Backend only, additive.

- **Migration** `20261125101831_programme_sequence_mode.sql` (+ rollback):
  `program_assignments.schedule_mode` (`dated` default / `sequence`, CHECK),
  `workout_assignments.sequence_index` + partial index. Mirrored in schema.ts.
- **Sequence assignments** (`assignProgrammeInSequence`, the one helper):
  `start_date` = assignment date, `end_date` NULL, every workout created once
  with `due_date` NULL and `sequence_index` (= `occurrence_index` = cycle
  position k). Indefinite ones keep 4 weeks × days/week open, topped up in
  `ensureMaterializedForClient`. Next = lowest open `sequence_index`;
  completing any workout links its lowest open occurrence (out of order is fine).
- **Entry points:** coach `POST /trainers/me/programs/:id/assign` with no
  `startDate` (with one = dated, unchanged for 1.2.0); the `programme` set-up
  section (`programs/programmeSetupHandler.ts`, one line in `HANDLERS`);
  `POST /users/me/program-assignments` ("Me", trainer role + active coach plan (PER-146), own programmes only:
  design G's "or public" deferred pending Brad after Inspector Brad #564; re-send returns
  the first row). Mounted via `programs/programsAthleteRoutes.ts` (TS2589).
- **Reads:** `scheduleMode`, `nextAssignmentId`, `weekOfProgramme {week, of}` on
  the Home card / coach active programme / relationship aggregate, athlete
  `GET /programs/:id` and coach programme detail assignments; optional
  `sequenceIndex` on Today's training, coach open assignments, upcomingWorkouts.
  **`weekOfProgramme` for PER-115:** `programmeOrderFieldsFor` /
  `weekOfProgramme` in `programs/sequenceProgress.ts` + `scheduling.ts`.
- **1.2.0 safety:** Home Today's training and dashboard show only Next of a
  sequence programme (`isNextOrNotSequenced`), else the whole undated plan would
  appear. `week` keeps its calendar meaning. Unassign also prunes undated
  untouched rows. `programme_ending` fires for finite sequence programmes at ≤ 2
  left (dedupe `programme_ending:<id>:sequence`).
- **Open:** "athlete planning capability" for "Me" doesn't exist in code; non-
  trainers get 403 `planning_not_available` (question for Brad).
- Tests: `programs/__tests__/designG.sequence.integration.test.ts` (PGlite, real
  migration) and `scheduling.sequence.test.ts`; `scheduling.test.ts` unchanged.

### 2026-11-25 — APP-F1 athlete progress photos: gallery, phone-camera capture, portrait viewer, offline uploads ([PER-137](https://linear.app/evans-software-solutions/issue/PER-137); branch `claude/per-137-athlete-photos`)

Mobile only, over the air on 1.2.0, no native change. Uses BE-F1 (#553).

- **Screens:** Y1 You page gallery row (latest set; "See all"; with no
  photos: three empty grey blocks + "Add today's photos", Brad 25 Nov), Y3
  Gallery (`/(app)/progress-photos`, same grey blocks when empty), Y3b Add
  photos (`/(app)/progress-photos-add`), Y3c viewer
  (`/(app)/progress-photo-viewer?setId=&pose=`, full screen, still portrait:
  Brad wants it landscape-only, which needs `expo-screen-orientation` — not
  in 1.2.0 — and is pending). Delete is a trash button with a confirm (Brad
  approved).
- **Capture:** the app's shared picking flow (`ui/hooks/imagePicker.ts`,
  extracted from `useAvatarUpload`, which now uses it too: Camera / Photo
  Library alert → permission → system picker) → `expo-image-manipulator`
  JPEG, long edge ≤ 2048 px (`resizeToLongEdge`), size measured for the
  pinned upload.
- **Offline:** a saved set is a `pending_progress_photos` row (new SQLite
  table, one JSON payload per set). `processProgressPhotoUploads` (end of
  `sync.command.ts`) runs create (same `Idempotency-Key` every try) → PUT
  each photo to the presigned link → complete, with back-off 5 s → 1 h and no
  give-up on transport/5xx/408/429/upload errors; other API 4xx → `rejected`,
  a gone file → `file_missing` (both stop, shown "Couldn't upload").
  `useProgressPhotoUploadWorker` (mounted beside `useSyncWorker`) runs it
  only while online: on mount, save, foreground, reconnect and when the next
  retry is due. No `expo-file-system` (Brad, 25 Nov).
  Delete and the sharing grant use the JSON sync queue.
- **`expo-file-system`:** in the 1.2.0 binary (55.0.22, a dependency of
  `expo`), but not importable without adding it to
  `packages/mobile/package.json` (out of bounds while PER-147 edits it). So
  the design's fallback is used: unsent photos stay where the manipulator
  wrote them (the cache directory) and the gallery warns they could be lost.
  Files are read with RN `fetch(file://…).blob()`.
- **Gallery cache:** `cached_progress_photos` (full read each time; links
  last 15 min); images cached by `expo-image` with `cacheKey` = photo id.
- **Sharing prompt:** after Save, if `photoSharing.needsPrompt` and the
  athlete hasn't answered for those coaches on this phone; body is the
  server's `copy` (`PHOTO_SHARING_COPY` placeholder from PER-121).
- **Copy:** Brad approved the drafted wording (25 Nov). `PHOTO_SHARING_COPY`
  (backend, PER-121) is still the placeholder text.

### 2026-11-25 — Mobile forms on react-hook-form + TypeBox ([PER-147](https://linear.app/evans-software-solutions/issue/PER-147), 2 of 2; branch `claude/per-147-rhf-mobile`)

Every mobile form added since 1.2.0 validates through `react-hook-form` with
a TypeBox schema resolver. Same copy, layout and offline queueing; no native
change (`react-hook-form`, `@hookform/resolvers` v6 and `@sinclair/typebox`
0.34 are pure JS). Web is PR 1 of 2 (`packages/web/src/lib/form`, same API).

- **Pattern (PER-130 builds on it):** `src/shared/form/` (`schemaResolver`
  with `prepare(values, context)` and `refine`, `schemaAccepts` for a button
  that is off until valid, `applyServerErrors` reading `{ status, body }` or
  the adapter's raw `{ status, json }`). Schemas live in `src/ui/forms/*.ts`;
  containers own `useForm` and submit with `handleSubmit`. Rules that depend
  on screen state (meals ticked, a full meal) go in through RHF `context`.
- **Forms:** invite code + C11j consent tick, Your meals rename/add and the
  plan's meals sheet, Quick log and a plan's quick item, New plan, builder
  Save, item amount (add and edit), plan rename, coach form editor, send
  sheet (C10h), one-client set-up (C10j), check-in reply.
- **Removed hand-rolled checks:** `draftProblem` (coachForms.service, now the
  editor schema + `firstFormProblem`, same lines and order) and
  `QuickLogDraft.canLog`. `canSendSheet` stays as a name, backed by the
  schema.
- Submits are async now; NameInputs guard against return-then-blur
  submitting twice. Queued saves still report 409s through the queue's
  conflict state.
- **Shared limits (Brad, 25 Nov):** `@persistence/form-limits` (same commit
  as web #561: package + core routes). Mobile's coach-form, schedule, reply,
  user-meal count and plan-name constants now come from it. Meal names stay
  at 40: `user_meals_name_len_chk` stores 1–40 although the route's schema
  says 80 (left unchanged; flagged to Brad).

### 2026-11-25 — Web forms on react-hook-form + TypeBox ([PER-147](https://linear.app/evans-software-solutions/issue/PER-147), 1 of 2; branch `claude/per-147-rhf-web`)

Every web form added since 1.2.0 validates through `react-hook-form` with a
TypeBox schema resolver. Same copy, layout and save behaviour; no backend or
native change. Mobile is PR 2 of 2.

- **Shared helpers:** `packages/web/src/lib/form/`. `schemaResolver(schema,
{ prepare, refine })` wraps `@hookform/resolvers/typebox` (v6, which uses
  `@sinclair/typebox` 0.34, the same TypeBox Elysia uses; v7 moved to `typebox`
  1.x). Copy comes from `errorMessage` on the schema (one string, or one per
  `ValueErrorType` name), via a TypeBox error function installed on import.
  `prepare` checks trimmed values (the server trims); `refine` adds
  cross-field rules (weekly needs a day, min ≤ max). `applyServerErrors` puts
  422/409 field errors (`validation[].path`, `errors[].at`, `field`, or a field
  named in the message) onto mapped fields with the form's copy, else returns
  false and the old banner shows.
- **Forms:** Who, set-up sections (one form per open section; drafts still
  drive the unmount save, whose check is now the same schema via
  `setupProblem`), declaration tick, C3.9 settings (each change is checked
  before it saves), form editor (live problems from RHF errors;
  `questionProblems` removed), send dialog, one-client rule (C10j), check-in
  reply, coach sign in. Schemas live in `coach/lib/*Form.ts`.
- **Shared limits (Brad, 25 Nov):** new dependency-free package
  `@persistence/form-limits` (plain constants). The Elysia routes (client
  profiles, set-up, C3.9, coach forms, send rules, reply, user meals, meal
  plans) and the web form schemas both import it. Same values as before,
  pinned in the package test and core `coaching/__tests__/formLimits.test.ts`;
  no API behaviour change. Mobile (#566) carries the identical commit.
- **New copy** (approved by Brad, 25 Nov) appears only where the server
  refuses what the form allowed (e.g. "Choose a day to send it.").

### 2026-11-25 — BE-D3: Mealprint 3 swap options, Your meals in generation, save a day as a plan ([PER-119](https://linear.app/evans-software-solutions/issue/PER-119); branch `claude/per-119-mealprint-swaps`)

Design D "Mealprint (PER-41)" section. Additive only; no migration, no
schema change, no native change. `nutritionRoutes.ts` untouched.

- **`POST /nutrition/ai/plan-meal-swap` `count?: 1 | 3`.** Absent = the
  1.2.0 body exactly (`data.meal`, no `options`; pinned by a recorded-shape
  test). With `count`, `data.options[]` is added, `options[0]` deep-equals
  `data.meal`, and the empty bodies carry `options: []`. `count: 3` is ONE
  model call (`composeDayPlan` with `alternatives: 3`, a separate prompt:
  each option fits the remaining target alone, options must differ). Each
  option is verified on its own (`verifySwapMeal`: portion policy, macros
  recomputed, avoidance re-run) and a failing one is dropped, as is a repeat
  (same normalised name or same food names) or a match for `notWantedMeals`
  by name or by ingredient set (`selectSwapOptions`). Never padded: it can
  return 1–2 options; none left → 422 `ai_unreadable`. `count` 1 and absent
  keep the old 422-on-any-failure behaviour. One call = one swap against the
  10/day ceiling. The `meal_plan_swap` cost profile in
  `subscription-catalog/aiCosts.ts` still assumes ~300 output tokens (not
  changed: outside the brief).
- **`POST /nutrition/ai/plan-generate` `meals?: [{name (1–40), logSlot}]`
  (2–6)** replaces `mealsPerDay` (meals.length wins). The names go into the
  prompt as bounded JSON data; each composed meal fills the requested meal
  at its model-output `position` (new `ComposedPlanMeal.position`, kept
  when a non-member meal is dropped), takes that meal's slot and gets
  `label` = its name (only when `meals` was sent) for `POST /nutrition/plans`.
- **`POST /nutrition/meal-plans {fromMealprintPlanId, name?}`** (body is a
  union with the manual `{name, meals}`): `fromMealprint.ts` turns the
  owner's dated `meal_plans` row into a list plan (`source: 'mealprint'`,
  `sourcePlanId` = dated plan; the dated plan is only read). Default name
  `Mealprint`. Food servings convert from Mealprint's pack serving to the
  row's `serving_size` units (`foodServingScale`, now exported from
  `mealprintCandidateRepository`); recipe/saved-meal servings are recovered
  as `(meal.kcal − foods) / (recipe per serving + meal kcal)`; a row whose
  sources were all deleted keeps its frozen macros as a one-off item. A
  source that no longer resolves → 409 `plan_meal_nutrition_unavailable`
  with `items`; another user's or unknown dated plan → 404
  `mealprint_plan_not_found`; `manual_meal_plans` capability and
  `Idempotency-Key` as for manual create.
- Tests: `planSwapOptions.test.ts` (real composer + assembly + avoidance,
  fake Bedrock client; no provider calls), generate `meals` cases,
  `planModel` prompt modes, `fromMealprint.test.ts`, and a PGlite block in
  `mealPlans.integration.test.ts`.

### 2026-11-25 — Coach platform access: coach subscription required ([PER-146](https://linear.app/evans-software-solutions/issue/PER-146); branch `claude/per-146-coach-platform-access`)

The coach workspace is only for coaches with an active coach subscription
(Brad, 24 Nov). No migration, no native change, no mobile change.

- **Backend:** `application/entitlement/coachSubscriptionGuard.ts`.
  `coachWorkspaceGuard` is mounted once at the top of `src/api.ts` as a global
  `onBeforeHandle`; it refuses every coach workspace route (route pattern
  `/trainers/me` / `/trainers/me/*`, plus legacy `/clients/:clientId/measurements`
  and `/clients/:clientId/body-trend`) with `403 { code:
"coach_subscription_required" }` unless the caller's effective tier is a coach
  tier. "Coach tier" reuses `resolveTrainerClientsEntitlement().isTrainerTier`
  (catalog `is_trainer_tier`, lapse/cancel/scheduled-change rules shared with the
  seat cap); founding/admin grants count. No valid JWT → steps aside, the route's
  own 401 answers. New `/trainers/me/*` routes (e.g. PER-122) are covered with no
  code; a coach group outside that prefix adds `.use(coachSubscriptionGuard)`.
- **1.2.0 effect:** coaches without an active coach subscription now get 403 on
  the coach screens' calls; paying coaches are unchanged. Route list in the PR.
- **Web:** `CoachLayout` sends non-coach roles and a roster refused with the code
  to `/pricing?for=coaches&from=coach` (replaces the "isn't a coach account"
  dead end); `coachFetch` notifies `onCoachSubscriptionRequired` on any refused
  call, so a mid-session lapse redirects too. Pricing opens the Coaches tab on
  `?for=coaches` and explains the coach plan when `from=coach`. Marketing nav and
  footer gain "Coach sign in" (`/coach/login`, full page load).
- **Tests:** `coachSubscriptionGuard.test.ts` (PGlite, real resolver: active,
  founding, lapsed, cancelled, athlete, no sub, signed out, mid-session lapse,
  nested sub-apps, sibling groups); web `shellAndList`, `api`, `Pricing`.

### 2026-11-25 — BE-I1 coach resources: library, assignment, opened ([PER-122](https://linear.app/evans-software-solutions/issue/PER-122); branch `claude/per-122-coach-resources`)

Backend design I, resources part (C3.7, C5b, athlete resources). Additive; no
existing route changes. Migration `20261125101829_coach_resources.sql`
(rollback in `supabase/rollbacks/`): `coach_resources` (file via
`private_media` purpose `resource`, or https link; CHECKs pin kind/url/media),
`coach_resource_assignments` (live-unique `(resource_id, relationship_id)
WHERE removed_at IS NULL`). Drizzle in `packages/db/src/coachResourcesSchema.ts`
(re-exported from `schema.ts`, like PER-121).

- Code: `microservices/core/src/application/coaching/resources/`
  (repository, handlers, `resource` set-up handler). Mounted as
  `coachResourcesRoutes` in `coachingRoutes.ts`; `api.ts` untouched.
- Routes: `GET/POST /trainers/me/resources`, `PATCH/DELETE
/trainers/me/resources/:id`, `POST /trainers/me/resources/assign`,
  `GET /trainers/me/clients/:clientId/resources`, `DELETE
/trainers/me/clients/:clientId/resources/:assignmentId`, `GET
/users/me/resources?since=`, `POST /users/me/resources/:assignmentId/opened`.
  Files are checked with design F's `finaliseMedia` on save; athletes get a
  15-minute signed link. Archiving a resource hides its assignments from
  clients (`deletedIds`).
- Offboarding step 3e removes this coach's assignments on the relationship
  (`removeResourceAssignmentsForRelationship`), so a revived relationship
  doesn't bring them back. Set-up section `resource` is live.
- ⚠ PER-146's coach-subscription guard must be applied to
  `coachResourcesHandler` (the coach group) once both are merged.
- Not done (out of brief): `/users/me/coaching` `resources` count stays 0;
  the C3.9 `resources` switch is not enforced server-side; unused ready
  resource uploads are not purged.
- Tests: `resources.integration.test.ts` (PGlite, real migrations; design I
  tests 1, 2, 5, set-up, migration twice/rollback). Other offboarding suites
  now create the two tables.

### 2026-11-24 — Tooling: TypeScript 7, Oxlint (tsrs type-aware), Vitest 5, Vite 8 ([PER-148](https://linear.app/evans-software-solutions/issue/PER-148); branch `claude/brave-dirac-h9ianz`)

Cuts check time, which was the cause of CI and local timeouts. No CI caching
was added (Brad: CI should always run cold). No runtime, app or native change.

- **TypeScript 7.0.2** in every workspace. TS 7 has no automatic `@types`
  loading and no `baseUrl`, so `packages/db` and `packages/mobile` list
  `types`, and `packages/web` drops `baseUrl` (`paths` now resolve from the
  tsconfig). `noUncheckedSideEffectImports` is on by default, so the web
  fontsource imports name `index.css` explicitly (same file).
- **Mobile keeps `typescript@~5.9`** as its `typescript` module because
  Expo's config loader (`@expo/require-utils`, used by `expo start`/EAS for
  `app.config.ts`) calls `ts.transpileModule`, which the TS 7 package does not
  export. Mobile typechecks with TS 7 through the `typescript-7` npm alias
  (`node node_modules/typescript-7/bin/tsc`). Drop the alias once Expo
  supports TS 7.
- **ESLint → Oxlint 1.95** (`oxlint` + `tsrs` at the root). Each package's
  `eslint.config.js` was converted with `@oxlint/migrate` into `.oxlintrc.json`
  (same rules). typescript-eslint (≤ 8.74) does not load under TS 7, so ESLint
  could not stay. Mobile: `oxlint src app` (the folders `expo lint` covered);
  `eslint-plugin-expo` and the custom `eslint-rules/no-raw-hex-colors.js` run as
  Oxlint JS plugins; its override exemptions are an `off` override because
  Oxlint has no `ignores` inside overrides. `eslint` stays in mobile only for
  the rule's `RuleTester` unit test.
- **Type-aware (tsrs):** core, other-service, api-utils, seed and web set
  `options.typeAware` with `no-floating-promises`, `no-misused-promises` and
  `await-thenable` as errors. Backend was clean apart from two
  `await-thenable` cases in `progressPhotos.integration.test.ts` (narrowing of
  a callback-assigned `let`; now restated). Web: `no-misused-promises` has
  `checksVoidReturn.attributes: false` (async JSX handlers; React ignores the
  return); the 23 floating promises (mostly react-router `navigate()`) get
  `void` (no runtime change); test `fetcher` mocks are typed to return
  `Promise<Response>`. Mobile has the same rules too: 145 floating promises
  (in-memory `storage.initialize()`, which completes synchronously, `act()`,
  `invalidateQueries()`, Supabase auto-refresh, `AsyncStorage.setItem`) get
  `void`; `checksVoidReturn.properties` is off for `Alert` button `onPress`
  handlers; `await-thenable` is off in mobile tests only, where awaiting a
  void-typed presenter callback is how a test waits for the container's
  async work. Gotcha: root `typescript/*` rules are silently ignored unless
  `typescript` is in the root `plugins` list.
- **More type-aware rules, every package:** `switch-exhaustiveness-check`
  (`considerDefaultExhaustiveForUnions`: an explicit `default:` counts),
  `only-throw-error` and `prefer-promise-reject-errors` (rethrowing a caught
  `unknown` allowed; off in tests, which throw strings on purpose; mobile
  allows its Result error types `ApiError`/`StorageError`/`AuthError`/
  `ValidationError`/`TogetherOfflineApiError`/`PurchasesError`, which hooks
  throw into TanStack Query), and `no-base-to-string`. Real fixes: new
  `errorMessage()` helper (core `src/shared/errorMessage.ts`, copied to mobile
  `src/shared/errors/`) so non-`Error` rejections log their message/JSON
  instead of "[object Object]" (errorHandler, the three "already cancelled"
  checks, mobile requestLog); coach form answers render malformed objects as
  JSON (web `forms.ts`, mobile `coachForms.service.ts`); web admin voucher form
  fields read via `field()` (a missing field was the string "null"); mobile
  `cloudSchema` checks `audience` is a string. Elsewhere `String(x as …)`
  states schema-validated or stored types. `db`, `training-metrics`,
  `subscription-catalog` and `scripts` now lint too (clean).
- **Vitest 2.1.9 / 4.0.18 → 5.1.1** everywhere it is used (core,
  other-service, scripts, api-utils, subscription-catalog, training-metrics,
  web). Since Vitest 4 a mock called with `new` needs a constructible
  implementation, so 265 class mocks (`Repo: vi.fn(() => mocks)`,
  `.mockImplementation(() => …)`) became `function () { return …; }` — same
  objects, no assertion changed. Vitest 5 also types mocks more strictly
  (`MockInstance<typeof console.warn>` for spies; `vi.fn<(userId: string) =>
Promise<boolean>>` in `accountPurgeCron.test.ts`). `clearMocks` is now on by
  default; no test depended on history carried between tests.
- **Vite 7.3 → 8.3.8** in web (Rolldown), with `@vitejs/plugin-react-swc`
  4.3.3, `vite-plugin-pwa` 1.3.0 (kept on 1.x; the plugin is due for removal),
  `tailwindcss`/`@tailwindcss/vite` 4.3.5. `vite.config.ts` uses
  `import.meta.dirname`. Same 40 output files and 1.5 MB as Vite 7.
- Oxlint also found 3 `no-unsafe-optional-chaining` cases ESLint missed (core
  `sessionRepository.test.ts`, web `coach/__tests__/api.test.ts`), now fixed,
  and 7 non-blocking `import/no-named-as-default-member` warnings in mobile.
- **Measured** (4 cores, `--force --concurrency=1`): typecheck 79s → 17s,
  lint 63s → 6s; mobile typecheck 21.5s → 2.8s; core lint 9.8s → 0.1s
  (1.7s type-aware); web `vite build` 4.59s → 0.75s; web tests 68s → 59s.
- **Verified:** prettier, typecheck, lint, build (all packages, uncached).
  Unit tests on Vitest 5: core 435 files / 6,357 tests (434 / 6,352 on Vitest 2,
  plus the new errorMessage tests),
  web 99 / 1,978, scripts 245, api-utils 27, training-metrics 54,
  subscription-catalog 14 — all pass. Core coverage 97.56 / 93.12 / 97.9 /
  98.06 (was 98.52 / 94.94 / 98.35 / 98.52 on Vitest 2: v4+ counts branches
  more precisely; still above the 90% thresholds). Mobile (Jest, untouched): 9,677 pass,
  34 fail in the two suites already known to fail (see the PER-129 entry).

### 2026-11-24 — APP-C1 iPhone: K-layout coach shell, Library → Forms, send sheet, editor, Check-ins tab ([PER-129](https://linear.app/evans-software-solutions/issue/PER-129); branch `bradleysimmsevans/per-129-app-c1-iphone`)

Mobile half of PER-129 (PR 2 of 2; stacked on PR 1, #555, which has the
backend, the web screens and the BRIEF). Contract: `specs/per-129-coach-forms/BRIEF.md`.
No native change, no version bump, no local-DB schema bump.

- **K shell (coach mode):** Today · Clients · Library · Messages · You
  (`COACH_TABS`). Library (`(tabs)/library.tsx`, `CoachLibraryContainer`):
  Workouts · Programmes · Meals · Resources · Forms in the C10g board's order,
  Forms open first; Programmes embeds the existing hub
  (`CoachLibraryHubContainer embedded`); Workouts/Meals/Resources and the
  Messages tab are dashed "In development". `(tabs)/programs.tsx` redirects to
  `library?segment=programmes` (stranded-route guard skips it in coach mode).
- **Screens:** C10g (`FormsLibraryPresenter`), form page + C10h send sheet
  (`/coach-forms/[id]`, `?send=1&sendTo=&trigger=&scheduleId=`), C10b editor
  (`/coach-forms/edit[?id=]`), client tab strip on `/clients/[id]`
  (`?tab=`; Overview unchanged, Habits opens the habits screen, others
  placeholders), C3.3b (`ClientCheckInsContainer`) with C10j sheet and the
  review screen (`/clients/[id]/responses/[responseId]`).
- **Offline:** caches `cached_coach_forms`, `cached_coach_form_schedules`,
  `cached_coach_form_stats`, `cached_coach_client_forms`,
  `cached_coach_form_responses`, plus `coach_form_conflicts` (init DDL,
  cleared in `clearAll`). Queue entity types (`coachForms.command.ts`):
  `coach_form` (keyed POST / PATCH + `expectedRevision`),
  `coach_form_schedule` (same), `coach_client_form_setup` (PUT),
  `coach_form_review` (POST). Edits fold into never-sent rows; later queued
  PATCHes rebase onto the server's new revision; offline creates swap
  `local-…` ids in caches and queued rows (`swapLocalCoachForm*Id`).
- **409 `revision_conflict`** (`applyCoachFormsConflict`, hooked in
  `sync.command.ts`): cache takes `current`, every queued PATCH of that
  form/rule is discarded (never retried), conflict recorded → "Edited on
  another device" on the library row, form page, editor and send sheet.
- **Known limit:** a PATCH whose reply is lost after the server committed is
  retried with the old revision and 409s against its own change, so the
  notice can show for the coach's own edit (content is still theirs).
- **Verified:** mobile typecheck, lint, prettier on changed files. Mobile
  `test:unit`: 9,389 pass, coverage 96.4 / 92.2 / 96.4 / 97.7
  (stmts/branches/funcs/lines). 34 failures in 2 suites, neither touched here:
  `SubscriptionSelectionContainer` (fails on main) and
  `AddClientSheetContainer` (361 s under load; 24/24 pass alone).
- **Not verified:** nothing run on a device or against staging.

### 2026-11-24 — APP-C1 (web + backend): coach forms library, editor, send, Check-ins tab ([PER-129](https://linear.app/evans-software-solutions/issue/PER-129); branch `bradleysimmsevans/per-129-app-c1-coach-web-iphone-forms`)

PR 1 of 2 on PER-129: backend extensions and the web screens. The iPhone half
(K-layout coach shell, C10g/h/j, C3.3b, offline) is PR 2 on
`bradleysimmsevans/per-129-app-c1-iphone`, stacked on this branch's backend
commit. Brief: `specs/per-129-coach-forms/BRIEF.md`. No migration; no native,
version or mobile change in this PR.

- **Brad's calls (24 Nov, in session):** close the API gaps here rather than
  hide canvas items; build the iPhone K shell in this ticket.
- **Backend (additive, 1.2.0-safe; no migration, everything is jsonb or a new
  read):**
  - `GET /trainers/me/forms/stats` (`coaching/forms/statsRepository.ts`): per
    form, each active client's LATEST request in the current coaching cycle
    (reached / done / outstanding, `lastReminderAt` from the rule or the
    client's override), and totals (live forms, repeating, outstanding, on
    time over requests due in the last 28 days). Cancelled requests and ended
    relationships are left out.
  - Questions take `help` (≤ 300), `detailsIfYes` (yes/no only; an answer may
    be `{value, details}`, stored as the object only when there are details)
    and `prefill` (`sessions_done`, `meal_plan_followed`, `steps`, `weight` on
    number questions; `progress_photos` on photo). The athlete app fills and
    saves them (PER-130).
  - Per-client cadence (C10j): `override.trigger` ∈ once/weekly/daily on a
    once/weekly/daily rule (`checkOverride`, completeness falls back to the
    rule's day/time; stored only when it differs). `generateOnce` sends to
    targets whose effective cadence is once; `formPeriodsJob` also picks up
    once rules with a weekly/daily override and uses the effective trigger
    for periods, keys and missed marks. Join/exit forms can't change cadence.
- **Web (`packages/web/src/coach`):** Library is live in the rail
  (`/coach/library/forms`); `forms/FormsLibrary(+Container)` C10a + C10c send
  dialog (`/:formId/send`, `/:formId/change`, `?when=`, `?client=`),
  `forms/FormEditor(+Container)` C10b (`/new`, `/:formId/edit`),
  `forms/RuleFields` (when/day/time/due/reminders; hours after the send shown
  as day + time), `checkins/CheckinsTab(+Container)` C3.3a at
  `/coach/clients/:id/check-ins`, `checkins/ClientFormPanel` C10j side panel.
  Pure rules in `lib/forms.ts`. 409 on a form or rule → server copy +
  "Edited on another device. You're seeing the latest."
- **Not on the canvas / differences:** "Opened, not sent" isn't tracked
  (rows say "Reminder sent …" or "Sent …"); no voice replies; "Synced to
  Body" and filled-for-them values come from PER-130; reorder is Move up /
  Move down in the question panel (the grip is visual); a Templates empty
  state (none seeded); a "Not sent yet" group for forms with no rule; one
  photo per photo question (canvas: front, side, back); no global stop for a
  rule (only per client, as scoped).
- **Tests:** backend PGlite — stats (latest per client, reminders from rule
  and override, on-time, cycles, isolation), question extras over HTTP,
  per-client cadence in the scheduler (weekly→daily, once→weekly,
  weekly→once, invalid changes); web — containers (library, send, change +
  409, editor all 8 types + 409 + errors, Check-ins compare/review/reply,
  C10j cadence/pause/resume/stop, offline), presenters, `lib/forms`, API.
- **Not verified:** nothing run against staging or in a browser against the
  live API (screenshots are off for this release).

### 2026-11-23 — APP-D2: athlete Plan tab (mine and from coaches), New plan, Meals tab, shopping list ([PER-133](https://linear.app/evans-software-solutions/issue/PER-133); branch `bradleysimmsevans/per-133-app-d2-athlete-plan-tab-mine-and`)

PR #554 (open, no auto-merge). Mobile only: no backend, migration, native or
version change. Uses the merged PER-118 routes (`/nutrition/meal-plans*`, `/nutrition/shopping-list*`) and
PER-109/132's `/nutrition/entries/batch` replay. Ships in the next store
release, reviewed on staging.

- **Data layer:** `domain/models/nutritionPlans.ts`,
  `domain/services/nutritionPlans.service.ts` (Target · Planned · To plan
  against the person's OWN target, items, drafts, ?since= merge, local-intent
  overlay, plan → log entries), `application/commands/nutritionPlans.command.ts`.
  Two new SQLite tables `cached_nutrition_plans` and `cached_plans_shopping`
  (CREATE TABLE IF NOT EXISTS, no schema-version bump); StoragePort
  `get/cacheNutritionPlans`, `swapLocalNutritionPlanId`,
  `get/cachePlansShopping`; ApiPort `getNutritionPlans(since)`,
  `getPlansShoppingList()`. Warmed in `warmOfflineData`.
- **Queue entities:** `nutrition_plan` (create/duplicate with local id +
  Idempotency-Key; PUT with `expectedRevision`, folded edits; DELETE),
  `nutrition_plan_assignment` (added/dismissed/seenRevision folded per plan),
  `shopping_list_plan`. `sync.command.ts` gained two hooks: a synced plan
  reply swaps the local id and adopts the server copy (later PUTs move to the
  new revision); a PUT 409 keeps the server's `current`, flags the plan
  (`conflictPlanIds` → "changed on another device" note) and resolves the
  row; a 409 that IS our own committed edit (lost reply) is not a conflict.
- **Add to today:** `addPlanToDayCommand` builds entries from the cached plan
  (item macros, Your meal by name else slot default, `sourcePlanId` /
  `sourcePlanMealId` for server ids only) and logs each through
  `logEntryCommand`, so PER-132's batch replay sends them with their own keys.
  Logged food keeps its own macros; a coach edit only changes the plan.
- **Screens:** Fuel sections now switch in place (`FuelContainer` section
  state). Plan = `PlanTabContainer`/`PlanTabPresenter` (N6/N8/N10), root
  sheets `PlanSheetsContainer` (N7 Your plans, C6 coach plan with Not now /
  Add to my plans; `state/plan-sheets.ts`). Builder (N28/N28b/N29/N32/N34/
  N30/N31/N33) in `ui/containers/plans/*`, `ui/presenters/fuel/plans/*`,
  `state/plan-draft.ts`, routes `fuel/plan-new|plan-edit|plan-add`. Meals tab
  `MealsTabContainer` (N11/N12) + `LogMealSheet*` (N14) + `AddToPlanSheet*`,
  wired into the existing meal/recipe detail screens. Shopping list
  `PlansShoppingListContainer` (N23), route `fuel/plans-shopping`.
- **Gate:** `useManualMealPlansGate` (Premium, Premium+, coach tiers) gates
  New plan only; Free can receive, view, duplicate and log coach plans.
  `liveTierName` added to `useMealprintGate.ts`.
- **Tests:** offline add-to-today with replay and a lost reply (no
  duplicates), PUT 409, Free user receiving a coach plan, a coach edit not
  changing logged food, real-SQLite id swap, hooks, presenters, containers.
- **Verified:** prettier:check, typecheck, lint, build. test:unit: web and
  core pass; mobile 699/701 suites (96.2 / 92.0 stmts/branches).
  `SubscriptionSelectionContainer` hangs (failing on main too);
  `PlanTodayContainer` timed out under load, passes alone.
- **Inspector Brad on #554: nineteen sweeps, case closed on `548d126`
  (24 Nov).** Every lead was confirmed and fixed with a failing-first
  regression test. Main themes: one-off macros sent per serving; local-id
  aliases and own revisions so synced plans keep picks, notices and edits;
  per-entity ordering holds in the queue; shopping-list read races and
  retries; C6 auto-open waits for focus and other sheets. Late sweeps added
  the server's caps on the phone: servings floor at 0.01; at most 20 meals
  (empty meals dropped first) and 50 items a meal. Full meals say "… is
  full. Pick another meal." / "… has room for N more items." and turn the
  action off, and New plan refuses a logged day with more than 20 meals with
  food. That last copy is not on the canvas.
- **Not verified:** nothing run on a device or against staging.
- **Found, not fixed:** `BottomSheet` with `height="content"` never draws
  `title`; PER-132's Your meals sheet passes one. PER-133's short sheets draw
  their own title.

### 2026-11-23 — BE-F1: progress photos and the private media service ([PER-121](https://linear.app/evans-software-solutions/issue/PER-121); branch `bradleysimmsevans/per-121-be-f1-backend-progress-photos-and`)

PR #553 (open, no auto-merge). Linear "Backend design F — Progress photos".
Backend + infra only; no app, native or version change. Unblocks PER-137,
PER-138 and PER-122.

- **Migration** `20261123230832_progress_photos_private_media.sql` (+ rollback):
  `progress_photo_sets` (tombstone `deleted_at`, `updated_at` for `?since=`,
  unique `(user_id, client_request_id)`), `progress_photos` (unique
  `(set_id, pose)`), `private_media` (+ `form_response_id`, set once, and
  `client_request_id`, both beyond the design), `private_media_purges` (purge
  queue, no FK). RLS on, no policies. Drizzle in
  `packages/db/src/progressPhotosSchema.ts`, re-exported by one line at the end
  of `schema.ts`. ⚠ If PER-111's migration merges with a later timestamp,
  rename this one and its references in `progressPhotos.integration` and
  `forms.integration`.
- **Infra** (`infra/storage.ts`, `infra/api.ts`): private `CoachPrivateMedia`
  bucket (SST public-access block, HTTPS-only, explicit SSE-S3 via
  `aws.s3.BucketServerSideEncryptionConfigurationV2`, CORS GET/HEAD/PUT for
  the web origin only; lifecycle: `pending/` expires after 1 day). Linked to
  the API route and the account-purge cron.
- **S3 layer** `application/media/privateMediaStore.ts`: presigned PUTs go to
  the staging key `pending/<key>`, signing content-type and content-length.
  The client uses `requestChecksumCalculation: "WHEN_REQUIRED"` (otherwise an
  empty-body CRC32 is baked into the URL and S3 rejects the real PUT).
  `checkUpload` = HeadObject the staged copy, type/size check, CopyObject to
  the final key, delete the staged copy; no client link can write a final
  key. Views 15 min (owner) / 5 min (coach). The presigner vs client-s3
  `@smithy/types` skew is bridged with a type-only cast.
- **Routes** (`application/media/mediaHandlers.ts`, mounted in
  `coachingRoutes.ts`): `GET/POST /users/me/progress-photos`,
  `POST …/:setId/complete`, `DELETE …/:setId`,
  `GET/POST /users/me/progress-photos/sharing`,
  `GET /trainers/me/clients/:clientId/progress-photos`,
  `POST /users/me/media/uploads` (form_answer: JPEG ≤ 10 MB),
  `GET /users/me/media/:mediaId`, `POST /trainers/me/media/uploads`
  (resource: PDF/JPEG/PNG ≤ 25 MB, design I),
  `GET /trainers/me/clients/:clientId/media/:mediaId`.
  - Create body is `{takenOn, poses:[{pose, bytes, width?, height?}]}`:
    `bytes` is needed to pin the size in a PUT. A replay with the same
    `Idempotency-Key` returns the set with fresh links for poses not yet
    complete (how the phone renews expired links).
- **Consent** (`application/media/photoSharing.ts`): grant rows
  `photo_sharing_prompt` per active non-AI coach; a grant counts only if newer
  than the relationship's `activated_at` and the pair's last `withdraw`.
  `PHOTO_SHARING_COPY` / `PHOTO_SHARING_CONSENT_VERSION` are **placeholders**
  for Brad's wording. `needsPrompt` is true while any active coach lacks a
  grant.
- **Form photo answers** (PER-116's 422 lifted): answer = `{mediaId}` or a bare
  id. `finalisePhotoAnswers` HeadObjects pending uploads before the submit
  transaction; inside it `lockPhotoAnswers` requires own, ready, unattached
  media; `attachPhotoAnswers` sets `form_response_id`. `photo_unavailable` is
  gone (a blank required photo is a normal `required`). Coach view of a photo
  answer: `resolveCoachScope` + the forms' own `visibleRequests` predicate
  (now exported from `requestsRepository.ts`); no photo switch/consent check
  there (decision for Brad).
- **Purge:** `queuePrivateMediaPurge` (before the SQL purge, not swallowed)
  adds the user to `private_media_purges`; `drainPrivateMediaPurges`
  (`media/privateMediaPurge.ts`, nightly) deletes `progress/`, `forms/`,
  `resources/` and their `pending/` copies only once the profile is gone,
  drops the row if the account was restored, keeps it otherwise.
  `AccountRepository.purgeUserData` now returns `boolean`; on `false`
  (restored mid-sweep) the cron counts `restored` and skips the auth-user and
  avatar deletes. That fixes a pre-existing bug: the auth delete cascaded to
  `profiles`. Nightly clean-up: pending sets/media > 2 days and unattached
  form photos > 7 days; rows are deleted first (RETURNING keys), then the
  objects, in one transaction.
- **Tests:** `media/__tests__/` — `progressPhotos.integration` (PGlite, real
  migrations, an in-memory bucket behind a real S3Client: design F tests 1–5,
  two users, two coaches, ended coaching, no consent, switch off, migration
  twice/down/up, the purge cascade), `privateMediaStore`,
  `progressPhotoRepository` (pure), `noAiPhotos` (design F test 6: static
  import closure of every AI module, mutation-checked). Media files 97–100%
  branches. Core `test:unit` 6,283 pass.
- **Inspector Brad on #553: four sweeps, 6 leads, all confirmed and fixed
  with a test that failed first; case closed on 7d1a6ff.**
  - The coach's photo-answer view follows the forms' cycle rule.
  - Uploads are staged under `pending/`, so a late duplicate PUT can't get a
    ready photo expired.
  - Both clean-up sweeps delete rows before objects.
  - The purge queues media and drains only once the profile is gone.
  - An aborted purge skips the auth-user delete.
- **Not verified:** no deploy, no real S3 (presigned PUT, HeadObject,
  CopyObject and the lifecycle untested against AWS), migration not applied
  anywhere, infra files not type-checked locally (`.sst/platform` absent).
