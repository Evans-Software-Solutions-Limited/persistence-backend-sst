# Session archive · persistence-backend-sst

Sessions older than the four most recent, moved out of `STATE.md` on 2026-07-27
so the live ledger stays readable. **Nothing was deleted** — this is the full
historical log, newest first, from 2026-07-24 back to 2026-07-05.

Read `STATE.md` first. Come here only when you need the history behind a specific
decision, PR or bug. If something in here contradicts `STATE.md`, `STATE.md` wins
— these entries are frozen at the time they were written and were NOT updated as
later sessions changed things.

---

## Moved from STATE.md on 2026-12-08 (entries dated before 2026-12-01)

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

---

## Archived before 2026-12-08

### 2026-11-23 — BE-G1a: different reps for each set ([PER-111](https://linear.app/evans-software-solutions/issue/PER-111); branch `bradleysimmsevans/per-111-be-g1a-backend-different-reps-for`)

PR #552 (open, no auto-merge). Backend only: design G part 1. No mobile,
web, native or version change. Unblocks PER-139 (APP-G1); PER-112 (BE-G1b)
starts after this merges and adds the rest of migration 9.

- **Migration** `supabase/migrations/20261123230809_workout_exercise_set_targets.sql`
  (+ rollback): `workout_exercise_set_targets` (workout_exercise_id → CASCADE,
  set_number 1–20, target_reps 1–100, unique per set, RLS on, no policies).
  Mirrored as `workoutExerciseSetTargets` in `packages/db/src/schema.ts`
  (inserted after `workoutExercises`; import block untouched).
- **API (additive):** `setTargets?: [{reps}] | null` on each exercise of
  `POST /workouts`, `PATCH /workouts/:id` and the Loadout variation bodies
  (shared `workoutExerciseInputSchema`), and on Together template plans.
  Every workout read (`GET /workouts`, `/workouts/:id`, bootstrap, variation
  201, Loadout preview rows) returns `setTargets` per exercise, **omitted**
  when there are none. Shared rules in `workouts/shared/setTargets.ts`.
- **Old columns:** whenever set targets are written, `target_sets` /
  `target_reps_min` / `target_reps_max` = count / lowest / highest
  (`withDerivedTargets`), whatever the client sent; the duration estimate
  uses them too. 10/8/8 reads as 3 × 8–10 on 1.2.0.
- **Preservation rule** (`preservedSetTargets`): an update exercise sent
  without `setTargets` keeps the stored rows when same `exercise_id` + `sort_order`
  and the sent sets/range equal the derived values; otherwise they're
  dropped. `null` drops them explicitly. 1.2.0 sends no `exercises` on a
  rename and the full 7-field list on a plan edit (recorded in
  `workouts/__tests__/fixtures/workouts120.fixture.ts` from c1bf892).
- **Reads:** one correlated `json_agg` subquery (`setTargetsJson`) on the
  existing selects. ⚠ Its columns are qualified by hand: Drizzle renders
  `${workoutExercises.id}` as a bare `"id"` in a single-table select, which
  inside the subquery silently matched the set-target row itself (found by
  the PGlite test; mocked unit tests can't see it).
- **Copy paths** (everything that writes `workout_exercises`): workout create,
  update (delete + reinsert, preserved), Loadout `createVariation` /
  `replaceVariation` (parent's rows carried to kept and swapped rows by the
  same rule, matching a swap on `substitutedFromExerciseId`; preview carries
  them through the engine), Together template create/read/copy. Programme
  assignment, programme reads, the active programme and design A's copy-setup
  only reference workouts by id, so assigned clients get `setTargets` through
  `GET /workouts/:id` and `?type=assigned` (tested). No backend Duplicate
  endpoint exists (the app duplicates via `POST /workouts`).
- **Tests:** `workouts/__tests__/designG.setTargets.integration.test.ts`
  (PGlite + shipped migration: forward twice / down / up, CHECKs, cascade,
  round-trips, preservation cases, 1.2.0 fixture, assignment read, two-user
  isolation, variation carry), template tests in
  `social/__tests__/social.integration.test.ts`, unit tests for the rules and
  the Loadout engine carry.
- **Verified:** prettier:check, typecheck, lint, build; core `test:unit`
  430 files / 6,242 tests pass, coverage 98.5 / 94.8 / 98.3 / 98.5;
  `workoutRepository.ts` 97.4 / 94.9 / 96.4 (stmts / branches / funcs).
  Mobile/web suites not run (untouched).
- **Not verified:** nothing run against staging or a device; the 1.2.0
  bundle itself wasn't run (contract held via the recorded fixture).
- **Inspector Brad (#552):** 1 sweep, 0 findings, case closed on 1b5fec1.
  Its only note: copies assume `INSERT … RETURNING` returns rows in VALUES
  order (true in practice, not formally promised; documented in code).

### 2026-11-23 — APP-D1: Log per-meal calories, Your meals, full-page Add to a meal, offline batch logging ([PER-132](https://linear.app/evans-software-solutions/issue/PER-132); branch `bradleysimmsevans/per-132-app-d1-athlete-log-per-meal`)

PR #550 (open, no auto-merge). Mobile only: no backend, migration, native
package, permission or version change. Uses PER-109's merged
`GET/PUT /nutrition/user-meals`, `userMealId` and `POST /nutrition/entries/batch`.
Ships in the next store release, reviewed on staging.

- **Brad's calls (23 Nov, in session):** follow canvas N1 (Log · Plan · Meals
  switch, week strip, compact rings); keep Mealprint and water reachable;
  N1b per the latest comments (no stale "Days on a plan…" subtitle) with the
  ⋯ menu; reorder with the existing drag library
  (`react-native-reanimated-dnd` via `ReorderableList`).
- **Your meals:** `domain/models/userMeals.ts`,
  `domain/services/userMeals.service.ts` (grouping, edits, PUT body, week
  states, recents, Quick log parsing), `application/commands/userMeals.command.ts`.
  Cached in `cached_user_meals` (new table; `getCachedUserMeals` /
  `cacheUserMeals` / `swapLocalUserMealId` on StoragePort; `getUserMeals` on
  ApiPort). Edits are one coalesced `PUT /nutrition/user-meals` (entity
  `user_meals`). A new meal is `local-<key>` + `clientRequestId`; the PUT
  reply swaps the id in the list, cached days and queued entry payloads.
  Before the list is ever fetched, four synthetic `slot:` defaults show and
  editing is disabled (sending them would copy the server's seeded defaults).
  Warmed in `warmOfflineData` unless an edit is queued.
- **Grouping:** same rule as the server's `effectiveUserMeal`: an entry with
  no (or an archived/unknown) `userMealId` sits under its slot's seeded
  default, else the first active meal on that slot; a slot with no meal gets
  its own section. Mealprint ghost rows attach to the slot's default meal.
- **Logging:** `useLogEntry` attaches the open drawer's `userMealId`
  (`useFuelSheets.userMealId`) while the log's `mealSlot` still matches; a
  slot-only log sends no `userMealId` (byte-identical to 1.2.0).
- **Batch replay** (`sync.command.ts`): a queued `POST /nutrition/entries`
  with an idempotency key and no `local-…` reference is sent with every
  other such entry (≤ 50) as one `POST /nutrition/entries/batch`,
  `clientRequestId` = the queue row's key (the same column the single POST's
  `Idempotency-Key` fills), so lost replies, part-sent batches and
  single-then-batch re-sends never duplicate. Per-entry results; a per-entry
  error is permanent unless the body still holds a local id (deferred). A
  whole-batch 402 blocks; a permanent 4xx (e.g. no route) falls back to keyed
  single sends; transport errors defer. Entries a batch handled are skipped
  for the rest of that drain (found by a test: a deferred entry was being
  re-sent in the same pass).
- **Screens:** `FuelPresenter` (N1) = `presenters/fuel/FuelLogHeaderPresenter`
  + `FuelLogSummaryPresenter` + `FuelQuickActionsPresenter` +
  `MealLogPresenter` (shipped rows; per-meal kcal + "Cg C · Fg F · Pg P",
  ⋯, "Add or edit meals"). Full page `/(app)/fuel/add-to-meal?meal=&tab=`
  (`AddToMealContainer`). Root drawers: `YourMealsSheetContainer`,
  `MealOptionsSheetContainer`, `QuickLogSheetContainer`,
  `SuggestLockedSheetContainer`. Snap uses `ImagePicker.launchCameraAsync`.
  Plan tab → Mealprint day plan (or the locked page) until PER-133; Meals tab
  → recipes library. The Mealprint entry card, macro hero and 4-button row
  are no longer rendered (`MacroHeroPresenter`, `QuickAddRowPresenter`,
  `MealprintEntryCard` component left in place).
- **Not on the canvas (flagged in the PR):** "Connect to the internet once to
  edit your meals."; Add to a meal empty states; new meals map to the old
  `snack` slot; the target cell says "Target" (no plan name); the
  "This week's nutrition" button is a calendar button; Quick log has no
  label-photo line (N2d undecided); Clear has no confirm (like swipe delete).
- **Tests:** service, command, real-SQLite storage, batch replay against a
  fake idempotent server (offline log, one-call replay, lost reply, single
  then batch, cap, meal-then-entries, per-entry error, fallbacks, 402, 5xx),
  presenters, containers, the locked Suggest state and 1.2.0 grouping.
- **Not verified:** nothing run on a device or against staging.

- **Inspector Brad on #550, eight sweeps, 13 leads, all confirmed and fixed;
  case closed on 7e0e609:**
  - A Your-meals read no longer beats a live or just-acknowledged edit
    (`preserveConcurrentCacheWrites` + `pendingWrites` + `reconcile`), and a
    dead PUT (permanently failed / exhausted) no longer blocks reads
    (`liveUserMealEdits`, `isAutoResolvableSyncEntry`). The sign-in warm-up
    snapshots the cache and skips its write if an edit landed meanwhile.
  - The PUT reply swaps `local-<clientRequestId>` from the server's answer,
    not the cache. `logEntryCommand` resolves a stale `local-…` id to the
    synced meal, and `findUserMeal` follows `local-…` and `slot:` ids on every
    screen (Add to a meal, Quick log, ⋯ menu).
  - A batch that 5xxs again (any entry already retried) falls back to keyed
    single sends, so one bad entry can't fail 50.
  - A sheet handoff (Quick add → Scan/Snap) keeps the meal unless the slot
    changes.
  - Save as a meal counts only rows on screen; the ⋯ menu passes food and
    recipe entries only.
  - A newer list drops dead older PUTs for the user, carrying forward any
    meals they added offline (capped at 30), so their food logs still sync.

### 2026-11-23 — APP-A3: athlete invite preview and accept, Coach tab chips, You → Coaching ([PER-126](https://linear.app/evans-software-solutions/issue/PER-126); branch `bradleysimmsevans/per-126-app-a3-athlete-invite-preview-and`)

Mobile only, no backend change, no native change, no version bump. Uses the
merged BE-A1 routes (PER-108, #540): `GET /invites/:code/preview`,
`POST /trainers/accept-invite-code` (`relationshipStatus`, `ready`) and
`GET /users/me/coaching`. Ships in the next store release, reviewed on staging.

- **Accept flow** (`AcceptInviteContainer`): enter code → preview (C11j,
  `InvitePreviewPresenter`) → one consent tick → accept. Personal code
  (`relationshipStatus: "active"`) refreshes `cached_my_coaches`, lands on the
  Coach tab and says "You're connected with <coach>". General code, or an
  older backend without the field, keeps "Request sent … awaiting their
  acceptance". The old `DataSharingConsentSheet` step is gone from this flow
  (still used by Requests).
- **Consent (Brad, 23 Nov):** the C11j "<coach> can see" rows are a fixed,
  read-only list (backend stores one consent, not per-area choices); a
  never-pre-ticked "I agree" tick gates Accept.
- **States:** invalid/expired (404 `invalid_code`; the backend doesn't tell
  them apart, so one message), expired while open (client clock vs
  `expiresAt`), seat cap (409), already connected, used, rate limited (429,
  new `rate_limited` accept code), offline before lookup and before accept.
- **Coach tab** (`app/(app)/(tabs)/coach.tsx`, `CoachTabContainer` /
  `CoachTabPresenter`): athlete mode only, only while `coaches.length > 0`
  (`_layout.tsx`, `athleteTabsWithCoach`). Chips only with 2+ coaches (Brad).
  Badge = sum of `due.forms`. C2e sections (forms PER-130, messages PER-92,
  plan PER-140/133, resources PER-122) render as dashed "In development"
  placeholders (Brad: release waits for the whole platform). No message button
  until chat ships. The stranded-route guard sends the athlete Home when the
  last coach goes.
- **Offline:** new SQLite table `cached_my_coaches` (one JSON payload per
  user, in the init DDL, cleared in `clearAll`), `useMyCoaches`
  (`useCachedResource`, `MY_COACHES_TABLES`). Leaving a coach (Profile)
  calls `storage.removeCachedMyCoach`, so the chip/tab go at once. No queued
  entity types: accepting is online only.
- **You → Coaching (Y1):** reads `useMyCoaches`; falls back to active
  relationships until the first read. Row tap → Coach tab on that coach.
  Coach requests stay under the list (Brad, 23 Nov).
- **Verified:** mobile typecheck, lint, repo prettier:check, `bun run build`.
  Mobile `test:unit`: 9,167 pass, coverage 96.3 / 92.3 / 96.2 / 97.6
  (stmts/branches/funcs/lines). 32 failures in 3 suites, none touched here:
  `SubscriptionSelectionContainer` fails on main too (16 alone);
  `CoachYouContainer` and `useAutoRetryOnWorkoutLimitResolved` pass alone
  (load timeouts in the full run).
- **Not verified:** no device or staging run; canvas match checked against
  board markup only.
- **Inspector Brad (#547):** 4 sweeps, 5 leads fixed with failing-first tests,
  closed clean on 8cfae9f.
  - Every `useMyCoaches` re-reads the cache synchronously on write
    (`notifyMyCoachesChanged`), so the Coach tab exists before the accept
    navigates; the storage bus alone is debounced.
  - The accept opens `coach?coachId=<new>&nav=…` only when the coach is cached
    and the app is in athlete mode, otherwise You.
  - Accept stays disabled while the coach loads.
  - The chip override is keyed on `coachId|nav`.
  - You rows aren't tappable until coaching has been read.

### 2026-11-23 — APP-A1: web coach workspace, add client (C11), invited client, C3.9 settings ([PER-124](https://linear.app/evans-software-solutions/issue/PER-124); branch `bradleysimmsevans/per-124-app-a1-web-coach-add-client-c11`)

`packages/web` only; no backend, mobile, native or migration change. Uses the
PER-108 routes as merged (plus PER-116 forms and PER-118 meal plans for the
set-up sections). Ships with the next store release window; Brad reviews on
staging.

- **New web coach workspace** at `/coach/*` (`src/coach/`, lazy-loaded as its
  own chunk, not linked from the marketing site). Brad, 23 Nov: build the
  shell properly in this ticket, because `packages/web` had no coach sign-in,
  rail, Clients list or client page.
  - Sign-in: GoTrue magic link (`create_user: false`), session in
    `localStorage` (`persistence.coach.session`), refresh near expiry, kept
    while offline. Reuses `admin/adminAuth.ts`'s JWT decode + Supabase config.
    ⚠ Supabase's redirect allow-list needs `https://<site>/coach/callback`
    for staging and production (dashboard setting, not in the repo).
  - Role gate is UX only (`GET /profile` role in personal_trainer /
    physiotherapist / admin); the API enforces it on every call.
  - Rail (K layout): Today, Notifications, Library, Messages and You are shown
    but inert ("Not on the web yet"); Clients is live.
- **Screens** (container/presenter): Clients list (C11e: Invited above
  Active, Resend; Active keeps client / programme / last active, the C8
  Check-in and Adherence columns are PER-129 / PER-127), Add client 1 Who /
  2 Set up / 3 Invite (C11a–c), Preview as client (C11b2), Copy setup from a
  client, invited client page (C11d: only Overview open, other tabs locked,
  Copy link, Resend, Cancel invite, private notes), active client page with
  the C3.9 Settings tab.
- **Set-up sections shown**: starter forms, repeating check-ins, calorie and
  macro target, meal plan, welcome message (`WEB_SECTIONS` in
  `coach/lib/setup.ts`). Programme (PER-112) and resources (PER-122) have no
  live handler and no web editor; a section answering 422
  `section_unavailable` is hidden at run time. Moving to another section,
  Back, Skip and Next save (PUT with `expectedRevision`); Cancel drops the
  current section's draft. A repeating check-in's day/time/due/reminders are
  saved as the per-client `override`; "How often" comes from the send rule
  and is read-only here.
- **Coach declaration**: asked before the first personal invite (GET status,
  then a dialog; a 403 `declaration_required` also opens it). The canvas has
  no declaration copy, so Brad asked for researched standard wording:
  `coach/lib/declaration.ts` (DRAFT, version `2026-11-v1`, SHA-256 of the text
  sent as `statementTextHash`). Changing the text needs the version bumped
  here and in `COACH_DECLARATION_VERSION`.
- **C3.9 settings** (Brad's choice): the six backend feature keys (Meal plans
  + Food logging shown as one "Nutrition" row; Training plan, Workout logging
  and AI summary rows hidden, no key), plus "Tracked for {name}": Training
  with a sessions-per-week stepper (1–14, starts at 3) and Calories. Alerts
  as three exclusive switches. End coaching = `DELETE
  /trainers/me/clients/:clientId`. The board's "{name} shares with you" and
  "Coaching" details are hidden: no coach-side API for them.
- **States**: offline (C9c banner "Offline · showing X as of HH:MM", edits
  and online-only actions disabled; queries use `networkMode: "always"` so a
  page opened offline says so instead of loading for ever), 409
  `revision_conflict` on profile, set-up and settings (server copy replaces
  ours, "Updated on another device"), expired code ("Code expired" pill,
  Resend). Resend only issues a new code (the backend sends nothing), so it
  opens the invite step to share it.
- **Copy**: the canvas uses she/her for Lena; the web never knows pronouns,
  so copy uses the first name or they/their.
- **New dependency**: `qrcode` (+ `@types/qrcode`), web only, for the invite
  QR (encodes the same `persistencemobile://accept-invite?code=` link as the
  iPhone sheet). `bun.lock` re-hoisted some vitest coverage entries (same
  versions).
- **Tests**: `src/coach/__tests__/` (118): pure libs, auth/API client, and
  every container through a fake API (`CoachApiContext`): save-on-move,
  Cancel, 409 on each write, section_unavailable, offline per screen,
  expired code, declaration gate, copy-from, preview, end coaching. After
  the review: 151 tests in `src/coach`.
- **Not verified**: no staging run, no real Supabase sign-in, nothing against
  the live API (fake API + Playwright render with mocked routes only).
- **Inspector Brad on #549: thirteen sweeps, every lead confirmed and fixed
  with a test that fails on the previous commit; case closed on `222ffc7`.**
  - Auth: a failed refresh (network, 5xx, 429, timeout) keeps the session;
    only a rejected refresh token signs out (`refreshSession` → ok /
    rejected / unavailable, 10 s timeout). A 401 tries the stored token, then
    one shared refresh, then retries; a 401 on a just-issued token is a
    retryable 503 `auth_unavailable`, not a sign-out. Refreshes are shared
    per refresh token in the tab and never write back after Sign out.
    `endSession()` + `onSignedOut` send the layout to sign-in. Sign out uses
    `/logout?scope=local` (global also signed the coach out of the phone).
  - `/coach` is mounted outside the marketing tree in `App.tsx` (no pixel,
    Tradedoubler, page view or cookie banner while the callback URL holds
    tokens).
  - Revisions: Who, set-up drafts and notes keep the baseline they started
    from (no silent overwrite after a focus refetch); a 409 caused by an
    unrelated change resends once when what the coach edited is unchanged
    (also C3.9 settings), never into a profile the client has accepted, and
    the cache keeps the 409's newer copy. Other drafts follow the coach's own
    saves and copy-from. Leaving set-up any way saves (the title link via
    `go()`, anything else in the background on unmount); screens remount per
    profile id (`PerProfile`).
  - The invite step only auto-issues after a successful fresh read (a code
    issued on another device is never voided).
  - Not changed (outside the ticket, flagged to Brad): `admin/adminAuth.ts`
    Sign out also uses GoTrue's default global scope.

### 2026-11-23 — BE-C2: coach events, Today, notifications, quiet hours and the 15-minute scheduler ([PER-117](https://linear.app/evans-software-solutions/issue/PER-117); branch `bradleysimmsevans/per-117-be-c2-backend-coach-events-today`)

PR #548 (open, no auto-merge). Linear "Backend design C", D2 (scheduler) and
D4; covers PER-93 (coach notification settings). Backend only; no app UI or native change. Ships in the
next store release, reviewed on staging.

- **Migration** `20261123120117_coach_events_notifications.sql` (+ rollback):
  `coach_events` (unique `(trainer_id, dedupe_key)`; `kind` validated in code;
  `push_state` none/pending/held/sent/skipped; `updated_at` for `?since=`),
  `coach_notification_settings` (trainer PK, `channels` jsonb, quiet hours,
  revision), `coach_scheduler_runs` (claims, PK `(job, run_key)`),
  `notification_type` += `coach_event`, `form_request`, `form_reminder`.
  RLS on, no policies. **No existing table or column changes.** ⚠ Migrate
  before deploy: accept, form responses and finished workouts now write
  `coach_events` (the session hook swallows errors; accept and form submit
  would 500 without the table).
- **Events** (`coaching/events/`): `recordCoachEvent` decides the push at
  write time: client muted → `skipped`; `everything` → push every kind;
  else the coach's channel or the default (`workout_completed` defaults to
  in-app only, the rest push); quiet hours (coach's `profiles.timezone`,
  wraps midnight) → `held`. `deliverCoachEvents` claims `pending → sent`
  before pushing. Coach pushes are `coach_event` rows in the coach's own inbox
  with deep link `persistencemobile://clients` (1.2.0 routes it).
- **Writers, one call each in existing paths:** `PATCH /sessions/:id` →
  completed and `POST /sessions/record` (not replays/cancelled) call
  `safeRecordWorkoutCompleted` after commit: one `workout_completed` per active
  coach (rating 1–5, difficulty 1–10, note), plus `record_hit` when the
  session's sets hold current PRs; skipped for workouts before that coach's
  `activated_at`. `submitResponse` → `form_completed` / `check_in_completed`
  (weekly/daily), pushed after commit. `acceptPersonalCode` →
  `client_accepted` with **no push** (the accept handler already pushes
  "Client accepted"); `trainersRespondToRequestHandler` → `client_accepted`
  (pushed by the next tick). Scheduler: `form_missed`, `invite_expired`
  (personal code past `expires_at`, profile still invited),
  `programme_ending` (assignment `end_date` within 7 days, assigned by an
  active coach; dateless programmes never raise it), `training_behind`
  (`computeAdherence`, full 7-day window only, at most once per client per 7
  days). No response shape changed.
- **Scheduler** `coachSchedulerCron` (`infra/api.ts`, `rate(15 minutes)`,
  300 s timeout, error + heartbeat alarms in `infra/monitoring.ts`) →
  `coaching/scheduler/coachScheduler.ts`. Each job claims `(job, slot)`
  (daily jobs: UTC date, from 08:00 UTC) and stamps `finished_at` when done;
  a failed job gives its claim back and the cron throws so the alarm fires;
  an unfinished claim older than 10 min (a run killed at the Lambda timeout)
  is taken over. Every job pages through all its rows (keyset), so nothing
  past a page is skipped; sizes in `scheduler/jobs/pageSizes.ts`. Jobs (`scheduler/jobs/index.ts`):
  `form_periods` (weekly/daily in the athlete's zone, first tick at or after
  the time, within 6 h, never before the client's `activated_at` or the rule's
  `created_at`; a new period marks the previous pending one missed),
  `missed_forms`, `form_pushes` (announce each new request once — any trigger,
  so on_join/once/on_end forms get a push too, up to 15 min late — and
  reminders via `reminders_sent`, one push per tick, none while the rule or
  client is paused), `invite_expiry`, `programme_ending` (daily),
  `training_behind` (daily), `coach_pushes` (pending sweep after 1 min; quiet
  release, one push per client, "Sam: 3 updates"). Bounded (500–2000 rows per
  job). **PER-120 / PER-123 register a job by adding it to that array.**
- **Generators:** `insertRequests`, `liveVersions`, `scheduleTargets` in
  `forms/generators.ts` are now exported; the trigger type gained
  weekly/daily. Nothing else in BE-C1 changed.
- **Routes** (`coaching/events/coachNotificationsHandlers.ts`, mounted in
  `coachingRoutes`, trainer role): `GET /trainers/me/notifications`
  (`kind`, `clientId` via `resolveCoachScope`, `since` → changes +
  `deletedIds`, keyset `cursor`, `limit` ≤ 200, `unreadCount`, `asOf`),
  `POST …/notifications/read` (`{ids}` | `{all}`), `GET /trainers/me/today`
  (`queue` of actionable unactioned kinds with `action`, `counts`,
  `schedule: []` for design I, `strip` = practice `adherenceByArea`),
  `POST /trainers/me/today/:eventId/actioned` (also marks read; idempotent),
  `GET/PUT /trainers/me/notification-settings` (`emailAvailable: false`,
  channels merge, `expectedRevision` → 409 `revision_conflict`). Events for a
  relationship that is no longer active are hidden (exit-form responses
  stay). `/notifications/preferences` unchanged.
- **1.2.0 (D5) checked, no fallback needed:** the 1.2.0 bundle (3bad31e) has
  the same `mapApiNotification`, `NotificationRow`, model and deep-link
  resolver as main: unknown types parse, render with the generic bell row,
  and tap to Home (athlete rows carry no deep link) or Clients (coach rows).
  Proven by `packages/mobile/src/adapters/api/__tests__/coachNotificationTypes.test.tsx`.
  The new types are NOT in `NOTIFICATION_TYPES` (the preferences list).
- **Tests:** `coaching/events/__tests__/coachEvents.integration.test.ts`
  (PGlite, real migrations and handlers): D7.2 (weekly Sunday 18:00 London/NY
  over both clock changes; daily 00:30 on each clock-change night; per-client
  time/weekday), D7.3 (announce once, reminders at most N, burst → one,
  paused client/rule, stop, completed, missed once, overlapping runs), D7.7
  (one event per coach with rating/note, records, replay dedupe, mute,
  everything, quiet hold/release in London and NY, pending sweep, form
  events, accept), D7.9 (preferences keys = 1.2.0 fixture; `GET /notifications`
  rows), two-coach isolation, feed/Today/settings, scheduler claims, migration
  forward twice / down / up. `scheduler/__tests__/zonedTime.test.ts` (gap and
  repeated hours, ISO weeks). PER-108/PER-116 suites now apply this migration;
  session and respond handler unit tests mock the new writers.
- **Inspector Brad on #548: five sweeps, 13 leads, all confirmed and fixed
  with a test that failed on the previous commit; case closed on `701b31e`:**
  - Training behind judged a barely-started "today" → judged on the 7
    complete days ending yesterday in the client's zone.
  - Reminder page filled by rows not yet due → due-count filter in SQL.
  - Missed-marking skipped after a failed run / committed without its event →
    runs every tick for the latest period, in one transaction with its events.
  - Missed exit form pushed but hidden → visible in the feed; Today keeps
    answered exit forms (review) and leaves out missed ones (no nudge).
  - Pending sweep ignored quiet hours begun since the write → held.
  - Fixed caps skipped rows past them (rules, behind coaches, held release,
    invite expiry, programmes ending) → every job pages through all rows.
  - A run killed at the Lambda timeout kept its claim → `finished_at` and
    claim takeover after 10 min.
- **Not verified:** nothing applied to staging; no deploy; no device run;
  real Postgres concurrency (PGlite is one connection).

### 2026-11-21 — BE-H1: You page and coach training reads, `packages/training-metrics` ([PER-113](https://linear.app/evans-software-solutions/issue/PER-113); branch `bradleysimmsevans/per-113-be-h1-backend-you-page-and-coach`)

PR #545 (open, no auto-merge). Backend design H. Read-only, additive: four new paths, no migration, no
`schema.ts` change, no native change. 1.2.0 phones are untouched (they never
call the new paths).
Ships in the **next store release**, reviewed on staging first (Brad,
21 Nov: this release is no longer over the air). The You page changes from
PER-141 and this ticket reach phones with that build, not an OTA update.

- **`packages/training-metrics`** (new, pure TS, no runtime deps): the
  muscle-credit function moved out of `packages/mobile`
  (`domain/services/trainingMetrics/` deleted; mobile imports
  `@persistence/training-metrics`), plus Epley 1RM, catalogue-name → app
  muscle key, window maths over a `TrainingSession` shape the server reads,
  and the shared phone/server fixture (`./fixtures`: one seeded week +
  `SEEDED_WEEK_EXPECTED`). Mobile Jest needed one mapper
  (`^@babel/runtime/(.*)$` → mobile's copy) because Babel injects runtime
  helpers into the package's source; Metro already resolves them through
  `nodeModulesPaths`.
- **Hard sets (Brad, 21 Nov):** PER-141 counted a secondary muscle as half a
  hard set; canvas `n3b_shade` point 2 says sets are "completed sets where it
  was primary". Brad chose the split: **credit** stays primary 1.0 /
  secondary 0.5 and drives the shade (credit ÷ weekly guide, so the You page
  looks the same); **hardSets** = whole completed sets where the group was
  primary (the coach's "Quads · 14 sets"). Grouping stays once per group per
  set (a press listing biceps + triceps gives Arms 1.0 per set).
- **Routes** (`core/src/application/training/`, mounted via
  `trainingRoutes` inside `trainersOnBehalfRoutes`):
  - `GET /users/me/muscle-volume?days=1..92` (default 7): rows, Train next /
    Rest, `bodyType` (profiles.gender, male default), totals, top lifts.
  - `GET /users/me/history?month=YYYY-MM` (logged days with workout / food /
    steps / weight / habits flags) and `?date=YYYY-MM-DD` (workouts with
    their exercises and sets, muscles, totals, calories, steps, weight,
    water, sleep, habits). Exactly one of the two, else 400.
  - `GET /users/me/recap?period=week|month|3months`: the phone's
    `RecapModel` plus the period before.
  - `GET /trainers/me/clients/:clientId/training-review?window=7d|28d`:
    `worked` (hard sets, weight lifted in them, `pr`), `strength` (4 weeks,
    main lift per group, first → latest best e1RM %), `prsHit`.
    `resolveCoachScope` first; read audited as `training_review`.
  - Every bad window is 400 `invalid_window`. Local days use
    `profiles.timezone`; a workout belongs to the day it STARTED (matches
    the phone's log).
- **History calories:** judged against the **current** target and marked
  `calories.targetSource: "current"`. `TrainingReadRepository.targetForDay`
  is the one place to switch to `nutrition_target_history` once PER-114
  merges (latest row with `effective_at` ≤ the day's end, then answer
  `"history"`).
- **Records** come from `personal_records`, which keeps only each lift's
  current best, so a record later beaten doesn't show for an older period
  (the phone's per-workout records cover the days it holds).
- **Mobile seam wired** (`application/queries/youRemote.ts`,
  `ui/hooks/useYouRemote.ts`): containers default to the live source.
  Server answers are cached per period in a new SQLite table
  `cached_you_remote (user_id, key)` (cleared on sign-out), so a fetched
  range shows offline; keys carry the dates they cover
  (`recap:<period>:<start>`, `week:<start>`, `month:…`, `day:…`). Y1 /
  Recap / a History day use the server's answer only when their range
  starts before the log AND the answer's `sessionIds` include every workout
  the phone holds for that window (so an unsynced `local-…` workout never
  vanishes); they ask again when those ids change (a sync rename). Y1's
  server week is stamped with the day it was asked for.
  History gained `historyDay` for days before the log; the phone's own
  cached Fuel day wins over the server's for that day. Y2b opens a
  server-only workout from the day response (no blank modal). No UI change.
- **Tests:** package 54 (credit table incl. the new hard-sets rule, shared
  week); core `training/__tests__` 53 on PGlite through the real handlers
  (shared week = fixture, window limits, two-user isolation, two coaches →
  each 403 on the other's client, two coaches of one athlete see the same
  data, ended relationship / non-coach 403, History day judged against the
  target); mobile `ui/hooks/__tests__/sharedTrainingFixtures.test.ts` holds
  the phone pipeline to the same fixture, plus seam / container tests.
- **Inspector Brad on #545: six sweeps, seven leads, all confirmed and
  fixed with a test that fails on the previous commit; case closed on
  `b53dce9`:**
  - Kept recap/week answers were keyed by period only, so offline a past
    period showed as the current one. Keys now carry the start date.
  - `?window=toString` passed the `in` check and returned 500 →
    `Object.hasOwn`.
  - Y1 kept yesterday's server week after midnight → the answer is stamped
    with the day it was asked for.
  - The workout-count check could hide an unsynced workout → `sessionIds`
    on week/recap plus `serverHolds`; ask again when the ids change.
  - Recap's coverage note and comparison followed "an answer arrived", not
    "the answer was used" → `usedRecap`.
  - The server recap's together names included last period's partners →
    current-period ids only.
  - A server-only workout opened in Y2b lost its records → the day sends
    each workout's `personalRecords` (no "was" value on the server).
- **Not verified:** no device run, no staging deploy (nothing to migrate).
### 2026-11-21 — List meal plans, coach plans with live edits, duplicate, recipe share, shopping list ([PER-118](https://linear.app/evans-software-solutions/issue/PER-118), BE-D2; branch `bradleysimmsevans/per-118-be-d2-backend-list-meal-plans`)

Design D (Linear doc on PER-66), plans part of migration 6. Mealprint swaps and
"save a day as a plan" (`fromMealprintPlanId`) are BE-D3 (PER-119), not here.
- **Migration** `20261121000118_meal_plans_coach_assignments.sql` (+ rollback):
  `nutrition_plans` (revision, `client_request_id`, source CHECK),
  `nutrition_plan_meals`, `nutrition_plan_items` (exactly-one-source CHECK;
  server-computed macros), `nutrition_plan_assignments` (partial unique
  `(plan_id, relationship_id) WHERE status <> 'removed'`), `shopping_list_plans`,
  `recipes.source_recipe_id` / `shared_by_user_id` (FULL unique
  `(user_id, source_recipe_id)`), enum values `notification_type`
  'meal_plan_assigned' and `action_type_enum` 'meal_plan_assigned' /
  'recipe_shared'. RLS on, no policies. ⚠ Migrate before deploy: the recipe
  columns are in the Drizzle mirror, so every recipe read 42703s without them.
  - Beyond the design's column lists: item `food_id`/`recipe_id`/`meal_id`
    have **no FK** (deleting a recipe a plan lists must not fail) plus a
    `display_name` snapshot; assignments have `updated_at` (so `?since=` can
    report a removal); `shopping_list_plans` has an `id`.
- **Access rule** lives only in `repositories/nutritionPlanRepository.ts`
  `getReadable`: owner, or a client with a `sent`/`added` assignment on an
  ACTIVE relationship whose coach isn't deleted. Archived plans: nobody. Reads
  embed food/recipe (with ingredients)/saved-meal summaries and a per-item
  `logEntry` hint: the owner logs by reference; a client logs coach rows as a
  one-off with the item's macros (the entry routes are owner-scoped), and
  shared-catalogue foods by id.
- **Routes** (`nutrition/mealPlans/`, grouped in `mealPlanRoutes`, mounted once
  in `nutritionRoutes` so `coachingRoutes` is untouched):
  `/nutrition/meal-plans` GET `?since=` (`{mine, fromCoaches, deletedIds, asOf}`,
  `asOf` 2 min behind like PER-108) / POST (`Idempotency-Key`) / GET/PUT
  (`expectedRevision` → 409 `revision_conflict` + `current`) / DELETE (archive,
  idempotent 204, assignments → removed); `/:id/duplicate`; `/:id/assignment`
  (`added`/`dismissed`, `seenRevision` only moves forward, capped at the
  revision). Coach: `/trainers/me/meal-plans*` (trainer role, own plans only),
  `/trainers/me/clients/:clientId/meal-plans` GET (usage: `usedDays` = distinct
  UTC days, `loggedThisWeek` = rolling 7 days; client target) / POST (replay →
  200 same row; a `dismissed` one is re-sent) / PATCH / DELETE, and
  `/trainers/me/clients/:clientId/recipes/:recipeId/share`. Shopping:
  `GET /nutrition/shopping-list`, `POST /nutrition/shopping-list/plans`,
  `DELETE /nutrition/shopping-list/plans/:planId`.
- **Writes by a client** on a coach plan → 403 `read_only`; anyone else 404.
- **Capability `manual_meal_plans`** (`manualMealPlans.ts`): trainer roles, or
  a live paid tier via `evaluateTogetherEligibility` (same "who is paying"
  rule). Gates create only; 403 `{error: "manual_meal_plans"}` (not the 402
  entitlement shape, per the design). Duplicate, edit, archive, logging and
  the shopping list are open to the owner/reader.
- **Copies** (`copyGraph.ts`): Duplicate of a coach plan copies coach recipes
  with attribution (once per source per account), copies the coach's private
  foods (never dropped), flattens saved meals and deleted sources to one-offs
  with the same macros. Recipe share checks ownership BEFORE the idempotent
  existing-copy lookup (found by the tests: coach B could otherwise "share"
  A's recipe once a copy existed). `RecipeDTO` gains `sourceRecipeId` /
  `sharedByUserId` (additive).
- **Push:** assignment writes a `meal_plan_assigned` notification + audit row in
  the transaction, `dispatchExisting` after commit; deep link `/nutrition`
  (1.2.0 maps it to the Fuel tab). Not on the preferences list (same ordering
  trap as `subscription_transferred`).
- **Set-up:** `meal_plan` handler in `coaching/setupSections.ts` `HANDLERS`
  (one import + one line); validate/materialise/preview/copy-from in
  `mealPlanSetupHandler.ts`. **Offboarding:** `endCoachClientRelationship`
  step 3c calls `removePlanAssignmentsForRelationship`.
- **Shopping list** reuses `deriveShoppingList` unchanged: food item → a meal
  of one `{foodId, servings}`; recipe/meal item → its kcal, so the existing
  kcal ratio gives `servings / recipe.servings`. One-offs add nothing.
  Mealprint plans count only while `meal_ai` is allowed.
- **Tests:** `nutrition/mealPlans/__tests__/mealPlans.integration.test.ts`
  (PGlite, real migrations and handlers; JWT and push stubbed): Design D
  tests 1, 2, 6 and 7, shopping list, set-up hook, migration forward twice /
  down / up. Shared fixtures updated: `nutritionTestDb.ts` now applies this
  migration, the PER-108 coaching suite creates the two plan tables and uses
  `resource` as its "no handler" section, and the offboarding unit test
  expects the extra update.
- **Not verified:** nothing deployed or run against staging/prod Postgres;
  PGlite only. Concurrent-race fallbacks (two simultaneous sends/copies) are
  unexercised (single-connection PGlite).
- **Inspector Brad on PR #546, two leads, both reproduced and fixed with tests,
  then case closed on 3408a08:**
  - 🟠 The shopping list repeated a recipe's ingredient rows (and a saved
    meal's items) for every added plan that used it, so every use counted N×
    (one recipe in three plans asked for 1350 g, not 450 g). Each recipe's and
    saved meal's rows are now merged once (74a289f).
  - 🟡 `?since=` never reported a coach plan that became unreadable (or
    readable again) when the coach's account was soft-deleted or restored:
    those only touch `profiles`. The since query now also matches the coach's
    `profiles.updated_at` (3408a08).
### 2026-11-21 — BE-B1: adherence over a rolling 7 days, target history, one shared calculation ([PER-114](https://linear.app/evans-software-solutions/issue/PER-114); branch `bradleysimmsevans/per-114-be-b1-backend-adherence-over-a`)

Linear "Backend design B — Adherence and the AI weekly summary", D1–D3 only
(the AI summary changes, migration 3 and the first-week rule are PER-115).
Backend only; no app or native change.

- **Migration** `20261121000100_nutrition_target_history.sql` (+ rollback):
  `nutrition_target_history` (index `(user_id, effective_at DESC)`, RLS on, no
  policies; `user_id` CASCADE, `set_by_user_id` SET NULL). Trigger
  `nutrition_targets_record_history` (AFTER INSERT OR UPDATE OF the four macro
  columns, SECURITY DEFINER) copies the row with `effective_at = now()`, so
  1.2.0 writes record history with no route change. An UPDATE that leaves all
  four values as they were writes nothing (both upserts always SET all four).
  Backfill: one `epoch` row per existing target, skipped for any user who
  already has history, so a re-run is a no-op.
  - ⚠ `set_by_user_id` is copied from `nutrition_targets.set_by_user_id`. The
    self `PUT /nutrition/targets` never clears it (existing behaviour, left
    unchanged), so an athlete editing a coach-set target is recorded under the
    coach, same as the current row's "Set by" today. Flagged for Brad.
- **The one calculation**: `application/adherence/computeAdherence.ts` (pure,
  table-tested). Training = completed sessions today + previous 6 days (27 for
  28d) by `completed_at` in `profiles.timezone`, vs `sessions_per_week` (×4 for
  28d). Calories = last 7/28 completed days, never today; each day judged on
  the target in force (latest history row whose local day ≤ that day); ±10%
  inclusive; unlogged = `notLogged` (a miss, counted); no target or target ≤ 0
  = `noTarget` (excluded); before `activated_at` = `beforeCoaching`
  (excluded). Area keys only when tracked. Unknown zone → Europe/London.
  `practiceAdherence` sums per area (training clients without a target add to
  neither sum). `targetResolver` is exported for other day-by-day readers.
- **`AdherenceRepository`** (`adherence/adherenceRepository.ts`):
  `load(clientId, relationshipId, window)` as named in the design,
  `loadForScope(scope, …)`, `loadMany(subjects, …)` (one query per area over
  all clients, bounded to the window + 2 days), and
  **`targetsInForceSince(userIds, since)`**: history rows from `since` plus the
  row in force at `since`, with all four macros and `setByUserId`. PER-113
  (History day's calories) should read this with the signed-in user's id.
- **Scoping**: the new route and client detail call `resolveCoachScope`
  (unchanged). The roster and overview read every client at once, so they use
  `AdherenceRepository.subjectsForTrainer(trainerId)`: one query applying the
  same rule (caller's active non-AI relationships, client not deleted, settings
  filtered by the caller's `trainer_id`). Calling `resolveCoachScope` per
  client would be ~4 queries × N clients per roster load.
- **Routes** (all additive): new `GET /trainers/me/clients/:clientId/adherence
  ?window=7d|28d` → `{data: AdherenceReport}` (read-audited as
  `client_adherence`; mounted in `trainersOnBehalfRoutes`). Roster items gain
  `adherenceByArea` (`null` for pending, `{}` when nothing is tracked). Detail
  gains `adherenceByArea` and `last7Days {training, calories, checkIn: null,
  forms: null, expected: []}` (design C fills the last three). Overview `data`
  gains `adherenceByArea` (practice level). Legacy `adherence`, `band`,
  `adherenceDelta`, `avgAdherence`, `calorieHit` and the roster sort are
  untouched (the repositories weren't edited). Detail now gates through
  `resolveCoachScope`, which runs the same `assertTrainerCanActForClient`
  verdict first, so every 403 body is unchanged.
- **Tests**: `adherence/__tests__/computeAdherence.test.ts` (D6 test 1, incl.
  the Oct clock change and Los Angeles) and
  `adherence/__tests__/adherence.integration.test.ts` (PGlite, real PER-108 +
  this migration, real handlers): D6 test 2 (self and coach PUTs write
  history, other columns/re-saves don't, backfill re-run no-op, forward twice /
  down / up), 3 (route, roster, detail, overview agree), 4 (new fixture
  `fixtures/contract-1.2.0-adherence.json` from the 1.2.0 models: every legacy
  roster/overview/detail field unchanged), 5 (two coaches: own training target,
  same calories; coach D, a plain user and the wrong coach get 403; two-athlete
  isolation in the batched read). Summary evidence agreement is PER-115's.
  Existing handler/route-ordering/PER-108 tests got mocks for the new module;
  the PER-108 roster contract now expects `adherenceByArea: null` added.
### 2026-11-21 — BE-C1: coach forms, send rules, requests, responses and review ([PER-116](https://linear.app/evans-software-solutions/issue/PER-116); branch `bradleysimmsevans/per-116-be-c1-backend-coach-forms-send`)

Linear "Backend design C", D1–D3 (approved 20 Nov). Backend only; no app or
native change. Weekly/daily periods, reminders, missed-marking and
notifications are BE-C2 (PER-117).

- **Migration** `20261120235941_coach_forms.sql` (rollback in
  `supabase/rollbacks/`): `coach_forms` (template = `trainer_id NULL` +
  `template_key`, CHECK one or the other), `coach_form_versions` (a trigger
  refuses UPDATE), `coach_form_schedules`, `coach_form_schedule_clients`,
  `coach_form_requests` (unique `(relationship_id, form_id, trigger,
  period_key)`), `coach_form_responses`. RLS on, no policies. **No templates
  seeded**; a later data migration uses `ON CONFLICT (template_key)`.
  Additions beyond D1: `coach_form_requests.updated_at` (athlete `?since=`)
  and `created_at DEFAULT clock_timestamp()` (keeps set-up order inside one
  accept transaction).
- **Period keys carry the coaching cycle** (`activated_at`): `join:c<ms>`,
  `end:c<ms>`, `once:<scheduleId>:c<ms>`. A revived relationship is the same
  row, so plain `join` would collide and never send again. Coach reads show
  the current cycle (`sent_at >= activated_at`) plus every exit form;
  generators never stamp `sent_at` before `activated_at`. BE-C2's weekly/daily
  keys stay ISO week / local date as designed.
- **Code** in `microservices/core/src/application/coaching/forms/`, mounted
  through `coachingRoutes` (one `.use(coachFormsRoutes)`). Routes as in D3:
  `/trainers/me/forms` (+ `?include=templates&since=`, `fromTemplateKey`,
  `?version=`), `/trainers/me/form-schedules`,
  `/trainers/me/clients/:clientId/forms` (Check-ins tab) and
  `…/forms/:formId/setup`, `…/form-responses` (+ cursor) and `…/:id/review`,
  `GET /users/me/form-requests`, `POST /users/me/form-requests/:id/response`.
- **Offline contract:** creates take `Idempotency-Key`; a response replay
  returns the stored response (checked first, so it works after closing).
  Closed requests answer 409 `request_closed` with `reason`
  (`completed`/`cancelled`/`expired`). Form and rule edits take
  `expectedRevision` → 409 `revision_conflict` with `current`. Lists return
  `asOf` (2 min behind, like PER-108) and `deletedIds` with `since`.
- **Status without the scheduler:** a pending request past `due_at` reads as
  `missed` and can be answered late for 7 days (`late = true`). BE-C2 will
  store `missed`; reads already treat both the same.
- **Generators:** `on_join` wherever a relationship becomes active (Brad,
  21 Nov): `acceptPersonalCode` (set-up starter forms via the `starter_form`
  handler, then every active all-clients on_join rule; de-duplicated by the
  key), and the two request accepts, `trainersRespondToRequestHandler` (athlete
  accepts a coach) and `trainersRespondToClientRequestHandler` (coach accepts an
  athlete, the end of a general-code join). `once` on schedule create/resume/target add and
  per-client `active`, `on_end` in `endCoachClientRelationship` (exit forms,
  then cancel this coach's other pending requests and mark targets
  `excluded`).
- **Brad's calls (21 Nov), on recommendation:** keep the cycle in period keys
  (rejoiners get starter forms again; coaches see the current cycle plus exit
  forms); on_join on every activation path (above); a pending request past
  its due date counts as missed until BE-C2 stores it.
- **Set-up sections live:** `starter_form` (refId = form) and
  `repeating_form` (refId = once/weekly/daily rule, optional override), with
  preview and copy-from. Added at the top of `HANDLERS` as a self-contained
  block, so PER-118's `meal_plan` merges cleanly.
- **Answers:** strict question schema (≤ 40, 8 types). Photo questions can be
  created; answering one (or a form with a required photo) is 422
  `photo_unavailable` until BE-F1 (PER-121).
- **Tests:** `coaching/forms/__tests__/forms.integration.test.ts` runs both
  migrations on PGlite through the real handlers, accept and offboarding:
  D7 tests 1, 4, 5, 6, 8, 10 plus the library, rules, per-client setup,
  Check-ins tab, history paging and set-up sections. `questions.test.ts`
  covers the validators. PER-108's suite now applies this migration too, and
  its offboarding unit test mocks `closeFormsOnEnd`.
- **Not verified:** no migration applied to staging/prod; no deploy; no device
  test.
- **Inspector Brad sweep 1 (59951d8), six leads, all confirmed and fixed**
  (each with a test that failed first):
  - Re-activating an excluded client on a `once` rule (or re-adding them to
    `selected`) hit the cancelled row's key and sent nothing. `generateOnce`
    now revives that cancelled row as a fresh send (new `sent_at`/`due_at`,
    current version). A completed request is never re-sent.
  - Offboarding marked targets `excluded`, which carried into the next cycle
    after a rejoin (the relationship row is revived). It now deletes this
    relationship's targets, so a rejoin starts from the rules as they are.
  - A client joining after an all-clients `once` rule existed never got it.
    `generateOnJoin` now also runs those rules for the new relationship.
  - A same-key retry overlapping the first submit got 409. The replay lookup
    now runs under the request's row lock.
  - A question id like `constructor` read `Object.prototype` as an answer.
    Answers are read with `Object.hasOwn`.
  - Copy-from turned forms sent by all-clients on_join rules into starter
    forms. It now copies only real starter sends from the current cycle.
- **Inspector Brad sweep 2 (ab13f00), two leads, both confirmed and fixed**
  (each with a test that failed first). Sweep 1's six fixes were confirmed.
  - Narrowing a rule from `all_clients` to `selected` left the dropped
    clients' requests open (they had no target rows). The PATCH now cancels
    this rule's open requests for every relationship not in the new list,
    and the narrowing needs `clientIds`.
  - A question id of `__proto__` hit the prototype setter and the answer was
    dropped from the stored response. Answers are now written with
    `Object.defineProperty`.
- **Inspector Brad sweep 3 (7b2d119), one lead, confirmed and fixed:** the
  narrowing cancel (and stopping a rule) also cancelled exit forms already
  sent to clients who had left. `on_end` requests are now never cancelled by
  a rule edit or stop; they belong to ended relationships.

### 2026-11-20 — You page Y1–Y4, offline-first (PER-141 APP-H1; branch `bradleysimmsevans/per-141-app-h1-athlete-you-page-y1y4`)

[PER-141](https://linear.app/evans-software-solutions/issue/PER-141), PR #541 (merged 20 Nov 2026, squash `dbe1078`). Athlete
You page rebuilt to the signed-off canvas boards Y1–Y4 (18 Nov). OTA on 1.2.0:
no native packages, permissions, config plugins or version bump.
`react-native-body-highlighter@3.2.0` is pure JS (`dist/` only; its one dependency is
`react-native-svg`, already native in the app) and shipped in 1.2.0 via #513.

- **Muscle credit:** `src/domain/services/trainingMetrics/muscleCredit.ts`,
  dependency-free so it moves verbatim into `packages/training-metrics` with
  BE-H1 (PER-113). Primary 1.0 / secondary 0.5 per completed set, summed into
  the ten Recap groups (per exercise a group gets the larger credit, not
  both). Hard sets = that credit; shade = hard sets ÷ weekly guide (10, or 6
  for calves/core/forearms), capped at 1. Assumption for PER-113 to confirm:
  `hardSets` equals the fractional credit (design H lists both fields).
- **Gap found in design H:** the phone had NO local history of finished
  workouts. `active_sessions` holds one row and Continue deletes it. Added a
  `training_log` SQLite table plus `training_log_since` (StoragePort
  `saveTrainingLogEntry` / `getTrainingLog` / `getTrainingLogEntry` /
  `getTrainingLogSince` / `markTrainingLogSince`). `SessionSummaryContainer`
  writes each finished workout (solo and Together) as the summary opens.
  `swapLocalSessionId` renames the row; sign-out (`clearAll`) wipes it like
  `personal_records`. Brad chose (20 Nov): **start empty, no backfill**. The
  page fills from workouts finished after the update.
- **BE-H1 seam:** `src/application/queries/youRemote.ts` (`YouRemoteSource`,
  `needsRemote`). History months and Recap periods that start before
  `training_log_since` ask it. It answers `unavailable` until PER-113, and
  the screens then say what the phone covers.
- **Screens:** Y1 `YouPresenter`/`YouContainer` (one scroll). Y2
  `/(app)/history`. Y2b `/(app)/history-workout?id=` reuses
  `SessionSummaryPresenter` with a new `title` prop and an optional
  `onContinue` (× only). Y4 `/(app)/recap`. Shared primitives are in
  `presenters/you/youKit.tsx`, wording in `presenters/you/youFormat.ts`.
  `MuscleMap` gained `gender` (male default) and `gap`.
- **Brad's calls (20 Nov):** gallery row hidden (`gallery={null}` seam for
  APP-F1, PER-137). Coach request lines kept under the coaches list until
  APP-A3 (PER-126) gives them a home. Coaches list = active relationships
  (seam for APP-A3's `/users/me/coaching`).
- **Dropped per canvas `yn1` DROPPED list:** streak hero (with the freeze
  token button; PER-102 reworks it), volume stats card. `StreakHeroPresenter`,
  `VolumeStatsPresenter` and `TrainerProgressPresenter` are now unused (left
  in place).
- **Copy not on the canvas (flagged in the PR for Brad):** Train next hint
  "an upper day sorts it"; "No lifts in the last 7 days."; the History and
  Recap coverage lines. History's Y2b has no effort chip, because the rating
  isn't stored with the workout.
- **Inspector Brad on #541, eight sweeps, 14 leads, all confirmed and fixed:**
  - Date-only body-trend days were parsed as UTC midnight, so west of UTC
    they landed on the wrong day. `toLocalDate` and `dayKey` now treat
    `YYYY-MM-DD` as a local day.
  - The Y2b modal went blank when the workout's id was renamed. It now
    follows the rename by start time and keeps what it has shown.
  - The training log was parsed in full on every focus. Reads are now
    bounded in SQL, and each screen asks only for its window.
  - **Nothing in production called `swapLocalSessionId`**, so logged
    workouts kept `local-…` ids and never matched server personal records
    (History's ★ and the Y2b records page stayed empty). The
    `/sessions/record` reply now calls `linkTrainingLogSessionId`, which
    touches only the training log. It renames the row and remembers the
    pair in `training_log_ids`, so the summary's later save lands under
    the server id. `active_sessions` is deliberately left on the local id:
    the summary and the Together hydrate compare against it.
  - Recap's records trio now uses `recordValue` (time and distance PRs
    were being run through the weight conversion).
  - Together finishes never hit `/sessions/record`, so saving now prefers
    the confirmed `together.historyId` as the row id.
  - `since` was stamped on the first screen read only; every save now pulls
    it back to the earliest live start. A back-dated (retrospective)
    workout counts from when it was logged, never its own date, so it
    can't claim months the phone didn't keep.
  - Recap's "N more than last week/month" is left out unless the period
    before is fully on the phone (or BE-H1 answers for it).
  - Y1 now asks the seam (`lastSevenDays`) when its week starts before the
    log, like History and Recap. No coverage note on Y1: the canvas has
    none, and the short first week is the agreed start-empty behaviour.
  - The PR cache (and the server's PR table) keep only each lift's latest
    best, so a lift beaten twice lost its earlier record in Recap and
    History. Each workout's own records are now kept from its record
    response in `training_log_records` (written by `cacheRecordResponse`,
    solo and Together). `useTrainingLog` builds its records from those,
    and the You page no longer reads `useGetPRHistory`.
  - `swapLocalExerciseId` now rewrites `training_log` too, so a workout
    with an offline custom exercise keeps its muscles, gold and single lift
    entry. Y2b keeps each record's "was" value from the workout's response.
- **Tests:** credit table tests, You-page builders, both storage adapters on
  real SQLite (`node:sqlite`), presenters (trained, new user, rest day,
  offline), containers.

### 2026-11-20 — Your meals, food-log idempotency and batch logging ([PER-109](https://linear.app/evans-software-solutions/issue/PER-109), BE-D1; branch `bradleysimmsevans/per-109-be-d1-backend-your-meals-food-log`)

Design D (Linear doc on PER-66), "Your meals" and "Entries" parts only. Meal
plans, coach plans, recipe sharing and the shopping list are PER-118.
- **Migration** `20261120143109_your_meals_entry_idempotency.sql` (+ rollback):
  `user_meals` (name 1–40, `log_slot` CHECK, `default_key`, `archived_at`,
  `client_request_id`; RLS on, no policies), and on `nutrition_entries`:
  `user_meal_id` (→ user_meals, SET NULL), `source_plan_id`,
  `source_plan_meal_id` (no FK), `client_request_id`. Both key indexes are
  FULL unique `(user_id, client_request_id)`, as in 20260727120100 (a partial
  index raises 42P10 under Drizzle's predicate-less ON CONFLICT). The
  `(user_id, default_key)` index is partial; seeding uses a target-less
  `ON CONFLICT DO NOTHING`, which matches partial indexes. ⚠ Migrate before
  deploy: the schema declares the new columns, so every `nutrition_entries`
  read 42703s without them. The staging workflow already runs
  `supabase db push` before `sst deploy`.
- **`POST /nutrition/entries`** stores `Idempotency-Key` as
  `client_request_id`. A replay returns the first row (201, same body), and
  it's checked before macro derivation, so a replay still works after the
  food is deleted. The 1.2.0 sync queue already sends the header, so the
  duplicate food log on retry is fixed for 1.2.0 phones as soon as core
  deploys. Optional `userMealId` must be the caller's (else 400
  `user_meal_not_found`); the server then sets `mealSlot` from the meal's
  `logSlot`. Macro derivation moved to `nutrition/entries/resolveEntryInput.ts`,
  shared with the batch.
- **`POST /nutrition/entries/batch`**: ≤ 50 entries, each the single-create
  body plus a required `clientRequestId` and optional
  `sourcePlanId`/`sourcePlanMealId` (a non-uuid, e.g. `local-…`, is stored as
  null). Each entry is idempotent on its own key in the same column, with no
  batch transaction, so a part-sent batch can be re-sent. It answers 200 with
  per-entry `{clientRequestId, entry}` or `{clientRequestId, error}`, so one
  bad entry doesn't strand the others in the queue.
- **`GET/PUT /nutrition/user-meals`**: GET seeds Breakfast, Lunch, Snack,
  Dinner (the shipped `MEAL_SLOTS` order and labels) once, safe under
  concurrent first reads; `?includeArchived=true` adds removed meals. PUT
  replaces the list in one transaction: an id updates and un-archives, a
  foreign uuid → 400, a non-uuid id counts as none, `clientRequestId`
  upserts (a replayed PUT doesn't duplicate), meals left out are archived and
  their entries keep `user_meal_id`. Last write wins. Responses are
  `{data: {meals, asOf}}`.
- **Entry reads** (`/nutrition/entries`, `/nutrition/today`) return
  `userMealId`: the stored one, or for entries without one the default meal
  for the slot (`nutrition/userMeals/effectiveUserMeal.ts`: the seeded
  default if active and still on that slot, else the first active meal on
  that slot, else null). Reads never seed, so they stay write-free for 1.2.0.
  `entriesBySlot` is unchanged.
- **Old-app slot move:** `PUT /nutrition/entries/:id` with a `mealSlot` keeps
  `user_meal_id` only if that meal maps to the new slot; otherwise it clears
  it, so the entry regroups under the new slot's default.
- **Tests** (PGlite with the real migration files; only auth stubbed):
  `nutrition/__tests__/designD.integration.test.ts` (Design D tests 3 and 4,
  two-user isolation, user-meals PUT), `repositories/__tests__/yourMealsMigration.integration.test.ts`
  (test 8: forward twice, down/up, existing entries untouched, index shapes,
  CHECKs, SET NULL/CASCADE, RLS), and
  `nutrition/entries/__tests__/entriesContract120.integration.test.ts`, the new
  1.2.0 entry contract fixtures (`fixtures/entries120.fixture.ts`, recorded
  from the 1.2.0 app's queue payloads, headers and models), run through the
  production `nutritionRoutes` tree.
- **For APP-D1 (PER-132):** create meals with a `clientRequestId` and drain
  the user-meals PUT before entries that reference them. A `local-…`
  `userMealId` is rejected (400 on POST, a per-entry error in the batch).
- **Not verified:** nothing deployed or run against staging/prod Postgres;
  PGlite only.
- **Inspector Brad on PR #542, one lead, confirmed and fixed:** one malformed
  batch entry threw inside the loop. A `local-…` `foodId`/`recipeId`/`mealId`
  hit the uuid cast (22P02), and a bad `loggedAt` threw `Invalid time value`
  in the insert. Either one 500'd the whole batch, and every re-send failed
  at the same entry, so the entries after it were never logged. Reproduced on
  PGlite, then fixed in `resolveEntryInput`, so the single POST gets it too:
  a non-uuid reference is `*_not_found` with no query, and an unparseable or
  unstorable `loggedAt` (outside the years 1900–9999) is `invalid_logged_at`.
  These are returned errors, not throws. For the single POST, 400 replaces
  the old 500, which is what 1.2.0's drain expects: a 4xx on a payload still
  carrying a `local-…` id is deferred and retried after the id swap. Truly
  unexpected errors (a DB outage) still 500 the batch on purpose. A per-entry
  200 would tell the phone to give up on entries that would succeed on retry,
  and the batch is safe to re-send.
- **Second Inspector Brad sweep, one lead, confirmed and fixed:** only the
  FIRST reference present (food → recipe → meal) was checked, but all three
  ids were stored as sent. So `{foodId, mealId: "local-…"}` or a second,
  unknown uuid failed the insert (22P02 or 23503): a 500 on every re-send.
  `foodId: ""` slipped past the truthy check, and another user's `recipeId`
  beside the caller's own food was stored without an ownership check
  (pre-existing on the single POST). Reproduced on PGlite. Now only the
  reference the macros came from is stored; the others are dropped, and an
  empty string counts as no reference.
- **Third sweep:** both earlier leads were confirmed closed. One low lead,
  confirmed and fixed: a NUL byte in `customName`, or in a your-meals
  `name`, passes `t.String()` but Postgres `text` rejects it (22021), so
  the batch 500'd on every re-send. `shared/stripNul.ts` strips it, keeping
  the log and the rest of the name; a meal name that is only NULs is blank,
  so 400. I checked every other client string in this PR: keys pass a
  regex, ids must be uuids, and `loggedAt` reaches Postgres only as a
  parsed Date.
- **Fourth sweep: case closed** on 44b86d0. Its one aside (pre-existing,
  outside the PR's files): `PUT /nutrition/entries/:id` still wrote
  `customName` unstripped. Reproduced (500) and fixed in
  `NutritionEntryRepository.update`, the point every edit write goes through.

### 2026-11-20 — BE-A1: client profiles, personal invite codes, set-up, several coaches, coach declaration ([PER-108](https://linear.app/evans-software-solutions/issue/PER-108); branch `bradleysimmsevans/per-108-be-a1-backend-client-profiles`)

Foundation backend for Linear "Backend design A — Coaching relationships and
client onboarding" (approved 20 Nov). Backend only; no app or native change.

- **Migration** `20261120120000_coaching_relationships_client_profiles.sql`
  (rollback in `supabase/rollbacks/`). New: `coach_client_profiles` (with a
  `deleted_at` tombstone so `?since=` can return `deletedIds`),
  `coach_client_setup_items` (with `materialised_at`/`materialised_ref_id`
  so accept materialises each item once), `coach_client_settings`,
  `trainer_declarations`. Added: `trainer_invite_codes.client_profile_id` +
  `client_request_id`, `pt_client_relationships.activated_at` +
  `client_profile_id`. RLS on, no policies. Backfills touch active rows only.
  - ⚠ `trainer_invite_codes_trainer_active_uq` (one active code per trainer)
    is recreated under the same name with `AND client_profile_id IS NULL`, so a
    coach can hold a general code plus one personal code per profile. Loosened,
    never tightened. The general-code create handler now filters
    `client_profile_id IS NULL` everywhere so it never returns a personal code.
  - `activated_at` is stamped by a trigger whenever status becomes `active`,
    so every existing accept path sets it without being edited.
- **Code** in `microservices/core/src/application/coaching/` +
  `relationships/resolveCoachScope.ts`, mounted via `coachingRoutes` inside
  `trainersOnBehalfRoutes` (TS2589). Routes: `/trainers/me/client-profiles`
  CRUD, `setup/:section`, `setup/copy-from`, `preview`, `invite` POST/DELETE;
  `/trainers/me/clients/:clientId/settings` GET/PATCH;
  `/trainers/me/declaration` GET/POST; `GET /invites/:code/preview`;
  `GET /users/me/coaching`. `GET /trainers/me/clients` gains a sibling
  `invited`; `data` unchanged.
- **Accept** (`POST /trainers/accept-invite-code`, request unchanged): a
  personal code takes `coaching/acceptPersonalCode.ts` (active relationship,
  consent source `personal_invite_redeem`, settings from set-up, private notes
  → private `trainer_client_notes`, items materialised). A replay by the same
  athlete returns 200 with the first result; a race serialises on the code
  row lock. General codes behave as before plus optional
  `relationshipStatus: 'pending'`, `ready: null`.
- **Set-up hook** (`coaching/setupSections.ts`): live sections are
  `nutrition_target` and `welcome_message` (sent as a `coach_brief`
  notification until chat ships). `programme` (PER-112), `meal_plan`
  (PER-118), `starter_form`/`repeating_form` (PER-116), `resource` (PER-122)
  return 422 `section_unavailable` until their ticket adds a handler to
  `HANDLERS`. Offboarding marks this coach's profile `ended`; comments mark
  where C/D/E/I add their teardown.
- **Declaration**: `COACH_DECLARATION_VERSION` env (infra/api.ts; default
  `2026-11-v1` in `coaching/declaration.ts`). Gates only the new invite route.
  `statementTextHash` is an optional, additive request field (the design's
  body is `{statementVersion}`; the text ships in the app).
- **Retention**: `ClientProfileRepository.purgeUnaccepted` runs in the nightly
  `accountPurgeCron` (own try/catch + Sentry). It also covers a profile never
  sent a code (90 days after creation), which the design didn't spell out.
  See the second-sweep note below for the two-phase change.
- **Invite preview rate limit** reuses the in-memory `leads/rateLimit.ts`
  (per Lambda container, 30/user/hour): a first line, not a wall.
- **Tests**: `coaching/__tests__/coaching.integration.test.ts` runs the real
  migration on PGlite through the real handlers: every D7 item (isolation,
  wrong role, accept/replay/race/expired/resent/cancelled/exists/seat cap,
  second coach, 1.2.0 fixture `fixtures/contract-1.2.0.json`, code lifecycle,
  revision, declaration, migration twice/down/up, retention). Changed files
  ≥ 90% on all four metrics. Existing queue-mock tests for accept, roster and
  offboarding were updated for the extra query.
- **Inspector Brad (PR #540), two leads, both confirmed and fixed (2fdaf64):**
  - A soft-deleted coach's personal code still made an active relationship,
    a consent grant and the set-up (soft-delete leaves codes active). Accept
    now checks the coach's `deleted_at` under the trainer row lock and answers
    404 `invalid_code`. Restoring the account brings the codes back.
  - Lock-order inversion: accept locks code → profile, while resend, cancel
    and delete locked profile → code (deadlock risk, 40P01). They now lock
    the profile's live codes first (`lockActiveCodes`). A test records the
    `FOR UPDATE` order on all four paths; it fails on the old code.
- **Inspector Brad second sweep (ec840cd), three leads, all confirmed and fixed:**
  - `coach_client_profiles.client_id` is now `ON DELETE CASCADE` (the design
    said SET NULL). Otherwise an accepted profile kept a purged athlete's
    name, contact details and the coach's notes forever. The migration also
    re-points the constraint, for any database that ran the earlier draft.
  - The retention purge is two-phase. It tombstones and scrubs the personal
    fields at 90 days, so `?since=` reports the id in `deletedIds`, then
    hard-deletes tombstones after 30 days. The cron log now has
    `{tombstoned, purged}`. A coach-deleted profile now goes 30 days after
    the deletion (was 90).
  - `asOf` on the profiles list is 2 minutes behind the server clock, so a
    write still open during the list is re-read on the next sync.
- **Inspector Brad third sweep (e2e51d3), one low lead, confirmed and fixed:**
  the CASCADE hard-deleted a purged athlete's accepted profile with no
  tombstone, so coaches' offline caches kept it. `ACCOUNT_DELETION_STEPS` has a
  new `tombstone-client-profiles` step, run before the `profiles` delete. It
  stamps `deleted_at`, scrubs the personal fields and nulls `client_id` and
  `relationship_id`, so `?since=` reports the id. Retention phase B now
  hard-deletes ANY tombstone after 30 days. The CASCADE stays as a backstop.
- **Inspector Brad fourth sweep (69ba06e), one low lead, confirmed and fixed:**
  phase A stamped tombstones with the cron's start `now`, read before the
  other nightly sweeps. A device listing mid-sweep could get an `asOf` past
  that stamp and miss the deletion. Tombstones now take SQL `now()` (the
  write's own time); the passed `now` is only for the cutoff arithmetic.
- **Inspector Brad fifth sweep (cee8acf), one medium lead, confirmed and fixed:**
  `POST /trainers/accept-invite-code` had no throttle, and a guessed personal
  code activates a relationship with the coach's set-up. The new
  `coaching/inviteGuessLimit.ts` gives preview and accept ONE shared budget:
  30/hour per user and 120/hour per IP, answering 429
  `rate_limited` before any DB work. It's in-memory per Lambda container,
  like `leads/rateLimit.ts`. A durable limiter (table or WAF) is a follow-up
  if Brad wants it. (The lead's "stale active codes past 7 days" point was
  wrong: accept already refuses an expired code.)
- **Inspector Brad sixth sweep (e3d7f46), one low lead, confirmed and fixed:**
  the per-IP bucket keyed on the first `X-Forwarded-For` entry, which the
  caller controls. It now keys on `x-persistence-source-ip`, which
  `trustedSourceHeaders` (api.ts) sets from the API Gateway context after
  stripping any client copy, the same header `vouchersHandler` uses.
- **Inspector Brad seventh sweep (0a21ff8), two low leads, both confirmed and fixed:**
  - `?status=&since=` never reported profiles that left the status (accepted,
    cancelled, ended). Ids of rows updated since `since` that no longer match
    the filter now go in `deletedIds` ("gone from this view").
  - The 20260626 `authenticated` INSERT/UPDATE RLS policies on
    `trainer_invite_codes` let a coach POST a personal code over PostgREST,
    skipping the declaration, 7-day expiry and seat check. No client writes
    this table directly (checked mobile, web and the 1.2.0 bundle), so the
    migration drops both policies. The SELECT policy stays, and the rollback
    restores the two.
- **Inspector Brad eighth sweep (41344b3), one low lead, confirmed and fixed:**
  the account-purge tombstone step runs inside `purgeUserData`'s transaction,
  where `now()` is the transaction START. A slow purge (cron budget 300 s)
  could commit a stamp older than the 2-minute `asOf` margin. The step now
  `RETURNING id`, and after the commit `ClientProfileRepository.restampTombstones`
  re-stamps those ids with a standalone `now()`. That's best effort: a
  failure is logged and never stops the auth-user delete.
- **Not done here**: no migration applied to staging/prod; no device test. The
  1.2.0 accept screen still says "awaiting their acceptance" for a personal
  code (known gap, D5); the OTA bundle (PER-126) reads `relationshipStatus`.

### 2026-11-16 — Signed-out account's pushes still reached the phone (branch `claude/confident-cerf-xp8bka`)

Brad reported that after signing out of the account Apple used for App Review,
that account's notifications still arrived on his phone overnight. Two gaps:
- **Sign-out never unregistered the device.** The legacy app called
  `unregister_device_token` on logout; the V2 port didn't, and the backend had
  no route for it. The `user_devices` row stayed `is_active = true`, so the
  dispatcher kept sending.
- **One token could be active under several accounts.** The unique index is
  `(user_id, device_token)`, so signing into a second account added a row
  rather than moving the token.

Fix:
- **Core:** new `POST /devices/unregister` deactivates the JWT user's row for
  that token. `UserDeviceRepository.register` now first deactivates OTHER
  users' active rows for the same token: the last account to register a
  token owns it. This is the one write in that repository outside `userId`.
  It only sets `is_active = false`, only for the token the caller holds, and
  returns nothing. It also repairs rows that are already stale, Brad's
  included, the next time the signed-in account registers (every app
  launch). Both device routes are grouped in `devicesRoutes` because a new
  root `.use()` tripped TS2589 on `src/api.ts`.
- **Mobile:** `signOut` runs `unregisterDeviceCommand` before revoking the
  session (the call needs the JWT). It is best-effort, gives up after 3 s and
  never blocks sign-out. If permission isn't granted it does nothing and
  never prompts. `usePushNotifications` now clears its registered-for guard
  on sign-out, so signing back into the same account re-registers without a
  relaunch.
- **Inspector Brad review (PR #537), two leads, both confirmed and fixed:**
  - Account deletion ended the session without unregistering, and the
    soft-delete only stamps `deleted_at`. The dispatcher doesn't check
    `deleted_at`, so a deleted account kept pushing for up to 30 days.
    `AccountRepository.softDelete` now deactivates all of the user's
    `user_devices` rows in the same transaction as the stamp. That covers
    every phone, not just the one the deletion came from. Restoring the
    account and signing in registers the phone again.
  - A timed-out sign-out unregister was abandoned but still in flight, still
    carrying a JWT the server accepts. After a quick sign-back-in to the same
    account, it could land after the fresh registration and switch pushes
    off. `unregisterDeviceCommand` now aborts the request (an `AbortSignal`
    through `ApiPort.unregisterDevice`). It skips the call if it gave up
    during the token read, and doesn't log the failure of a request it
    aborted itself.
- **Second Inspector Brad sweep, two more leads:**
  - Confirmed and fixed: deactivating on soft-delete wasn't enough. A phone
    still signed in to the deleted account re-registers on its next launch,
    and register doesn't check `deleted_at`. `listActiveTokens`, the push
    send path's only device lookup, now joins `profiles` and returns nothing
    while `deleted_at` is set. Restoring the account clears it, and pushes
    resume.
  - Accepted as a known risk, comment corrected: the take-over can't prove
    the caller's device minted the token. Someone who knows a victim's Expo
    token can register it and silence the victim's pushes, but only until
    the victim's next launch re-registers it. A real proof of possession
    would need a device-signed challenge; not done.
- **CI fix (already broken on `main`):** "Unit Tests & Coverage" failed twice
  with "runner received a shutdown signal" right after
  `trainerRepository.test.ts`. The next file, `voucher.integration.test.ts`,
  created a new PGlite for each of its 86 tests, and closing them didn't
  free the WASM memory: 13.6 GB peak RSS, killed at test 68–69, the same on
  `main` (adb284c). It now shares one PGlite for the file and drops and
  rebuilds `public` before each test: 1.1 GB peak, 86/86, also passing with
  the test order shuffled (seeds 1 and 42). Other files that create a
  PGlite per test have the same pattern but aren't failing.
- **Not verified on device.** Unit tests only. The fix reaches phones only
  after the core deploy and a new app build.

### 2026-11-15 — Android production build: Together native modules (PER-64; branch `claude/inspiring-cerf-145ez4`)

The 1.2.0 production build (14 Nov) passed on iOS (new signing, valid to
Nov 2027) and failed on Android at Gradle configuration. Android had not been
built since ~12 Oct: every staging build since skipped it, so this was the
first Android build with the Together native modules.
- **`together-nearby/android/build.gradle`** had no `defaultConfig`; Expo's
  autolinking plugin requires `versionName` ("'android.defaultConfig.
  versionName' is not defined", then "SoftwareComponent 'release' not
  found"). Added `versionCode 1` / `versionName '0.1.0'`, as the other two
  Together modules have.
- **`together-crypto`** used `bcprov-jdk18on:1.80` while `expo-updates`
  brings `bcutil-jdk15to18:1.81` (and its `bcprov-jdk15to18`). The two jars
  share 4,418 class files (checked), which a release build rejects as
  duplicate classes; expected to be the next failure. Now
  `bcprov-jdk15to18:1.81`; every BouncyCastle class the module imports
  (X25519/Ed25519) is in that jar (checked).
- **Not verified:** no Android SDK in the cloud container; the next Android
  EAS build is the proof. Brad builds.
- **Second build (EAS `b310d25c`, 15 Nov):** both fixes held, and
  `together-crypto` and `together-lan` compiled. `together-nearby` failed at
  `compileReleaseKotlin`: `play-services-nearby:19.5.0` ships Kotlin 2.4
  metadata and the app's compiler expects 2.1 ("Module was compiled with an
  incompatible version of Kotlin"). Those were the only errors in the full
  log (read through the Expo connector). The module only calls Nearby's Java
  API, so its build.gradle now passes `-Xskip-metadata-version-check` to its
  own Kotlin compile. `implementation` keeps the jar off every other
  module's classpath. Unverified until the next Android build.

### 2026-11-11 — AI-estimated nutrition entries are now flagged (branch `claude/elegant-mayer-twetwg`)

Found while sense-checking a production photo estimate for Brad (11 Nov lunch,
6 items, 1,315 kcal). Every entry logged from the AI photo / free-text confirm
flow was stored with `ai_estimated = false` and `ai_confidence = NULL`, so
AI rows couldn't be told apart from manual ones. The gap was known and
documented in `useAiDraftItems.ts`: the create schema never accepted the
fields.
- **Core:** `POST /nutrition/entries` accepts optional `aiEstimated`
  (boolean) and `aiConfidence` (0..1, else 422). A confidence without the
  flag is dropped. `NutritionEntryRepository.create` writes both. Macros are
  untouched.
- **Mobile:** `LogEntryInput` carries both fields; `logEntryCommand` sets
  them on the optimistic row and the queued payload; `useAiDraftItems.confirm`
  sends `aiEstimated: true` + each item's own confidence (covers Snap and
  "Or describe it…").
- Existing prod rows stay `false` (no backfill). Old app builds keep sending
  no flag, which is still valid, so it needs a mobile release to take effect.
- The photo itself is never stored (estimate holds it in memory), so it
  can't be reviewed after the fact.
- Verified: the 7 new core tests fail on the old code and pass with the fix.
  Core suite 0 failures, 96.3% lines / 94.1% branches (one worker was
  OOM-killed in the container). Mobile command + hook suites 41/41.
  Prettier, typecheck, lint pass.

### 2026-11-10 — Reorder mode, and a workout with an impossible weight still syncs (PER-67, PERSISTENCE-MOBILE-2; branch `claude/inspiring-cerf-145ez4`)

Release 2 fixes; Brad's decisions 10 Nov.
- **Stuck sync (Sentry PERSISTENCE-MOBILE-2).** One iPhone 15 on 1.1.2 has
  failed to sync a 22 Oct workout ~30 times (manual Retry): set 3 was logged at
  9 × 35,532 kg, which overflows `exercise_sets.weight_kg` numeric(6,2). Prod
  answers 500 (backend v1.26.0); #510's 422 would only stop the retries. The
  only other way out on the device was Discard (losing the workout). The
  account can't be identified. Earlier events on other phones (to 17 Oct) are
  PER-83's empty-workout 422, fixed in 1.2.0.
  - **Core:** both `sessions/record` routes (self and on-behalf) accept any
    number/string for `weightKg`/`distanceMeters`; `recordSession` saves a
    value the column can't hold (negative, non-numeric, over the column once
    rounded to 2 dp) as NULL via `storableSetValue`. The rest of the workout
    saves. Set create/update keep the strict 422. Once the release is out the
    user's next Retry succeeds, on any app version.
  - **Mobile:** `SetLogger` and superset rows refuse a weight keystroke over
    9,999.99 kg (checked in kg; ~22,046 lb).
- **Reorder mode (PER-67).** `ReorderableList` is rewritten as the
  reorder-mode list only: fixed-height compact rows, the drag on each row's
  visible grip (200 ms hold), no measuring, no header compensation, no collapse
  timing. A Reorder button (session: above the first exercise; workout
  editor/creator: beside "Exercises · N") opens it; `ReorderModeBar` Done
  closes it; a drop stays in the mode. At rest the cards are a plain
  `ScrollView` with no drag code, and the grips are gone from
  `SessionExerciseCard`, `ActiveSupersetRow` and `ExerciseConfigCard`.
  VoiceOver Move up/down live on the reorder rows. The mode closes itself when
  fewer than two blocks remain or a partner tab opens. Cause of the bug: the
  old design collapsed every card on a 90 ms long press of an invisible
  56×56 target over each card's top-left corner, while the drag's own 200 ms
  pan was still pending, so a gesture that stopped in between could leave
  some cards collapsed. Device gate:
  `specs/milestones/REORDER-REBUILD/SMOKE_TEST.md` (rewritten).
- **Per-set reps (canvas C5f) deferred to the next build** (Brad, 10 Nov).
- Verified: core session/repository/trainer suites 243 passed; the new
  repository test fails on the old code. Mobile: suites related to the changed
  files 119/122 passed; `SubscriptionSelectionContainer` fails identically on
  main (container-only), `TogetherSettingsContainer` and `SwapExercisePopover`
  pass alone (load). Typecheck and lint clean. **Not device-tested.**

### 2026-11-10 — Subscription restructure sense-check follow-ups (PER-103, branch `claude/sweet-keller-mxi2vb`)

Review of the store/RevenueCat restructure against `main` after #530. #530 fixed
the blockers (Premium `ai_access` off, AI upsell → Premium+, catalog and
onboarding copy, JSON-LD prices). This branch closes the rest Brad approved:
- **Fallback plan screen** (`SubscriptionSelectionPresenter`, rendered only
  when no RevenueCat adapter is wired) no longer shows "7-day free trial"; the
  trial-eligibility props are gone from presenter and container. Neither store
  offers a trial (Play `free-trial-7d` offers deactivated).
- **Premium+ copy**: "AI smart recipe import and recipe estimates" (Brad).
  Structured URL import stays open on every tier; on an AI deny/failure/budget
  miss `/recipes/import` returns 422 and the app offers paste/"Create
  manually" — the graceful fallback Brad required.
- **Web Pricing** Individuals intro now mirrors the Play listing.
- Left by Brad's call: founding-offer blurbs (offer closed), programme-import
  mentions in `schema.ts` comment / `app-store-tracker.html`.
- **Stripe consumer trial removed** (Brad, 10 Nov): `resolveTrial` grants no
  trial on `premium` / `premium_plus`, even with `use_trial: true`, and never
  sets `has_used_user_trial`. Coach tiers keep the 14-day Stripe trial.
- **Marketing growth proposal (Marketing-Affen, Oct 2026)** wants partner
  coupon codes (gyms, creators, coaches/clubs) unlocking six weeks of Premium.
  Brad, 10 Nov: **card up front is required** — the code trial must take a
  payment method and auto-renew (store offer codes / Play promo codes, or a
  Stripe 42-day trial from a web QR), NOT a server-side grant. Not built yet:
  in-app offer-code redemption, mapping RevenueCat offer codes to
  `referral_codes`, per-code net-revenue commission reports, first-workout
  activation bounties. iOS cannot do exactly six weeks (Apple trial lengths are
  fixed: 1–2 weeks, 1/2/3/6/12 months). Corporate seats fit business vouchers.
- ⚠ Open: `FeatureGatePrompt` renders the DB GBP price, wrong outside the UK.
- ⚠ Pre-existing test failure: `SubscriptionSelectionContainer.test.tsx` fails
  16/23 on unmodified `main` too (run serially, 10 Nov): tests after the
  referral block find only the loading view. Each passes alone, so state leaks
  between tests. Not caused by this branch.
- Staging DB / API not reachable from the cloud session (Supabase connector is
  prod-only; proxy blocks the staging API). Verify staging `subscription_tiers`
  shows premium `ai_access=false`, 4.99/39.99 before the prod release.

### 2026-11-06 — Premium without AI, Premium+ carries all AI (PER-103, branch `claude/inspiring-cerf-145ez4`)

Brad's decisions (31 Oct – 6 Nov): three athlete tiers. Premium £4.99 / £39.99,
no AI. Premium+ £24.99 / £199.99, every AI feature. Core (PER-65) folds into
Premium. [PER-103](https://linear.app/evans-software-solutions/issue/PER-103)
- **Migration** `20261106120000_premium_without_ai.sql`: Premium `ai_access`
  false, prices, AI budget 0, new description; Premium+ prices, budget $4.89,
  new description. No `tier_name` change. Prod has not applied
  `20261102120000_ai_monthly_budget.sql` or anything after 1 Oct (prod backend
  is v1.26.0, checked 10 Nov); the production deploy workflow runs
  `supabase db push` before `sst deploy`, so the next release applies them in
  order.
- **Budget rule**: 40 % of the net per month of the cadence that nets less. For
  Premium+ that is the App Store annual (£199.99 → $12.22/mo → $4.89).
  `scripts/ai-cost-model.ts` now holds the live ladder with yearly prices and
  prints this ceiling; a test pins it to the migration. ⚠ Coach budgets from
  #525 (5.52 / 8.47 / 14.52 / 24.20) sit above this annual-aware ceiling
  (3.91 / 7.09 / 12.22 / 20.54); coach pricing was kept out of PER-103.
- **Backend** `pickUpgradeTier`: an athlete (user/physio) denied `ai_access` or
  `ai_workout` is upsold `premium_plus`; coaches still get `individual_trainer`
  (it keeps AI). `CONSUMER_AI_FEATURES` is separate from the suite set so a
  coach is never upsold the suite for plain AI.
- **Route audit (no AI from Free or Premium)**: `ai_access` gates
  `/nutrition/ai/{estimate,estimate-text,extract-recipe,estimate-recipe}`,
  resolve-ingredient, the AI step of `/recipes/import` (structured import stays
  open) and the coach summary (coach-only); `loadout` gates
  `/ai/equipment-scan` and `/workouts/:id/loadout/preview`; `meal_ai` gates
  meal-suggest, plan-generate, plan-meal-swap (and Mealprint's plan read, log
  and shopping list, which stay Premium+ by Brad's decision). The jobs
  registry has no kinds. Every Bedrock caller is behind one of these.
- **Mobile**: `useFeatureGate` sends an AI denial to Premium+ from Free and
  Premium (Premium previously got no target: Snap did nothing). Onboarding's
  photo card is Premium+ and recommends Premium+; "Unlimited workouts and
  history" became "Unlimited workouts".
- **Catalog/web copy**: Premium "Everything in Free · Unlimited workouts ·
  Train Together with your partners"; Premium+ tagline "Everything in
  Premium, plus every AI feature" with AI food logging, recipe import,
  Mealprint, Loadout. Programme import removed (not built). Support FAQ and
  `marketing/WEBSITE_PRICING_SPEC.md` updated.
- **Blue Light Card** (staging only, not live): public prices follow the App
  Store; members pay £3.99 / £31.99 and £19.99 / £159.99. Core
  `blc/blcOffer.ts` and web `marketing/blc/blcOffer.ts` changed together; Stripe
  needs new Prices under the same lookup keys or checkout returns 503.
- **Measured AI use (prod `ai_usage_log`, 5 Nov)**: 133 calls from 5 test
  accounts since 22 Jul, ≈ $1.05 at table prices; heaviest rolling 30 days
  $0.28. The ~£35/month AI bill is not explained by logged prod calls (staging
  account, shared prod account, evals or unlogged calls); unit costs are still
  2 of 12 measured (PER-104).
- **Deferred by Brad (6 Nov)**: the Free 90-day history limit. The app has no
  past-workout list to gate, so it waits for a history/progress screen (PER-15).
- **Not done here**: store and RevenueCat changes (Brad's checklist on
  PER-103), Stripe prices, and the old 1.1.x build still upsells Premium for AI
  until users update.

### 2026-11-05 — Staging builds prove Sentry delivery (PER-60, branch `claude/sentry-staging-check`)

Brad saw the Join "Could not connect" fallback on TestFlight 1.2.0 (28), which
reports to Sentry, yet Sentry has no event from any 1.2.0 build. Findings: the
build had the DSN (EAS log: profile env wins over the "preview" environment);
Sentry dropped/filtered nothing (dropped-events stats); the last JS-captured
staging event was 7 Oct (build 1.1.3+1); since then staging sent only native
watchdog reports (last 14 Oct). Root cause not proven from the repo.
- `sendSentryCheck` (src/lib/sentry.ts, called from app/_layout.tsx): staging and
  development builds send one info "Sentry check" per build (AsyncStorage key);
  production never does. If it never arrives, events are not leaving the app.
- `safeScrubEvent` replaces `scrubEvent` as `beforeSend`: a scrubber that throws
  no longer drops the event silently; a stripped copy (title, level, tags,
  fingerprint, release only) is sent tagged `scrub.failed`.

### 2026-11-05 — A session code respects Training partners (PER-60, branch `claude/together-code-partners`)

Brad's rule (5 Nov): a typed session code respects how the host set the
workout up. On a **Training partners** session, a code finds nothing for anyone
who isn't the host's accepted partner and is rejected like a wrong code.
- **Core** (`togetherRepository.ts`): `preview` and `requestJoin` by code return
  404 `NOT_FOUND` for a non-partner on a `friends` session; partners still join
  straight in. Approving a request made with the code still checks the pair are
  partners when the session is Training partners (a request made while it was
  private can't be let in after the host switches it). Private ("Code or QR
  only") is unchanged: the code works for anyone who holds it, non-partners wait
  for approval. Tests in `production.integration.test.ts` fail on the old code.
- **Nearby** already matched: a typed code only matches hosts the search found,
  and since #527 a non-partner can't find a Training partners host.
- **Copy** (needs Brad's approval): the Training partners option reads "Only
  your training partners can find and join" (was "Partners join straight in.
  Others use the code.").

### 2026-11-03 — Nearby search finds a Training partners host for its partners (branch `claude/together-friends-search`)

Brad, 3 Nov: search found only "Open nearby" hosts, so a partner could join a
Training partners host by QR but not find it. Mobile only, no core, native or
UI change; each behaviour has a test that fails on the old code.
- **Protocol** (`lobbyDiscovery.ts`, `lanSession.ts`). Guest probe unchanged. A
  `friends` host answers it with `together-friends-hint-v1 {nonce, tag}`, tag =
  base64url SHA-256(`together-friends-hint-v1` ‖ nonce ‖ hostUserId): no
  session, name, plan or id in clear, new tag per nonce, ≤256 chars, unsigned.
  The guest tests the tag against its accepted partners (social
  `/social/friends`, read once per search; failure or offline ⇒ hints ignored).
- **Partner exchange** (`friendsDiscovery.ts`, after Inspector Brad on PR
  #527: an unsigned hint let any device that knew P's id pose as P, collect
  G's identity and replay G's proof to the real P). On a match the guest sends
  `challenge {nonce, eph}` (fresh X25519 key, nothing else). The host replies
  `response {nonce, eph, sealed}`: its server credential plus a device-key
  signature over the transcript hash (session, nonce, both ephemerals), sealed
  with ChaCha20-Poly1305 under HKDF(X25519 secret ‖ hostUserId, transcript).
  The guest checks credential (trusted authority, fresh, userId = matched
  partner) and signature; only then fetches the proof (once per partner per
  search) and sends it sealed (`proof`). The host opens it, verifies it as
  admission does plus its denied pairs, and returns the signed summary sealed
  to the guest (`summary`); anything else closes with nothing. A relay sees
  only ciphertext; a stranger cannot open the response without P's id; a
  replayed proof cannot be opened under the host's next ephemeral. Same
  primitives as `security/channel.ts`, no new dependency. Frames measured: 146,
  ~1.1 k, ~0.5 k, ≤ ~8.1 k (bounds 256/4096/2048/9000; Nearby framing 64 KiB).
  `readSummary` accepts `friends` only in that flow, only from the matched
  partner and the device that signed the response. One exchange per hinted
  socket; refresh re-runs it.
- **Timing** (Inspector Brad lead, PR #527: one outbound socket, so a slow
  partner step let listed hosts miss their refresh and expire). The partner
  list loads at search start, never on the socket (a hint that beats it is
  probed again once it loads); the proof is fetched from our server as soon as
  a hint matches; the whole slot, connect included, is capped at
  `REFRESH_MARGIN - 1 s` (4 s) counted from when it opened (not from the hint),
  and never ends the search. A matched partner host that runs out of time gets
  one more slot of its own per search (after our proof lands if that was the
  wait); a second stall gets nothing.
  Private hosts still never answer; open hosts unchanged; an older guest drops
  the hint as an invalid summary.
- **Join** reuses the search's proof while it still verifies (else fetches),
  and selection carries the summary's audience so friend admission runs.
- **Composition:** `createTogetherLobby(..., api.togetherSocial)` →
  controller `friendIds`.
- Known limit: anyone who already knows a host's user id can recognise its tag
  in a hint and open that host's response (its device credential); it never
  learns the session, plan or a guest's identity. Not device-tested; the larger
  frames over real Nearby/LAN are unproven.

### 2026-11-03 — Android date of birth before 1970 snapped to 1970 (branch `claude/android-dob-min-date`)

A tester on Android picked 1968 in onboarding's date of birth. Cause is in
`@react-native-community/datetimepicker` 8.6.0 on Android 8+: when a maximum is
given, an OnDateChanged listener clamps every pick to `minDateWithTimeZone`, which
returns **0 (1 Jan 1970)** when no minimum was passed. Both DOB fields (Edit Profile,
which onboarding step 1 reuses, and the Fuel age editor) pass a maximum and no
minimum. iOS is unaffected, which is why it did not reproduce on Brad's phone.
`DatePickerField` now sends a 1900-01-01 minimum on Android whenever a caller sets
only a maximum; the new test fails on the old code. Mobile only, no native change.
Device check on Android still owed.

### 2026-11-02 — Per-user AI spend budget (spec-29 Phase 1; PER-103 audit; branch `claude/adoring-wright-d53yzs`)

Brad: the AI bill is ~£35/month with almost no users, and Premium+ pricing needs a
cost floor. Built spec-29 Phase 1 tasks 1.1–1.5 and 1.8, backend only.

- **Shared cost table** `packages/subscription-catalog/src/aiCosts.ts`, keyed by the
  `ai_usage_log.endpoint` string each handler writes. `scripts/ai-cost-model.ts` now
  reads its token profiles from it (task 1.1). Added the three AI features the model
  never counted: meal-plan generate, meal swap, recipe import. **Premium+ worst case is
  now $43.57/mo** (was $36.67). Still only 2 of 12 unit costs are measured.
- **Migration** `20261102120000_ai_monthly_budget.sql`: nullable
  `subscription_tiers.ai_monthly_budget_usd`, values from spec-29 design § 2 (Premium
  4.89, Premium+ 7.26, coach ladder 5.52 / 8.47 / 14.52 / 24.20, free 0). ⚠
  **Provisional**: PER-103 removes Premium's AI and Premium+'s price is unsettled.
  ⚠ **Manual prod apply**; staging applies on merge. The column is NOT projected by
  the public `/subscription-tiers` read (omitted from `SubscriptionTierRow`).
- **`application/ai/aiBudget.ts` `hasAiBudget(userId, endpoint)`**: rolling 30-day
  spend = Σ calls × table cost; refuses when the NEXT call would pass the budget, so a
  cheap call can pass where an expensive one cannot. Fails closed: NULL budget → 0,
  lapsed sub → free tier, unknown endpoint → priced at the most expensive call.
  Wired into all 12 AI routes after the per-feature ceiling (kept, AC 2.2), returning
  **429 `ai_budget_exhausted`**. Recipe import checks it before reserving the daily
  quota and falls back to manual entry (422) as it does on any AI refusal.
- Guard test: every endpoint literal an AI handler logs must be in the cost table.
- **Not done**: 1.6 (recipe extract daily → monthly), 1.7 (mobile copy: a budget 429
  currently shows each screen's existing "daily limit" message), token/model columns
  on `ai_usage_log` (needed to replace estimates with measurements), `ai_jobs` kinds
  (registry empty; wire when the first kind lands).
- **Measurement still owed** (PER-103): this session had no valid AWS or database
  access. Brad to run `ai-usage-measurement.sql` (shared in chat) and pull Bedrock
  Cost Explorer / CloudWatch token metrics. Note account `465891279888` (prod) is
  shared with `axel-saas` and `evans-software-solutions`, so filter Bedrock spend by
  product before attributing the £35 to Persistence; dev/staging is `111315405717`.
- **Review fixes (3 Nov, PR #525):** the cost table moved to its own entry point
  `@persistence/subscription-catalog/ai-costs`. Re-exporting it from the index
  broke six mobile Jest suites: Babel injected a `@babel/runtime` helper the
  catalog can't resolve. Per Inspector Brad, the coach summary now checks the
  budget only when it must generate, so cached summaries keep working, and the
  budget follows a scheduled tier once its `effective_at` passes.


### 2026-11-01 — Nearby guests save on the host's custom exercises; full copies (PER-60, branch `claude/compassionate-clarke-eefidd`)

Brad's decision (31 Oct): admitted partners get the host's custom exercises,
saved as a private copy with full details, Nearby and Online. Library
visibility outside Together unchanged. Each fix has a test that fails on the
old code. [PER-60](https://linear.app/evans-software-solutions/issue/PER-60)
- **Core.** `POST /together/offline/recovery` takes an optional
  `exerciseShare` {host device credential, host-signed
  `together-exercise-share-v1` proof: session, host user/device, guest, ≤100
  exercise ids}. `recover` verifies the credential (authority keys + the
  host's registered device key), the signature, session, guest = actor,
  host ≠ actor; keeps the ids that are in the plan in the new nullable
  `together_offline_executions.shared_exercises` (a later batch merges ids
  from the same host only). `completeOffline` allows an exercise the guest
  can't see only if it is in those ids and `created_by` = that host, read
  server-side; everything else still 409s. `materializeTogetherExercise`
  copies name, description, instructions, category, difficulty,
  primary/secondary muscles, equipment, video, thumbnail from the source row
  (snapshot if the source is gone), never `is_public`/`client_request_id` —
  Online and template copies get full details too.
  **Migrate before deploy:** `20261101120000_together_offline_shared_exercises`
  (rollback in `supabase/rollbacks`). Deploy core before the app.
- **Mobile.** New sealed `exercises` shared event, host → each admitted guest,
  sent with (ahead of) the plan, on replay to a later guest, fresh on a
  re-sent plan; only when the plan has the host's own custom exercises
  (`customExercises` from the cached library, `createdBy` = host). Carries
  the proof and names-first display definitions within `MAX_SHARED_BYTES`.
  Guest validates strictly (`readExerciseShare`), stores the proof in its
  checkpoint, uploads it with recovery. Rows/partner views name from own
  library → host definition → old fallback.
- **Open:** an older guest app joining a host whose plan has the host's
  custom exercises fails the link (unknown event). A guest whose last upload
  already happened before a share arrived does not re-upload it. Two-phone
  verification not done.

### 2026-11-01 — Together TestFlight run 2: partner rows, fill-in, custom exercises, Nearby join (PER-60, branch `claude/compassionate-clarke-eefidd`)

Second two-phone run on 1.2.0. Each fix has a test that fails on the old code.
- **Custom exercises (Brad, 31 Oct: share with admitted partners).**
  `definitions()` takes `sharedBy`: an exercise created by the host (plan) or
  by the athlete whose workout it is (substitute) skips the joiner-visibility
  check and its definition is copied into session participants only. Library
  visibility unchanged; preview unchanged (name only). No migration.
- **Partner rows / fill-in / deleted empty set.** Athletes only shared sets
  with reps and kg, so the partner view drew stand-in planned rows with
  invented ids: a fill-in matched nothing and added a set, a deleted empty row
  came back. Every row is now shared (empty = reps 0, kg 0, not completed);
  the partner view mirrors the athlete's rows (planned rows only before any
  arrive or for older apps). Core: `everAcknowledged` only on a completed set,
  so an empty row doesn't lock substitution. Online guests joining without a
  workout now start with one row per planned set. **Deploy core first.**
- **Refused admission blocked the host's Online outbox** (a `decide` the
  server refused stayed at the head of `pending`; the host's sets, consents
  and fill-in never sent). Now dropped like consent/visibility, with a toast.
  Likely behind the Online "numbers private"/"Waiting" — still unproven.
- **Nearby join:** a late admission after the join reported failure now opens
  the workout; rejoining after leaving says so instead of "Could not connect
  securely"; connection failures report to Sentry (`together.mode/stage/code`
  tags, sanitised breadcrumbs, once per code per run, no ids or codes).
- **Mixed builds:** an older partner shows shared empty rows as 0 × 0 sets.

### 2026-10-31 — Together TestFlight fixes from Brad's two-phone run (PER-60, branch `claude/compassionate-clarke-eefidd`, PR #522)

Release 2 build (1.2.0), both modes. Mobile only, no native package; each fix
has a test that fails on the old code.
- **Guest leave/finish didn't reach the host.** Nearby: a `leave` closure
  never changed the signed roster, and the host's strip/tabs/sheets read only
  the roster; new `presentMembers(members, closures, accountId)` drops closed
  non-host members (roster and seat count unchanged). Online: a guest's Finish
  just mine stays a "saved" participant, so the host now shows only the host
  and `active` participants. (Routing the guest's finish through `/leave` was
  tried and reverted: the server's `/leave` resets every remaining
  participant's consents, cutting sharing between the host and other guests.)
  Online Leave had no code defect. Owed: Nearby closure lost if the guest's link was already down.
- **"Waiting for Libby's plan".** A Nearby guest never bound/published its plan
  at admission (only on the first logged set); `adoptAndOpen` now does, and
  `publishOwnActivity` sends the baseline to existing numbers grantees. Online
  shows it only while reconnecting or not sharing. Separately, Online refuses a
  joiner who can't see the host's custom exercise (`planValid`) — Brad to
  decide whether admission should share those definitions.
- **Partner workout narrower:** a second 16 pt inset in
  `TogetherPartnerPresenter`; removed.
- **Black icons:** `iconDefaults()` sets `currentColor`, which react-native-svg
  can't inherit; `TogetherPill` now tints it (`$text2` / `$primaryInk`). Also
  fixes the Leave/Start sheets' close icons.
- **Summary carousel swipe-left:** each page's tap (advance) fired at the end
  of a swipe inside the native modal; a swipe now suppresses that tap.
- **Invite sheet scroll:** the sheets never passed the canvas's 200 pt QR
  size; now `TOGETHER_INVITE_QR` and content-sized sheets (591 → 487 pt of
  content). Close icon `$text2`.
- **"Not found" while it did connect:** a typed code not yet verified nearby
  went to the Online check and reported not found while the search went on to
  find it; it now waits for the running search.
- **Empty planned-set rows:** no code defect found; likely the approved
  "numbers private" view before Libby's grant arrived. Device check owed.

### 2026-10-31 — Release 2 app version 1.2.0 (branch `claude/compassionate-clarke-eefidd`)

`app.json` version 1.1.3 → 1.2.0 before the Release 2 TestFlight build. With
`runtimeVersion: { policy: "appVersion" }`, OTA updates target an app version;
1.1.3 was already on earlier TestFlight builds (e.g. build 22) that lack
`react-native-view-shot` / `expo-sharing` (#516). Keeping 1.1.3 would send a
future OTA that uses them (PER-99) to those binaries too. Build numbers stay
remote (`appVersionSource: remote`, `autoIncrement`). `BUNDLED_MINIMUM_VERSION`
stays 1.1.3: raising it would force older testers to update, Brad's call.
Config, splash, update-gate and manifest tests pass (50).

### 2026-10-31 — Nutrition and units bug batch (PER-96, 95, 100, 97, 98, 78; branch `claude/release-2-nutrition-fixes`)

Release 2 bug batch, mobile only, one commit per issue; each test named in the
PR fails on the old code.

- **PER-96** notification crash: the coach's "nutrition target set" push links
  `/nutrition/targets`, not an app route. The app landed on +not-found, which
  unmounts `(app)`; AuthGate remounted it and the per-mount handled-tap list
  routed the launching tap again, forever. Now `/nutrition/targets` and
  `/nutrition` map to Fuel, and handled taps are remembered for the app
  session. Traced from code, not reproduced on a device. Still unmapped (now
  "Screen not found", no loop): `/sessions/:id`, `/progress/goals/:id`,
  `/progress/measurements/:id`.
- **PER-95** scan card: totals were labelled "per {serving}"; now "for 240 g"
  plus a "Per 100 g" reference line. Brad's 26 Oct note (open the food quick
  view, canvas N3) is new UI and not built.
- **PER-100** search rows: per serving when known ("1 serving (174 g) · 287
  kcal"), "per 100 g" otherwise; opening a food defaults to one serving.
- **PER-97** calculator inputs: saved per account on the device
  (`state/fuel-calculator-inputs.ts`) and restored; without them the macro mode
  is worked back from the saved target. The weight tile already quick-logs.
- **PER-98** kg/lb: workout set inputs showed and stored raw kg under an LB
  header (225 typed = 225 kg); now shown/typed in lb, stored kg, re-saved only
  on edit. Coach client body trend and goal, coach calculator weight, coach Log
  weight default, Together recovery and partner sets now follow the unit.
  **Brad to decide:** lb users' past sets typed as lb were stored as kg and
  now read about 2.2× (history and PRs already showed this).
- **PER-78** recipe import: a leading mass amount is parsed from each line;
  linking keeps the amount and text, never invents 100 g; Save is disabled
  while a linked row has no amount; a late AI answer doesn't relink a renamed
  row. Volume/count amounts stay for the user to enter.

Mobile suite with coverage 96.15 / 92.18 / 96.05 / 97.52;
`SubscriptionSelectionContainer` (cloud container only) and `useWorkouts`
(load timeout; 8/8 alone) failed in the full run. **Not verified** on a device.

### 2026-10-31 — Staging deploy unblocked: `listed_until` migration renamed after `via_code` (PER-60, branch `claude/compassionate-clarke-eefidd`)

Deploy Staging failed on every merge from #514 on (runs 504–507) at
`supabase db push --dry-run`: "Found local migration files to be inserted
before the last migration on remote database". #515's
`20261030120000_together_join_request_via_code.sql` merged and deployed first;
#514's `20261029120000_together_listed_until.sql` merged after it with an
older timestamp, so Supabase refused it. It never applied anywhere (staging
deploys failed before the push; production hasn't deployed since), so it is
renamed to `20261030130000_together_listed_until.sql` (with its rollback); the
SQL is unchanged and idempotent. The integration suites that load it now load
the new name. Lesson: when two PRs each add a migration, the one merged second
must carry the later timestamp — rename on conflict resolution.

### 2026-10-30 — Workout and sync: empty session records, keyboard on the completion screen (PER-83, PER-68; PER-67 open; branch `claude/release-2-workout-fixes`)

Release 2 bug batch.

**PER-83 (production).** `finalizeSessionCommand` always enqueued
`POST /sessions/record` (or the coach on-behalf form), and both endpoints
require at least one exercise, so a discarded empty Quick Workout was a 422 on
every attempt and stuck in /sync-failed. Now an `exercises: []` record is never
queued (the session is still saved locally), and
`purgeUnrecordableSessionRecords` runs at the start of every sync pass,
deleting queued session records with `exercises: []` (not mid-send), so the six
stuck users clear after updating. A purge failure never blocks the drain. An
exercise with no sets still records (the server accepts it). **Brad to
decide:** a server-side 200 no-op for a cancelled empty session, which is the
only fix for users who don't update.

**PER-68.** `session/rate` is an iOS page sheet; React Native's
KeyboardAvoidingView under-pads inside a sheet and nothing scrolled the notes
into view. `automaticallyAdjustKeyboardInsets` on the scroll view (the pattern
the active session and workout form use). Same fix where the audit found a
clear obstruction: Contact Support (plus `keyboardShouldPersistTaps="handled"`
so Send works in one tap), Recipe Create, Recipe Import. Device check owed:
Fuel Targets manual calorie field, Log Client Weight, Android edge-to-edge.
No native keyboard library needed.

**PER-67 not fixed.** No code path found where delete enters the collapsed
reorder view (the list remounts on remove; the drag target is top-left, delete
is right). Possible: the drag library's 88pt initial placement not corrected
after remount. Needs a screen recording on a device.

Tests fail on the old code (PER-83: 6; PER-68: 4 presenter tests, which check
the setting since Jest has no keyboard). Two `ActiveSessionContainer` tests that
expected an empty discard to queue a record were updated. Mobile suite with
coverage 96.12 / 92.15 / 96.01 / 97.51; `SubscriptionSelectionContainer`
(cloud container only) and `progress-hooks` (load timeout; 35/35 alone) failed
in the full run. **Not verified** on a device.

### 2026-10-30 — Coach: the way back to athlete mode never waits on the subscription (PER-77, branch `claude/release-2-coach-fixes`)

Release 2 bug batch. A coach mode restored at launch could strand the user
while `GET /subscriptions/me` was loading, stalled or failed offline:
- the drawer's mode-switch card rendered only when `isTrainerEligible`, which
  stays false until the request answers (`ProfileDrawerPresenter.tsx`);
- the Clients tab's spinner had no exit, and a failed request with nothing
  cached showed the trainer paywall, treating a network failure as a denial.

Fix: the card also renders in coach mode (switching to athlete needs no
entitlement; switching to coach stays gated). The Clients spinner carries the
existing "Switch to athlete mode" escape, and a failed request with no data
shows `ErrorState` with Retry and the same escape instead of the paywall. No
roster renders without a verdict, and a late answer never switches back.

Tests that fail on the old code: the drawer presenter test and three
`ClientsContainer` PER-77 tests (hang, network error, timeout). Mobile suite
with coverage 96.09 / 92.12 / 95.98 / 97.48. `SubscriptionSelectionContainer`
stalls only in the cloud container; `AddClientSheetContainer` timed out under
full-suite load and passes alone (24/24). PER-80 audit #8 (half) and #3
(paywall part) are covered; #5 (a 401 demotes a coach) is not.
**Needs Brad's OK (UI additions):** the ghost button under the spinner and the
error copy "Couldn't load your subscription. Check your connection and try
again." **Not verified** on a device.

### 2026-10-30 — Release 2 build: native packages for sharing a view as an image (PER-99, branch `claude/compassionate-clarke-eefidd`)

Brad's Release 2 rule (30 Oct): UI revamps can follow as an over-the-air update,
but anything native must be in the Release 2 store build, and everything is
designed before it is built. `runtimeVersion` is `appVersion`, so an OTA update
can only reach a build with the same app version and cannot add native code.

Added `react-native-view-shot` 4.0.3 and `expo-sharing` ~55.0.20, the versions
in SDK 55's `bundledNativeModules.json` (`expo install` couldn't reach Expo's
API from the cloud container). Unused in source for now: PER-99 (summary as an
image, designed under PER-85, canvas row 3c) and any shared recap (PER-74) can
then ship as JS. `expo-sharing`'s config plugin only adds a share-into
extension (off by default), so `app.config.ts` is unchanged; sending a share
sheet needs no plugin or permission. Saving to Photos would also need
`expo-media-library` and a permission string; not added.

Checks: tsc, lint and prettier clean. Both packages ship autolinking metadata
(view-shot podspec + android; expo-sharing `expo-module.config.json`).
**Not verified:** a native build. The next EAS build is the proof.

### 2026-10-30 — Together: the session code admits to private sessions (PER-60, branch `claude/compassionate-clarke-eefidd`)

Found during PR #514's review. The app offers "Private · code or QR" and lets a
joiner type the six-character code (`TogetherJoinContainer` → `requestJoin`
with `code`). `requestJoin`'s code branch skips the audience check, but the
stored request had no invite, so `approveJoin` fell into its audience branch:
a partner's code join to a private session (the Online default) was refused
with 403, and the host could never approve a non-partner's code request. QR
and link joins carry an invite and were unaffected.

Fix: `together_join_requests.via_code` (migration
`20261030120000_together_join_request_via_code.sql`, idempotent, rollback in
`supabase/rollbacks/`). `requestJoin` sets it when the request came by code and
not by invite; `approveJoin` skips the audience check for it, as it does for
an invite. Membership, blocking, seat, paid and `live()` checks are unchanged.
A bare session-ID request to a private session is still refused.

Evidence: PGlite test `the session code admits to a private session: partners
straight in, others once the host approves` fails on the old code. Migration
checked in PGlite: applies twice, rolls back twice without losing rows,
reapplies. The integration suites that load migrations now load this one.

**Deploy:** run the migration before the core deploy. Independent of #514, but
both add a migration; either order works. **Not verified** on a device.

### 2026-10-27 — Together UX pass PR 4: sharing and settings (PER-60, branch `claude/per-60-together-sharing`)

Canvas row 4 (`Sharing.dc.html`, five phones). Last PR of the Together UX
pass. Mobile only; no backend change, no native build.

**What changed.** The strip's settings cog opens one drawer on both
transports (`TogetherSharingPresenter`, rebuilt): "Together settings", "This
session only…", three `TogetherSwitch` rows (Show my numbers, Share previous
values, Let others fill in my sets) with the canvas sub-lines, recipient chips
under previous values, one orange notice when the session refuses a change,
and Done. The switches speak for everyone in the session: numbers and fill-in
read on only when on for every partner; previous values reads on while anyone
is picked. The old per-partner cards, delivery debug lines, explainer,
Discard and close-mode buttons are gone from the cog (Leave/End/Finish live on
the strip since PR 3). Together settings gains the live card ("Now · Brad's
session", "Ends with the session", previous values summarised) while a
session is live; it writes to the session, never the defaults.

**Shape.** `ui/presenters/togetherSharing.ts` is the pure model: both
transports reduce to `SharingBase` (`nearbySharingBase`/`Writes` over
per-recipient grants; `cloudSharingBase`/`Writes` over recipient lists plus
the session fill-in flag). `useTogetherSharing` shows a change at once, holds
it until its write settles, and shows the notice only when the switch went
back (`holds`): an Online write that rejects while the change stays queued
offline is not a refusal. `useLiveTogetherSharing` reads the live session from
the adapters, so the settings card works while the workout is minimised.
Nearby consent plus previous-value publishing moved out of the lobby container
into `application/together/nearbyConsent.ts` (`applyNearbyConsent`), shared by
the container and the card. Online host gets "Who can join" (Private /
Partners) through the existing `visibility` call, which replaces the old
"Show to training partners for 15 minutes" button.

**Canvas differences (on PER-60):** no "Who can join" for Nearby (changing it
mid-session touches invitation/admission rules in the transport); the host
keeps "Remove" per partner (a safety control the canvas omits); unticking
every chip turns previous values off ("Nobody picked" can't be told apart from
off on either transport). Lost from the in-session UI with the old cog sheet:
Online "Revoke this invitation" and "Retry connection", and the Nearby lobby
sheet's extras (training partners link, diagnostics share) for guests; the
lobby and invite sheets are still reached from Invite.

Profile › Train together: no entry left in source; Together settings is
reached only from the Train hub cog. The `together/partners` deep link is
unchanged.

**Verified.** Mobile Jest 652 suites / 8,730 tests, coverage
96.21 / 92.19 / 96.11 / 97.6 (gate 90). `tsc`, `expo lint`, prettier clean.
Unit: model (people, base/writes per transport, change, holds, refusal copy,
summary); hook (hold, refusal, queued-not-refused, latest-wins, session change,
unmount); live hook (Nearby with previous values, no workout, not live, Online
host/guest/stopped). Presenters: every phone, chips, refusal, host extras,
ended. Containers: Nearby PREV scoping, cross-account and refresh guards
through the new sheet, removal, cog open/Done; Online every-partner writes,
refusal notice, late rejection after account change, Who can join (and its
revert), invite and request bar from the strip. Screens: harness shots next
to canvas crops for all five phones in
`specs/milestones/TRAIN-TOGETHER/evidence/ui-2026-10-27-per60-pr4/`.

**Inspector Brad (27 Oct, sweep on `ab7087f`).** Three medium leads. (1) The
switches read on only when every partner held the grant, so a newcomer given
the stored defaults (numbers on) sat behind a switch reading Off, and the next
chip tap rewrote every recipient's numbers to the shown value, silently
revoking it. Each switch now reads on while anyone holds the grant, and
`nearbySharingWrites`/`cloudSharingWrites` take what was shown (`before`) and
change only what the tap changed; the hook passes it. (2) Online "Who can join"
reverted when `visibility` rejected, but the outbox keeps that action queued
and sends it on reconnect (visibility is never dropped), so it no longer
reverts. (3) The segment was a guess seeded once: it now records when Partners
was sent and lapses to Private after the server's 15 minutes, every send
(start, the main sheet's button, the segment) updates it, and tapping the shown
value sends it again to renew or retry. Each new test fails on the old code.

**Inspector Brad (27 Oct, sweep on `2375688`).** The three fixes above held;
two low leads. (1) Who can join was seeded Partners from `initialHost` before
anything was sent (a recovered or unconfirmed start never sends) and outlived
the session. It now starts Private, only `sendVisibility` sets Partners, the
choice is keyed to the session it was sent for, and an account change clears
it. (2) With nobody else in the session the switches flipped and snapped back
(nothing to grant). The drawer and the live card now say "Nobody else is here
yet. Everyone who joins starts with your defaults." instead of the switches.
Each new test fails on the old code.

**Inspector Brad (27 Oct, sweep on `8fa5c05`).** One medium lead: Who can
join lived in the Online container's state, which minimise unmounts, so on
reopening it read Private while the server still listed the session to
partners. It now lives in `ui/state/togetherVisibilitySent.ts`, keyed by
session (like `togetherRosterSeen`); memory only, so after a restart it reads
Private until the host sends again. The new test fails on the old code.

**Inspector Brad (27 Oct, sweep on `6cb2d73`).** (1, high) The server's
`visibility()` wrote `body.expiresAt` over `sessions.expiresAt`, which is the
session's own lifetime (`live()` revokes collaboration once it passes), so
every 15-minute visibility send, including the existing start-as-Partners
call and "Show to training partners", ended the Online session 15 minutes
later. **Backend:** `visibility()` no longer touches `expiresAt` (still
validated for compatibility); new PGlite test. **Mobile:** Partners now lasts
the session (no 15-minute lapse), and the app sends the server's 4-hour cap
less 10 minutes so an older server extends rather than cuts the session; the
button copy drops "for 15 minutes". Needs a core deploy to fix sessions from
older app builds. (2, low) `useTogetherSharing` ignored a superseded write's
success but not its failure, so undoing a tap could raise a "switched back"
notice; failures from a replaced tap are now ignored. Each new test fails on
the old code.

**Inspector Brad (28 Oct, sweep on `e9e324d`).** One medium lead: the app's
near-4-hour `expiresAt` left 10 minutes of slack against the server's
`<= now + 4h` check, so a phone clock 10+ minutes fast got 400 on every Who
can join send, and a rejected `visibility` is never dropped from the outbox
(it blocks what's queued behind it and the session goes unavailable). The
server now only checks `expiresAt` is a date, since it no longer stores it;
the app sends now + 2 hours, which an undeployed server still accepts for a
clock up to 2 hours off either way and which keeps a session at least 2 hours
there. New PGlite assertions (6 h ahead, 1 h behind accepted; non-date 400)
fail on the old code.

**Inspector Brad (28 Oct, sweep on `9db2acb`).** One low lead: after a
restart the in-memory `visibilitySent` was empty, so the Online segment
claimed Private while the server still listed the session to partners. The
host's snapshot now carries `audience` (`TogetherRepository.snapshot`, null
for partners; the client schema accepts it absent for older servers). The
segment reads the host's own send first (it can be ahead of a queued send),
then the server's `audience`, and shows no selection when neither is known
instead of claiming Private. New PGlite and app tests fail on the old code.

**Inspector Brad (28 Oct, sweep on `1336cfe`).** (1, medium) A definitively
refused Who can join kept showing, and in fact the outbox never dropped a
refused `visibility` (only consent and delegation), so a 4xx also blocked the
queue. The controller now drops it like consent and `visibility()` rejects
`cloud-visibility-refused` (any other rejection means still queued); the app
forgets that send so the server's audience shows again. (2, low) The hook
skipped any superseded failure, so a refusal was lost when the newer tap was
on another switch and the switch went back silently. It now tracks the newest
tap per switch (chips share previous values') and skips only when that same
switch was tapped again. Each new test fails on the old code.

**Inspector Brad (28 Oct, sweep on `c67ae9c`).** One low lead:
`visibility()` read "refused" from the action having left `pending`, but an
accepted action leaves it too, so an accepted send whose closing refresh
failed was called refused and the segment fell back to the stale audience.
`queue()` now returns a settled action's own result when a later step of the
drain fails, and the drop branch marks a refused visibility
`cloud-visibility-refused` explicitly, so `visibility()` is a plain queue call
again. New controller test fails on the old code.

**Inspector Brad (28 Oct, sweep on `506074c`).** One medium lead: a send
queued offline and refused on reconnect was dropped by the background drain
with nobody listening, so the remembered choice kept showing. The in-memory
`togetherVisibilitySent` store is gone. The controller now publishes
`pendingVisibility` from the persisted outbox (the last queued `visibility`,
as consent's intent is overlaid), and the segment shows that, else the
server's `audience`, else no choice. It survives minimise and restart, and a
change dropped later leaves nothing behind. New controller assertions fail on
the old code.

**Inspector Brad (29 Oct, sweep on `9611f0e`).** One medium lead: an accepted
Who can join left the outbox before the closing refresh brought the new
audience back, so the segment flicked to the stale value (or stayed there if
the refresh failed, or went blank on an older server). The drain's success
branch now records the accepted audience in the durable checkpoint
(`own.audience`) and the published snapshot, as consent and delegation are
recorded; `accept()` keeps it when an older server's snapshot leaves
`audience` out, and `withIntent` overlays it the same way. A server that
reports `audience` always wins. New controller assertions fail on the old
code.

**Inspector Brad (29 Oct, sweep on `4aa5fd7`).** One medium lead: Online
"on for everyone" included partners who had finished (still in the roster,
status `saved`/`finalizing`/`finished_empty`), and the server's
`scopedConsent` refuses the whole list (`400 INVALID_PREVIOUS_CONSENT`), so
the switch kept flipping back. `sharingPeople` now flags them `finished`
(colours unchanged); they get no chip, turning a switch on leaves them out,
the previous-values list sent only ever names partners still training, and it
is sent only when the tap changed previous values. Nearby has no status and
is unchanged. New model tests fail on the old code.

**Inspector Brad (29 Oct, sweep on `99fecad`).** (1, medium) The joining
defaults effect in `TogetherCloudContainer` still granted to every new
participant and kept any finished partner already on the list, so a late
joiner's defaults were refused whole. Both the newcomers and the existing
list are now filtered to participants with `status === "active"`. (2, low) With
every partner finished, `recipients` was empty and the sheet and live card said
"Nobody else is here yet", hiding the switches. The empty state now comes from
a new `alone` flag (nobody at all). When everyone else has finished, numbers
and previous values can still be switched off but not on (there is nobody to
grant to); fill-in stays live. Both tests fail on the old code.

**Inspector Brad (29 Oct, sweep on `d2f6a4e`).** (1, medium) An Online
athlete who had finished their own workout still got Together settings' live
card while the session shared on for others, and every tap was refused
(`scopedConsent` and `delegation` both need the actor `active`).
`useLiveTogetherSharing` now treats an Online session as live only while this
athlete's own status is `active`. (2, low) The refusal notice outlived Done and
came back on every open; `useTogetherSharing` now exposes `dismiss()`, which
both containers call from the sheet's Done/close. Both tests fail on the old
code.

**Inspector Brad (29 Oct, sweep on `9392d2e`).** (1, medium, backend) Once
`visibility()` stopped writing `expiresAt`, nothing ended the listing for apps
built before PER-60 ("for 15 minutes"), so a session stayed in friends/venue
discovery until it ended. New nullable column `together_sessions.listed_until`
(migration `20261029120000_together_listed_until.sql`, idempotent, with a
rollback): `visibility()` stores the deadline sent, capped at the session's
`expiresAt`, and `discovery()` lists only while it is null or in the future,
returning it as the listing's `expiresAt`. The session's own lifetime is still
untouched. The host's snapshot now also carries `endsAt` (the session's
`expiresAt`, server clock; null for partners), and the app sends that back as
the deadline so the new Who can join lists for the whole session without
trusting the phone clock; against a server without `endsAt` it falls back to
now + 2h. (2, low) The Together settings live card now shows the same refusal
notice as the sheet (`TogetherSharingRefused`, extracted). The card's hook
state goes with the screen, so leaving clears it. Needs the migration and a
core deploy before the app relies on `endsAt`.

**Inspector Brad (29 Oct, sweep on `558f870`).** (1, medium, backend) A
lapsed `listed_until` hid the session from discovery but still let someone
holding the session ID join (or ask to), since the audience branches of
`requestJoin` and `approveJoin` only checked `audience` and `live()`. Both
now also require the listing to be open (`listed()`: null or in the future).
Invites still admit. A session-code request has no invite, so its approval
goes through the same audience branch: after an older app's listing lapses it
is refused, as the whole session used to be. Open, not from this PR:
`approveJoin` already refused a code request for a `private` session, despite
the "code opens private sessions" comment in `requestJoin`. (2, medium) The
start-as-Partners effect called `sendVisibility` from its first render, whose
`state.snapshot` predates `hostWorkout()`, so it sent now + 2h instead of the
server's `endsAt` and the listing lapsed halfway through. `sendVisibility`
now reads `p.cloud.getSnapshot()`. Both tests fail on the old code.

**Inspector Brad (29 Oct, sweep on `767d524`).** (1, medium) Online fill-in
was the one switch `cloudSharingWrites` compared with the server value rather
than what was shown. With a stale optimistic base still showing fill-in on
after `approveJoin` turned it off for everyone already in, an unrelated chip
tap sent `delegation(true)` and granted the newcomer fill-in. It now writes
only when the tap changed it (`target.logging !== before.logging`) and the
server differs. Test fails on the old code.

**Inspector Brad (30 Oct, sweep on `c989d3c`).** (1, medium) The live card's
Nearby `stillCurrent` was `mounted.current && p.lobby?.shared === shared`;
`lobby.shared` is fixed, so it meant only "still mounted". Leaving Together
settings while `setConsent` was in flight granted previous values but skipped
`publishPrevious`, its only caller, so the partner's Prev stayed blank. The
mounted check is gone; `applyNearbyConsent`'s workout, account and grant
checks already stop a stale publish. Test fails on the old code.

**Inspector Brad (30 Oct, sweep on `a97f7c4`).** (1, medium) The `listed()`
gate added to `approveJoin` in `767d524` also caught session-code requests
(stored with no invite, so approved through the audience branch): after an
older app's listing lapsed they could never be admitted. `approveJoin` no
longer checks the listing; only `requestJoin`'s session-ID branch does, and
the host approving a request is their choice. Not fixed here, already on
main: `approveJoin` refuses every code request for a `private` session (and a
non-partner's for `friends`). Needs the request to record that it came by
code (a column, so a migration); fixed in #515 (`via_code`), merged into
this branch on 30 Oct.

**Not verified.** Nothing on a device or simulator.

### 2026-10-26 — Together UX pass PR 3: leaving, ending and finishing (PER-60, branch `claude/per-60-together-finish`)

Third of four UI PRs ([canvas](https://claude.ai/artifact/VBc4WTCmYuT5uJ1V6GyqSM)
rows 3, 3b, 3c: `Leave`, `Finish`, `Summary`; plan and canvas differences on
[PER-60](https://linear.app/evans-software-solutions/issue/PER-60), 26 Oct).
Mobile only, no backend change. One JS-only dependency added:
`react-native-body-highlighter` 3.2.0 (MIT, react-native-svg; also in the Jest
transform list).

**Row 3.** The strip's Leave (guest) / End (host) opens `TogetherLeaveSheet`
(one sentence, Stay / Leave or Keep it live / End session, `TogetherBtn`
`ember` confirm) instead of the lobby settings sheet. Nearby: Leave sends the
`leave` closure, End `save_own`, then `lobby.cancel()`; Online: both call
`stopSharing` (the server ends sharing for everyone when the host calls it).
The unsent line counts sets still sending / not sent in
`useTogetherPartnerOutbox` (new `unsent()`). Afterwards the workout is plain
solo: Nearby `sharing: "local-only"` without a recovery state, or Online
`continuation: "solo"`, renders no Together row; a recovering workout keeps its
row so review stays reachable. `TogetherToast` (3.5 s, `useTogetherToast`)
says "You left Brad’s session. Your 6 sets are here." / "Live session ended…";
partners get "Brad ended the live session…" when the host's `save_own`
closure arrives (Nearby, closures seen at mount are ignored) or an Online
snapshot moves from live to `state: "closed"` + `continuation: "solo"` (being
removed keeps `state: "active"`, so it doesn't read as the host ending; the
host's name is remembered because a closed snapshot lists only you).

**Row 3b.** `TogetherFinishChoicePresenter` is the canvas sheet: "Finish
workout?", one line, Finish for all / Finish just for me (discard and Keep
training removed). Rating and discard screens unchanged; routing unchanged.

**Row 3c.** `SessionSummaryPresenter` is the full-screen pager on
`react-native-reanimated-carousel` (sideways pan only via
`activeOffsetX`): Totals, Muscles worked, Exercises (6), Volume (top 5),
Personal records (hero for one, list of 3 + "more"), Trained together; pages
without data are hidden (`summaryPages`). `WorkoutDetailsPresenter` is its own
scroll-down view of the same `WorkoutSummaryModel` (so history can open it):
totals strip, per-exercise Set/Weight/Reps/1RM/Vol, notes, record sets gold ★.
Pure logic in `domain/services/workoutSummary.ts`: `muscleShare` (n3b_shade:
primary 1.0 / secondary 0.5 per completed set, share %, levels at
0.75/0.5/0.25, slug map, a11y label), `resolveMuscles` (cached exercises carry
catalogue UUIDs: mapped through the `muscle_groups` reference list, labels as
fallback), `buildWorkoutSummary`, `recordSetIds` (server `setId`, else best
set). `MuscleMap` draws both figures, unworked regions `$bodyMapIdle` (new
token #2A2F3F), head `$surface4`, hair hidden. Records come from the server
response only. The rating container passes `rating` and the Together roster
(`togetherRoster`) to the summary as route params, since the live session has
closed by then. Share is not built (needs a native build).

**Canvas differences (on PER-60):** no Start row after leaving (a
Together-bound workout cannot host again); the unsent sentence says the set
won't be sent rather than "stays in your workout"; no Share button; cardio-only
Totals leads with distance; 1RM shows "—" above 10 reps (`estimateOneRepMax`)
where the canvas extrapolates; long muscle legends wrap instead of truncating.

**Verified.** Mobile Jest 649 suites / 8,689 tests, coverage
96.2 / 92.14 / 96.1 / 97.6 (gate 90); new files 93–100 %. `tsc` clean,
`expo lint` 0 errors, prettier clean. Unit: `muscleShare`, slug map, bands,
`resolveMuscles`, `recordSetIds`, `summaryPages` (4 solo pages, 6 Together +
record, hidden pages). Presenters: every summary page, hidden/empty, one vs
several records, lb, cardio, dots/tap navigation; both sheets with and without
unsent sets; finish choice is two buttons. Containers: Nearby and Online
leave, end, failure, host-ended partner toast (and not on removal or an old
closure), recovering row kept, unsent warning from a real queued fill-in;
finish for all / guest finishes own (existing, plus two-button assertion);
summary params and malformed params. Screenshots (PR 1/2 harness, 440 × 920
dark, 58 pt band, onLayout shimmed for the pager) next to canvas crops in
`specs/milestones/TRAIN-TOGETHER/evidence/ui-2026-10-26-per60-pr3/`.

**Brad's review (26 Oct, same day).** (1) The first screenshots faked the
drawer: the harness mocked gorhom flat and I drew a frame round it. The
harness now draws gorhom the way `BottomSheet` configures it (0.6 backdrop,
24pt top radius, handle, snap height or content), and was also missing RN
Web's `position:absolute` rule, so the backdrop and the Finish button fell out
of place; and it now renders the reorderable list's rows (jsdom reports no row
heights). The leave and finish sheets use a new `BottomSheet`
`height="content"` (gorhom dynamic sizing) instead of guessed percentages,
which would have clipped on small phones. (2) Every exercise row had an opaque
`$bg` block (`dragBlock`, from #429), which cut the screen glow off behind
the list: it is now opaque only while a drag has collapsed the rows. (3) The
upper back shading on the leg-day muscle page came from muscle groups I
invented for the harness (Romanian deadlift with `back` secondary, which the
`n3b_shade` slug map sends to upper and lower back); the fixture is now
legs-only. (4) The Persistence mark is the real logo (`PLogoMark`, the app
icon's paths, shared with `PLogoDrawLoader`) and centred on all six pages.
(5) Share is on every page and on Workout details, sharing the page as text
through React Native's `Share`; sharing it as an image needs
`react-native-view-shot` + `expo-sharing` and a native build:
[PER-99](https://linear.app/evans-software-solutions/issue/PER-99).
The active workout's own header and Finish button are the shipped port and
still differ from the canvas phone (not changed here). Mobile Jest after the review: 649 suites / 8,696 tests, coverage
96.2 / 92.14 / 96.11 / 97.6; tsc, lint, prettier clean.

**Inspector Brad (27 Oct, `e435cdf1`).** Fixed both leads from the sweep on
`a2da879` and the three open notes from the earlier sweep. (1) `resolveMuscles`
read raw `muscle_groups.name` values, which are capitalised in the catalogue
(`Chest`, `Hip Flexors`, `Abs`), so with no cached labels the Muscles page
vanished; names and labels now go through `MUSCLE_GROUP_CATALOGUE_NAME`
reversed (`Abs` → `core`), plus `Obliques` → `core` and `Lower Back` → `back`.
(2) The pager keeps the page by kind, not index, and `scrollTo`s when records
land and insert a page. (3) Online guests kept no roster after the host's
Finish for all (a closed snapshot lists only the caller): the Online container
records the live roster (`ui/state/togetherRosterSeen.ts`, memory only) and
`togetherRoster` falls back to it for the same session. (4) `unsentFor` counts
only partners still in the session, so the warning can't name "Athlete 0".
(5) Workout details shows Time / Distance for exercises with no weight or reps,
and the details share text reads them. Each new test fails on the old code.
Mobile Jest 649 suites / 8,704 tests, coverage 96.21 / 92.15 / 96.12 / 97.61;
tsc and lint clean. No screen in the evidence set changed.

**Inspector Brad (27 Oct, sweep on `7d8069e`).** The five fixes above held;
one low lead. The server stores sets under its own ids, so `recordSetIds`
nearly always falls back, and it ranked 1/3/5/10RM records by Epley: 100 × 3
and 90 × 8 starred the 8-rep set for the 3RM. The fallback now matches the
server's `repMaxTypeForReps` (exactly N reps, ranked by weight), and a record
no completed set could have earned gets no star. The new test fails on the old
code.

**Inspector Brad (27 Oct, sweep on `90048f2`).** Two low leads. (1) Nearby
Leave or End cancels the lobby, which empties its seats, so the summary lost
Trained together. `togetherRosterSeen` now holds either transport's roster:
`TogetherLobbyContainer` records the seats and published names while the
lobby is hosting, joined or reconnecting, and `togetherRoster` falls back to
them for the same session (`cloudRosterSeen` is now `rosterSeen`). (2) Cardio
records never got a ★ (`TimedSets` didn't pass `record`), and `best_time` ranked
the longest duration. It now takes the shortest duration among sets that
covered a distance, matching the server's `candidatesForSets` and
`isBetterRecordValue`, and the Time cell turns gold with ★. Each new test
fails on the old code.

**Not verified.** Nothing on a device or simulator: the carousel's gestures and
the body map on native are untested.

### 2026-10-24 — Together UX pass PR 2: partner view (PER-60, branch `claude/per-60-together-partner-view`)

Second of four UI PRs ([canvas](https://claude.ai/artifact/VBc4WTCmYuT5uJ1V6GyqSM)
row 2, `Partner.dc.html`; brief and plan on
[PER-60](https://linear.app/evans-software-solutions/issue/PER-60), 24 Oct).
Mobile only, no backend change.

**What changed.** The strip avatars are the tabs between your workout and
each partner's ("Show my workout" / "Show <name>’s workout", selected state,
26 pt faces with 9 pt hit slop = 44 pt). A partner's workout no longer
replaces the screen: `TogetherLobbyContainer` / `TogetherCloudContainer`
call `children(row, partnerView)` and `ActiveSessionPresenter` swaps its
list for `partnerView` (same `SessionHeader` and strip, no Finish button),
so your own avatar is the only way back. `TogetherPartnerPresenter` is
rebuilt on `SessionExerciseCard` + `SetLogger`: per plan exercise the logged
sets, then an empty row for every planned set (`targetSets`), plus rows the
viewer adds; exercises outside the plan are appended. Fill-in on
(`togetherPartnerAccess`: numbers grant + fill-in grant + a live revision;
Online also checks `allowPartnerLogging`): rows are editable at once and a
set is sent (`upsertSet`, against the shown revision) when reps and kg are
both filled and a field blurs, or Prev is tapped; drafts drop when the
logged values or the grant version change. Partner rows carry the canvas
status dot (saved · sending · not sent · not logged). Numbers private: the
canvas card and per-exercise progress bars in the partner's ring colour.
Info bar under the strip on every partner view (`$infoDim` / `$infoBorder`
tokens added). New optional props, unused by the solo path:
`SessionExerciseCard` `partner` / `readOnly` / `caption` /
`syncStateBySetId` / `onCommitSet` (and `onTapExercise` optional);
`SetLogger` `syncState` / `onCommit`. The Log-for / Mine / Save set for /
Add set for / Back to my workout code and its tests are gone.

**Canvas differences (listed on PER-60):** copy uses names, not the canvas's
"her"/"He"; no delete × on a partner's set (Nearby delegation accepts
`upsertSet` only); no rest button on a partner's exercise; status dots on
partner rows only (own rows unchanged); the caption is "N sets" (the shared
plan has no rep range); a partner without a display name reads "Training
partner" in the bar while the Online strip says "Athlete N".

**Verified.** Mobile Jest 643 suites / 8,601 tests, coverage
96.15 / 92.07 / 96.02 / 97.56 (gate 90); `TogetherPartnerPresenter` 98.4 %
statements, `SessionExerciseCard` / `SetLogger` 100 %. `bun run typecheck`
clean, `expo lint` 0 errors, prettier clean. Presenter tests cover own view
(ActiveSessionPresenter swap), partner editable, read-only with numbers,
private, no previous values, planned-only rows, sending / not sent / retry,
Add set, revocation mid-edit. Container tests (Nearby and Online): select a
partner and return by your own avatar, edit a partner's planned set, refusal
and locked rows when fill-in is revoked mid-view. Screenshots in
`specs/milestones/TRAIN-TOGETHER/evidence/ui-2026-10-24-per60-pr2/`: app
(PR 1 harness, 440 × 920 dark, 58 pt band) next to canvas crops (the
artboard template expanded statically and shot with headless Chrome, since
the canvas page needs a claude.ai sign-in) and the v2 screen from main.
Phone 3 (Mia · added sets, sending / not-sent dots) is interaction state:
covered by tests, no screenshot.

Inspector Brad's sweep of 487378a (3 leads, all fixed): Nearby
`requestDelegatedSet` resolves once the intent is published, and the owner
rejects it later if its revision moved on, so a quick second set could show
a green Saved dot for a value the partner never got. A partner set is now
"Sending" until the projection echoes that set id with the sent values,
and "Not sent" when the revision advances without it; only one set per
partner is in flight, the rest queue and go out against the revision after
the echo. A correction typed while a set was sending was dropped when the
echo replaced the draft; the draft is now re-based on the echo and its
queued commit sent next. Empty rows always took the first pool ids, so a
partner logging their own set unmounted the row being typed into; rows with
a draft or a delivery state keep their place and an untouched row goes
instead (row ids are also made unique if `randomUUID` ever repeats). Mobile
Jest after the fixes: 643 suites / 8,605 tests, coverage
96.14 / 92.08 / 96.01 / 97.55. Second sweep of 28211ee (2 leads, both fixed):
Online's partner grant `version` was the partner's `ownRevision`, so every
echo (ours included) changed it and drafts bound to it vanished: a queued
set or a correction was silently dropped. Drafts no longer carry the grant
version (they are cleared when fill-in is lost) and Online's partner grant
version is `delegationGeneration`. A Nearby intent the owner drops without
moving its revision (grant version mismatch, failed consume) left the set
Sending and blocked the queue; a set in flight now ends Not sent when the
grant version changes or after `PARTNER_SET_TIMEOUT_MS` (15 s), and a late
echo of exactly the sent values turns it Saved. Mobile Jest 643 / 8,609,
coverage 96.15 / 92.08 / 96.02 / 97.56. Third sweep of 555997b (4 leads, all fixed): a
queued set died with the partner view when the viewer tapped back to their
own workout (the queue lived in the presenter); the delivery engine
(drafts, queue, in-flight set, timeout, failed sends, added rows, row ids)
is now `useTogetherPartnerOutbox`, owned by the Lobby and Cloud containers
for every partner, so the presenter is pure and sets keep going across tab
switches (reset on an account change). A send refused on a network error
kept no sent values, so an Online outbox retry that landed stayed Not sent;
it now records them like the timeout. A draft that landed as typed stayed
hidden and could resurface if the partner removed or reverted the set; it
is deleted on the echo. ADD SET counted toward `targetSets`, so a partner
logged past the plan cost a dead tap; added rows now go on top of what is
on screen. Mobile Jest 643 / 8,614, coverage 96.14 / 92.05 / 96.01 / 97.55. Fourth sweep of 53f8e3a (3 leads, all fixed): a correction to a logged
set failed as soon as any unrelated snapshot change ran the echo check
(the old values still showing is normal before it lands), then the next
queued set went out against the same revision; only a revision move, a
grant change or the timeout end a send now. Every blur commits, so a row
with only reps queued, showed Sending and cleared an earlier Not sent line;
incomplete rows are not queued. Partner state outlived its session; the
outbox now resets when the snapshot goes away or the account or session id
changes. Mobile Jest 643 / 8,617, coverage 96.14 / 92.06 / 96.01 / 97.56. Fifth sweep of d0a1a6d (3 leads, all fixed): an Online reconnect hides
every partner's grant and numbers, which the outbox read as fill-in revoked,
deleting drafts and failing queued sets; drafts now clear only when the
partner's grant is in view and fill-in is off, and while their data is
hidden the queue waits (the in-flight set keeps its timeout). The error
line is now derived from any row showing Not sent, so a late echo that
clears the last one clears the line. While fill-in is on, a Not sent dot
whose typed values are no longer shown (the partner changed that set
since) is dropped. Mobile Jest 643 / 8,620, coverage
96.15 / 92.07 / 96.02 / 97.56. Sixth sweep of cec600e (1 lead, fixed):
a Nearby consent event purges the partner's projection before the new one
arrives, so for one snapshot the grant was in view with no projection and
read as revoked, wiping drafts and failing queued sets. Revocation now
follows the grant itself (numbers or fill-in off, or the container's gate),
not whether the projection has landed. Mobile Jest 643 / 8,621. Seventh
sweep of b4356d6 (2 leads, both fixed): the Online partner view could
outlive the strip (snapshot cleared after a failed resume) or the partner
(they left), leaving no avatar to get back to your own workout or Finish;
it now renders only while that partner is in the snapshot and the
selection resets when they are gone. A focus-and-blur with nothing typed
queued the row and showed Sending; a commit without a draft is ignored.
Mobile Jest 643 / 8,623, coverage 96.15 / 92.07 / 96.02 / 97.56. Eighth sweep of 76d3d11 (1 lead, fixed): Online clears its
snapshot on any AppState change away from active (a notification shade
swipe), so the outbox's session reset fired twice and dropped drafts and
queued sets inside the same session; it now resets only on an account
change or a different non-empty session id. Mobile Jest 643 / 8,625.

**Not verified.** Nothing on a device or simulator.

### 2026-10-23 — Together UX pass PR 1: join, hub and create (PER-60, branch `claude/per-60-together-join-hub-create`)

First of four UI PRs implementing the signed-off journey design
([canvas](https://claude.ai/artifact/VBc4WTCmYuT5uJ1V6GyqSM) rows 1, 1b, 1c;
decisions on [PER-60](https://linear.app/evans-software-solutions/issue/PER-60)).
Mobile only, no backend change.

**Hub.** `TogetherHubPresenter` is Start a session / Join a session over the
reviewed partner list; the passive nearby list, "No sessions nearby yet" copy
and "Choose workout" are gone. `TogetherHubContainer` no longer reads
`discovered`; it loads partners' Online sessions (`cloud.friends()`, bounded
page walk in `loadPartnerSessions`) on focus and pull-to-refresh and passes
them to `TogetherPartnersPresenter`, where a hosting partner's row reads
"Training now · n of 4 · Online" with Join (Full at 4). Partner rows show
"Partners since <month>" from the accepted relationship's `updatedAt`.

**Join.** `TogetherJoinContainer` rebuilt on pure presenters:
`TogetherJoinPresenter` (code + scan card; Sessions you can join with
searching / found / nothing found / can't search / unavailable), `TogetherJoinConsentPresenter`
("Join this workout", cold-start note, Join and start / Ask <host> and start)
and `TogetherJoiningPresenter` (Connecting / Waiting for <host> to let you in).
Opening the screen starts `lobby.browse()`; `lobbyController.browse()` now
stops the radio after `BROWSE_DEADLINE_MS` (30 s) and keeps the results
listed (`snapshot.searching` false, phase stays `browsing`, selection still
allowed; a stale listing is refused at `selectDiscovered` as before).
Pull-to-refresh searches again; leaving the screen cancels a search. No mode
choice: the link, QR or row carries Nearby or Online. Joining adopts the
plan automatically (append over logged sets, replace an empty draft) and
opens the workout. `together/join` links are carried through sign-in by
`usePendingTogetherJoin` (AuthGate stash + redirect, mirroring coach invites)
and cleared by the join screen.

**Create.** `useTogetherSettings` (per-account AsyncStorage defaults:
Nearby + Training partners; the settings screen and hub cog land in PR 4)
presets `TogetherStartSheet` (row 1b: How you connect radios, Who can join
segment with Open nearby disabled under Online, Wi-Fi-off state with Open
Settings / Try again) opened by Start on the solo strip inside
`TogetherLobbyContainer`; a local start that reaches `hosting` opens the
invite sheet once (`TogetherInvitePresenter`: QR, mode line, Share code);
Online hands over to `TogetherCloudContainer` as before. The strip
(`TogetherWorkoutRow`) is avatars as tabs (primary / info / success / gold
rings) · status ("Waiting for people · 1 of 4", "In sync · N training") ·
Invite (host) · End or Leave · settings cog; a non-partner request renders
`TogetherJoinRequestBar` (Let in / No) under it, for Nearby and Online.
`TogetherStartContainer` is Pick a workout (today's programme first, from
`useGetHome`) → Start a shared session (`TogetherStartSessionPresenter`,
mode and audience asked once; an open solo workout skips the picker and
keeps its sets). The workout-detail Start row pushes that screen with the
workout selected. `TogetherLobbyPresenter`'s in-session join branch is no
longer reachable; it stays for the hosting/sharing states until PRs 3–4.

**Fidelity pass (same day, after Brad's review of the first screenshots).**
Every row 1/1b/1c screen was re-measured against the canvas stylesheet
(`.body`, `.card`, `.lrow`, `.av`, `.btn`, `.ibtn`, `.input`, `.opt`, `.seg`,
`.strip`): the hub now renders the canvas Training partners card itself
(`TogetherHubContainer` loads partners and their Online sessions; the
reviewed partner screen is unchanged and reached from a row or the My code
button, which the Train hub chrome shows for the Together segment in place of
the duplicate segment title); new `TogetherBtn` (52/44 pt primary · soft ·
ghost · quiet) and `TogetherBackButton` (44 pt, 10 pt radius) replace the
foundation `Btn`/`IconBtn` where the canvas differs; list avatars use the
neutral `.av` style; the code field is 48 pt mono with a 2 px tracking;
screen gaps are 16 (join, consent) and 14 (create); footers end at 30 pt; the
invite QR is 200 pt in a 14 pt white box. Brad then pointed out the glow the
first fidelity pass had missed: the live canvas version paints every phone with
`radial-gradient(90% 40% at 50% 12%, primary 9%, transparent 70%)` over `bg`
(an earlier saved copy of the canvas had no such rule, which is why the first
pass reported none). That is now the foundation `ScreenGlow` primitive, an
absolute `react-native-svg` ellipse behind the content, placed on the join,
consent, joining, pick-workout and session-setup screens, the Train hub root
(so every Train segment, not only Together) and the active-session root (so the
Together strip and solo workout share it). Evidence re-captured at 440 × 920.

**Box-by-box audit (same day, after Brad's second review: "you've still not
fixed the spacing").** The stylesheet audit could not see the real bug because
the values in code were right; every PR 1 screen was therefore measured element
by element against a static render of the live canvas artboards (`Main`,
`Start`, `StartIdle`) in the screenshot harness, then re-measured after the
fix. Root cause: `Card` sets `padding` as a Tamagui prop, which wins over a
`style` padding, so every list card (hub, join, pick) rendered with zero inset
(avatar flush left, Join flush right). `Card` now takes `padX` / `padY`. Also
fixed in the pass: 12 pt copy at a 16 pt line height (canvas 17); the 44 pt
code / empty / failed / Wi-Fi buttons styled as the small row action instead of
the canvas `.btn` (`TogetherBtn size="md"`: 15 pt label, 14 pt radius); the
Start sheet's pinned footer (the canvas sheet ends on its own button, 14 above
and 28 below; `BottomSheet` gained `contentPadding`, the Together sheets size to
the canvas at 59 / 66 / 55 %); the strip 8 pt too low under the header; avatar
initials (`togetherInitialsSize`: 10 / 11 / 13 / 24); the 22 pt and 32 pt
titles without their line heights; "Pull down to refresh" as a 44 pt tap
target; the segment copy gap; the 16 pt spinner and step marks. After the fix
the hub, join (all states), consent, joining, pick, setup, the Start sheet and
the strip match the canvas within 1–2 px. Canvas content the data cannot draw
yet is listed on PER-60 (consent "The plan" rows and start time, workout name on
Online rows, the 7-character session code, the row 4 settings controls).

**The four data gaps, done on this PR (2026-10-24, Brad: "I want them done
on this PR so we don't lose them").** Core: `GET /together/discovery` returns
`workoutName`, `startedAt` and `plan` rows (host exercise definitions, target
sets × reps); new `GET /together/preview` (invite token or code, discovery
rate limit; own / ended / unknown → 404); `together_sessions.code` (migration
`20261023120000_together_session_code` + rollback, unique while active,
minted on create from an alphabet without 0/O/1/I, returned on create and in
the host's snapshot only); `POST /together/join-requests` takes `{ code }` as
a credential (partners auto-admit, others pend); `GET /social/blocks`. Mobile:
`planDetails.ts` (code mint/normalise/format, plan rows from the live workout,
`startedAgo`); the signed Nearby summary and invitation carry `startedAt`,
`plan` and `code` (optional on read, strict when present); `host()` takes the
details, `selectCode()` resolves a typed code against discovered hosts; the
Join container tries Nearby first, then `cloud.preview({ code })`, and joins
Online with `{ code }`; a pasted Online link previews into the consent card.
Consent shows "N of 4 · started 18 minutes ago" and "The plan"; the invite
sheet shows the code in 28 pt mono; hub and Join rows carry the workout name.
Together settings: store v2 adds sharing defaults (numbers on, previous on,
fill-in off), applied once per newcomer in local and Online sessions (and to
everyone on a fresh join); new `/(app)/together/settings` and
`/(app)/together/blocked` screens; the hub gets the canvas settings button.
Not done: the live in-session card on the settings page (row 4 phone 4). Brad's
follow-up review (same morning): the settings switches are now
`TogetherSwitch`, the canvas `.sw` control drawn in tokens (51 × 31, 27 pt
thumb) instead of the platform `Switch`, so they read as toggles everywhere;
and the screenshot harness now pins the 58 pt status-bar inset the device
gives `useSafeAreaInsets`, so the evidence shows the canvas safe band instead
of the back button on the top edge. The app code already used the inset. Inspector Brad's sweep of 9464a7f (5 leads, all fixed): the default
sharing grants read the store before `rehydrate` had loaded the account's
record, so the shipped "numbers on" could be granted against a stored "off";
the store now carries `hydrated`, the Lobby and Cloud containers grant only
when `userId === account && hydrated` (Cloud rehydrates itself), and the
settings screen rehydrates and holds its switches until the read lands. A
cold-start QR left the pending link stashed when the Together gate was
locked, so AuthGate bounced the user back to the join screen; the stash is
consumed on landing regardless of the gate. Picking an expired Nearby row
(`discovery-expired`) matched the radio-off regex and showed "Wi-Fi is off";
selection errors now keep the list usable with "That session is no longer
nearby. Search again." Second sweep of 9d83d98 (3 leads, all fixed):
cancelling a pending Online join ran the lobby branch first because the
join screen's own nearby search leaves the lobby browsing, so the server
request was never withdrawn and a host could still let in someone who had
walked away; `cancelJoin` now runs first when the request is pending. The
Online default-grant "untouched" check ignored consent versions, so an
athlete who revoked numbers before logging had them re-granted on remount;
a non-zero consent version now counts as a choice. "keeps your N logged
sets" counted the empty planned rows the session service creates; both
strips count completed sets only. Third sweep of 55a3306 (3 leads, all
fixed): a custom exercise name over 120 characters failed the mobile row
schema and so blanked every partner's whole discovery page and the preview;
the server now clamps plan-row names to 120. Nearby summaries live 15 s but
the browser probed each host once, so a host found early dropped off before
the 30 s search ended and anything left after the radio stopped went stale
within 15 s; the browser now re-probes a host 5 s before its summary lapses
while searching, and after the deadline the controller drops rows as they
expire instead of listing an unjoinable session. `preview` now applies the
same invite rules as `requestJoin` (consumed, friends-only), so a forwarded
or used link shows nothing to someone who cannot join. Fourth sweep of
16dfaca (1 lead, fixed): a refresh probe shared the first-contact fail-fast
path, so one host leaving before Nearby reported it lost ended the whole
search; a failed refresh now drops that host's row only and the search
carries on, while an unreachable first contact still ends the generation.
Fifth sweep of a7bd036 (1 lead, fixed): a refresh probe that timed out or
was lost unbound left its native socket trying for up to 30 s, and a late
`connected` could bind to the next host's probe and knock that host off the
list; the slot now stays reserved after an abandoned refresh probe until
the late connection arrives and is dropped, or the native connect deadline
passes. A rejected connect leaves no socket and moves on at once. Sixth
sweep of e8eb58e (1 lead, fixed): a reservation only ended on a late
`connected` or the 30 s deadline, so a socket that failed fast (host closed
the app) still froze probing; a closing event for a socket the browser did
not close itself now frees the reservation, or fails an unbound probe at
once without the 5 s wait. Android's error-then-disconnected pair counts
once.

**Verified.** Mobile Jest 643 suites / 8,590 tests, coverage
96.14 / 92.07 / 96.06 / 97.55 (gate 90); core unit 408 files / 5,667 tests,
coverage 98.1 / 94.32 / 97.74 / 98.1 with the session-code migration applied
in every harness; typecheck clean; `expo lint` 0
errors; prettier clean. New presenter tests cover every join/sheet state
(hidden and empty included); container tests cover search-on-open, the 30 s
stop keeping results, refresh, link/row selection, consent → connecting →
admitted → plan adopted, cancel, cold-start stash, Wi-Fi failure, hub Online
sessions, start presets and the detail route; `lobbyController` has deadline
cases; AuthGate has the together/join stash cases. Screenshots of every
changed screen (real presenters through React Native Web + Tamagui, dark
theme, Geist, 402×874) are in
`specs/milestones/TRAIN-TOGETHER/evidence/ui-2026-10-23-per60-pr1/` for
comparison with the canvas phones; the harness lives in the session
scratchpad, not the repo.

**Not verified / flagged on PER-60.** Nothing on a device or simulator
(the unsigned simulator build cannot open the Together gate, see memory).
Canvas differences carried as assumptions: no short
session code exists (the field takes a link or code; the invite sheet has
no 7-character code); nearby discovery carries the host's user id only, so
non-partners show the workout name; the consent card omits "The plan" rows
(the plan arrives after admission); "Can't search / host nearby" come from
the native discovery/advertising failure codes, not a radio-state API;
partners' Online rows have no workout name. `TogetherLobbyContainer`
whole-file coverage is 80 % statements after the rework (the retained
hosting/sharing paths); the aggregate gate holds.

### 2026-10-22 — Set weight/distance bounded at the validator after a prod numeric overflow (Sentry PERSISTENCE-BACKEND-8, branch `claude/set-value-bounds-backend`)

Prod `POST /sessions/record` 500'd three times 20:40–20:50 UTC with Postgres
`22003 numeric field overflow` on the `exercise_sets` insert. The Lambda's
CloudWatch `[api:error]` line carries the bound params: set 3, 9 reps,
`weight_kg = 35532` — a fat-fingered weight against `numeric(6,2)` (max
9999.99; `distance_meters` is `numeric(8,2)`, max 999999.99). No validator
bounded either column, so the row reached Postgres, the 500 was classified
retryable by the mobile sync queue, the 3-attempt budget burned in ten
minutes, and the session is stranded in that user's `/sync-failed`. Mobile
Sentry PERSISTENCE-MOBILE-2 fired at the same second (device, city and app
build are on that event); the app never calls `setUser`, the backend attaches
no user context, and the transaction rolled back, so the account is not
identifiable from telemetry.

Fix (backend only, mobile input caps deferred): shared `weightKgSchema` /
`distanceMetersSchema` in `sessions/sets/setValueSchemas.ts` — numbers
`0..9999.99` / `0..999999.99`, strings bounded to the column's integer digits
AND two-digit scale (Postgres rounds before the precision check, so
"9999.995" carries to 10000.00 — Inspector Brad lead on #510) —
applied to self + on-behalf `sessions/record`, set create and set update.
Oversized input is now a 422 at the edge (permanent to the sync queue on the
first attempt) and the repository never opens a transaction for it. Together
already bounds `weightKg` in `together/types.ts`. Same class of gap remains on
the int4 set columns (`reps`, `duration_seconds`, `rest_after_seconds`) and
the `rpe` 1–10 CHECK.

Verified: prettier clean; typecheck + lint clean; build 14/14; core `CI=1`
408 files, coverage 98.11 / 94.35 / 97.85 / 98.11; new cases on all four
handler test files (oversized / negative / non-numeric / empty → 422 with the
repository untouched; boundary values still 201/200). Not verified: against
a real Postgres; the mobile `/sync-failed` entry for that user still needs
the set edited and re-sent once this deploys. PERSISTENCE-BACKEND-6/-7 are the
previous-values failure already fixed by #502/#505 and can be resolved.

### 2026-10-19 — Blue Light Card web offer: Stripe subscription rail, Tradedoubler reporting, gated page (PER-3, branch `claude/per-3-blc-web-offer`)

Brad chose to price the Blue Light Card (BLC) member offer on the web rather
than through Apple offer codes (Linear PER-2: a 20 % discount via Apple nets
~£5.35 on a £13.59 month after Apple, commission and network fees; via web
Stripe ~£10.60, above today's £9.91 full-price in-app net). Review, margin
model, gating/tracking design and the Claude Design brief live in Linear
project "Awin / Blue Light Card discovery" (document "Blue Light Card via
Tradedoubler Grow — review, economics and recommendation"); no partnership
spec is kept in the repo. spec-29 AC 3.1a records the partner-offer web rail
as the exception to "individual tiers are IAP-only".

Backend (`application/blc/`, `application/tradedoubler/`): `POST
/blc/code/check` (public, rate-limited, neutral `invalid_code`), `POST
/blc/checkout` (Bearer JWT, honeypot + Turnstile + rate limit as founding;
promotion code must belong to the coupon in `BLC_STRIPE_COUPON_ID`; refuses
admin/coach/soft-deleted accounts and any live paid `user_subscriptions` row;
Stripe Checkout `mode: subscription`, full-price Prices by lookup key
`web_premium_monthly` 1699 / `web_premium_annual` 13999 /
`web_premium_plus_monthly` 2999 / `web_premium_plus_annual` 24999 with the
coupon applied via `discounts`, `subscription_data.metadata` carrying
`supabase_user_id`, `tier_name`, `billing_cycle` (`yearly`), `channel: blc`,
`voucher`, `tduid`), `GET /blc/checkout/:id/status` (404 unless
`metadata.channel === "blc"` or Stripe answers `resource_missing`; any other
Stripe failure is a 503 `unavailable` so the thanks page's bounded retry keeps
polling — inspector-brad lead on commit 1b6547d, fixed 2026-10-19;
`accessReady` = live row by `external_subscription_id`). `checkout.session.completed` branches on
`channel === "blc"` before the founding path: reports the sale
server-to-server to `tbs.tradedoubler.com/report` (`orderNumber` = Session
id, `orderValue`, `currency`, `voucher`, `tduid` when present, `validOn` =
+14 days, 5 s timeout, never throws; failure → `[stripe:alert]
blc_checkout.tradedoubler_report_failed`) and emits `purchase` with the
browser's event id. `subscriptionCreated` now normalises
`annual|year|yearly` → `yearly` (the read side returned `null` for `annual`).
`metaEventMap` gives BLC events `/blue-light-card` source URLs and sends money
only, never founding `content_ids`. Mounted in `loadoutRoutes.ts` (api.ts is
at the TS2589 ceiling). `maskEmail` extracted to `shared/`. Env (plain
config, `infra/api.ts` + both deploy workflows): `BLC_STRIPE_COUPON_ID`,
`TRADEDOUBLER_ORGANIZATION_ID`, `TRADEDOUBLER_SALE_EVENT_ID`,
`TRADEDOUBLER_VALID_ON_DAYS`. `ADMIN_CAMPAIGN_SLUGS` gained `blc`.

Web: consent category `affiliate` (`CONSENT_VERSION` 3, key
`persistence.consent.v3`, banner row "Affiliate measurement", Privacy page
paragraph updated — wording for Brad's approval); `lib/tradedoubler.ts`
(consent-gated landing tag, `tduid` stored only with consent,
`tracking-consent false` + cookie clear on withdrawal, browser sale tag);
CSP `script-src` + `svht.tradedoubler.com`, `connect-src`/`frame-src` +
`tbs.tradedoubler.com`; `CAMPAIGNS.blc`; `/blue-light-card` (container
`useBlcOffer` + plain presenter on existing marketing classes: ungated
without `tduid`/cookie/code, code check, plan cards with member prices,
sign-in re-authored on founding `auth.ts` with a parameterised return path
`/blue-light-card/callback`, checkout via `useBlcCheckout` mirroring
founding incl. Meta `InitiateCheckout` dedupe), `/blue-light-card/thanks`
(status polling, Meta `Purchase` with the server event id, Tradedoubler sale
tag once). `index.html` JSON-LD Premium 12.99 → 16.99. Build env
`VITE_TRADEDOUBLER_ORG_ID` / `PROGRAM_ID` / `SALE_EVENT_ID`.

Verified: prettier clean; typecheck 9/9; lint 6/6; core `CI=1` 407 files /
5,629 tests, coverage 98.11 / 94.35 / 97.85 / 98.11 (blc dir 99.65 / 95.56 /
100 / 99.65); web 85 files / 1,743 tests, 96.51 / 93.75 / 96.34 / 97.23; web
build OK. Not verified: anything against real Stripe (that `discounts` +
`consent_collection` + `expires_at` are accepted together in subscription
mode; `payment_status: paid` on the completed Session), the live Tradedoubler
SDK/endpoint, Supabase redirect allow-list for `/blue-light-card/callback`,
and the presenter is a placeholder until the Claude Design pass returns.
Brad-owned setup: Stripe Prices/Coupon/promotion codes + Dashboard webhook,
Tradedoubler ids (Program settings → Tracking set up) and binding the BLC
code to BLC's publisher site id, stage vars, BLC logo asset.

Same day, second commit: the placeholder presenter was replaced with the
reviewed Claude Design (artifact `claude.ai/artifact/4bfwUNGaiYgyXsN11tmVKd`,
brief on Linear PER-3). `marketing/blc/blc.css` holds the page styles on site
tokens (new tokens `--m-success-dim`, `--m-input-bg`, `--m-seg-track`,
`--m-seg-active`, `--m-blc` placeholder blue); `BlueLightCardPresenter` and a
new `BlueLightCardThanksPresenter` render the design's gated/valid/invalid/
ungated, sign-in and pending/complete/unfinished states; copy in
`blcOffer.ts`. Design assumptions not adopted: no "Analytics" cookie row
(site has Advertising + Affiliate only); nav/footer from `MarketingLayout`.
Verified: web 85 files / 1,751 tests; presenter 98.43 / 100 / 97.05 / 98.33,
thanks presenter 100; typecheck, prettier, build clean; screenshots at 1280
and 375 in dark and light with no console errors and no horizontal scroll
(session scratchpad `blc-shots/`). Not screenshotted: checking spinner,
mobile sign-in and thanks-complete.

### 2026-10-19 — Nearby on iOS: BLE GATT was the only radio left; iPhone-to-iPhone moves to peer-to-peer Wi-Fi in our LAN module (PER-64, PR pending)

The 19 Oct two-iPhone run on the #501/#502/#503 build ended on the guest with
`connect_failed · nearby transport`: discovery succeeded, `requestConnection`
failed. Brad's Together log added nothing beyond that, so the cause was read
from the pinned SDK (`google/nearby` `8b96295`, upstream `main` at 9 Oct adds
no iOS BLE change), Google's tracker and Apple's forums. The research
itself is on PER-64; no file was kept in the repo.

**Why it fails.** On Apple the Nearby SDK stubs out Bluetooth classic, Wi-Fi
Direct and hotspot host (upstream `4f4c36caa`); AWDL is implemented
(`awdl.mm` = Network.framework with `includePeerToPeer`) but behind
`kEnableAwdl = false` with no public toggle (`GNCFlags` exposes Wi-Fi Aware
only); BLE L2CAP is behind `kEnableBleL2cap = false`. Two iPhones off a shared
Wi-Fi therefore get exactly one data medium, BLE over a GATT socket
(`ble_medium.mm`, 12 s internal connect timeout). Google's maintainers call
BLE on iOS slow, only recently default-enabled and unverified, and say fully
offline iOS↔Android "most likely won't be possible" (#1619, #2447). Our own
connect deadlines (Swift `deadline(id, peer, 10)` and JS `connectDeadline`
10 s) are shorter than the SDK's 12 s, so a slow healthy BLE link would be
dropped by us as `read_timeout` anyway. Bonjour caches endpoints for ~2 min
after an advertiser leaves (#2472): a source of ghost hub entries.

**Not Multipeer.** Apple DTS calls Multipeer Connectivity effectively
deprecated and the iOS 26 reports (Wi-Fi on but joined to nothing,
`.connecting` → `.notConnected`, up to 20 retries, AWDL torn down early) are
the gym case. Apple's promoted path is Network.framework with
`includePeerToPeer = true` and Bonjour.

**Change (this branch, `claude/per-64-ios-peer-to-peer-wifi`).**
`modules/together-lan/ios/TogetherLanModule.swift` is already that API; #480
had pinned it to infrastructure (`includePeerToPeer = false`,
`requiredInterfaceType = .wifi`). Now `includePeerToPeer = true` and
`prohibitedInterfaceTypes = [.cellular]`, shared by listener, browser and
outbound `NWConnection`. `TogetherLobbyController` gains `defaultTransport`;
`createTogetherLobby` passes `"lan"` when `Platform.OS === "ios"` (wired from
`providers.tsx`), so the "Nearby · no internet needed" button starts iPhones on
peer-to-peer Wi-Fi while a scanned link can still select Nearby and Android is
unchanged. `togetherErrorCopy` takes the platform: LAN hints on iOS ask for
Wi-Fi switched on (no network needed), Android LAN keeps "same Wi-Fi". Tests:
Swift source contract in `together-lan/__tests__/native-source.test.ts`,
controller default-transport test, factory platform test, presenter copy
tests. 32 Together suites / 887 tests pass; typecheck, lint, prettier clean.
**Deadlines, same branch (Brad: "fix the deadlines too").** Every pre-ready
connect deadline was 10 s while the Nearby SDK's own BLE connect allows 12 s
before the UKEY2 handshake and the host's accept. Now 30 s in all four native
modules (`connectSeconds` in both Swift modules, `CONNECT_DEADLINE_MS` /
`CONNECT_DEADLINE_SECONDS` in both Kotlin modules, Android LAN's
`socket.connect` timeout included), `CONNECT_DEADLINE_MS = 35_000` in
`lanSession.ts` so a native failure always surfaces with its real code first,
`AUTHENTICATION_DEADLINE_MS = 20_000` for the credential exchange after
`connected`, and `SEARCH_DEADLINE_MS = 30_000` in `lobbyController.ts` for
finding the host after a join starts. Write (10 s) and ready-read (30 s)
deadlines unchanged. Source contracts in both modules' `native-source.test.ts`.
**Mixed pair: not a case.** Brad: "the connection is either online or offline,
if the session is offline, then the user connects via nearby. we should never
have a mixed pair." No special handling; an Android phone joining an iPhone's
offline session uses its LAN module, which needs a shared Wi-Fi, and that is
the honest limit rather than a third path.

**Test for Brad.** Build this to both iPhones; host and guest with Wi-Fi
switched on and neither joined to a network; Together → Nearby on both. The
Together log's `lan` lines now describe the peer-to-peer path.

### 2026-10-17 — Nearby join failed with one generic line; Together log, real error codes, Bonjour spelling (PER-64, branch `claude/per-64-nearby-diagnostics`)

Brad's staging run on the latest build, both iPhones, Brad hosting "Open
nearby", Libby scanning the QR: the open-sessions list stayed empty, the join
showed "Looking for this host nearby…" for a couple of seconds, then
"Together is unavailable" + "Could not connect securely". That copy is the
`togetherErrorCopy` fallback, reachable only from the connect stage (native
`connect` rejection, `connect_failed` event, or the post-connect handshake):
discovery start failures and the 10 s host timeout have their own copy, so the
guest did find the host and the connection attempt failed.

Root problem for debugging: Expo surfaces `promise.reject(code, description)`
as `{ code, message: description }` (`AsyncFunctionDefinition.swift` →
`reject(error.code, error.description)`), the controller read `error.message`,
and the Together path had no logging or breadcrumbs, so the real code never
survived to the screen or anywhere else.

Changes: `errorCode.ts` (code before message, thrown strings still
"unavailable"); controller logs phase changes, session events, recoverable and
terminal failures through an optional `diagnostics` sink; `TogetherLog`
(bounded, no frames or names, Sentry breadcrumbs) with `withNativeDiagnostics`
wrapping both native modules in `createTogetherLobby`; the iOS Nearby module
emits `log` events with the `NSError` for start/connect failures, every
`didFind`/`didLose`, connection requests, verification, every connection state
change and every drop, keeps the `NSError` text in rejections, and reports
`connection_rejected` / `connection_closed` instead of a bare disconnect;
`lanSession` ignores `log` events; presenter copy for connect-stage, handshake
and busy-transport codes; on staging/dev the lobby shows the raw code and a
"Share Together log" button; `NSBonjourServices` now matches Nearby's
`_5BC3430BD1A1._tcp` (uppercase, from `wifi_lan.cc` `GenerateServiceType`).
`nm`/SDK checks: Apple Nearby at the pinned revision implements the BLE GATT
socket connect (`ble_medium.mm` `BleMedium::Connect`), Classic Bluetooth is
`nullptr` on Apple, and `kEnableBleL2cap` defaults off.

Verified: mobile typecheck, `expo lint` clean, prettier; full mobile suite
under Node 24 (CI's runtime) 633 suites / 8,526 tests all passing, coverage
96.53 / 92.44 / 96.63 / 97.84. Under this container's Node 22 the untouched
`SubscriptionSelectionContainer` suite fails 16 cases on the clean tree too:
after the fake-timer referral block, the second real-timer render's
subscription query resolves in 5 ms but React does not commit it until the 1 s
`waitFor` gives up. Node-version timing, not a repo defect; the same file is
23/23 on Node 24. Not
verified: Swift compilation (no toolchain here) and the device run; the next
TestFlight build is Brad's. Next action: rebuild, reproduce the same scenario,
tap "Share Together log" on the guest (and host) and read the `nearby` lines
around `requestConnection`.

### 2026-10-16 — Phone + simulator Together run: previous-values 500 root-caused (PR #502), toggle lag, one account on two devices (PER-82)

Setup. Brad's phone as guest, the iPhone 17 simulator (signed build, lldb
UIScene workaround) hosting as a staging demo account with premium_plus
restored. Online Private session created from the simulator: `/invites` now
200, so the 14 Oct secret fix holds. Brad joined over Online; LAN also held for
most of the run. Account details are on PER-64.

**Previous values 500 (Sentry PERSISTENCE-BACKEND-7, 8 events; BACKEND-6 is
the same).** `GET /together/sessions/:id/previous/:ownerId` →
`readPreviousValues` → postgres-js `TypeError: The "string" argument must be
of type string or an instance of Buffer or ArrayBuffer. Received an instance
of Date`. The query compares the sql fragment `coalesce(completed_at,
started_at)` against a JS Date. A fragment has no column mapper, and
`drizzle-orm/postgres-js` (0.44.7, `postgres-js/driver.js`) replaces
postgres.js's serializers for 1184/1114/… with identity functions, so the Date
reaches the wire writer raw. The PGlite integration suite cannot see it: that
driver serialises Dates itself. Fix: bind `${before.toISOString()}::timestamptz`.
Regression test `previousValues.driver.test.ts` runs the real postgres-js
driver against a stub client that records `unsafe(query, params)` and fails on
the old code. Audited the other `sql<Date>` fragments
(`exercisePerformanceRepository`): only `isNotNull`/aggregates, never compared
to a Date. PR #502; needs a staging deploy, no app build.

**Sharing toggle lag is client-side.** Lambda REPORT durations in the window:
426 invocations, p50 181 ms, p90 397 ms, max 2.0 s. The three switches in
`TogetherCloudContainer.onConsent` each enqueue a consent action; `queue()`
drains (POST) and then refreshes the whole session before the acknowledged
state moves the switch, and numbers → previous → logging are awaited serially.
No optimistic state, and the container's `run` helper locked the sheet for the
round trip and dropped further taps. FIXED in PR #502 (Brad: "in a system
where the toggles should be instant, we should really need to ensure this is
right"): the controller's `publish()` overlays pending `consent`/`delegation`
outbox actions on the own participant of the published snapshot
(`withIntent`), using the durable `own` checkpoint as the acknowledged base so
the switch holds between ack and refresh; the drain now writes the delegation
ack into that checkpoint too. A definitive 4xx on a sharing change
(`definitiveRejection`: 4xx other than 408/429, or VERSION_CONFLICT/FORBIDDEN/
INVALID_STATE/NOT_FOUND/INVALID_SCHEMA) drops the intent, rejects the caller
with the code and leaves the session active; a network fault keeps the intent
pending and goes through the existing reconnecting/retry path. The container
fires each changed permission through a non-locking `fire` helper, so the
three switches queue at once and a rejection shows one notice. The LAN path
already applied consent locally before send (`sharedSession.publish` →
`accept`), so only the cloud path changed. Five controller tests + two
container tests; cloudSession.ts 95/90/96/97, container 93/91/94/94.

**Cold-start QR scan.** `_layout.tsx` carries coach `?code=` invites through
launch via `usePendingInvite`; `together/join` only has the warm deep-link map
entry, so a scan with the app closed does not land in the join flow. Noted on
PER-60/PER-64; part of the join-flow rework.

**One account on two devices (PER-82).** Supabase allows the second session
(rotation on, 10 s reuse). Damage is later: `SupabaseAuthAdapter.signOut()`
uses the default `scope: "global"`, revoking every device; `useAuth` treats
every `SIGNED_OUT` the same and `storage.clearAll()` deletes `sync_queue`, so
a device signed out remotely loses unsynced sets; sync stays last-writer-wins
per M13's single-active-device decision. Push tokens are per device
(`user_devices`); Together registers a key per (user, device) and refuses host
self-join (403). Not verified: the hosted project's "single session per user"
toggle. Proposed order on PER-82: local-scope sign-out, keep the queue on
server-driven sign-out, explain forced sign-outs, verify the toggle. Practical
consequence for simulator runs: do not sign the simulator out through the app
while a phone shares the account; reinstall the app instead.

**Still open.** Nearby radio between two phones needs a TestFlight build with
#501 (merged 14 Oct). Lambda concurrency increase on the dev account
(L-B99A9384 → 1000) still pending with AWS Support. Staging runtime is
nodejs20.x; the AWS SDK logs that releases after January 2027 require Node 22.

### 2026-10-14 (evening) — Two-phone run on build 22: Nearby crash and online 503s root-caused

Brad's run on the #499 staging TestFlight build (1.1.3 (22)): Nearby guest
crashed on connect, open sessions never listed, online host ended with
"Sharing ended · 1/4" and "Could not complete this action".

**Nearby crash (TestFlight 7D536D3B).** `EXC_BAD_ACCESS (SIGKILL)`,
`CODESIGNING 2 Invalid Page`, faulting address inside
`ReactNativeDependencies.framework` `__DATA`; triggering thread
`OPENSSL_realloc (mem.c:153)` → `OPENSSL_free` under
`UKey2Handshake::ForInitiator`. Nearby's vendored BoringSSL defines `sdallocx`
as a weak fallback to `free()`; `nm -m` on React Native's prebuilt
`ReactNativeDependencies` shows `_sdallocx` exported from `__DATA,__common`
(folly's jemalloc shim); dyld coalesces the weak definition onto that data
address and the first `OPENSSL_free` executes data. Same fault as
google/nearby#2195 and apple/swift-nio-ssl#191. Fix on
`claude/per-64-nearby-sdallocx`: a strong `sdallocx` via `@_cdecl` in
`modules/together-nearby/ios/TogetherNearbyModule.swift`, resolved at static
link time. It has to be in the module's own object: a first attempt as a
separate C file compiled into the pod produced an archive holding both the
strong and BoringSSL's weak definition, and the app still linked the weak one
because the C member was never pulled. Simulator Release build proof: `nm -m`
went from `weak external _sdallocx` to `(__TEXT,__text) external _sdallocx`.
Contract test in `native-source.test.ts`; README section. Not a Sentry-visible crash: a
code-signing SIGKILL is not catchable. Needs a new TestFlight build. The hub's
"open sessions" list is the local discovery result in every mode, so it was
empty for the same reason.

**Online 503s.** Brad's request log: create, snapshot, join-requests and
visibility 200; `/invites` and `/realtime-ticket` 503. Those are the only
routes that mint HMAC tokens; `secretToken()` answers 503 UNAVAILABLE when
`TOGETHER_TOKEN_SECRET` is under 32 bytes. With AWS access (SSO profile
`AdministratorAccess-…`, eu-west-2): the serving function is
`persistence-a-staging-apicoreRoute…bdzwmfvs` (resolved through the API
Gateway mapping for api.staging.persistence), its env has
`TOGETHER_TOKEN_SECRET` empty, `TOGETHER_WEBSOCKET_URL` set, `TOGETHER_ENABLED`
true, last modified 13 Oct 12:08. Neither the `staging` nor `production`
GitHub Environment has `TOGETHER_TOKEN_SECRET`, so every deploy writes an empty
SST secret. Fix: set the secret in both environments, redeploy; PR #500 adds a
fail-fast validation step. SST v3 secrets are not at `/sst/<app>/<stage>/…` in
SSM (only the passphrase is), so the Lambda env is the only readable truth.

**Throttling.** Account Lambda concurrency quota is still the default 10,
shared by five apps' staging functions in this account; the persistence core
function logged 3 throttles at 16:18 BST during the first run. Raise
L-B99A9384.

**Tooling.** AWS CLI installed via Homebrew; `aws configure sso` done by Brad
(session `ess-dev`, profile `AdministratorAccess-111315405717`).

### 2026-10-14 — Together: two connection modes and the online realtime client (PER-64, PR pending)

Brad: "the connection is either offline or online, i don't want to handle a
mix." Decision recorded on PER-60/PER-64; brief
`specs/milestones/TRAIN-TOGETHER/TWO-MODE-BRIEF.md`; branch
`claude/per-64-two-mode-together`. Before this the host chose a connection,
then one of three local transports ("Same Wi-Fi or hotspot", "Nearby phones",
Android-only "This Android phone's hotspot"), then an audience, and Online was
offered only for Training partners; the guest had no picker and an iPhone
scanning an Android hotspot-owner link threw `transport-unavailable`.

Slice 1 collapses the UI to **Nearby · no internet needed** and **Online ·
internet required** on Start, Lobby, Workout detail and Join. The transport
picker is gone: `TogetherTransport` is `"lan" | "nearby"`, the controller
defaults to `nearby` when the module reports available and silently selects
`lan` when a link names a transport this phone lacks (the one line that
depends on the Nearby iOS device proof is that default). Hotspot-owner is
removed end to end (Kotlin functions, `togetherHotspotOwner`, link validation,
copy, READMEs). Online is offered for Private and Training partners; Open stays
Nearby-only because an open online lobby needs the public directory that is
out of scope. `TogetherCloudContainer.initialHost` ("friends" | "private")
replaces `initialHostFriends`, so a Private online host creates the cloud
session and shows the invitation without publishing friends visibility. Status
copy says "nearby"; error hints on the LAN fallback still say the same Wi-Fi is
needed, because on that phone it is.

Slice 2 wires the deployed sync-hint socket the app never used: `cloudSession`
requests `POST /together/sessions/:id/realtime-ticket` once per admission,
connects to the `endpoint` the ticket returns with `?ticket=`, calls
`refresh()` on `{"type":"sync_required"}`, reconnects with 1 s → 30 s backoff
and polls every 45 s while the socket is open, 5 s otherwise. A stage without
a socket (ticket 503) keeps the 5 s poll; found and fixed in test: a failed
ticket attempt must not restart the poll timer or the quick retries starve
polling. Handlers are detached before `close()` so a late close event cannot
reconnect. The socket factory is injectable; tests drive open/message/close.

Verified: mobile typecheck, `expo lint` 0 warnings, prettier; focused Together
suites 237 tests green; full mobile suite 631 suites / 8,513 tests, coverage
96.53 / 92.43 / 96.65 / 97.84. Core and infra unchanged. Still Brad's: the two-phone Nearby run (iOS
crash P0) before the Nearby default is final, and the staging online p95 check.

### 2026-10-13 — Cold-start bootstrap measured on device: 29 → 5 launch requests (PR #498)

#495, #496 and #497 merged to main in order (squash; STATE.md conflicts kept
every entry) and staging deployed the bootstrap from the push. Measured on the
simulator Release build with the endpoint live, same account, caches stale:
requests to our API in the 5 s after the first went 29 (11 Oct) → 19 (#496) →
12 (#497 as merged) → 7 → 6 → **5**, peak concurrent 18 → 4, 503s 8 → 0.
Table and the final request log in
`specs/milestones/COLD-START-BOOTSTRAP/evidence/launch-2026-10-13.md`.

Three fixes on `claude/per-80-bootstrap-gate-root` (PR #498) got it from 12 to
5. The gate was opened in the `(app)` layout while AuthGate, the user-mode and
reference-list bootstraps live in the root layout, so it moved to the first
component inside the providers there, and `bootstrapSettled` now resolves
after 10 s at the latest. Two requests still slipped past; the device log
redacts URLs, so a hidden non-production **request log** screen (deep link
`request-log`, same gate as the crypto probe, now `isDiagnosticsAllowed`;
`SstApiAdapter.requestLog` keeps the last hundred calls, no bodies or headers)
named them: `/subscription-tiers` at 2 ms because `useSubscriptionTiers` gates
on a resolved user and no auth instance has resolved that early, fixed with a
process-level cold-start flag set from the shell's first render and cleared
when auth resolves signed out or the user's bootstrap settles; and
`/notifications` at 79 ms because `useUnreadNotificationCount`'s focus
callback changes when the session resolves and re-ran the focus effect past a
per-instance first-focus latch, now per user. Both unread hooks also ignore
iOS's launch inactive → active AppState flip. The remaining five are the
bootstrap, onboarding and the three Fuel warm reads after the gate, which is
what the brief keeps per endpoint. Mobile: 631 suites / 8,504 tests, coverage
96.56 / 92.47 / 96.67 / 97.85, lint 0. Bootstrap latency: 2.1 s cold Lambda,
0.7–1.0 s warm; three sections at a time (DB pool of four) is the lever.

### 2026-10-12 — PER-80 slice 3: one bootstrap request for the cold start (PR #497)

Brad asked whether one request surfacing all the data is the better shape.
Yes, and the pattern already existed in `/users/me/home`. Brief:
`specs/milestones/COLD-START-BOOTSTRAP/BRIEF.md`. Branch
`claude/per-80-bootstrap`, stacked on `claude/per-80-cold-start-burst` (#496).

Backend: `GET /users/me/bootstrap?include=&ownerLibraryOnly=` composes sixteen
sections from loaders extracted out of the Home, habit-config and volume-stats
routes (`loadHome`, `loadHabitConfig`, `loadVolumeStats`; the routes delegate,
their tests pass unchanged) plus direct repository reads for the rest.
`Promise.allSettled`, at most three sections in flight because the DB pool is
four connections per container and `loadHome` alone fans out seventeen reads;
a failing section is `{ ok: false, error }`. Mounted inside `streaksRoutes`
(root `.use()` chain is at the TS instantiation-depth limit). Core: 400 files /
5,514 tests, coverage 98.08 / 94.32 / 97.82 / 98.08, lint 0.

Mobile: `ApiPort.getBootstrap` with the single-endpoint transforms;
`bootstrap.command` drains the queue, asks only for stale sections, writes
each the way its hook does (`applyWorkoutsList`, `applyProfilePage` extracted
from the refresh helpers), seeds the subscription and tier queries and records
what it wrote in an in-memory freshness cache (derived habit rows and the
optimistic unread count stashed for the hooks that keep them off SQLite). A
gate opened during the app layout's render makes the mount-time fetchers
(`useCachedResource`, `useWorkouts`, `useProfilePage`, `useGetHabits`, both
unread-count hooks, `useMySubscription`, `useSubscriptionTiers`) wait and then
re-check staleness; offline, failed or signed-out runs settle it immediately;
pull, refocus, foreground and explicit reload are unchanged. `warmOfflineData`
skips the five Progress reads; Together provisioning waits for the shell's
ready signal. Kept per endpoint on purpose: onboarding (provider-side merge to
extract first) and the Fuel warm (sequential, after the gate). Mobile: 628
suites / 8,486 tests, coverage 96.61 / 92.55 / 96.68 / 97.87, lint 0.

Not yet measured on a device: the endpoint is not on staging until #497
deploys, so the simulator before/after (29 → 19 on #496 → expected ~6) waits
for that. Review leads fixed the same evening: #495 keeps the roster when a
resuming guest's `connect()` rejects or times out (was closing the store);
#496 reserves the limiter slot in `grant()` so `active` cannot exceed `max`
(regression test fails on the old code, peak 3). CI flake on #496 was the
subscription-rail test's 1 s wait under runner load; it now waits 5 s.

Together connection methods, from the module READMEs: same Wi-Fi and a joined
hotspot use the LAN transport on both platforms; Nearby is Google Nearby
Connections on both iOS and Android (cross-platform by design, unproven on
device, iOS crash open); only the explicit hotspot-owner mode is Android-only.
### 2026-10-12 — PER-80 slice 2: the cold-start request burst (PR #496)

Brad asked why the first launch always shows "could not refresh training
partners" and why the Together gate reads "couldn't verify your access". Two
causes, both read from the simulator's CFNetwork log rather than guessed. On
the simulator the gate failure is my unsigned build: `CODE_SIGNING_ALLOWED=NO`
leaves no entitlements, the keychain read behind the Together device identity
fails with securityd `-34018`, and the provisioning cache has never held a row.
A signed build or a phone is needed for that path. On a phone the cause is the
launch burst: about 29 requests to our API inside a second, eight of them
answered `503 {"message":"Service Unavailable"}` within 50 ms, which is Lambda
throttling at the API Gateway edge (reproduced from the Mac: 3 of 24 parallel
requests). Staging deploys through its own IAM role and almost certainly sits
in an account still on the default quota of 10 concurrent executions; the
production account was raised to 1000 on 1 August (`infra/monitoring.ts`). The
quota request for staging is Brad's, no AWS CLI on this Mac.

Branch `claude/per-80-cold-start-burst` from main `8cf4bc73`, PR #496. The
burst was mostly one endpoint requested by more than one hook instance:
`/workouts` six times (the always-mounted workout cap gate had its own
`useWorkouts` auto-refreshing beside Home's; `useWorkouts({ autoRefresh })`,
the gate observes the cache), `/profile/page` twice and up to six with retries
(root AuthGate and Home; one shared request per user across instances),
`/notifications?unreadOnly=true` three times (badge hook, Home count hook and
Home's first focus; `fetchUnreadCount` coalesces, first focus skipped). The API
client now keeps at most six requests in flight (`RequestLimiter`, FIFO,
abort-aware). Measured on the simulator Release build, same account, requests
to our API in the 5 s after the first: 29 → 19, peak concurrent 18 → 6, 503s
8 → 0. The remaining 19 are distinct endpoints. Verified: 621 suites / 8,468
tests with the coverage gate (96.66 / 92.56 / 96.70 / 97.91), lint 0, typecheck.
The retry backstops for the same symptom (partners retries a 5xx once, the
access gate retries readiness once) are on PR #495.

Proposed next slice (needs Brad's go-ahead, backend contract): one
`GET /users/me/bootstrap?since=` returning every shell section with version
stamps, composed from the existing read services with `Promise.allSettled`
(the pattern `/users/me/home` already uses), written to SQLite in one
transaction; per-screen refreshes stay per endpoint; exercise library, recipes
and meals load when their tab opens; Together provisioning and push
registration run after the bootstrap settles. Launch becomes one request.

### 2026-10-12 — PER-80 D17: membership survives background; foreground reconnect and re-grant

[PER-80](https://linear.app/evans-software-solutions/issue/PER-80) collects Brad's
12 October staging feedback; this slice is its first two functional items plus
two quick wins. Branch `claude/per-80-together-lifecycle` from main `8cf4bc73`
(#493 and #494 merged). Decision D17 in `specs/34-train-together/design.md`
supersedes "true background ends sharing".

`TogetherLobbyController.setActive(false)` now suspends when the own account is
in the durable roster: discovery and transport stop, timers clear, the snapshot
becomes `reconnecting` with no error, and the signed roster, open local store,
signing seed, journal and shared engine are kept. Pre-admission states still
cancel; explicit cancel, account change and dispose stay terminal and durably
close the session. `setActive(true)` restarts the transport over the same
resources: the host re-advertises the same roster; a guest searches, reconnects
over a fresh authenticated channel and is readmitted from the existing roster.
`reconnect()` works for hosts too. Transport failures while membership is intact
(unreachable host, native start/stop failure, read/write timeouts) stay in
`reconnecting` with the code instead of retiring the roster; protocol and
authorization codes remain terminal (`TERMINAL` set). The controller records
owner-issued consents and re-issues them as fresh revisions when a member is
readmitted (`admitted` event; host per peer via `TogetherLanSession.peerUserId`),
so grants return past the `suspendPeer` barrier without manual re-granting.
Partners list: one transient automatic cold-start failure (unauthorized,
network, timeout, 5xx) gets a single 4 s retry before the banner; pull and
second failures surface. Hub empty Sessions copy now tells the user to Join or
get an invite (hub still never discovers, D14).

Cold-start root cause (added later the same day, commit `22135ed2`): the
simulator's CFNetwork log shows the app firing about twenty API requests at
launch and the staging edge answering eight of them with
`503 {"message":"Service Unavailable"}` inside 50 ms, i.e. Lambda throttling
before the handler runs; reproduced from the Mac with 24 parallel unauthenticated
requests (3 × 503). The throttled requests include the partners query and the
Together trust/register call, so first launch showed the partners banner and
the Together gate settled on "unavailable" with nothing retrying it. Fix in the
app: a 5xx is treated as transient by the partners container, and
`bindTogetherProvisioning` retries readiness once after 4 s when it fails with
the transient `unavailable` code while online (per account; cleared on account
switch and cleanup). Open infra question: why staging throttles at a handful of
concurrent invocations when `infra/monitoring.ts` records the account quota as
1000 since 1 August — check reserved concurrency on the core function and the
account's live `ConcurrentExecutions` (no AWS CLI on this Mac).

Verified: `lobbyController.test.ts` 70/70 including a new round trip (host
backgrounds → resumes → guest auto-reconnects, is readmitted, host's numbers
grant re-issued, guest sees the host's athlete again); all Together adapter and
container suites 878 tests; partners container 28 (three new cold-start cases);
full mobile 619 suites / 8,464 tests, coverage 96.61 / 92.52 / 96.67 / 97.89;
typecheck, lint (0 warnings), prettier clean. Core's two 20-second timeouts under
full-suite load recurred (entitlement-gate cases; untouched here, tracked on
PER-80). Device: the Release simulator build was made with
`CODE_SIGNING_ALLOWED=NO`, so it carries no entitlements and the keychain read
behind the Together device identity fails (`securityd: -34018 "Client has
neither application-identifier nor keychain-access-groups entitlements"`),
which `device()` reports as `key-unavailable` and the hub shows as "We couldn't
verify your Together access". The provisioning cache on the simulator has never
held a row since the 11 Oct install, confirming no run got past that read. This
is a build artefact: a signed build (Apple ID in Xcode) or a phone is needed to
see the gate open; background/foreground is proven on the simulated transport
only. Next:
Brad's two-phone run (minimise host, minimise guest, lock screen, return); then
the discovery renewal item and the UX polish items on PER-80.
### 2026-10-12 — Zero lint warnings across packages; every mobile adapter under the coverage gate

Branch `claude/lint-zero-adapters-gate`, stacked on `claude/probe-gate-coverage`
(PR #493). Brad asked for a zero-warning codebase and the whole adapters layer
gated. Mobile (80 → 0 warnings), core (9 → 0) and web (3 → 0) now lint clean:
auto-fixable import order, duplicate imports, array types and stale directives
applied; dead imports and an unused `displayItemKey` helper removed; test-only
`require()` calls replaced with `jest.requireActual`/`jest.requireMock`; the
`recentSetsRevision` cache-invalidation key kept behind a documented directive;
redundant `[api, userId]` deps dropped where the keyed account boundary already
remounts; one auto-fix that merged a value import into `import type` corrected.

Jest `collectCoverageFrom` now includes `src/adapters/**` with two named
exclusions documented in `packages/mobile/docs/coverage-gate.md`:
`storage/sqlite.adapter.ts` (3,962 lines, 3% covered) and
`api/sst-api.adapter.ts` (3,263 lines, 62%). Both need dedicated test campaigns
and must be re-included in the PR that lifts them. New tests: NetInfo adapter,
notification and health stubs, Android health stub (all 100%); Supabase auth
adapter 98/99/93/98 and HealthKit adapter 100/97/100/100 after error, fallback
and configuration-guard cases. Adapter directories now: together 98/96/99/99,
auth 98/99, health ≥ 97, notifications, purchases, netInfo 100.

Verified: mobile 619 suites / 8,461 tests, coverage 96.65 / 92.57 / 96.69 /
97.91 with the widened gate; core 397 files / 5,502 tests (two 20-second
timeouts under full-suite load, `workoutVariationsHandlers` and the PER-20
recovery proof, pass in isolation in 4.4 s and 2.5 s — pre-existing flakiness,
not a change here); web 80 files; typecheck 9/9; lint 6/6 with 0 warnings;
prettier clean. Next: review/merge #493 then this PR; schedule the two adapter
test campaigns; Brad's 12 October staging feedback is recorded in PER-64 for
prioritisation.

### 2026-10-12 — Probe gated to non-production builds; Together adapters join the coverage gate

Post-merge review of PR #492 (main `f99b2696`) at Brad's request, branch
`claude/probe-gate-coverage`. Findings and fixes: the hidden `together-probe`
route shipped in every variant with a console dump and a runtime crypto-backend
toggle, so it now re-exports `TogetherProbeContainer`, which redirects
production builds to Home via `extra.appVariant` (dev builds and staging keep
the diagnostic) and renders a pure `TogetherProbePresenter`; both have tests.
The runner moved from `src/adapters/together/diagnostics` to
`src/diagnostics/together`. `src/adapters/together/**` is now in Jest's
`collectCoverageFrom`, so the riskiest mobile code sits under the 90% gate
(it measured 98/96/99/99 before enabling). The three config-plugin tests use an
empty temporary project root, removing the dependency on a developer's prebuilt
`ios/` folder. Lint directives fixed in `cryptoBackend.ts` and
`createTogetherProvisioning.ts` (mobile warnings 85 → 80).

Verified: full repository 21/21 tasks; mobile 615 suites / 8,428 tests, coverage
96.59 / 92.41 / 96.59 / 97.89; core 397 files; web 80; root typecheck 9/9, lint
6/6, prettier clean. No runtime behaviour change outside the probe route; no
native build. Next: review and merge the PR; then the PER-20 device probe runs
(Apple account in Xcode, Android build) and PER-64 F2–F6.

### 2026-10-11 — PER-64 D16: verify-once roster cache + native Curve25519 landed and measured

[PER-64](https://linear.app/evans-software-solutions/issue/PER-64), branch
`claude/vigilant-carson-8shl62`, commit `ea27a0e1` on top of the PER-20 probe
commits; decision [D16](specs/34-train-together/design.md), brief
`specs/milestones/TRAIN-TOGETHER/CRYPTO-HOTPATH-BRIEF.md`. Scopes audit
findings F1 and F9 together after the Hermes probe showed 5.6–24× slower crypto
than the audit desktop. No wire or verification-rule change; no PR, EAS or
release.

F1: `TogetherLocalStore` caches one frozen parsed roster chain and the
open/closed flag per session (sole-writer invariant: one store per account per
process, refreshed by this instance's `commitRoster`/`close`).
`TogetherLocalLobby.member` verifies the chain once per revision, denied-pair
set and validity window, always checks closure, caches credential hashes by
identity and short-circuits own-credential clones. `TogetherSharedSession.key`
caches the X25519 secret per peer public key, returns copies, zeroes on
`dispose`/`rosterChanged`. F9: `security/cryptoBackend.ts` seam (noble default)
and local Expo module `modules/together-crypto` (`TogetherCrypto`: CryptoKit
on iOS, BouncyCastle `bcprov-jdk18on` 1.80 on Android, synchronous typed-array
functions) installed from the three Together factories and the probe route only
after a verify-based self-test (wire vector, both-direction round trip, tamper,
S+L rejection, X25519 and SHA-256 equality). Signatures are not assumed
deterministic anywhere (CryptoKit's signer is randomized; consents already carry
random nonces and retries resend stored envelopes).

Verified: `hotPath.test.ts` 6 tests (frozen cached chain, 0 SQL and 0
verifications on repeated `member()`/`getSnapshot()`, re-verification on new
revision, denied-pair change, expiry crossing and dispose, closure without
verification, key cache copies and zeroing) and `cryptoBackend.test.ts` 5 tests
(routing, memoised install, every fallback path, length checks). All 29 Together
adapter suites pass (777 tests) with existing negative tests unchanged; full
repository: mobile 611 suites / 8,418 tests, coverage 96.24/91.57/96.22/97.63,
core 5,502, web, scripts green, root typecheck 9/9, lint 6/6, prettier clean; the
same two local-only plugin tests fail from the prebuilt `ios/` folder. Changed
runtime files 96–100% in every metric (`localStore` 100, `localLobby` 99/99/100/100,
`sharedSession` 99/98/98/100, `cryptoBackend` 98/96/100/98).

Measured on the Release simulator build with the native backend (runs 2–3, same
iPhone 17 / iOS 27 / Hermes 0.14.1 as the morning probe): `ed25519.verify`
0.035–0.040 ms (356× faster than noble on Hermes, 0.04× the audit desktop),
sign 0.057–0.071 ms (88×), `verifyRoster(4)` 1.68 ms (81×), `verifyRoster(2)`
0.97 ms, key derivation 1.31 ms (9×; remainder is the JS Montgomery conversion,
now once per peer), `requestHash` 0.26 ms (10×), AEAD unchanged at 0.77 ms
(still noble). Per-set crypto with the audit's pre-F1 counts: 4 participants
sender 114 ms / receiver 34 ms (was 7.9 s / 2.6 s); 2 participants 34 / 21 ms
(was 2.3 s / 1.6 s); F1 cuts the counts further. Evidence and JSON in
`specs/milestones/TRAIN-TOGETHER/evidence/perf-2026-10-11-hermes-probe/`.

Not done: end-to-end two/four-phone propagation p95 (PER-20 stamps matrix),
physical iPhone (Xcode has no Apple account/profile) and Android (BouncyCastle
path unexercised; needs an Android build). F2–F6 remain open in PER-64. Next:
Brad adds his Apple account to Xcode, device + Android probe runs, then the
PER-20 timing-stamp matrix; review the branch for a PR when Brad decides.

### 2026-10-11 — PER-20 Hermes crypto probe: simulator multiplier 5.6–24× (F9 native crypto required)

[PER-20](https://linear.app/evans-software-solutions/issue/PER-20), branch
`claude/vigilant-carson-8shl62` on merged main `15fdb992`. Calibrates the
[11 October performance audit](https://linear.app/evans-software-solutions/document/together-performance-audit-implementation-and-performance-pass-11-0742b327c246)
(F9 Hermes multiplier). No Together runtime change, no dependency, no native
module, no product UI change, no EAS/TestFlight/deploy/PR.

Added `src/adapters/together/diagnostics/cryptoProbe.ts`: pure runner over the
existing `identity.ts` exports and `@noble/*`, constant-seed 4-member signed
roster (authority seed 77, clock 1700000000000; 4,488 B, the audit's exact
roster size), 2-member roster for the 2-participant projection, benchmarks per
the brief (ed25519 sign/verify ×100, x25519+sha256 as `sharedSession.key()`
×100, chacha20poly1305 2 KB ×200, `requestHash` ×100, `verifyRoster` ×20,
JSON clone 20 KB ×100, SQLite read-all + parse of four roster rows ×100 through
`TogetherJournalDatabase`), `setTimeout(0)` yields, engine/platform/device
detection, and per-set sender/receiver estimates from the audit's operation
counts (2-participant sign/key/AEAD counts are scaled by recipient count, an
assumption recorded in the module). Hidden route `app/(app)/together-probe.tsx`
(Run, progress, table, Share + `console.log` of the JSON); no navigation entry;
`+native-intent`/deep-link resolver leave `together-probe` untouched (tested).
Scheme is per variant: `persistencemobile-staging://together-probe` on a staging
build.

Verified: new Jest suite 7/7 with real crypto and `node:sqlite` (shape, finite
positive ms/op, tampered/re-signed/swapped consent rejected, deterministic
fixture). Root prettier pass, typecheck 9/9, lint 6/6 (existing warnings only),
mobile 609 suites / 8,407 tests, coverage 96.24/91.57/96.22/97.63; core 397
files / 5,502 tests; web 80 files; scripts 240 tests. Two local-only failures
(`withTogetherLan`, `together-nearby/plugin`) are caused by the gitignored
prebuilt `packages/mobile/ios/` Info.plist leaking into config-plugin
introspection on this Mac; both pass from a clean directory and are unrelated.
Desktop baseline on this Mac (Bun 1.4.3/JSC, Apple Silicon, runs 2–3):
`ed25519.verify` 0.25–0.33 ms, sign 0.14–0.23 ms, key derivation 0.26 ms,
AEAD 0.012–0.016 ms, `verifyRoster(4)` 3.0–3.2 ms, `verifyRoster(2)` 1.6–1.8 ms,
`requestHash` 0.03 ms, clone 0.03 ms, SQLite 0.02–0.04 ms — roughly 2.5–4×
faster than the audit's Linux desktop, so the audit figures are the comparator.

Simulator run (after Brad installed Xcode 27.0 / iOS 27.0 runtime): Release
staging build on the iPhone 17 simulator, Hermes 0.14.1 (Release, concurrent
GC, `__DEV__` false). Three runs, first discarded; runs 2–3 ms/op versus the
audit desktop: `ed25519.sign` 5.6 (5.6×), `ed25519.verify` 13.4 (13.4×), key
derivation 11.3 (13.7×), AEAD 2 KB 0.77 (7.0×), `requestHash` 2.6 (23.9×),
`verifyRoster(4)` 136–138 (16.8×), `verifyRoster(2)` 81–82, JSON clone 0.26–0.29,
SQLite 0.13–0.18. Against Bun/JSC on the same Mac, Hermes is ≈30–80× slower on
the crypto primitives. Projected per-set crypto at 4 participants: sender
≈7.8–7.9 s, receiver ≈2.6 s; at 2 participants sender ≈2.3 s, receiver ≈1.6 s.
The simulator is an optimistic lower bound for a phone. Verdict: the multiplier
is far above the audit's 3× threshold, so F9 native ed25519/x25519 behind the
`identity.ts` API is required in addition to F1 verify-once caching. JSON
reports, desktop baseline and the comparison table are committed in
`specs/milestones/TRAIN-TOGETHER/evidence/perf-2026-10-11-hermes-probe/`.

Not measured: physical iPhone (cabled iPhone 16 Pro present, but Xcode has no
Apple account or provisioning profile for the staging bundle id; the device
build failed at signing) and Android. Build notes, all local to the gitignored
`ios/` folder and not needed by EAS: Xcode 27 ships no Simulator.app (Expo SDK
55 `run:ios` fails its prerequisite; built with `xcodebuild` + `simctl`); the
iOS 27 SDK rejects pod deployment targets below 15 and marks `UIAction.subtitle`
iOS 16+ (expo-router), so the local Podfile hook floors pods at 16.0 and the app
target is 16.0; iOS 27 UIKit aborts any app not adopting UIScene (React Native
0.83 does not), worked around by attaching lldb and returning from the aborting
block. Environment: mobile Jest needs real Node (CI pins Node 24); under Bun's
node shim `vm.SyntheticModule` exists and Jest treats `@noble/*` as ESM. Node 24
installed via Homebrew at `/opt/homebrew/opt/node@24/bin` (not on the login
PATH). Next: Brad adds his Apple account to Xcode so the cabled iPhone build can
sign, then repeat the probe on the iPhone 16 Pro and one Android; PER-64 picks
up F1 + F9 together.

### 2026-10-11 — PER-20/PER-64/PER-22 Together performance audit (read-only, Fable pass)

[PER-20](https://linear.app/evans-software-solutions/issue/PER-20) ·
[PER-64](https://linear.app/evans-software-solutions/issue/PER-64) ·
[PER-22](https://linear.app/evans-software-solutions/issue/PER-22). Independent
performance-first audit at merged main `15fdb992`; sense-checks the 11 October
Opus verification pass and goes deeper on the live-update path. No runtime,
native, deploy, migration or merge change. Linear document: https://linear.app/evans-software-solutions/document/together-performance-audit-implementation-and-performance-pass-11-0742b327c246.

Desktop microbenchmark (bun/JSC, real `@noble` crypto, real `node:sqlite`,
simulated native LAN, 6×4 workout; not device p95): one logged set at 4
participants costs the host 56 `verifyRoster` calls (≈504 ed25519 verifies),
380 SQL statements, 6 frames / 31 KB and converges at ≈1.0 s with zero network
latency (0.27 s at 2 participants; 1.4 s with PREV grants); each receiver does
19 roster verifications. `getSnapshot()` with no mutation re-verifies the roster
and re-reads the chain 6–14 times, clones 10–20 KB and never returns the same
reference. One peer at 1.5 s/frame delays every peer to 4.0 s (serial
`sendShared`); a failing first peer silences later peers. Every peer event
fires `workout.changed()` → full own-checkpoint reread (26 KB after 10 sets,
intents retained in the row) and ActiveSession re-render; discovery's 1 s expiry
tick invalidates subscribers every second. Online polls a full snapshot every
5 s and never requests the deployed realtime ticket/socket.

Verdict: not fit as implemented for AC4 ≤2 s p95 at 4 participants, unproven at
2; no redesign needed — the protocol is sound, the costs are implementation
choices. Cheapest path: verify-once-per-roster-revision + per-peer key cache;
stable snapshot + scoped invalidation; per-peer send queues; keyed storage/undo
log in `accept()`; payload diet; client-side realtime for Online; then device
proof (Hermes crypto multiplier first). All Opus correctness findings confirmed
with nuances recorded in the document; none found wrong. Next: PER-64 hot-path
fixes with the stated acceptance criteria, then PER-20 device profiling matrix.

### 2026-10-11 — Train Together release audit (verification & architecture pass)

Evidence-led, read-only audit of Train Together at merged main `15fdb992` (PR #490,
current HEAD; no later commit supersedes it). Independently re-verified the
[11 Oct investigation](https://linear.app/evans-software-solutions/document/together-release-investigation-11-october-2026-c3597ba6ed76)
against source and recorded the
[verification & architecture pass](https://linear.app/evans-software-solutions/document/together-release-audit-verification-and-architecture-pass-11-october-bdda73a1e00e).
Verdict: **release blocked**; foundations (durable journal, signed identity, scoped
encryption, consent model) sound; lifecycle/publication/discovery/delivery/perf/UX
seams need coordinated correction; remediation is not frontend-only.

All eight reported symptoms reproduced in source with file:line evidence:
(1) background durably closes membership — `bindTogetherLobby.ts:46` → `lobbyController.ts:258`
→ `store.close` `:288-300` (AC27 already permits clearing transport/keys; defect is the
extra membership close destroying resumable identity); (2) guest/join path promotes
without `setOwnPlan`/`publishOwnActivity` (`TogetherJoinContainer.tsx:229-266`) while host
path does (`TogetherLobbyContainer.tsx:283-289,323-324,915-923`) → `setConsent` grants with
`plan:null` and suppresses projection (`sharedSession.ts:1002-1011`) — a **regression against
PR #490's own D15**; (3) `suspendPeer` purge + replay barriers correct, but no auto
re-assertion of chosen number policy on reconnect (`sharedSession.ts:1322-1369`);
(4) discovery false-empty — `seen` never cleared on `lost` (`lobbyDiscovery.ts:184,190-194`)
so 15s-TTL-expired hosts stay suppressed (`:18,169-173,180`); one 5s timeout aborts the whole
browse generation (`:259,279-284`); hub never starts discovery (`TogetherHubPresenter.tsx:86`);
(5) `sendShared` serial + throw on first failed peer (`lanSession.ts:252-274`); host-relay
topology; (6) `getSnapshot` revalidate+clone per call returning fresh refs via
`useActiveSession.tsx:49-50` on every `workout.changed()` (`lobbyController.ts:218,778`);
Online 5s polling (`cloudSession.ts:339-350`) ignores existing backend `sync_required`
infra (`infra/together.ts`, `microservices/core/src/application/together/transport.ts`);
(7) Nearby crash hypothesis only — Swift wrapper defensive (main-thread delegates, weak
refs, no reuse after stop); likely NearbyConnections/BoringSSL (google/nearby #2195), needs
symbolicated stack; (8) discard affordance inconsistent across ≥5 entry points
(`TogetherFinishChoicePresenter.tsx:41`, `TogetherAdmissionRecoveryPresenter.tsx:46`,
`TogetherSharingPresenter.tsx:128`, `WorkoutRatingPresenter.tsx:94-99`, `ActiveSessionPresenter`).

Structural: `createTogetherLobby` wires both `together-lan` + `together-nearby` into one
controller that builds `TogetherLobbyBrowser`/`TogetherLanSession` from the selected native
module (`lobbyController.ts:85-88,421-424,693-695`) — discovery/delivery/lifecycle defects are
shared JS across both local transports; only the crash is Nearby-native-isolated. Minimise
(`ActiveSessionContainer.tsx:724-731`) only `router.dismiss()`s (no cancel); freeze is a
plausible orphan transparent-root-`Modal`/sheet composition (`app/(app)/_layout.tsx:486`) —
unconfirmed, needs device trace.

Work mapped to existing issues (no duplicate tickets): PER-64 (crash/lifecycle/discovery/
delivery/perf), PER-22 (integration, minimise-freeze repro, publication wiring, device
matrix), PER-60 (contract/UX amendments, consolidated discard), PER-20 (per-phase timing,
complete realtime, p95/energy proof). Prominent dated handoff on PER-22; issue-specific
acceptance deltas commented on PER-64/60/20. No runtime change, native build or deployment.
Device-only gaps remain: symbolicated crash/hang, exact per-symptom transport mapping,
latency/energy numbers. [PER-22](https://linear.app/evans-software-solutions/issue/PER-22)
and [PER-64](https://linear.app/evans-software-solutions/issue/PER-64) remain In Progress.

### 2026-10-10 — PER-22 partner workouts, notification taps and bounded recovery

[PER-22](https://linear.app/evans-software-solutions/issue/PER-22), existing
[PR #490](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/490),
implements `34-train-together/design.md` D15. Type-aware friend-request routing
covers old Profile payloads in cold/warm pushes and inbox taps. Partner view owns
top/bottom safe area, reuses active-workout header/exercise/grid styles, and shows
known plan/zero progress before sets. Named athlete tabs and visible Sharing action.
Initial signed activity publishes the plan without numbers; explicit numeric grants
send empty execution before first set, independently of PREV/logging. Revision zero
is allowed only for empty, unskipped activity. Retry resends the same signed event.
Discard uses root-mounted native Modal with the existing workout confirmation;
captured account/workout and owner-unmount guards remain intact.

Admitted foreground guest transport/heartbeat failure retains authority/journal
for one delayed fresh authenticated reconnect; account/background/cancel clear it.
Protocol/authorization errors remain terminal and private peer caches require fresh
owner authorization. Verified 14 suites / 357 tests; 14 targeted runtime modules
exceed 90% all coverage metrics. Root typecheck 9/9 and lint 6/6 (existing warnings),
whitespace pass. Ten-minute encrypted heartbeat simulation passes. Actual presenter
layouts reviewed at 320/390px with top 54/bottom 34 insets; committed evidence in
`specs/milestones/TRAIN-TOGETHER/evidence/ui-2026-10-10-partner`.

No exact cause established for Brad's 09:42 BST / 08:42 UTC phone disconnect.
AWS CLI/profile/CloudWatch connector unavailable locally; Lambda logs not inspected.
The initial idle-timeout hypothesis was corrected after finding encrypted 10-second
heartbeats; native deadlines are unchanged. Two phones need the matching updated
app (older parsers reject zero-progress activity). Device transport, push receipt,
Modal-over-sheet stacking and background behavior remain acceptance checks. No
native build/deployment/release performed. Next: review PR #490, then Brad builds
and repeats the recorded two-phone checks; PER-22 remains In Progress.

### 2026-10-09 — PER-22 TestFlight hub hierarchy/refresh follow-up

Brad reports PR #489 merged and staging TestFlight released; main verified
`49d5ede5`. Branch `codex/together-hub-staging-polish`, implements
`34-train-together/design.md` D14. Plain Sessions/empty state, one Join entry,
unboxed start action, whole-row session/workout choices with available duration
and exercise previews. Embedded partners retain My QR without a profile card;
accepted relationships override outgoing-request direction and stale requests
and sent notices reconcile on reads. Missing names avoid repeated fallback copy.

Hub never starts discovery. Explicit Join/Browse owns cancellation on blur only
while browsing. Partner reads run on focus, focused foreground, mutations and
user pull; removed 20-second polling. Only user pull drives RefreshControl.
Verified 9 mobile suites / 101 tests; changed runtime files ≥90% every coverage
metric, with Hub/WorkoutChoice presenters 100%. Root typecheck 9/9, lint 6/6
(existing warnings), diff whitespace pass. Actual presenters reviewed at 320/390px,
empty/populated/accepted and workout-choice evidence in Together polish folder.
Native scrolling, transport, refresh feel and battery impact remain device checks;
no native build/deploy/merge/Inspector trigger. Next: review follow-up PR then
Brad's staging build verifies a quiet hub and explicit Join/Browse/Scan journey.
[PER-22](https://linear.app/evans-software-solutions/issue/PER-22) remains In Progress.

### 2026-10-09 — PER-22 / PR #489 QR density follow-up

Brad requested the hard-to-scan session QR be corrected in the same PR.
Implements `34-train-together/design.md` D13: versioned DEFLATE/base64url local
invitation envelope, bounded incremental decoding, original signed authority
restored before verification, legacy raw links retained. Online tokens unchanged.
Signed open-session fixture link shrinks 1,137 → 719 characters (36.8%). All
session QR surfaces share a responsive renderer: 304px canvas on a standard
phone, 240px at 320px screen width, high contrast and a white quiet zone; invite
copy now stacks above the code. Uses pinned JS-only fflate 0.8.3 (no native build).

Verified: 9 mobile suites / 170 tests, including real signed credentials, tamper,
expiry, old links, Unicode, truncated input and oversized expansion. Changed
codec ≥98% statements/branches and 100% functions/lines; QR/invite presenters
100% all metrics. Typecheck 9/9 and lint 6/6 passed; diff whitespace clean.
Actual presenters inspected at 320px/390px; screenshots in Together evidence.
Not merged/deployed. Next: review PR #489 and Brad's two-iPhone OS/in-app scanning
acceptance at normal brightness, including invite/settings codes and app routing.
[PER-22](https://linear.app/evans-software-solutions/issue/PER-22) remains In Progress.

### 2026-10-09 — PER-22 staging join, guided start and discard corrections

[PER-22](https://linear.app/evans-software-solutions/issue/PER-22), branch
`codex/together-staging-followup`, based on merged PR #488 / `2f0df36d`.
Specs AC23–27 and D12 committed before implementation. Together embeds verified
local discovery, explicit Join/Scan and the partners list in one refreshable
scroll. Standalone invitation review works before a workout exists; opening a
link selects authority without admitting. QR/Copy/Share use the installed
variant's app link; iOS Share uses URL for AirDrop. A three-step start guide
chooses cached workout, audience and connection, then uses the existing
account-bound host intent. Existing personal sets are preserved.

Navigation no longer cancels adapter-owned local sessions. Scanners have fixed
preview bounds and permission-prompt inactive is nonterminal. Retained callbacks,
background/unmount and account changes invalidate late UI effects. Explicit local
stop/discard cancels only the acknowledged public session identity. Cloud
`stop-sharing` persists departure/closure through the outbox without completion,
history or rating, and retains private own logging. Discard uses the existing
durable local/cloud retirement command and is exposed through settings, finish,
rating and recovery. Peers retain their own work.

Partners use pull-to-refresh, readable rows/photos, neutral missing-name labels,
a profile-edit route, foreground refresh and periodic request refresh. Request
creation inserts one recipient `friend_request` in the friendship transaction,
then dispatches through existing push preferences/devices after commit; replay
never inserts or sends twice. No schema migration.

Verified: 71 relevant mobile suites / 1,395 tests; 54 focused new-flow tests with
all four new modules >=90% in every metric (Join branches 90%). Invitation parser
and installed-scheme adapter 100%. Full core 397 files / 5,501 tests, coverage
98.07 statements/lines, 94.30 branches, 97.78 functions; supplemental current
social/Together 114 tests include former-member stop replay preserving renewed
grants. Backend changed runtime files >=90% in all metrics. Root typecheck 9/9,
lint 6/6 and non-native build tasks 14/14 passed. Initial unbounded competing
runs hit two backend timeouts and a cascading mock failure; bounded rerun passed.
Existing ActiveSession/WorkoutRating container coverage remains below per-file
90% (81.63/75.89 and 80/78.33 statements/branches); no exclusion or lowered
threshold introduced. New discard hook is 100% statements/functions/lines and
97.05% branches. No Inspector trigger.

[Layout evidence and limits](specs/milestones/TRAIN-TOGETHER/evidence/ui-2026-10-09/README.md)
shows actual presenters at 320/390 widths with simulated state. Not merged,
deployed or released; no native/prebuild/EAS/mobile build. Native QR/OS handoff,
AirDrop, camera preview, pull gesture, push receipt and two/four-phone networking
remain unverified. The precise original unexpected-sharing event remains
unidentified; true background still ends local sharing and safe resume remains
outstanding. Next: review this correction branch, deploy its backend with the
app changes, then Brad builds and runs the recorded two-iPhone acceptance journey.

### 2026-10-07 — PR #488 athlete UI, finish scope and input/lifecycle follow-up

[PER-22](https://linear.app/evans-software-solutions/issue/PER-22) /
[PER-64](https://linear.app/evans-software-solutions/issue/PER-64).

Together now uses the Claude export’s single 26-point presence avatar (no nested
profile rings), named roster cards and live profile updates. Unknown athletes use
neutral labels instead of account IDs. Removed the Together-only Skip Exercise
control to preserve the normal active-workout layout. Active hosts choose Finish
for all or Finish just for me; others rate only their own result. Finish-all shows
group cards on the normal rating screen, with each athlete rating on their phone.
The guest group-context route does not grant host finish-all authority.

Quick-fill synchronously persists its signed own journal, but transport crypto,
projection and publication now run on a later turn in command order. Real SQLite
regression proves two durable commands and zero transport calls before yielding,
then versions [0,1]. No verification removed and no device speed claim. Transient
iOS inactive interruptions no longer terminally cancel the lobby or abort host
promotion. True background still clears transport/keys and ends sharing; safe
background resume remains outstanding. Copy says Sharing ended / continue your
workout, never claims completed save. The exact owner event is not yet correlated.

Inspector found private completion re-closing ended sharing and permission-prompt
host promotion invalidation; both fixed with regressions. Further closure-delivery
retry regression guards persisted closure replay before summary/cancel.
Actual presenter browser screenshots: evidence/ui-2026-10-07-followup, with simulated
athletes and explicit native-sheet/slider/icon substitutes. No native build,
physical-device acceptance, deploy, merge or CI Inspector.

Validation: 599 mobile suites / 8,271 tests pass; root typecheck 9/9 and lint
6/6 pass. Final local Inspector review is clean, including the closure retry.

Sentry OAuth connected and staging reviewed on 7 October. PERSISTENCE-MOBILE-2's
latest event confirms PostgreSQL 22P02: a legacy local- session ID reaches the
Together UUID draft lookup. The existing PR backend guard addresses that exact
query; deploy it before retrying retained queue entries. PERSISTENCE-MOBILE-6
records four >=2-second simulator app hangs (release 1.1.3+1); main/JS stacks
returned redacted, so causality and performance resolution remain unproven.
Staging mobile log search over seven days returned no entries. Neither Sentry
issue was resolved or suppressed. No additional speculative runtime patch.
Next: review PR, deploy backend changes from prior handoff, then owner trials
and fresh hang evidence. Preserve unrelated AGENTS.md changes.

### 2026-10-07 — PR #488 normal Together completion and escape

[PER-22](https://linear.app/evans-software-solutions/issue/PER-22) /
[PER-64](https://linear.app/evans-software-solutions/issue/PER-64)

Complete and shared End now use the existing workout rating and saved-summary
flow. Each athlete confirms only their own result; successful save clears the
active pointer and closes the lobby. Host finish-all reaches each athlete’s rating
screen, including late shared-session binding and returning from another screen.
The rating route binds its original account/workout ID, preventing stale screens
from saving a replacement workout. Unsupported retained edits remain explicit
recovery exceptions; network failures preserve retryable personal work.

Confirmed End/discard retires the own durable draft without creating history,
clears the active UI and cannot resurrect it from an unmarked personal mirror.
Offline cloud discard retains an idempotent membership-retirement operation that
must reconcile before a later host/join. The authenticated discard route cannot
revoke current athletes’ grants when called by an already removed participant.
Startup renders one preparing body with pinned Cancel until promotion completes;
cancelled delayed starts cannot reopen. Confirmed results mark logged sets
completed, fixing empty stats. Owner-only summary reads hydrate canonical PR and
monthly counts after effects finish without recording a second workout.

Validation: mobile 599 suites / 8,236 tests pass, with coverage
96.35/91.69/96.38/97.71%. Local Inspector clean after lifecycle, stale-route and
former-member retirement fixes. Core 397 suites / 5,497 tests pass (98.07/94.30/97.78/98.07%).
Completion/discard commands have 100% coverage; end-navigation hook 97.67/90.9/
100/100%; summary hydration helper 100%. Three new rating regressions fail against
the old container. Typecheck 9/9, lint 6/6 (existing warnings), non-mobile build
12/12 pass. Actual preparing/summary presenters have simulated browser screenshots
in evidence/ui-2026-10-07; native rating, gestures and mixed-device proof remain
owner acceptance work. No native/prebuild/EAS build, deploy, merge or CI Inspector.

Next: owner review of PR #488, backend deployment including discard/summary routes
and existing opaque-ID sync fix, then trial the normal finish and broken-state
exit paths with valid paid staging accounts. PR and PER-22/PER-64 remain open.

### 2026-10-06 — PR #488 paid-access entry guard (PER-22 / PER-64)

The Together entry previously checked only for a configured adapter. New sharing
now requires account-bound verified paid readiness from the existing provisioning
adapter. It exposes only state/expiry/error, never credentials or signing seeds.
Valid signed cached credentials preserve offline entry; account changes, expiry
and definitive denials remove access. The detail/personal-active Start control is
hidden when unauthorized. Train → Together shows subscription selection only for
paid denial, with checking/retry for other states and Check access again after an
upgrade. Partner management and existing own-workout completion/recovery remain
accessible. No staging subscription records were changed.

Retry bounds connectivity lookup and can supersede a hung preparation; stale
responses cannot publish authority. Auth bootstrap remains pending until the
hook's own auth read settles, independently of the active-workout auth read.
The staggered-auth integration failed before this guard and passes after it;
three entry-gate regressions fail against the old hub presenter. Local Inspector
clean after resolving independent auth bootstrap and locked-state recheck leads.

Focused adapter/hook/binder: 123 tests; gate 100/97.61/100/100%, provisioning
96.59/93.66/100/98.8%, binder 100%. Entry/recovery containers: 121 tests pass.
Typecheck 9/9, lint 6/6 and non-mobile builds 12/12 pass. Existing active/detail
monolith whole-file coverage gaps remain, with no exclusions. Browser screenshots
use actual hub presenter with simulated state; native-device proof remains open.
Full mobile: 595 suites / 8,178 tests pass; aggregate coverage
96.37/91.73/96.49/97.73%.

Staging diagnosis: latest successful deployment is still a773d581, so the PR's
opaque-ID sync fix is not deployed. The owner's queried staging subscription is
cancelled/expired and its complimentary grant revoked; the paid denial is valid,
not a simulator restriction. No deploy, native/prebuild/EAS build, merge or CI
Inspector trigger. Next: owner review and backend deployment, then trial with a
valid staging entitlement. PR remains open.


### 2026-10-06 — PR #488 partner drawer and connection-control correction

Partner management now uses the reviewed fixed HeaderBar/back icon and a separate
scrolling body. All three drawers are root siblings of that body, not children of
an outer ScrollView. The code drawer centres a compact QR and pins New code,
Share and Copy actions. Native Share uses the issued partner code; failures remain
visible inside the drawer. The active-workout bar is hidden on the partners route
without stopping or deleting the workout, and reappears on returning to Train.

A sole local connection is explanatory text rather than a button with no effect.
When online is available, the connection choices are visibly selected accessible
radio cards. The local copy explains joining the same Wi-Fi/hotspot before Start.
The simulator screenshot's paid-access copy maps to PAID_REQUIRED in current code;
no simulator-only block was found. Actual account/environment eligibility remains
unverified, pending owner confirmation; do not bypass the paid-access policy.


Verification for this UI follow-up: mobile 594 suites / 8,141 tests pass;
coverage 96.36/91.69/96.48/97.73%. All four changed runtime files exceed 90%
in every metric; connection choice is 100%. Typecheck 9/9, lint 6/6 and
changed-file formatting pass. Partner tests cover drawer/scroll ancestry,
Share failure/copy fallback and code preservation; overlay regression verifies
hide/return without draft loss. Browser screenshots at 402×874 use the actual
presenter/header with a simulated sheet shell, not native-device proof. Local
Inspector clean for the connection and partner-layout follow-ups. No native build,
deployment, merge or CI Inspector trigger.

### 2026-10-06 — PR #488 final owner-testing corrections and validation

Successful local Start now hosts, promotes the current workout and publishes its
plan before the reviewed invite screen. Failed publication has an explicit retry
without another lobby/checkpoint. Online hosting creates a real server invitation;
expired/consumed invitations are cleared, with generation retry without rehosting.
Online QR capture fills the token for deliberate joining through Online join.
Copy/Share validate current invitation authority; cancellation resets scanning.
Pinned Back to my workout dismisses the invite without closing the session.

Final verification: mobile 594 suites / 8,137 tests pass; coverage
96.36/91.71/96.48/97.73%. Core 396 suites / 5,489 tests pass, coverage
98.07/94.29/97.78/98.07%. Root typecheck 9/9, lint 6/6, changed-file
formatting and non-mobile builds 12/12 pass. New presenters reach 100%; local
lobby, cloud container and cloud recovery exceed 90% across all metrics. Existing
active/detail monolith coverage gaps and Jest act/timer warnings remain; no
exclusions added. Local Inspector clean after fixing partial plan-publication
retry, stale single-use online invitations and scanner dismissal lifecycle.

Visuals in evidence/ui-2026-10-06 cover local/online connection, local/online host
invitation, rejected/pending admission recovery. Real RN-web components use
browser sheet shells, simulated adapters and a sample QR matrix; these are not
native navigation/scanning or physical-device proof. PR #488 stays open. No
native/prebuild/EAS build, deploy, CI Inspector or merge. The original live server
rejection remains unidentified; specific known API errors now have useful copy.

### 2026-10-06 — PR #488 detail start lost during auth bootstrap

Owner testing exposed a real route-lifecycle gap: useAuth initializes with a null
session while loading local credentials, and ActiveSessionContainer cleared the
Together audience/account parameters as if the account had changed. The workout
then opened personally with no automatic host request. Wait for auth resolution
before invalidating that intent; confirmed account mismatch remains rejected.

The old test used a spy-only router.setParams, leaving consumed parameters in its
mock. The regression now applies parameter changes and loads the selected workout
through the real auth/session hooks. It fails against the old implementation (host
called zero times) and passes with the bootstrap guard; 44 active-container tests
and both active-hook tests pass. The failed-cloud-start review dead end is also addressed: a rejected first request
can explicitly restore personal logging, while ambiguous admission keeps its
identity and offers retry. Storage/account/newer-workout guards remain. Seven
recovery regressions fail with the old runtime. Known API denial codes have more
specific messages; the actual runtime reason for Brad's original rejection is
still unknown. Broader final validation is recorded below.

### 2026-10-06 — PR #488 local friends-only audience and explicit connection

This supersedes the cloud-only Training partners mapping in the earlier handoff.
Training partners now defaults to local hosting. Audience and connection are
separate: Online is an explicit choice and the only choice labelled internet
required. Local hosts share a signed code/QR; joiners need valid cached credentials
and a fresh signed friendship proof for the exact host/guest pair. Strangers cannot
enter through host approval. Friends-only sessions expose no public discovery
summary; automatic friends-only nearby discovery is not implemented.

Signed rosters retain the friends restriction across reconnect, persistence and
backend recovery; guests and backend reject policy downgrades. Backend deployment
is required for recovery with the new optional signed audience marker. Legacy
rosters remain supported. Partner management stays under Train → Together.

Backend: 396 suites / 5,489 tests pass (98.07/94.29/97.78/98.07% coverage).
Mobile: 593 suites / 8,106 tests pass; coverage 96.43/91.73/96.53/97.78%.
Focused UI/lifecycle: 171 tests pass. New connection presenter has 100% coverage;
Together lobby container exceeds 95% all metrics. Typecheck 9/9, lint 6/6 and
changed-file formatting and non-mobile builds 12/12 pass. Local Inspector reports
no actionable code findings.
Evidence: partners-local-connection.png and partners-online-connection.png in
specs/milestones/TRAIN-TOGETHER/evidence/ui-2026-10-06/. Actual RN-web setup
contents use a browser sheet shell; this is simulated visual evidence, not native
geometry or physical-device proof. No native/prebuild/EAS build, CI Inspector,
deployment or merge. Rich hub feed and remembered audience defaults remain open.

### 2026-10-06 — PR #488 Train navigation and offline-partner clarification

PER-22 / PER-64: partner management belongs under Train, not as a detour from
workout setup. The reviewed Together segment now exposes the Training partners
entry and a workout-selection entry. Opening partners pushes the existing screen;
Back returns to the persisted Together segment. Removed the pre-start management
link. This restores the requested entry points; the prototype's richer hub session
feed and remembered audience defaults are not claimed as implemented here.

The Training partners audience currently performs online cloud discovery. It is
not a requirement that friends train online: existing Private/code/QR and Open
nearby/network sessions admit verified accepted partners offline without extra
approval, with valid cached credentials and friendship proof. Expanded the actual
local controller regression across both audiences. Setup now distinguishes online
partner discovery from local joining. No friends audience is mapped to public
local advertising; private friends-only local discovery remains unimplemented.

Visual evidence: `evidence/ui-2026-10-06/train-partners-entry.png` (actual hub and
presenter with simulated segment/account/navigation dependencies) and
`local-partner-copy.png` (actual setup contents, browser sheet-shell substitute).
No native/prebuild/EAS build or physical-device evidence. Focused verification:
167 tests across five suites pass. Train hub 100/96.66/100/100% coverage; segment
store, new hub presenter and changed setup/audience presenters 100% all metrics.
Existing Jest configuration/open-handle warnings remain. Local review has no code
findings and scoped visual match; typecheck 9/9, lint 6/6 and formatting pass.
Full mobile/backend validation at 429d3885 remains the preceding baseline.


### 2026-10-06 — PR #488 opaque personal IDs and missing partner audience

[PER-22](https://linear.app/evans-software-solutions/issue/PER-22) /
[PER-64](https://linear.app/evans-software-solutions/issue/PER-64): ordinary mobile
session IDs are opaque `local-…` strings. Enabling Together caused its promotion
lookup to bind them against a UUID draft column, raising PostgreSQL 22P02 and
stranding completed workouts in failed sync. The server now only performs that
lookup for canonical UUIDs, retaining opaque idempotency keys unchanged. Existing
queued payloads can be retried after backend deployment; no queue deletion, ID
replacement or migration is required. Promoted UUIDs still reject solo completion,
including uppercase UUID input. Real PGlite regressions fail before the fix and
pass after it, checking one session/exercise survives repeated record calls.

The exported design's Training partners choice was omitted, not an approved
change. Restored in detail and active-solo setup and wired to cloud hosting then
friends visibility; explicit publication errors do not claim discovery succeeded.
Add/manage training partners opens the existing request/accept/code/QR flow before
starting. Bounded nearby/network wording remains deliberate; cloud friends need
internet while local authorized sessions do not. Persistent default audience is
still absent and explicitly recorded in DESIGN-REFERENCE.md.

Backend: 396 suites / 5,488 tests pass; aggregate coverage 98.07/94.29/97.78/98.07%.
Changed repository has 98.16% statements, 92.48% branches, 100% functions.
Phone-sized real presenter-content screenshots use a browser sheet-shell substitute:
`evidence/ui-2026-10-06/training-partners-selected.png` and `audience-private.png`.
No native/prebuild/EAS build, live deployment, data discard or CI Inspector trigger.
Mobile: 592 suites / 8,089 tests pass; coverage 96.43/91.72/96.53/97.78%.
Focused audience/lifecycle run: 209/209. New setup/audience presenters reach 100%;
Together cloud/lobby containers exceed 90% on all metrics. Existing detail/active
monolith coverage gaps remain (no exclusions added). Root typecheck 9/9, lint 6/6
(existing warnings), non-mobile build 12/12 and other workspace tests 17/17 pass.
Changed-file formatting passes; existing Jest timer warnings remain. Local
Inspector found no blocking issues. PR #488 stays open for Brad's manual merge;
backend deployment is required to repair the sync path. Then reload the updated
app for the audience entry and trial the actual partner flow on devices.


### 2026-10-06 — PR #488 workout-detail footer overlap

Brad's latest checkout contained b8b2047f but Together remained invisible.
The new row sat outside the existing absolutely positioned Start workout footer,
which painted over it. This was a layout bug, not evidence of missing native
capability. The earlier isolated-component preview did not exercise page layout.

Together and Start workout now share one non-shrinking, in-flow footer. Its height
is reserved by the scroll layout; the solo-only footer retains its prior layout.
A regression asserts both controls share that footer and Together remains tappable.
43 focused presenter/container tests pass; root typecheck/lint and changed-file
formatting pass. Local Inspector clean. Previous and fixed full presenters were
rendered at 402×874: the old code reproduces the hidden entry, the fix places it
above Start workout. Evidence: `specs/milestones/TRAIN-TOGETHER/evidence/ui-2026-10-06/`.
These are RN-web layout fixtures with browser substitutes for native icons,
gradient and safe area, not physical-device proof. No native build was run.

Next: pull this follow-up from PR #488 and reload the local app. PER-22 / PER-64
remain open for runtime/device acceptance. Preserve unrelated AGENTS.md edits.


### 2026-10-05 — PR #488 reviewed Together entry and honest preparation errors

[PER-22](https://linear.app/evans-software-solutions/issue/PER-22) /
[PER-64](https://linear.app/evans-software-solutions/issue/PER-64): Brad supplied
the Claude v2 export and requested UI corrections in the existing open PR #488.
Add its slim Together entry above workout detail's existing Start workout button;
the rest of that page stays unchanged. Reuse the entry during a solo workout.
The setup sheet creates no workout/lobby on cancellation. Explicit Start preserves
loadout/cap checks, resumes existing personal work with a warning, and carries a
single account-bound audience intent through preparation. Dismiss/background or
account changes invalidate it; existing cloud/local checkpoints cannot create a
second lobby. Join stays available inside the active setup sheet.

Choice cards use the exported geometry, white labels, muted descriptions and cyan
selection markers. Approved bounded local choices and separate consent remain;
no unrestricted public/coached/default-setting behaviour is inferred from the
historical prototype. See DESIGN-REFERENCE.md and FRONTEND_BRIEF.md.

Provisioning previously collapsed authoritative 4xx responses into unauthorized,
which the UI mislabeled as a subscription failure. Preserve safe denial categories
while still clearing rejected sharing authority. Only explicit PAID_REQUIRED now
shows paid-access copy; authentication, environment/route, revoked-device and
registration failures have distinct messages. Brad's exact failing runtime
response is still unverified; matching staging environment values/deployment alone
does not establish entitlement or physical connectivity.

Validation: full mobile 592 suites / 8,073 tests; coverage 96.43% statements,
91.71% branches, 96.52% functions, 97.80% lines. Typecheck 9/9, lint 6/6 (existing
warnings), formatting pass; focused Jest runs also report lingering test timers; non-mobile tests 18/18 and builds 12/12 are cache hits.
Provisioning regressions fail with the old mapping restored. Existing ActiveSession
and WorkoutDetail monoliths retain below-90% whole-file coverage; this run does not
claim those legacy gaps are closed. New audience/entry presenters and lobby
presenter have 100% measured coverage; final focused run 119/119, including
existing-workout preservation, signed-out/cap refusal and background cancellation.
Local Inspector clean after fixing the
existing-authority auto-host race. Actual RN-web component screenshots compared
with the exported first-run screen: `specs/milestones/TRAIN-TOGETHER/evidence/ui-2026-10-05/` (component preview and
Claude reference). This is simulated component evidence,
not native sheet/device proof. No native/prebuild/EAS build or CI Inspector run.

Next: Brad pulls PR #488 and tests the entry and resulting specific preparation
message locally; exact account denial, native compilation and mixed-device
acceptance remain open. Manual merge/build ownership stays with Brad.


### 2026-10-05 — PR #488 owner-build Swift visibility correction

Brad tested PR #488 locally before merge. His actual xcodebuild log now reaches
TogetherNearby compilation with Nearby resolved, and reports one compiler error:
`deadline` takes the private nested `Peer` type but is not itself private.
Mark the helper private and update the existing source-test boundary. This is
an access-control correction, not another dependency workaround. The full native
build remains Brad's to rerun; no build was initiated here.
[PER-64](https://linear.app/evans-software-solutions/issue/PER-64).


### 2026-10-05 — PER-64 Nearby registration through React Native

PR #486 is merged at a773d581. Brad's owner iOS build failed at
`import NearbyConnections`. PR #488's initial custom import-path correction is
superseded: React Native 0.83.4 already provides `spm_dependency` and its
post-install SPM manager clears unregistered remote package references. The
original Together hook ran before that manager and could lose its registration.

TogetherNearby.podspec now declares the pinned Google product through the real
React Native helper; React Native owns registration and Swift import paths.
The Expo plugin only sets permissions, with no new Podfile registration hook.
Brad explicitly requested no old-hook compatibility because this is unreleased
and only used in local testing. The custom Ruby helper is deleted entirely.
Existing locally generated iOS projects must be regenerated to remove the old
hook and app package references; preserve any manual native changes first.
Fresh projects use normal Expo/CocoaPods setup.

Validation uses the actual installed React Native SPM manager and actual podspec,
with temporary CocoaPods/Xcodeproj projects, including configuration/platform import paths and unrelated registered dependencies.
This is configuration evidence, not SDK compilation or final application linking.
Expo plugin tests: 7 passed with 100% measured coverage. Mobile typecheck, lint
(no errors; existing warnings) and changed-file formatting pass. Local Inspector
and final fixture evidence are recorded in the PR. No native/prebuild/EAS build,
pod install, package resolution, deployment or merge was run.

Next: Brad reviews/merges the revised PR #488, pulls, regenerates his local iOS
test project with his normal Expo workflow, installs pods and retries his native
build. No compatibility cleanup remains. Physical-device Together acceptance remains open.
[PER-64](https://linear.app/evans-software-solutions/issue/PER-64) /
[PER-22](https://linear.app/evans-software-solutions/issue/PER-22).

### 2026-10-05 — PR #486 five-lead review

[PER-64](https://linear.app/evans-software-solutions/issue/PER-64) /
[PER-22](https://linear.app/evans-software-solutions/issue/PER-22): reviewed the
five new Inspector comments on 5302d5fc. Confirmed peer-leave receipt cleanup,
queued same-kind cloud consent versions, transient roster collapse and Nearby
permission callback context loss. Fixes scope receipts to affected peers, preserve
ordered consent intent, retain last-known membership without retaining sensitive
peer values, and capture permission requirements before the prompt with safe
cached-client teardown. Local review additionally caught consent and own-command
version double-counting when a poll observes a commit before its response arrives;
queued versions use the maximum acknowledged/pending version rather than counts. Regression tests cover these paths; native evidence is
source-contract checks only, not compilation or physical prompt proof.

The zero-set template lead conflates social template copying with live shared-plan
adoption. Social templates legitimately retain zero target sets and copy via the
backend; live adoption consumes a separately validated plan. Preserve that contract
and add coverage rather than modifying template data. Local Inspector clean at
98c62d5a. Final mobile: 592 suites / 8,045 tests; coverage 96.42% statements,
91.73% branches, 96.49% functions, 97.79% lines. Typecheck 9/9, lint 6/6
and formatting pass. Focused shared/native 61 tests and cloud/API 113 tests pass;
reverting fixes reproduces receipt and cloud races. Backend is unchanged in this
batch; prior full backend validation remains applicable. Brad retains manual merge/build
ownership; no native build, deployment or CI Inspector trigger.


### 2026-10-05 — PR #486 bounded PREV transfer and own-history hydration

[PER-64](https://linear.app/evans-software-solutions/issue/PER-64) /
[PER-22](https://linear.app/evans-software-solutions/issue/PER-22): Brad approved
this follow-up before manually merging PR #486. PREV now references the granted
plan and supports up to 2 MiB encrypted envelopes through ordered authenticated
12,000-character chunks. Other messages retain the 30,000-byte cap. Partial data
never reaches history; fixed expiry, bounded queues, signature/hash verification,
current grants and disconnect cleanup apply. Relay forwarding does not block
incoming revocation. Host remains blind to guest-to-guest PREV plaintext.

Own-only API hydration filters relevant non-skipped exercises before selecting
latest sets older than the original workout start. Cached offline sharing remains
available; fresh rows publish only for the unchanged account/workout/grant.
Newer offline history is preserved. Both publication paths filter current skips.
Target-37 Android permissions now cover Nearby and LAN/hotspot while current
target 36 remains unchanged. Camera copy includes Together QR scanning.

Local Inspector found and re-reviewed relay revocation and skipped-history defects;
both are fixed. Focused secure-transfer tests: 132 passed, chunk assembler 100%
coverage, link/session above 90% on all metrics. Owner-history API/repository tests
include real PGlite and a failing filter-revert regression. Permission evidence is
source/plugin tests only. No native/prebuild/EAS/mobile build, deployment or merge.
Final full mobile: 592 suites / 8,036 tests; coverage 96.42% statements,
91.73% branches, 96.49% functions and 97.79% lines. Non-mobile tests 18/18
(core 5,485; web 1,594), typecheck 9/9, lint 6/6, non-mobile build 12/12 pass.
Repository formatting found one changed design document; corrected and rechecked.
Latest main 85ec607f merged without source or STATE conflicts; local instruction
files preserved byte-for-byte. Remaining: Brad's native build and
physical mixed-device/radio/permission/reconnect/throughput acceptance; tests use
simulated links with real crypto/SQLite, not physical radio proof. See TRANSFER.md,
HISTORY-LOADING.md, TEST-READINESS.md and SMOKE_TEST.md for bounded contracts.


### 2026-10-05 — PR #486 next Inspector batch and staging coverage

Brad requested broad API/integration/container/presenter coverage before his
manual staging merge. The previous normal CI run 37308617753 passed, including
Unit Tests & Coverage (15m9s), before this new Inspector batch.

Confirmed delegation durability/peer-isolation/cleanup failures, stale cloud
conflict authority and backend membership/privacy issues are corrected
with fault injection and real SQLite/PGlite-backed regressions. Related consent,
leave and private-completion event paths are included. Cloud runtime and recovery
container tests exercise immediate stale finish, fresh review, offline failure
and account changes; source and UI coverage exceed 90% in the focused run.

The repeated cancellation race remains disproved by the shared requester lock.
Original workout start times remain valid for retained/recovered work; cloud
session creation uses server time rather than backdating session metadata.
Required native modules remain mandatory as Brad requested; missing module names
are now reported through enabled Sentry without weakening or breaking the gate.
A valid corrected app policy already replaces a cached excessive floor: tests
cover recheck and durable replacement, with no reinstall. Policy caps/expiry
would undermine mandatory version enforcement and are not introduced.

Together deployment defaults stay enabled as approved. Explicit true/false,
1/0 and on/off now normalize case/whitespace; unknown explicit values abort
configuration. Eighteen table-driven tests cover rollback settings; restoring
the old comparator makes regressions fail. New staging cases are in SMOKE_TEST.md.
Full local Inspector found three additional cloud defects: delayed private polls
could overwrite acknowledged edits, null substitutions were ignored, and a
conclusively rejected initial admission trapped personal work. Regression fixes
cover own-revision monotonicity, substitution reset/name restoration and safe
first-attempt rejection recovery, retaining ambiguous admission retry identity.
Reverting backend fixes reproduces five failures; delegated durability/cleanup
and cloud snapshot/substitution regressions also distinguish the old behavior.

Local Inspector re-review is clean after session-scoping the own revision guard,
using the canonical plan base for substitution resets, and preserving edits made
during/after a rejected admission. Focused final cloud adapter/container tests:
136/136, every changed runtime/UI file above 90% on all coverage metrics.
Final full mobile: 588 suites / 7,989 tests passed; coverage 96.42% statements,
91.72% branches, 96.50% functions, 97.78% lines. Full non-mobile tests 18/18
(core 5,477); non-mobile build 12/12; typecheck 9/9; lint 6/6 and formatting pass.
Backend repository coverage is 99.75% statements / 97.87% branches; recording
is 100% on all metrics. Intermediate runs exposed new test-fixture/fix edge cases;
those were corrected before the final complete passing run. No exclusions or
thresholds changed. PR #486 records each lead's disposition and keeps the
acknowledged PREV >30 KB limitation and physical-device acceptance outstanding.
Unrelated AGENTS.md, CLAUDE.md and specs/_agent.md edits remain untouched.
No merge,
CI Inspector, native/prebuild/EAS build or deployment was initiated.

### 2026-10-05 — PR #486 eight-lead validation

The replacement unit-test/coverage CI run 37302424575 passed (23m6s), clearing the
referral timing failure at 946db9c4. Brad then requested validation of eight new
Inspector leads. The outbox conflict, stale checkpoint save and review-preview
mutation findings were confirmed and corrected with regression coverage. Rejected cloud
version conflicts are retired without rebasing stale writes; personal drafts
require explicit reviewed reconciliation. Local full-snapshot saves carry an
opaque checkpoint version and reject stale writers before journal/cache mutation.
Metadata-only UI edits apply their narrow patch to the current workout snapshot.
Review previews no longer persist retainedLocalChanges; explicit commits do.
Local Inspector also caught unmapped new sets receiving unstable IDs after a
conflict: saveDraft now durably assigns IDs before pausing outbound projection.
Repeated previews and active/private completion preserve local IDs without
duplicating rows.
The redundant pre-send PREV clear was removed, while authority failures still
purge private caches until refreshed authorization and a new PREV fetch.

Cancellation/approval already serialize on the same requesting-user row lock;
regressions exercise both competing call orders and repeat cancellation with a
new key. Already-rejected requests correctly report no pending admission.
Removed admitted users retain cloud-owned private results and must not detach
into duplicate standalone results. Multiple CocoaPods post_install hooks are
invalid upstream; the Expo hook guard stays in place, with no native build run.

The PREV 30 KB envelope limit is a confirmed, documented size limitation, retained
explicitly rather than silently truncating history. A 50-exercise ×5-set snapshot
is rejected before send/replay mutation, and subsequent bounded sharing remains
usable. Full large-snapshot support requires authenticated chunking/reassembly;
it is not claimed complete by this PR. Original personal history stays intact.

Focused cloud tests pass 179/179 (91.71% branches); checkpoint tests pass 98/98
(98.25% branches). Reverting guards/preview/outbox fixes makes their regressions
fail. Backend tests pass 5,474/5,474; non-mobile tasks 18/18, build 12/12,
typecheck 9/9, lint 6/6 and repository formatting pass. Final local Inspector
found no further unaccepted defects, retaining the documented PREV size limit.
Full mobile: 587 suites / 7,956 tests passed; coverage 96.42% statements,
91.72% branches, 96.50% functions, 97.78% lines. Per-lead dispositions are
recorded in PR #486. No merge,
native/prebuild/EAS build, deployment or CI Inspector trigger is authorized here.

### 2026-10-05 — PR #486 CI referral-test timing fix

CI run 37300755593 failed one existing SubscriptionSelectionContainer referral
assertion (7,941 passed). Coverage passed: 96.4% statements, 91.71% branches,
96.46% functions, 97.75% lines. The same test passed locally, so the observed
failure is intermittent. Referral tests now use scoped virtual timers to drive
React Query notifications through auth/bootstrap rather than racing RTL's 1s
wall-clock wait. Real adapters/hooks and UI assertions remain; cleanup unmounts
before timers are cleared and real time is restored. No production code or
coverage threshold changed. Local incremental Inspector is clean; focused 23
assertions, mobile typecheck, targeted lint and formatting pass. Full coverage
and the replacement CI run are recorded in the PR handoff.

### 2026-10-05 — PR #486 release gating and Inspector follow-up

Brad explicitly superseded development-only/production-disabled packaging:
Together must be available in release builds and the backend need not stay
disabled. Partners route now exports its container directly. Providers compose
Together without a development/environment test flag; obsolete test-gate code is
removed. Backend infrastructure/deployment variables default enabled, with
explicit false retained as an operational rollback. Friends-only remote
visibility/discovery no longer depends on the venue-directory switch, which
remains off; all paid, friendship, block and admission checks remain.

Native version 1.1.3 includes ExpoApplication plus Together native modules. A root
mandatory-update gate precedes AppProviders, checks the actual installed native
version/capabilities, and reads public `/app-policy` with independent platform
minimums. Cached policy is scoped by API environment; compatible offline launches
continue, while stale cache cannot weaken an accepted in-memory requirement on
foreground/retry. Store update, store-failure and internal-distribution states use
existing foundation components. The OTA manifest supplies at most a store-listing
identifier, never installed-version authority.

Existing 1.1.2 clients do not contain this gate. A separately reviewed compatible
bootstrap OTA or native update is required before they can honor the policy;
shipping only the 1.1.3 runtime cannot retroactively force them. Owner-controlled
builds, store availability and deployment remain outstanding. No build, deploy,
OTA publication, merge or CI Inspector trigger was run.

Validated CI Inspector lead 4182992617: removed global 100-row PREV lookup truncation
and receiver ceiling. Real SQLite/encrypted/replay/revocation tests preserve all
105 rows including the final exercise; duplicate keys and oversized snapshots
reject atomically under the existing 30 KB envelope cap. Local Inspector also found
and fixed stale-policy downgrade and the friends-discovery activation mismatch.
Follow-up validation: mobile 587 suites / 7,942 tests; non-mobile tests 18/18
(core 5,472); typecheck 9/9; lint 6/6; non-mobile build 12/12. Latest
update-policy/SQLite regressions pass 36/36; restoring the SQL truncation makes
the 105-row regression fail. Local Inspector full follow-up and final incremental
sweep are clean. Update-screen screenshots are simulated RNWeb evidence only.
PR #486 remains open for Brad to review and merge; prior results below describe
the earlier development-only implementation.

### 2026-10-05 — consolidated Together test implementation (PER-64 / PER-22)

Brad superseded the sequential PR plan with one consolidated implementation PR.
Leave it **open for Brad's manual review and merge**; no auto-merge. Based on
freshly pulled #485/main `bc4c34f3`, branch `codex/together-own-result-recovery`.
Pre-PR fetch still matches that main. Prior STATE entries are preserved below.

Connects own-result saving/reviewed offline recovery, shared plans, named partner
views and safe nonnumeric progress, independent numeric/PREV/logging grants,
revocation and recipient cache purge, host removal and explicit finish/leave.
Cloud friend/invitation sessions retain authoritative personal drafts and stable
retry keys; original start times, private continuations and partial recoveries
preserve unsent personal work. Four concurrent seats include the host; removed
cloud athletes keep private results without reclaiming their former admission.
Person-code/QR friend requests, block/report and independent template copies are
wired. Nearby iOS/Android module and explicit Android hotspot-owner transport are
included with pinned SDK linkage and bounded buffers, reusing authenticated LAN
identity/encryption. No worldwide directory or automatic authority handover.

Production remains disabled. Testing requires the explicit public test flag plus
`__DEV__`, a compatible Brad-built development client and configured test backend.
No native/prebuild/EAS/mobile build, deployment or migration apply was initiated.
No lower-priced subscription or coached-class work. Exact prerequisites, schema
and limits: [TEST-READINESS](./specs/milestones/TRAIN-TOGETHER/TEST-READINESS.md).
[SMOKE_TEST](./specs/milestones/TRAIN-TOGETHER/SMOKE_TEST.md) records physical
acceptance, including four mixed-platform phones, offline/restart/reconnect,
permissions, hotspot routing, independent history and reviewed UX. Swift syntax,
Xcode-project fixtures and simulated delivery do not prove native SDK compilation
or physical-device behavior. Unsupported signed-plan edits remain personal with
explicit omissions; partial saves retain differences rather than discard them.

Local Inspector found and fixed historical capacity consumption, an action queued
during cloud refresh returning before delivery, and an old iOS Nearby write timer
disconnecting a replacement peer. Incremental review also covers UI account/lifecycle
races, review navigation and local write failures. Typecheck 9/9, lint 6/6 (existing
warnings), non-mobile tests 18/18 (core 5,466; web 1,594), non-mobile build 12/12.
The initial combined non-mobile run hit two unrelated web timeouts; serialized
workspaces passed without test changes. Initial full mobile: 7,917 passed, one
stale provisioning mock expectation failed; corrected expectation plus latest
UI changes passed 98 focused tests. Final full mobile executed 584 suites / 7,905
passing tests; the unrelated YouContainer Jest worker exited with SIGSEGV before
its tests ran. Its isolated rerun passed all 14 tests (existing open-handle warning).
Thus all 7,919 tests passed across the final full run plus isolated rerun; the full
command itself was not green. Aggregate coverage still exceeds 90% all metrics;
new Together runtime/UI meets 90% in focused evidence, including lobby 100% lines /
96.89% branches and cloud UI >94% branches. Existing large ActiveSession/Rating
whole-file coverage gaps remain visible. No coverage exclusions or threshold edits.

Local Inspector: clean at implementation `cabba195`, full diff plus incremental
review. Actual RNWeb presenters compared with the reviewed Claude design; dark
Partner read-only/logging/private-progress, cloud idle/full, retained recovery,
sharing and Partners/Add/profile/person-code screenshots are in the task's
`together` visualization directory. Web shell/native-module shims and simulated
fixtures are documented evidence limits, not native/light-theme proof.

Review: [PR #486](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/486),
attached to this task and left open for Brad. PER-64, PER-22 and the central
reviewed-design document now link this exact handoff and remain In Progress until
device acceptance. No merge or auto-merge was initiated.
Prior PR-count estimates below are historical; device findings determine
correction PRs and sign-off, not a fixed count.

### 2026-10-04 — PR #485 signed off; result recovery next

Brad confirmed PR #485 merged and signed off. GitHub confirms merge `bc4c34f3`
at 20:55 UTC on 4 October. PER-64, PER-22 and the central reviewed design
reference now record the merged slice, next pickup and estimated testing path;
the parent issues remain In Progress. Pulled current main cleanly before creating
`codex/together-own-result-recovery`; no unrelated changes were present.

Next slice: own-result saving and reviewed offline recovery using the merged
backend. Preserve stable execution/history identity and idempotency, explicit
owner review, local work until server acceptance, retry after ambiguous responses,
and recovery without renewed sharing entitlement. Separate candidate storage from
history saving. Keep production disabled and retain the sole reviewed UX.

Planning estimate: about 2 more PRs for a bounded same-Wi-Fi end-to-end test;
5–7 implementation PRs for full agreed-feature testing, then approximately 1–3
fix PRs (6–10 total) before potential sign-off. This is an estimate, not a
commitment or a redefinition of release scope. Remaining tracks: result recovery,
shared plans/partner views, consent/PREV/delegation and revocation, lifecycle/
closure/authority and remote integration, Nearby/Android hotspot, test readiness.
Real mixed-device/four-athlete/offline/reconnect/restart/result evidence and
reviewed UX acceptance determine sign-off, not PR count. Brad owns builds.


### 2026-10-04 — PER-64 / PER-22 own-workout logging

Review: [PR #485](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/485),
attached to this task. PER-64, PER-22 and the central reviewed design document
link the current handoff. Local Inspector reviewed implementation `1658c4e7`.

Continued from merged #484 at `c6a71555`, pulled main before creating
`codex/together-own-workout-logging`. Final pre-PR fetch still matches main;
no unrelated local changes or STATE conflict. Production remains default-off.
[Own-workout brief](./specs/milestones/TRAIN-TOGETHER/OWN-WORKOUT.md) and the
current frontend brief describe this bounded preview.

Admitted athletes explicitly promote their latest personal workout. Full draft,
local ID/start time, prior and partial sets are retained in an account-scoped
Together checkpoint, with stable independent execution and command IDs. Signed
journal operations and checkpoint commit atomically before LAN send. Storage
reads the checkpoint as authority even when the personal mirror fails. Compatible
weights/reps edits/removals share through the existing authenticated transport;
peer receipts never mean server acceptance. Reconnect retries preserve IDs.

Leave/background/expiry/restart retain own logging without autojoining. Sign-out
can clear the entire personal cache without stranding the checkpoint: recovery
queries the account's unfinished checkpoint directly. A second unfinished
promotion is rejected. Original credentials/canonical plan persist, never signing
seeds. Without authority, new intents remain unsigned for later reviewed recovery.
If identical authority returns, pending intents sign in sequence before newer edits.

Initial promotion is strength/default-category weights/reps only. Unsupported
sessions stay personal; later unsupported plan changes preserve the full draft
and pause sharing. Completion/cancel returns TOGETHER_COMPLETION_PENDING before
solo enqueue/finalization. Rating, both active-workout cancellation surfaces and
the stale-workout discard prompt preserve the pointer and explain the limitation.

Local Inspector final full-diff verdict: CLEAN. Fixed its two findings: retained
checkpoint discovery after sign-out cache clearing, and stale discard ignoring
the typed finalization refusal. Real SQLite/crypto and simulated authenticated
LAN regressions cover rollback, reopen, account changes, receipts, reconnect and
independent execution. Removing transaction/finalization guards makes the relevant
regressions fail; both mutations restored. Focused final: 254 tests / 11 suites.
Checkpoint and completion commands 100% all metrics; other new Together runtime,
bridge, hook and UI files exceed 90% all metrics. Existing whole-file coverage
gaps in ActiveSessionContainer and WorkoutRatingContainer remain; new finalizer
refusal paths are exercised. Typecheck 9/9, lint 6/6 (existing warnings), non-mobile
tests 18/18, non-mobile build 12/12, changed-file formatting and whitespace pass.
Full mobile final: 560 suites / 7,465 tests passed. The initial concurrent run had
two unrelated timing failures; both passed separately (54 tests), then the full
run passed after removing duplicate runner contention. Existing worker teardown
and act/config warnings remain.

Visual: actual React Native Web presenter with simulated promotion, local-save,
peer-receipt, restored and paused states, compared to the sole reviewed Claude
active-workout/cards. Screenshots `own-workout-*.png` and `reviewed-live-workout.png`
are in the task visualization together directory. This is presentation evidence,
not native sheet geometry or physical-device proof. No native/prebuild/EAS build,
activation, deployment or CI Inspector trigger. Requested slack-progress-updates
skill is unavailable, as recorded by the earlier handoff; no external ping sent.

Next: server result saving and reviewed finish/recovery, shared plan distribution,
partner view projection, PREV/delegation/cache revocation, authority transitions,
Nearby radio, Android hotspot-owner support and mixed-device proof. Preserve
checkpoint access when changing the feature gate or factory lifecycle for launch.


### 2026-10-03 — PR #484 lost-probe Inspector fix

Validated the next CI Inspector lead: losing the currently connected discovery
endpoint called fatal and discarded unrelated verified lobbies. Connected probes
now use the existing per-peer finish path, preserving other summaries and
waiting for disconnect to complete before trying the next endpoint. Loss before
peer identity is bound still stops the generation, preventing stale connected
events from being attributed to a different endpoint.

The connected-loss regression fails before the fix and passes after it. It uses
real signed summaries, deferred disconnect, late lost-peer frames/errors and
continued verification of the next host. A separate regression retains the
pre-connect safety guard. Browser/controller suites: 57 tests passed. Discovery
coverage 98.37/95.74/100/100% statements/branches/functions/lines; controller
remains above 90% in all metrics. Typecheck 9/9 and lint 6/6 pass with existing
warnings; formatting and whitespace pass. Evidence is simulated LAN, not device
proof. No native build or CI Inspector retrigger; production remains disabled.


### 2026-10-03 — PR #484 blocked-invitation Inspector fix

Validated CI Inspector's single lead: selectInvite used own-invitation for
blocked pairs as well as self-invitations, so the existing presenter suggested
a replacement code that could not help. Preserve the explicit self-invitation
check and return host-unavailable for a denied host, matching network selection.
The error does not disclose which athlete blocked the other.

Four controller regressions fail before the fix and pass after it, covering
both pair directions through provisioning and injected policy denials. They
also prove no selection or LAN admission begins. Existing self-invitation
coverage remains green; a presenter regression checks the helpful unavailable
message and absence of replacement-code advice. 71 focused tests pass; controller
coverage 97.27/92.89/98.43/98.49% statements/branches/functions/lines, presenter
100% throughout. Root typecheck 9/9 and lint 6/6 pass (existing warnings).
No native build or CI Inspector re-trigger; production stays disabled.


### 2026-10-02 — PER-64 / PER-22 verified network lobbies

Review: [PR #484](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/484),
attached to the Codex task. PER-64/PER-22 and the central design reference link
this handoff. Local Inspector reviewed implementation `b0990e04`.

Pulled merged #483 to `8257b532` before creating
`codex/together-network-browsing`; final main fetch still matches that commit.
No unrelated changes or STATE conflict. Extends the reviewed radio cards and
join/consent flow with private/open same-network lobbies, default-off.

Open discovery uses anonymous nonce probes and host-signed, 15-second summaries
verified with the visitor's provisioned issuer keys. No visitor credentials,
logs, history or invitation secrets go to an unverified endpoint. Only verified
host pins reach selection, and Join remains separate. Private code/QR now
carries a random bearer token; immutable host policy persists only its hash.
Tokens permit a request, not stranger approval, free access, PREV or log-for.
Paid checks, current blocks and four seats remain enforced.

Local Inspector final full-diff verdict: CLEAN after fixing Android normal EOF
errors terminating browsing and stale-listing messages incorrectly asking users
to renew offline credentials. Added error/disconnect/late-send regressions.
Selection pins the host through credential lifetime, so reading consent is not
limited by the short listing lifetime. Browser cancellation invalidates delayed
camera permission; dismiss retains admitted lobbies but stops discovery.

Focused evidence: 143 runtime tests across five suites and 40 UI tests across
two suites. All eight changed runtime/UI files exceed 90% in all coverage
metrics. Typecheck 9/9; lint 6/6 with existing warnings; non-mobile tests 18/18
and build 12/12 reused valid Turbo cache; formatting and whitespace pass.
Full mobile: 557 suites / 7,386 tests passed. The inherited forced-worker
teardown warning remains; focused new suites exit cleanly. Mutation of private
host submission to open makes the audience regression fail.

Visual evidence: actual React presenters through React Native Web with simulated
snapshots, compared against the sole reviewed Claude Who can join screen. New
network-audience/network-browse previews and reviewed-audience-reference are in
the task visualization together directory. This proves presentation only, not
native sheet geometry or physical transport. Native source is unchanged; no
native/prebuild/EAS build, deployment, activation or CI Inspector was triggered.

Remaining: Nearby radio, Android hotspot-owner, full workout/logging/PREV/
delegation/cache/completion/recovery wiring, profile/partner defaults and
projection, authority transitions, and mixed-device/live infrastructure proof.
Open metadata is intentionally public on the reachable LAN; known blocks filter
the app list and admission, not an anonymous observer. Private invitations are
forwardable bearer invites, not named-recipient restrictions. PER-64 and PER-22
remain open. See NETWORK-LOBBIES.md. Notification skill remains unavailable.

### 2026-10-02 — PER-64 / PER-22 provisioned lobby integration

Review: [PR #483](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/483),
attached to the Codex task. PER-64, PER-22 and the central design reference now
link the current handoff. Local Inspector reviewed implementation `a4f34862`.

Fetched/pulled clean main to merged #482 `97c7769e` before creating
`codex/together-lobby-integration`. The reviewed prototype had no mobile UI on
main; added its slim workout entry, existing foundation sheet/cards and separate
code/QR consent flow, connected to the merged provisioning and LAN classes.
Signed invitations verify host account/device before LAN selection; discovery
IDs only route traffic. Actual rosters drive friend admission, stranger approval,
four-seat limits and reconnect. Internet reachability never gates valid LAN
credentials. Personal logging remains unchanged; Together stays default-off.

Inspector found and this slice fixes the real online-nonfriend API mismatch,
scroll-contained sheet placement, accidental leave on sheet dismissal and idle
camera background races. Backend distinguishes unblocked nonfriend from blocked
or unpaid access; provisioning durably retains known pair denials, guards racing
refreshes and permits stranger approval after a transient internet failure.
Host and guest admission consult current known blocks. Local Inspector final
full-diff verdict: CLEAN, including the additional backend/provisioning changes.
Dismissal/camera regression mutations fail with the guards removed.

Focused evidence: 293 Together/API mobile tests, 26 backend repository/route
tests; new UI/composition coverage run: 75 tests. New/changed Together runtime,
provisioning, backend and UI files exceed 90% in all metrics. Two inherited
ActiveSession files remain below the whole-file 90% rule: main baseline container
84.51/76.87/88.13/91.82% statements/branches/functions/lines; final
84.64/77.52/88.33/91.90%. Presenter baseline/final 94.05/86.84/92.50/96.66%.
No exclusions or unrelated workout refactor hide this existing gap.
A concurrent broad coverage run hit the existing 45-command delivery test’s 20s
limit; isolated instrumented reproduction passes in 7s. Keep this contention
finding visible rather than calling that run green.

Final gates: mobile 556 suites / 7,348 tests passed; the three added entry
checks also pass against the final fixture. Non-mobile tests 18/18 tasks passed
(core 5,449 tests); typecheck 9/9, lint 6/6 (existing warnings), non-mobile build
12/12, formatting and whitespace pass. Mobile emitted its existing forced-worker
teardown warning; focused new tests exit cleanly. A final fetch found main still
at 97c7769e, with no incoming changes or STATE conflict.

Screenshots use actual React presenters with simulated data; matching reference
and dark join/consent/full evidence are in
`/Users/bradleysimms-evans/.codex/visualizations/2026/10/02/01a0fd29-f2b3-7e20-a790-8c4be81873ca/together/`.
Structural tests verify the root sheet and unchanged personal session. Neither
web rendering nor simulated native transport proves device geometry, camera,
Wi-Fi/hotspot or radio behaviour. No native/prebuild/EAS build was initiated.

Remaining: verified open browsing/audience configuration (this slice shares a
signed invitation), Nearby radio, Android hotspot-owner, full workout-plan/logging,
PREV/delegation/cache/completion/recovery wiring, profile projection, local/cloud
authority transitions and physical mixed-device evidence. No lower-tier or coached
scope. PER-64 and PER-22 remain open; details in LOBBY-INTEGRATION.md.
The configured slack-progress-updates skill was not found in installed skill
locations; no Slack/ntfy completion notification could be sent through it.

### 2026-10-02 — PR #482 Inspector review fixes

Addressed both CI Inspector comments: retryable HTTP 408/425/429 responses no
longer durably block Together or remove friendship proof. Only already-valid,
verified cached evidence may be used; absent/expired proof still cannot authorize
sharing and genuine authorization refusals remain durable. Completed offline
preparation is detached before an online upgrade, so multiple waiting online
callers share one new operation instead of endlessly rejoining the old one.
Original consumers retain independent seed copies and cleanup ownership.

Evidence: all 14 new regression cases fail against the previous implementation,
then all 60 provisioning tests pass. Full mobile: 551 suites / 7,271 tests
pass. Root typecheck 9/9, lint 6/6 (existing warnings), formatting and whitespace
checks pass. Coverage for the changed service is
96.57% statements / 94.62% branches / 100% functions / 98.70% lines. Includes
real SQLite reopen after rate limiting, absent/expired proof, two/eight concurrent
online waiters, success/rate-limit/denial outcomes and independent seed copies.
The hang reproduction uses a bounded microtask participant: timers cannot abort
microtask starvation. Local Inspector focused re-review: CLEAN. CI Inspector was
not retriggered. Existing coverage/flakiness caveats from the PR remain recorded
below. Together stays disabled and no native build was run.

### 2026-10-01 — PER-64 offline mobile provisioning

Pulled `main` with `--ff-only` to `29b7d659` (merged PR #480) before creating
`codex/together-offline-provisioning`; fetched main again before PR preparation
and confirmed no incoming commits. Added authenticated trust/device/friendship API
calls and account/environment-scoped SecureStore identity with a public SQLite
credential cache. Valid evidence survives offline restart; expired, tampered or
explicitly refused authorization stops sharing while retaining owner recovery
identity and journals. Composition follows account/connectivity lifecycle and
remains disabled by default, with no new native SDK loads while disabled.

Inspector found and the implementation fixes stale authorization across secure
storage/network/promise boundaries, friendship resurrection during renewal,
revoked issuer fallback, ignored concurrent global denial, lost reconnect intent
and body-read network/timeout misclassification. Regression tests fail against
the earlier implementations. Final local Inspector verdict: CLEAN. Tests use
real SQLite and Ed25519 verification; provider tests exercise mount, account,
connectivity, storage failure and unmount behavior.

Validation: final mobile 551 suites / 7,257 tests; focused Together/provider
206 tests; API 191 tests; core 5,446 tests. Root typecheck 9/9, lint 6/6,
non-mobile build 12/12, formatting and whitespace checks pass. Sequential
non-mobile tests pass 18/18 tasks, including all 1,594 web tests after the
concurrent timeout recorded below. All new provisioning runtime files
exceed 94% in every coverage metric; lifecycle/factory are 100%; providers are
100% statements/functions/lines and 96.96% branches. Together API diff coverage
is 100% (22 statements/lines, 9 affected functions, 43 affected branch outcomes).

Open validation findings: the pre-existing monolithic SST API adapter falls below
the changed-file 90% rule: baseline 54.58/59.50/41.42/55.15% statements/branches/
functions/lines; final 57.01/63.13/43.77/57.66%. No exclusions or unrelated API
refactor were added to hide this gap. The broad non-mobile run also hit the
existing web `AdminVoucherBatch` “splits assignment templates ... beyond 500
codes” five-second timeout under concurrent package tests. Keep that observed
flakiness visible: the sequential rerun passes, but this is not an unqualified
first-run green.

Next: bind provisioned identity and verified host selection to the reviewed
lobby/join flow; complete Nearby radio, Android hotspot-owner support, workout/
consent/cache/recovery wiring, authority transitions and mixed-device evidence.
The sole reviewed Claude design remains authoritative. This is still a disabled
foundation, not a released Together feature. No native/prebuild/EAS build run;
Brad owns compatible builds and release. PER-64 and parent PER-22 stay open.

### 2026-10-01 — PER-64 authenticated LAN source foundation

PR #478 confirmed squash-merged at `22d99b6e`; branch `codex/together-local-lobby`
starts there. Added local Expo Bonjour/NSD TCP source for explicit same-network
mode, mobile backend-compatible signed credentials/rosters, SecureStore device
seeds and signed ephemeral X25519/ChaCha20-Poly1305 channels. Host-controlled
four-seat admission preserves explicit consent, verified friend admission and
stranger approval. Account-bound SQLite roster/inbox and owner journals commit
before receipts, retain immutable retry IDs and never claim cloud acceptance.
Native lifecycle coordinator stays disabled/unmounted; reviewed Claude UX is
preserved. Linear project, central design reference and PER-22/60/64 reflect #478
merged and this active slice.

Local Inspector found two real reliability bugs: an 80-command backlog in each
direction overflowed receive queues, and a stale startup failure stopped a newer
lifecycle. Receipt-driven single-command delivery with 100ms monotonic pacing and
generation/connection guards fix both. Inspector reproduced all 160 commands
acknowledged after the fix and the replacement lifecycle surviving old failure.
Final full-diff verdict: CLEAN. Calendar, durable-save and lifecycle mutation
checks fail when their respective implementation guards are removed.

Validation: 130 focused tests / 8 suites pass. Every changed JS/TS runtime file
exceeds 90% in all four coverage metrics. Root typecheck 9/9, lint 6/6 (existing
warnings), non-mobile build 12/12, non-mobile tests 18/18 (5,384 core tests),
format and whitespace checks pass. Final full mobile: 546 suites / 7,134 tests pass.
Read-only Expo autolinking detects the module on Apple and Android; Swift syntax
parse passes. Native compilation, native runtime coverage and physical no-internet
behaviour are NOT established. No native/prebuild/EAS build or activation run.

Remaining: native Nearby radio adapter; Android hotspot-owner interface support
(currently unavailable when no Wi-Fi Network exists); credential/key provisioning
and discovery-to-verified-host selection; full reviewed workout/consent/cache/
recovery UI, guest-to-guest projection, local/cloud authority transitions and
mixed-device/infra/pilot evidence. Compatible builds remain Brad-owned. The
LAN source foundation is not a released or integrated Together feature.

### 2026-10-01 — Linear and reviewed design audit

Brad confirmed Claude artifact FPeZDi5As7URgXtT1J5sM1 is the only Together design.
Opened it successfully: Persistence Together v2, with starting/live/partners/
recovery/coached/scheduled screen navigation. Added central Linear project document
`7970adc93c8b` with source link, screen inventory, preserved UX and approved deltas.
Linked the original and reference document on PER-19/20/21/22/60/61/64/62/12;
updated current handoffs and project description while retaining older acceptance
and evidence as historical. PER-64 previously lacked the original design link.
PR #478 is still open; all five current GitHub CI checks pass. No release inferred.

Frontend brief now explicitly requires reuse of reviewed layouts/components and
screenshot comparison, not a new UX design. The original source export and
TOGETHER_HANDOFF.md remain unarchived; the accessible artifact is the visual source.
Only documentation/Linear changed; formatting and whitespace checks pass. Existing
local lobby-spec edits from the prior turn are retained. No runtime/build changes.

### 2026-10-01 — Approved bounded training lobbies

Brad approved invite-only/open join-request lobbies scoped to nearby device
discovery or the same reachable Wi-Fi/hotspot, including without internet.
Remote remains friends/invites; no worldwide public directory. Non-friends need
host approval, accepted friends retain deliberate auto-admission. Network/radio
discovery alone grants no data access or exact-location proof. Existing cloud
venue discovery must remain disabled or be aligned before release.

Requirements AC21–22, offline design and F4b next-pickup tasks updated locally;
PER-60/PER-64 updated in Linear. Next slice: authenticated native lobby/transport,
one durable command/acknowledgement and reconnect, then four-device extension.
No runtime changes in this planning update; formatting/whitespace checks pass.
Native builds remain Brad-owned; no build or activation started.

### 2026-10-01 — Production workout rep normalization hotfix

Sentry PERSISTENCE-BACKEND-5 (issue 150774666): POST /workouts sent reps 0–20
and PostgreSQL rejected target_reps_min >= 1. Brad approved a backend-first
compatibility fix: zero/omitted/null means empty; one entered bound fills the other;
both empty become 8–12. Shared resolver now drives range validation and the
repository insert mapper used by create, edit and saved variation writes. Valid
ranges remain unchanged; negative/fractional/overflowing/inverted values are rejected.
Responses re-read the persisted normalized exercises. Metadata-only edits do not
rewrite existing exercises. No migration or frontend change is required.

Regression evidence: 40 cases failed against the previous reject-only/default-1
implementation; focused workout/repository/variation suites pass 281 tests. New
resolver and shared schema coverage: 100% in all metrics. Final full core suite:
5,446 tests in 394 files pass, including normalized keyed first-save and replay
coverage. Core typecheck/build, formatting and whitespace pass; lint has 0 errors
and 9 existing warnings. Updated local Inspector: CLEAN; independent 233-test
handler/repository/variation run passes.

PR #479 updated on codex/fix-workout-rep-validation in
/private/tmp/persistence-sentry-150774666. No production deploy, OTA or native build
started. Existing Together checkout changes remain untouched. The configured
slack-progress-updates skill is not installed; no Slack/ntfy notification was sent.

### 2026-10-01 — Session-scoped PREV consent

PR #477 confirmed squash-merged at `7531d26e`; the next slice is AC16/F2,
PER-22/PER-60, on `codex/together-prev-consent`. Explicit owner-selected recipients
and a separate consent version keep history sharing private by default and
independent of friendship/delegated logging. Retries report current effective
consent without restoring revoked grants. Active membership, collaboration,
blocking/expiry/eligibility and personal completion are checked on partner reads.

A dedicated transaction-bound query projects only effective non-skipped exercise
previous values from completed owner history before the Together session started.
No historical values or recipient lists enter shared events or mutation receipts.
HTTP responses are no-store; the mobile snapshot/revision/cache-purge contract is
in `specs/milestones/TRAIN-TOGETHER/PREV-CONSENT.md`. Native offline consent,
transport, mobile UI/cache purge and physical-device proof remain unimplemented;
Together stays disabled. No native build, deployment or activation.

Evidence: 64 focused PGlite tests pass, including 18 new PREV cases; 5 new HTTP
tests pass. All 18 repository tests and 5 HTTP tests fail against their respective
old implementation, with current files restored afterward. Generated migration
is tested for double apply, pre-rollout rollback and direct app-role denial.
Initial fixture mistake (friendship columns) and HTTP default error-message
expectation were corrected; these were deterministic test-authoring failures.
Final full core: 5,384 tests in 394 files passed. Helper coverage is 100% in all
metrics; every changed runtime file exceeds 90%. Typecheck9/9, lint6/6 (existing
warnings), other non-mobile suites17/17, non-mobile build12/12, formatting and
whitespace checks pass.
Local Inspector full-diff verdict: CLEAN. Live PostgreSQL contention remains an
external evidence gate; PGlite does not establish it.

### 2026-10-01 — Together completion and reviewed recovery

Branch: `codex/together-completion-recovery`, based on merged main c1911c27.
PER-22/PER-64: explicit host finish-all or save-own/end-sharing, stable frozen
private solo continuation, and owner-reviewed recovery into the same historical
result. No inactivity saves; initially empty results create no history. Existing
history amended to empty becomes cancelled without changing its identity.

New reviewed-results mapping is server-only, with revisioned durable effects.
Full authoritative review corrects downward/deleted PR winners and rebuilds the
relevant historical volume periods and workout streak. Actor locks serialize
legacy and recovery effect workers; history/PR/mapping writes commit atomically.
Explicit owner review is separate from signed journal upload. Native transport,
mobile wiring and local/cloud authority switching remain later release gates.

Inspector found generic history PATCH/DELETE could bypass recovery state. The
fix routes Together result lifecycle/time/child edits through reviewed recovery;
ordinary metadata remains editable. Generic mutation locks the actor then history before checking
owner-scoped mappings and returns TOGETHER_REVIEW_REQUIRED (409) on conflict.

Evidence: final full core 5,361 tests/393 files passed; remaining
non-mobile suites 17/17 Turbo tasks; full typecheck/lint/non-mobile build passed.
The seven new group-closure regression tests fail against origin/main and pass
with this branch. Rerunnable migration, pre-rollout rollback and app-role denial
are tested using PGlite. No live PostgreSQL/device concurrency is claimed.
Initial capped test invocation rejected inconsistent min/max worker options before
running tests; using minWorkers=1/maxWorkers=2 resolved the runner configuration.
Local Inspector final full-diff sweep is CLEAN after lifecycle and lock-order
fixes. Final changed runtime coverage exceeds 90% in every metric: SessionRepository
branches 90.55%; volume branches 95.31%; completion branches 95.77%; recovered
recording branches 97.73%. Typecheck 9/9, lint 6/6, non-mobile build 12/12,
formatting and whitespace checks pass.
No merge, deployment, native build or feature activation initiated.

### 2026-10-01 — Retire public founding promotion (PR #476)

Redirect /founding to /pricing, preserving query parameters for referral
attribution. Remove the shared founding banner, homepage offer links and sitemap
entry. Existing purchase confirmation and activation pages now link to current
plans. Keep reusable founding components and payment/claim/webhook/admin code for
existing buyers and future offers; the expired checkout deadline remains enforced.

Validation: full web suite 1,593 tests passed; added referral regression then
passed all 16 focused Founding tests. Typecheck 9/9, lint 6/6, non-mobile build
12/12 and formatting passed. Local Inspector full-diff review CLEAN after fixing
referral query preservation. Visual criteria: no expired promotion, readable
current pricing/navigation, mobile CTA without overlap, consistent light/dark
layout. Browser checks confirmed redirect; independent screenshot review MATCH.
Screenshots: /private/tmp/founding-retired-home-dark.png,
/private/tmp/founding-retired-home-mobile.png,
/private/tmp/founding-retired-pricing-light.png,
/private/tmp/founding-retired-pricing-dark.png.

Free trial reactivation is pending external store configuration: no code pause
switch found. Mobile derives trial duration/eligibility from RevenueCat store
products; no fabricated trial terms were added. App Store Connect browser access
requires sign-in. Asked where the offer was disabled; no store settings changed.
Existing Stripe trial resolver remains enabled. No deployment or native build.

### 2026-10-01 — Staging founding-checkout test clock

Staging run 36842244479 stopped at unit tests before migrations, SST secrets or
deployment. All 48 failures were in foundingCheckoutHandler.test.ts: the real
clock passed the approved September 30 sale cutoff. Reproduced 48 failures / 22
passes locally. Freeze only Date to an explicit in-window fixture in sale-path
tests; restore clock and stubbed environment after each test, including failures.
Existing post-close 410 and last-second sale tests remain. All 70 focused tests
pass; exercised handler coverage 99.48% statements/lines, 98.3% branches, 100%
functions. Production deadline and runtime code are unchanged.

Full non-mobile run then passed all 5,321 core tests / 391 files but exposed the
same calendar dependency in web Founding and FoundingBanner tests (16 failures).
Applied the same Date-only fixture there, retaining expiry assertions; all 1,593
web tests / 80 files now pass. No offer, API routing or UI runtime changes.
Final staging-equivalent non-mobile test command passes 18/18 Turbo tasks.
Typecheck 9/9, lint 6/6 (existing warnings), non-mobile build 12/12, formatting
and whitespace checks pass. Inspector Brad final full-diff sweep: CLEAN.
No workflow rerun, deployment, migration or native build initiated.

API audit: Elysia 1.4.28; legacy CoreApi has 96 literal plugin mounts and known
Eden TS2589 suppression in packages/web/src/lib/eden.ts. This is type complexity,
not evidence of a numeric runtime handler cap. Together already has a separate
typed app (40 explicit routes across Together/social/places/templates) dispatched
by Hono. Both HTTP apps share the same Lambda; WebSocket/worker/cron are separate.
Domain app/type extraction is justified to remove compiler debt; separate HTTP
Lambdas need measured cold-start/latency/load or isolation justification. A single
read-only /health probe returned 200 for staging and production; it does not prove
authenticated/database route health or performance under load.

### 2026-09-30 — Offline identity and owner recovery

PR #474 merged at 58c37535. Working branch:
`codex/together-offline-admission-reconciliation`.
The next backend slice supplies signed device identity/admission verification
and a private, versioned owner recovery candidate. It does not save that candidate
to workout history or activate cloud membership. See
`specs/milestones/TRAIN-TOGETHER/OFFLINE-BACKEND.md` for the boundary.

23 focused tests pass with real Ed25519 verification and PGlite persistence.
New runtime coverage: 100% statements/lines/functions and 99.3% branches.
Migration rerun, RLS/direct-role denial and pre-rollout rollback were exercised.
Local Inspector Brad final full-diff sweep: CLEAN after fixing signed UUID
canonicalization (including friendship issuance) and refusing private PEMs in
public-key fields. A public deterministic wire vector supports client integration.
No native transport is claimed by these backend tests.

Final gates: all 5,321 core tests / 391 files passed with coverage; remaining
non-mobile package test run passed 17/17 Turbo tasks. Typecheck 9/9, lint 6/6
(existing warnings), non-mobile build 12/12, formatting and diff whitespace
checks passed. SST provider installation succeeded; no deployment was run.
Mobile runtime was unchanged and its typecheck passed; no native build was run.

Completion/solo continuation and athlete-reviewed amendments to the same result
remain the following backend piece. Native peer transport, secure key storage,
mobile journal wiring and physical-device evidence are still required for PER-64.
No native build, deployment, feature activation or merge is authorized here.

### 2026-09-30 — Together four-person admission and offline foundation

Brad approved four-person peer sessions, accepted-friend automatic admission
(strangers need approval), recipient/session-scoped PREV sharing, no inactivity
saving, no empty results, and athlete-reviewed recovery of late sets into the same
result. Fully offline nearby training, including Wi-Fi/hotspot without internet,
is required; remote training needs internet. Linear PER-60 is reconciled and
PER-64 tracks local transport/server reconciliation under PER-22. PR #462 was
verified merged 22 September at 7ef07b39. Restored the missing canonical checkout
from GitHub at main 9a31b4c8; branch codex/together-offline-four-person.

Implemented four-seat admission/discovery and accepted-friend auto-admission;
shared approval checks every participant's blocks and exercise visibility.
Invitations remain single-use. Roster expansion revokes logging grants and bumps
generations so new members cannot inherit consent. Discovery hides joined sessions.
62 focused Together tests passed; repository coverage 99.44% lines/statements,
97.55% branches, 100% functions. Regression tests fail against old implementation.

Added standalone TogetherJournal storage using SQLite transactions, immutable
account/command identities, distinct peer/server receipts, retained failed/review
payloads and conflict protection. Nine tests use real file-backed Node SQLite,
close/reopen, simulated disk failure and account isolation; 100% coverage.
It is not mounted in mobile flows yet. PR test CI uses Node 24 for node:sqlite.

Requirements/design/tasks and execution briefs now record the approved scope.
OFFLINE-DESIGN.md evaluates Nearby Connections behind an Expo native module;
Wi-Fi/hotspot support still needs device proof. No native SDK was added. No
native/EAS build, deployment or feature activation was started.

Still unfinished: recipient-scoped PREV API/UI; group closure/solo conversion and
late-result updates; offline device credentials/transport/server import; mobile
adapters/UI; owner-built physical-device, PostgreSQL/provider/moderation/pilot
proof. This branch is a foundation, NOT the complete release.

Review found and fixed inherited logging permissions and self-discovery after
four-seat expansion. Initial full test attempt failed coverage collection because
concurrent targeted tests removed core/coverage/.tmp; no concurrent coverage runs
are allowed. Final reruns: non-mobile tests 18/18 tasks (5,298 core tests);
mobile 539 suites / 7,013 tests with maxWorkers=2; typecheck 9/9, lint 6/6
(existing warnings), formatting and non-mobile build 12/12 passed. The earlier
unbounded mobile run had a PLogoDrawLoader worker SIGSEGV; nine isolated loader
tests passed. Keep that runner reliability observation, not a silent retry.
Local Inspector Brad final full-diff sweep: CLEAN. No native build.

### 2026-09-29 — Native onboarding shows existing membership benefits

Expanded the existing paid-member onboarding confirmation into one scrollable
React Native/Tamagui feature page, with plan/expiry and the existing safe-area
Continue action. It remains inside app onboarding, not a WebView or website.
The container derives benefits from the current subscription's workout/client
limits, AI access and shared adaptive-suite tier mapping. Premium does not
advertise Loadout/Mealprint; coach tiers retain their actual client allowance.
Parked programme imports and unsupported bulk/priority claims are not displayed.
Free plan selection, entitlement loading and offline paths are unchanged.

48 focused Jest tests pass; benefits model/presenter have 100% coverage, container
has >=94% statements/branches/lines and 97.82% functions. Typecheck 9/9 and lint
6/6 passed; local Inspector Brad full-diff review clean. Actual native components
were previewed through Expo Web at 390px; this is not physical-device validation.
Temporary preview entry/config changes were removed. No native/EAS build started.
Full mobile suite: 538 suites / 7,004 tests passed. Jest retained open handles
after reporting completion and was stopped; focused tests exit normally.
Non-mobile build 12/12 and repository formatting passed.

### 2026-09-29 — Redemption success opens the installed app

The redemption success CTA now reads "Open app" and uses the existing
persistencemobile://train native route. Android uses an intent with the existing
Google Play URL as fallback; iOS attempts the registered scheme and falls back
to the configured App Store after 2.5 seconds. Visibility/pagehide cancels that
fallback permanently so returning from the app does not open the store. Repeat
clicks replace pending timers and unmount cleans up. Desktop retains the download
homepage; the secondary Get the app link uses the device's configured store.
No account identity, voucher or auth token is attached to these links.

48 focused tests passed; full web coverage reports 100% statements, functions
and branches on both changed production files. Typecheck 9/9, lint 6/6 and
non-mobile build 12/12 passed. Local Inspector Brad full-diff review: clean.
390px browser success-state preview verified with synthetic demo data; screenshot
at /private/tmp/redemption-open-app.png. Native installed/uninstalled handoff
still needs physical iOS/Android validation. No native or EAS build initiated.
Full non-mobile test suite passed 18/18 tasks (1,593 web, 5,291 core and 222
scripts tests); repository formatting passed. Physical-device handoff remains
the only unverified runtime behaviour.

### 2026-09-28 — Apple sign-in for voucher redemption

Updated main to 7aba9490 and added Apple OAuth to redemption. The code step no
longer requests membership email; Apple appears before email authentication and
uses the verified Supabase identity, including Hide My Email. The saved voucher
and restricted eligibility email survive the redirect. Tab-local S256 PKCE and
one-use state reject invalid/replayed returns; pending exchanged tokens support
retrying the identity read without replaying Apple's code. Stale typed emails do
not constrain Apple preflight, and changing account clears the old email.

Both deployment stages now add `/redeem/callback?flow=*` alongside the founding
callback. Added and verified the narrow URL in live production and staging
allowlists, retaining all existing entries and Site URLs. Both environments'
authorize endpoints returned HTTP 302 to appleid.apple.com; this is initiation
evidence, not a completed live Apple login or voucher redemption.

Validation: 1,575 web tests and 222 script tests passed; changed web files have
100% statements/lines/functions and >=95.65% branches. Apple configuration has
98.82% statements/lines, 97.93% branches and 100% functions. Root formatting,
typecheck (9 tasks), lint (6 tasks, existing warnings) and non-mobile build
(12 tasks) passed. Local Inspector full-diff review CLEAN; independent 390px
visual inspection MATCH for restricted and Apple/email account screens, with
no horizontal overflow. No native/EAS/mobile build was started. Code requires
normal PR merge/release.

Separately configured global Codex MCP server `noise` at the user-supplied
reporting endpoint and verified saved OAuth authorization. The required
slack-progress-updates skill remains unavailable; no notification was sent.

### 2026-09-28 — Redemption email flow and production credential repair

CloudWatch/Sentry PERSISTENCE-BACKEND-4 confirmed POST /vouchers/prepare failed
at 09:21:02 UTC with an admin identity lookup 401. The deployed URL pointed to
production opcvjypsoivaxerahbal, but the service-role JWT still identified retired
shared project dfeyebgdktfteqlacmru. The workflow only checked non-emptiness.
Production Supabase Auth also recorded five weak_password signup failures,
masked by the redemption UI's generic auth error.

With Brad's authorization, corrected the GitHub Production and SST service-role
secrets and the core API/account-purge Lambda environments. Existing correct key
was read through the approved Supabase CLI login; no key rotation, account or
membership changes. Both deployed credentials verified against the production
admin API with HTTP 200. This verifies admin access, not a real code redemption.

Unrestricted codes now use the verified membership account identity without a
separate work-email prompt. Restricted/assigned codes retain eligibility checks
and separate-mailbox proof. Code preflight returns only a restriction boolean;
old explicit-email clients/challenges remain compatible. Safe auth error mapping
explains weak passwords, invalid credentials, confirmation and retry conditions.
Both deployment workflows now verify project/role/expiry and live admin access
before any migrations or configuration writes.

Validation: full non-mobile suite 18/18 tasks (5,290 core; 1,532 web), typecheck
9/9, lint 6/6 with existing warnings, non-mobile build 12/12, formatting and
workflow actionlint pass. Final focused voucher suite 96/96 includes Inspector's
shared-IP capacity correction: 5,000 checks/hour for 500 employees with retries;
per-code/email caps unchanged. Changed web files have 100% statements/functions/
lines and >=94.52% branches; repository 100% statements/functions and 97.25%
branches; service 100%; deploy validator >=93.42% statements/lines, 97.05%
branches, 100% functions. Local Inspector final full-diff sweep: clean. Browser
visual review with synthetic local code checks: MATCH for unrestricted,
restricted and signup states. No native/EAS build was initiated.

Code changes still require the normal merge/release pipeline. Required
slack-progress-updates skill was not available; no notification was sent.

### 2026-09-21 — Together backend across PER-20/PER-21/backend PER-22

PR #462 on `codex/per-20-together-recovery-proof` now includes all Together backend
work requested by Brad. The initial clean checkout/main update was preserved;
PR #460 was already merged. PR #459 did not implement Together. The original
17-test isolated recovery projection remains as contract evidence, alongside the
production implementation rather than mounted as a service.

Implemented authenticated private admission, invitations/revocation, independent
athlete commands/results, explicit delegated logging, identity tombstones,
durable receipts/outbox/replay, one-use socket tickets, real per-user recording
and atomic PR/completion mapping with durable streak/volume retries. The server
rejects duplicate solo recording after promotion. Durable exercise definitions and
stable private recipient copies survive original exercise/creator deletion.

Also implemented opt-in people/friends, blocking/reporting/admin report queue,
Geoapify places/manual search, audience discovery/expiry and independent sanitized
template copies. Existing exercise visibility is enforced for every recipient.
Schema migration has 18 server-only RLS tables; forward/reapply/rollback checks
execute locally. SST defines default-off sockets, queue/DLQ, workers, recovery
cron and alarms. Deploy workflows expose explicit stage flags/secrets; no stage
was changed or deployed. Existing core API types remain separate from exported
TogetherApi to avoid TypeScript depth limits.

Local Inspector re-sweep is clean after fixing all 11 findings, including
cross-pair revocation, exercise visibility/deletion safety, numeric bounds,
substitution metadata, pagination, deleted-profile privacy, solo conflict status,
canonical replay targets and admission wakeups. The final Sentry privacy change
also received a clean follow-up. CI Inspector was not triggered.

Validation evidence is recorded in PR #462 and
`specs/milestones/TRAIN-TOGETHER/RECOVERY-PROOF.md`. Focused production suite:
32 integration/HTTP tests; recording/materialization 100% coverage, session runtime
99.2% lines/97.03% branches/100% functions. Social/provider/privacy suite passes;
new transport/flag isolation and shared eligibility/receipts tests pass. Final repository checks pass: full tests 21/21 tasks (5,241 core tests in 387
files), typecheck 9/9, lint 6/6 (existing warnings), non-mobile build 12/12 and
changed-file formatting. Core coverage: 97.81% statements/lines, 93.91% branches,
97.62% functions. Dedicated changed-infrastructure TypeScript check and deploy
workflow actionlint pass. A broader optional SST-config check encounters the
pre-existing `infra/web.ts:208` Pulumi Input typing error; no changed infra error.

Open gates: real independent-connection PostgreSQL contention, deployed AWS/IAM/
quota/alarms, approved Geoapify terms/key/budget, named moderation owner, mobile
journal/UI integration, Brad-owned compatible binary, physical two-phone fault/
p95 tests and authorized pilot. Observed entitlement loss is sticky; historical
unobserved lapse/renewal timing needs staging subscription-event evidence.
Backend code does not require an App Store release. PER-22 is not complete.
No native/EAS build, deploy, merge, paid-provider activation or screenshots in PR.

The requested slack-progress-updates skill remains unavailable; no notification
was sent through it. Setup/rollback details live in TRANSPORT-ADR.md; retain
recovery-capable code and data for active athletes during rollback.

### 2026-09-20 — Deploy-managed Apple web configuration

Production and staging deploy workflows now validate GitHub auth inputs before
mutations and sync Apple OAuth configuration into Supabase before web deployment.
The public Supabase key stays in Vite; Apple credentials stay in the isolated
management step. Existing native audiences and redirect entries are preserved.
Runbook lists the exact GitHub variable/secret names, project refs and Apple
callback URLs. Read-only GitHub name inventory confirmed the public-key variable
and existing Supabase secrets in both environments; Apple Services ID and client
secret are the new values Brad must supply. No secret contents were retrieved,
GitHub values changed, live auth configuration applied, or deployment triggered.
Validation: actionlint clean, 66 focused tests (98.8% lines/statements,
97.93% branches, 100% functions), root tests 21/21, typecheck 9/9, lint 6/6,
non-mobile build 12/12 and formatting pass. CLI missing-input smoke exits safely
without network calls.

### 2026-09-20 — Lightweight founding account page

Signed-in customers now see one compact account card with their address and an
explicit Log out button, above the purchase/claim action. Logout clears pending
claim proof and account state; the marketing introduction only appears before
sign-in. Synthetic browser claim success and logout verified at 390px with no
overflow. Screenshot: `../founding-access-review/lightweight-account-success-mobile.png`.
Focused founding tests: 6 files / 74 tests pass. Website/mobile share Supabase
identity configuration; Apple browser OAuth still requires its linked Services
ID and OAuth secret documented in the release runbook.

### 2026-09-20 — Founding web account linking (PR #457 follow-up)

- Brad approved keeping Stripe and moving all purchase/claim identity handling
  to the website. Earlier native claim UI/client changes are removed entirely
  from the PR. Existing admin tier upgrades and refund cancellation remain.
- New website purchases sign in first and explicitly confirm the destination
  account. Apple/Google/email authentication, PKCE callback handling and legacy
  purchase-email verification run on isolated pages without marketing pixels.
  Same-account/sign-in-method warnings explain Apple Hide My Email and separate
  receipt email from membership identity. Email callbacks support new tabs in
  the same browser; no app redemption codes or account merging are added.
- Checkout stores an immutable authenticated account UUID. Payment activation
  uses that UUID, with account-scoped holds, duplicate guards, auditable failure
  recovery and no receipt-email fallback. Existing anonymous paid sessions are
  still processed. Transactional invitation copy now explains website claims.
- Read-only production Apple OAuth probe returned HTTP 400 `Unsupported
  provider: missing OAuth secret`. Browser Apple configuration and a real
  browser/native same-user-UUID test remain release requirements, documented in
  `specs/milestones/FOUNDING-OFFER/WEB-IDENTITY-RELEASE.md`. Code merging alone
  does not complete those settings. No deployment or native build initiated.
- Synthetic desktop/390px visual QA passed, including legacy claim success;
  independent visual review: MATCH. Images saved in the workspace's
  `founding-access-review` folder (`web-purchase-account-desktop.png`,
  `web-apple-sign-in-mobile.png`, `web-claim-success-mobile.png`). Temporary
  preview code and servers removed. Final quality gates recorded below.
- Local Inspector Brad: clean after checkout recovery analytics fix; independent
  review exercised 229 focused tests. Final follow-up changes are test-only.
- Validation: root typecheck 9/9, lint 6/6 (existing warnings), non-mobile build
  12/12. Authenticated web flow focused coverage exceeds 90% in each metric;
  admin transport/actions 100% lines/functions, 98.56% statements and 97.18%
  branches. Checkout webhook coverage: 100% lines/statements/functions and
  91.35% branches. Full suite and formatting results are recorded in PR #457.

### 2026-09-18 — Relay / import / workspace scope

Research and briefs: `specs/milestones/COACHING-WORKSPACE-IMPORT/BRIEF.md`. Public Relay documentation checked; current main `162ba03a` audited. Spec22 import is not implemented; current cycle scheduling cannot faithfully retain arbitrary multiweek prescriptions, owner/self programme APIs are missing, and coach/private review cannot be returned directly to athletes. Added superseding spec22 amendments, explicit schedule/self/shared-review spec36 and exercise-import spec37. Coached-client access is a proposed default pending reply. No runtime changes, provider calls, customer outreach or native builds. Validation: documentation formatting/local links only; feature evaluations and runtime tests not run.

### 2026-09-17 — Social and growth specification handoff

Agent assignments: `specs/milestones/SOCIAL-GROWTH-HANDOFF.md`. Together, coach discovery, conversion diagnosis and Meta research have linked requirements/design/tasks and execution briefs. Documentation only: no runtime changes, native build, completed pilot or campaign launch. Selected defaults and external release gates are explicit.

### 2026-09-15 — Founding launch availability copy

Founding page shows actual capacity as memberships available before any uptake,
then actual remaining memberships after uptake, independently for consumer and
coach pools. Removes the zero-of-capacity/taken wording without altering any
counts or checkout guards. Unavailable API data stays explicitly unavailable.
Focused founding tests and production web build pass; browser preview verified
200 founding / 20 coach memberships available with mocked zero-purchase data.
Full web: 1,399 tests pass; lint and local Inspector pass.

### 2026-09-15 — Add fresh codes to existing business batches

Admin batch detail now leads with issued/unused/redeemed/expired/revoked totals,
then offers fresh issuance (1–500 codes) under the same parent batch and terms.
Only the newly generated set is downloadable; server still stores hashes only.
Expired batches cannot issue more. Optional assignments must satisfy domains,
be unique and not already assigned/redeemed in this batch. Same employee's
one-redemption-per-batch rule continues across all added codes.
Pending browser recovery is keyed per issuance rather than per batch, so
concurrent fresh sets cannot overwrite each other. Acknowledgement deletes only
that set, handles legacy receipts, and never brings back old exported codes.
Full core: 4,873 tests pass, repository 100% lines/functions, 97.21% branches.
Full web: 1,396 tests pass; admin coverage suite with download-failure
regressions: 311 tests pass. Changed frontend files exceed 90% coverage.
Inspector caught assignment templates exceeding the 500-row import limit after
top-ups; templates now split into labelled parts with a 501-row round-trip test.
Local Inspector rerun clean. The large-fixture test originally exceeded 5s due
to repeated whole-table accessible-name scans; direct text queries retain the
assertions and run the 15-test file in 2.61s without increasing timeouts.
Core typecheck/lint and web build/lint pass (existing lint warnings only).
Local browser preview with mock data: issuing 10 changes totals 50/18/32 to
60/28/32 (issued/unused/redeemed), fresh download panel appears directly below.
Temporary visual fixture removed; no migration, deployment or mobile build.

### 2026-09-15 — Validate vouchers before authentication

Redemption checks code availability and eligibility before showing the account
form, and rechecks before password signup/sign-in or emailing a sign-in link.
Failures retain editable details and display the server message. Public checks
send no account token and issue no proof, email, membership or code reservation.
Repeat employee eligibility email is limited to one redemption per batch;
other employees sharing the domain and later batches remain eligible. This is
the stated default pending Brad's optional clarification (per batch vs global).
Final server checks remain authoritative and serialize same-batch email claims.
Web: 1,376 tests pass; changed flow/API coverage 100% lines/functions and 97.87%
branches. Four new regression cases fail against the old flow. Local browser
preview with a mocked used-code response shows the error on the details form;
no signup controls appear. Preview fixture removed after verification.
Full core suite: 4,867 tests pass; voucher repository 100% lines/functions,
96.70% branches, service and trusted source-header helper 100%. Web build,
core typecheck/build-equivalent, formatting and lint pass (existing warnings).
Inspector caught anonymous email-quota griefing; quota now includes trusted IP.
Fresh database regression and typecheck pass; local Inspector rerun clean.

### 2026-09-15 — Redemption success uses browser-safe app destinations

Replaced the unsupported bare mobile-scheme success link with the existing
site platform detection and configured store destinations: iOS→App Store,
Android→Google Play, desktop/bots/unavailable store→homepage. Labels describe
the destination. No voucher/email/token data or tracking is added to these URLs.
Web 1,366 tests, production web build/typecheck and scoped lint pass.

### 2026-09-14 — Individual and B2B grants across supported memberships

Expanded both individual complimentary grants and single-use vouchers to the
six paid memberships supported by the existing app, from a shared catalogue.
Founding offers/pools remain separate. Both grant forms show duration controls for 1–120 months;
switching tiers preserves a custom duration. Individual grants activate by exact
recipient email; all voucher tiers including coaches use `/redeem`, now linked
from admin. Coach role/caps use existing production DB triggers. Organisation
marketing plans (Studio/Studio Pro/Enterprise) are not implemented app products;
asked Brad whether to expand those separately, continuing supported plans now.
Forward migration: 20260914161842_grant_all_membership_tiers.sql. No native edits
or builds. Browser preview checked individual Coach Pro for 18 months, changed to
Coach retaining 18 months; B2B Start Up Coach+ for 24 months; 390px layout no overflow.

### 2026-09-14 — PR #452 lapsed voucher blocks Stripe purchase

Inspector finding4006862459 confirmed: expired vouchers retained an active
payment status and occupied the partial unique index. Subscription creation
now conditionally retires only this user’s expired business-voucher rows before
reading existing subscriptions. Live vouchers retain their unique-index race
protection; immutable voucher redemption history is untouched. Real PGlite
regressions cover later Stripe insertion, user/source/expiry boundaries and
permanent consumption; the HTTP regression checks cleanup precedes lookup.

### 2026-09-14 — PR #452 CI coverage runner contention

The first CI run failed one redemption UI test at its 5-second timeout
(1,325 other web tests passed); no coverage threshold failure was reported.
Turbo ran workspace coverage suites concurrently, with simple web tests taking
seconds under load. CI now uses `bun run test:unit --concurrency=1`, retaining
each runner’s internal parallelism, assertions and coverage gates. Local
package-only results did not reproduce the CI workload; confirm the new CI run.

### 2026-09-14 — Business membership vouchers and complete admin redesign

Single isolated review branch `codex/business-vouchers-admin`, based on main
`10792f1b`, worktree `/private/tmp/persistence-business-vouchers`. Implements
bulk single-use business vouchers with optional domain/exact employee email
restrictions, separately verified eligibility/destination identities, web
signup/sign-in/redemption, atomic prepaid entitlement and permanent audit.
Admin batch/CSV/assignment/revocation tools and all admin surfaces use current
Persistence dark/cyan/Geist styling and the actual logo, including dialogs.
No native changes/builds or deployment. Server hashes codes; pending issuance
CSV receipts have temporary same-admin/tab recovery. Existing mobile and admin
callbacks remain unchanged; add separate HTTPS `/redeem/callback` at rollout.
Scope, API and release/device-smoke checklist:
`specs/milestones/BUSINESS-VOUCHERS/`. Local browser previews used labelled
synthetic data and were removed. Full core suite4799 passed before the final
cleanup fix;40 database integration cases verify cleanup and permanent audit.
Live email delivery and existing-app access must still be verified on staging.


### 2026-09-11 — PR: fix ATT startup permission sequencing

Isolated fix for build 50 review: notifications and ATT share an iOS queue,
wait for 300ms continuous active state, and retry undetermined ATT at most twice.
Technical errors no longer become saved denials; saved-grant restoration and
withdrawal use the same queue/cancellation. Android explicit consent unchanged.
Evidence: docs/att-startup-fix-2026-09-11.md. Apple reply/notes draft:
docs/app-review-att-response.md. Prior checkout validation: 142 focused tests,
530 mobile suites / 6,835 tests; changed runtime files >90% in all coverage
metrics; root typecheck/lint/build and iOS JS export passed. Five new regression
cases fail against the original service. Native production rebuild and physical
recording/network verification are required before review resubmission.

### 2026-09-11 — Email branding follow-up

Brad requested matching website colours and including its logo. Verified all
existing email palette values against the live published stylesheet; retained the
approved light palette. Added the exact website P mark (/apple-touch-icon.png),
30×30, beside live Persistence text in the shared shell and all Auth exports.
Regenerated previews/screenshots. PR #447 updated; rollout blockers unchanged.

### 2026-09-11 — Transactional email styling, draft PR

Branch `codex/transactional-email-styling`, isolated worktree
`/private/tmp/persistence-email-styling`, based on main `7f5fdbe5`.
Brad approved inventory/internal notifications and activation-based pending copy.
Shared app shell + HTML/text, actual grant/resend payment data, six generated Auth
templates, 29 KB one-play GIF, 17 offline previews and 52 browser screenshots.
No entitlement/send-trigger changes. Company details from Companies House 16938357.
Validation evidence: `docs/email-validation.md`; rollout: `docs/transactional-emails.md`.
144 focused app tests + 15 Auth tests pass. Full core 4747 passed. Typecheck/lint/build
and formatting pass. Full mobile had SIGSEGV and an iOS loading-wait failure; serial
13/13 diagnostic passed, so full-run flakiness is recorded, not hidden. Grant service
and checkout handler whole-file branch coverage below90 also recorded. Inspector Brad
local clean. Draft only: legal copy approval, real email-client matrix, Auth multipart
delivery implementation decision and hosted provider verification remain. No deploy.

**Canonical state ledger. Read at session start; update before ending a session.**

Older sessions live in [`STATE-ARCHIVE.md`](./STATE-ARCHIVE.md) (2026-07-24 and
back). This file keeps the durable facts, the gotchas that still bite, the open
items, and the four most recent sessions. Trimmed 2026-07-27 from 1554 lines.

If anything here contradicts `git log --oneline -30`, the git history wins —
say so and fix this file.

### 🔴 2026-09-09 — APP STORE REJECTION 5.1.2(i): our own Alert was the ATT violation

**Submission `9e5d1d8d-ca34-4d4e-987a-21540dad7c58`, 1.1.2 (49), reviewed on
iPad Air 11-inch (M3). Rejected under Guideline 5.1.2(i).** Apple: the app
shows "a custom prompt that requests the user to allow tracking" instead of
using App Tracking Transparency.

**Root cause — ours, in JS, not config.** `useMetaAttribution` fired a
React Native `Alert.alert` ("Help us measure advertising" / "Allow Meta to
measure app installs using your device's advertising identifier?" /
`Not now` | `Allow`) mounted at `app/_layout.tsx` as a sibling of `AuthGate`,
so it appeared on first launch **before sign-in**. ATT lived downstream of it,
inside `grantMetaAttributionConsent()` — so "Not now" meant ATT never ran at
all. Two violations in one: a custom prompt collecting tracking permission,
and (from Apple's view) an app that does not use the framework.

⚠ The 2026-09-08 entry below verified the SDK, ATT usage string and
SKAdNetwork were **compiled in** — all true, and none of it could catch this.
The defect was prompt ORDERING in JS. The "test consent/ATT on physical
devices" item this ledger already carried was the gap.

**Fix (Brad chose: ATT becomes the only prompt).** Uncommitted, 6 files:

- `useMetaAttribution.ts` rewritten: the `Alert` is **gone**; the system ATT
  dialog is the sole permission request. Do NOT reintroduce a pre-prompt here,
  not even an explanatory one — the rationale belongs in
  `NSUserTrackingUsageDescription`.
- ⚠ ATT is only presented while the app is **active**. Requested during launch
  iOS presents nothing and resolves the status unchanged — indistinguishable
  from a decline, and it burns the one prompt per install. The hook now waits
  for the first `active` AppState, and guards "exactly once" locally rather
  than trusting subscription-removal semantics (a test caught that).
- New `canRequestSystemTracking()` in `metaAttribution.ts` (wraps
  `getTrackingPermissionsAsync`): true only while `undetermined` + askable.
- `PrivacySettingsContainer` consequence fix: first-launch ATT now consumes the
  single prompt, so the Settings switch could no longer grant tracking and
  would spring back silently forever. It now distinguishes declined-in-dialog
  (stay silent — their answer) from not-askable (offer
  Settings → Privacy & Security → Tracking via `Linking.openSettings()`) from
  never-presented (real error).

Gates: prettier, 9/9 typechecks, lint (0 errors; 9 pre-existing `core`
warnings), **527 suites / 6767 mobile tests** all green.

⚠ **NOT verified on device.** The prompt itself is unproven — exactly the class
of bug that caused this rejection. Local native build is blocked by the known
staging wedge: Xcode's ReactCodegen "Generate Specs" phase dies with
`Cannot find module '@react-native/codegen/package.json'` even though it
resolves fine from the shell and is a declared dep. Verify on an EAS build
before submitting.

⚠ **Android regression this fix introduced, then fixed.** Removing the alert
made ATT the consent mechanism — but `activateMetaAttribution()` has **no
permission check on Android at all**: it stores "granted", enables the
advertiser ID, calls `initializeSDK()` and logs `fb_mobile_activate_app`
outright. Auto-requesting on first launch therefore turned Meta measurement on
with **zero consent** on Android, where the removed alert had lawfully been
providing it. The hook is now gated to `Platform.OS === "ios"`; Android opts in
explicitly from Privacy Settings, and until then consent stays "unknown" and
the SDK is never initialised. Pinned by a named regression test. **Do not drop
that platform gate.**

**Status of Apple's three next steps:**
1. App Privacy — **DONE, already published** (Brad, ~18h before this session):
   "Data Used to Track You: Identifiers", and Data Linked to You across
   Identifiers, Diagnostics, User Content, Purchases, Health & Fitness,
   Contact Info. Matches the binary's manifest exactly. Nothing owed.
   (The ASC Account-Holder/Admin caveat is moot — it is already published under
   Brad's account. Unrelated to this repo's `app_metadata.admin` claim.)
2. Implement ATT — done, this session.
3. Remove the custom prompt + say in Review Notes where ATT fires — code done;
   the Review Notes text is drafted and must be pasted into ASC on resubmit.
   ⚠ The notes attached to build 49 are now STALE and predate this fix.

**Inspector Brad (local) found two real defects in the first cut of this fix,
both now fixed:**

- 🟠 The one surviving app-authored alert was titled "Allow tracking in iOS
  Settings" with a "Not now" button — structurally the same shape as the
  prompt that got 49 rejected, sitting in the tracking flow. Reframed as a
  statement of fact: "iOS has already been asked" / `Close` |
  `Open iOS Settings`. A test now asserts no dialog in this flow has an
  "Allow…" title or a "Not now"/"Allow" button. **Keep it that way.**
- 🟡 The container inferred *why* activation failed by re-probing ATT
  afterwards, so "user allowed it, then a storage/native step threw" was
  indistinguishable from "user declined" — it fell silent, and every retry
  then took the other branch and told the user to allow tracking in iOS
  Settings where it was **already allowed**. A permanent dead end with wrong
  advice. `grantMetaAttributionConsent()` now returns a typed
  `MetaGrantOutcome` (`"activated" | "declined" | "failed"`) instead of a
  boolean; `canRequestSystemTracking()` is used only to tell whether iOS
  actually presented the dialog on this tap. Do not go back to inferring it.

Also fixed: the once-guard test could not fail (the faithful mock spliced the
listener before the second dispatch, so removal — not the guard — was doing the
work); it now dispatches twice ignoring removal, and I verified it fails with
the guard deleted. Plus an unhandled `Linking.openSettings()` rejection and an
`AppState.currentState` leak across tests.

**A second sweep confirmed those fixed (by mutation, not by reading) and found
the sibling of the original bug — now fixed too:**

🟡 `bootstrapMetaAttribution()` runs on mount with **no AppState gate**, so it
re-requested ATT during launch whenever stored consent was `"granted"` — the
exact situation where iOS presents nothing and resolves the status unchanged.
`!permission.granted` then wrote `"denied"` **durably**. Trigger: restore from
an iCloud/iTunes backup (AsyncStorage is backed up; the ATT authorisation is
not), or Reset Location & Privacy. Stored consent `"granted"` + ATT
`undetermined` ⇒ the user is silently and permanently opted out of a choice
they were never shown, recoverable only via Privacy Settings. The durable
denial is now guarded by `canRequestSystemTracking()`: a real in-dialog decline
leaves the status `denied` (so the write proceeds), while a non-answer leaves it
`undetermined` (so the stored grant survives and the outcome is `"failed"`).
Two named tests pin both halves. **Never write a denial off a non-answer.**

Also from that sweep: the 5.1.2(i) shape guard only inspected one of the three
dialogs the flow can raise — it now runs over every outcome plus the withdrawal
path; the container test doubles carried a stale boolean default that would have
sent any newly added test silently down the *declined* branch (`jest.Mock` is
untyped, so tsc stays quiet); and the "only once per install" copy was a dead
end for a `restricted` ATT status (MDM/Screen Time — reachable on a child
account, which matters for a 9+ rating), so it now says iOS "is no longer
asking" and treats the Settings pointer as conditional.

🔵 Left as a known latent mislabel: `"failed"` also covers
generation-mismatch cancellations and the unconfigured branch, either of which
would show the error alert for a user-initiated cancellation. Both are
UI-unreachable today (the row is hidden when unconfigured; a withdrawal
requires the switch to already read `true`, i.e. after `"activated"`, by which
point `grantInFlight` is null). Worth a fourth `"cancelled"` outcome only if a
second entry point to the grant is added.

🟢 **`getQuota` unlimited-on-missing-free-row — now FIXED** (`863e51fa`,
Brad's call). Both free-tier fallback sites route through
`resolveFreeTierLimit()` returning `FREE_TIER_WORKOUT_LIMIT_FALLBACK = 3`; a
real `free` row with an explicitly NULL `workout_limit` fails closed too (free
is not a tier this product sells uncapped). Two mutation-checked tests. ⚠ The
two NULLs stay distinct for every OTHER tier — do not generalise this.
The retry-affordance half is deliberately NOT done: a missing catalog row is a
server misconfiguration, so "retry the connection" is the wrong message and an
upgrade prompt is worse. It needs a degraded-read field on `WorkoutQuota`,
which flows through the Eden type, the mobile model and the SQLite cache — its
own change.

That commit also carries the parallel session's uncommitted entitlement work
(cancelled-without-future-end now lapsed in `computeIsFreeTier`; revocations
stamping `expires_at = COALESCE(expires_at, NOW())`;
`APPLE_BILLING_RETRY_CEILING_MS` bounding the billing-retry grace;
`restoreReconciledWorkout`'s slice check; a shared `hasLapsed` duplicated into
`useLoadoutGate`/`useMealprintGate`). It shares `workoutRepository.ts` and
could not be cleanly split.

### 🟢 2026-09-09 — LOCAL iOS BUILDS UNWEDGED, and the ATT prompt is confirmed

Both blockers recorded earlier the same day had fixes:

1. **CocoaPods 1.16.2 → 1.17.0** (`brew upgrade cocoapods`). 1.16 crashes on
   Ruby 4.0.5 in `String#unicode_normalize`; 1.17 does not. Run pod/expo
   commands with `LANG=en_US.UTF-8` — CocoaPods hints for it.
2. **`fmt` vs Xcode 26** — clang rejects `FMT_STRING`'s consteval path in the
   `fmt` version RN pins ("call to consteval function … is not a constant
   expression"). Fixed with a `post_install` hook in `ios/Podfile` defining
   `FMT_USE_CONSTEVAL=0` for the `fmt` pod ONLY.
   ⚠ **Deliberately NOT an Expo config plugin** (unlike
   `withExpoSQLiteHeader`): a plugin would apply to EAS production builds too,
   and those already compile on EAS's Xcode. `ios/` is gitignored, so this is
   local-only and will need reapplying after a clean prebuild.
3. Third failure was Sentry's source-map upload wanting an org/token —
   `SENTRY_DISABLE_AUTO_UPLOAD=true`, which the error itself prescribes.

Working command (staging, iPad Air 11-inch (M3) simulator `FF45CA91-…`):

```
LANG=en_US.UTF-8 SENTRY_DISABLE_AUTO_UPLOAD=true APP_VARIANT=staging \
EXPO_PUBLIC_META_APP_ID=<id> EXPO_PUBLIC_META_CLIENT_TOKEN=<tok> \
npx expo run:ios --device FF45CA91-C5A6-4EE5-BCC0-54EB6314E776
```

The app builds and runs. **Brad confirmed the ATT prompt appears and is happy
with it** — so the 5.1.2(i) fix is no longer test-only. (RevenueCat offerings
are empty on a simulator with no StoreKit config; expected, not a fault.)
This supersedes `reference_local_ios_native_build_wedged` in memory.

**Remaining:** commit → build 50 → upload → resubmit with the new Review Notes.
Brad's call: keep it on `fix/workout-cap-entitlements` and PR from there
(chosen). **Play is a separate track** — release 8 (1.1.2) carries the same
old custom-prompt code, which is not a Play violation (ATT is iOS-only), but
the Android consent gate above means a rebuilt Play release should ship this
same corrected code rather than diverging.

### 🟢 2026-09-09 — Meta CAPI: the server-side `Purchase` was never WRITTEN, not lost in transit

The brief assumed a forwarding problem. It was an INSERT problem, and the
pipeline was healthy the whole time. Diagnosed against prod CloudWatch + the
prod and staging databases; fix on `fix/meta-capi-purchase-server-copy`.

**Root cause.** `analytics_events_event_id_key` was `UNIQUE (event_id)` — global,
not scoped by name. One founding checkout deliberately reuses ONE event id
across both of its events, because Meta dedups per `(event_name, event_id)`. So
the Stripe webhook's `purchase` insert collided with the `checkout_started` row
written half an hour earlier, and `ON CONFLICT DO NOTHING` in
`AnalyticsEventRepository.insert` threw it away. No error, no log line. Every
server-side purchase, every environment, since the feature shipped.

**Proof (not inference).** Staging had 2 founding checkouts that COMPLETED and
created grants; for both of their event ids `analytics_events` held
`checkout_started` and nothing else. Re-running the webhook's exact insert in a
rolled-back transaction reproduced the silent no-op; applying the migration
inside that same transaction made the row land, and a retry of the same
name+id stayed a no-op — so the idempotency the index exists for survives.

**Fix:** uniqueness scoped to `(event_name, event_id)`, still partial on
`event_id IS NOT NULL`. Strictly a relaxation, so it cannot fail on existing
data. Migration `20260909120000_analytics_events_event_id_per_name.sql`.
⚠ **PROD MIGRATION IS MANUAL** (Brad).

**What the diagnosis RULED OUT** — record these so nobody re-checks them:

- Cron deployed and healthy on prod: log group
  `/aws/lambda/persistence-a-production-metacapiforwardHandlerFunction-barmwrxu`,
  a summary every 5 min, `configured: true`.
- `MetaTestEventCode` is EMPTY on production (staging has one, correctly). Not a
  Test-Events diversion.
- No stuck backlog and no poison row: `pending: 0` on every recent tick.
- The consent/`fbp` capture race was NOT the cause — the one prod
  `checkout_started` carried consent, `fbp` AND `fbc`, and forwarded with
  `metaEvents: 1` on a 2xx.
- Meta secrets bound; `VITE_META_PIXEL_ID` is environment-scoped, so staging is
  not writing browser events into the prod dataset by config.

**Also fixed, because the bug hid behind them:**

- **No `event_source_url` on any event.** Meta's parameter table calls it
  optional then states it IS required for website events via the Conversions
  API, and must match the verified domain. Added for the two events whose page
  we know (`/founding`, `/founding/thanks`) from `webOrigin()`. ⚠ `WEB_ORIGIN`
  was never bound to the cron — it is now, so the URL is stage-correct instead of
  silently claiming a prod page from staging.
- **A 2xx was read as acceptance.** The drainer now reads Meta's receipt back
  and escalates `messages` (and a short `events_received`) to `console.error`;
  a non-2xx now reports Meta's REASON, not just a status code. ⚠ Note for
  future debugging: `events_received` is what Meta ACCEPTED AND PARSED and
  normally just equals what you sent — it is **not** a retention count, so a
  matching number is not exoneration. `messages` is the signal.
- Everything leaving that path goes through `redactMetaDiagnostic` (emails, 32+
  hex hashes, `fb.1.…` click tokens, control chars), input bounded to 4KB BEFORE
  the regexes — unbounded, the email pattern is quadratic and measured 17.6s on
  a 200KB body, on the throw path, which would have stalled the drainer.

**Gotcha worth keeping:** every test touching `analytics_events` mocks `getDb`,
so no unit test could ever see an index — this defect shipped green. The
regression guard asserts the schema + migration TEXT, whitespace-insensitively,
and was verified to fail on a revert. Same blind spot as
`reference_drizzle_groupby_param_bug`.

**Still open:** `Initiate checkout` reading "Meta pixel only" is NOT explained by
this bug — that one server copy demonstrably sent on a 2xx. Missing
`event_source_url` is the leading candidate and is now fixed; confirm in Events
Manager after deploy. And no prod purchase has EVER completed (the single prod
checkout expired unpaid), so the `Purchase` acceptance criterion can only be met
by a real prod sale or a staged one.

### 🟢 2026-09-09 — Meta CAPI: the plan is now on `InitiateCheckout` / `Purchase`

Both events — browser AND server copy — carry the subscription level, so a Sales
campaign can learn and report which term converts. Meta's **standard** commerce
parameters only (`content_name`, `content_ids`, `content_type`, `num_items`);
never a custom key such as `tier`, because the dataset is self-declared
Health & wellness and Meta restricts custom parameters under that category.

One canonical plan id from the existing `tier` × `months` pair:
`premium_6m` / `premium_12m` / `plus_6m` / `plus_12m`.

- `metaEventMap.ts` — new `FOUNDING_PLAN_CONTENT_IDS` + `foundingPlanContentId()`.
  Applied to `checkout_started` and `purchase` ONLY. The RevenueCat rail
  (`subscription_purchased`/`renewal`) is untouched, with a test pinning that:
  different products on a different store, and labelling an App Store
  subscription with a founding term would merge two rails into one unreadable
  report.
- `packages/web/src/marketing/foundingOffer.ts` — the mirror, with
  `foundingPlanContentIdParity.test.ts` reading the core file as TEXT (core is
  outside the web TS project) and failing on drift. **Drift-check was executed**,
  not assumed: injecting `plus_12m_DRIFT` into the core table fails the parity
  assertion.
- `metaPixel.ts` — `trackInitiateCheckout`/`trackPurchase` take the plan id as a
  **required** 4th parameter typed `FoundingPlanId | undefined`. Required, not
  optional: a call site that cannot name the plan has to say so rather than omit
  it by accident.
- An unknown pair (the admin-only `start_up_coach_plus`, a term nobody sells, an
  older row with no `months`) sends value/currency alone — never a guessed id,
  and never a dropped conversion.
- The status endpoint already returned `tier`/`months`; nothing to add. It now
  has a contract test saying so, because the thanks page's plan id depends on it.

⚠ **Not verified at Meta.** Needs a staged checkout with `META_TEST_EVENT_CODE`
on staging, showing `content_name` on both the Browser and Server rows of one
event id.

**The missing server copies were a SEPARATE bug, and it is diagnosed** — see the
`fix/meta-capi-purchase-server-copy` entry: `analytics_events` was UNIQUE on
`event_id` alone, so the webhook's `purchase` insert collided with
`checkout_started` and was silently discarded. Until that lands there is no
server-side `Purchase` row to carry these parameters at all, so this change
cannot be observed end-to-end on the purchase side.

### 🟢 2026-09-08 — Build 49 Meta SDK: PRESENT (verified on EAS, pre-submission)

**Question settled: the Meta SDK IS compiled into iOS build 49.** Both gating
env vars exist as **EAS project environment variables** (not `eas.json`, which
only carries `APP_VARIANT` — the `production` profile's
`"environment": "production"` pulls the rest from EAS):

- `EXPO_PUBLIC_META_APP_ID=1502579917743484` — PUBLIC, created **Sep 03 21:45**
- `EXPO_PUBLIC_META_CLIENT_TOKEN` — SENSITIVE (builder-readable), created **Sep 03 21:45**
- Both scoped `PROJECT`, environments `preview, production`.

Build 49 (`5d00f2fa-1832-4c5f-8466-1d3df5c67153`, appVersion 1.1.2, profile
`production`, channel `production`) ran **Sep 08 16:51** from commit
`27978215` — five days AFTER the vars were created, so they were injected.
`app.config.ts` and `app.json` are byte-identical between `27978215` and HEAD,
so a local `expo config` eval is authoritative for that binary.

Resolved Info.plist with those vars (`expo config --type introspect`):
`FacebookAppID` 1502579917743484, `FacebookClientToken` set,
`NSUserTrackingUsageDescription` set, `FacebookAutoLogAppEventsEnabled` false,
`FacebookAdvertiserIDCollectionEnabled` false, URL scheme
`fb1502579917743484`, `SKAdNetworkItems` = Meta's two IDs. Privacy manifest
flips to `NSPrivacyTracking: true` + `NSPrivacyTrackingDomains:
["ep1.facebook.com"]` + `DeviceID` marked `Tracking: true` with
ThirdPartyAdvertising/Analytics purposes. Without the vars every one of those
is absent/false — the gate works in both directions.

**Consequences.**

- ⚠ **App Privacy in App Store Connect MUST be updated before submitting
  build 49.** The binary declares tracking; the ASC answers still describe the
  non-tracking build. Declare *Identifiers → Device ID* as **used to track
  you**, purposes Third-Party Advertising + Analytics. A tracking binary
  against a no-tracking declaration is a rejection risk.
- The **ATT paragraph in the review notes is accurate** — not a false
  statement. `metaAttribution.ts` calls `requestTrackingPermissionsAsync()`
  (`expo-tracking-transparency`, a dependency) on iOS before any transmission,
  and fails closed on denial.
- **SKAdNetwork needs no work.** See the correction above: the plugin injects
  Meta's two IDs. Nothing to add, no rebuild needed on that account.

Runtime posture (unchanged, worth restating): consent-gated, `initializeSDK()`
never called until affirmative consent, auto-logging off, only the
parameter-free `fb_mobile_activate_app` event, withdrawable in Privacy
Settings.

### 🟠 2026-09-08 — Workout cap: entitlement divergence + phantom creates (branch `fix/workout-cap-entitlements`)

Off `main` after #442. Two commits, PR not yet raised. Chased "a 4th workout
on a 3-workout free tier" and found the cap was fine — the *tier resolution*
was not.

**⚠ The headline: `assertEntitlement` and `/subscriptions/me` disagreed about
the same row, in opposite directions.** `subscriptionRepository
.liveSubscriptionFilter()` applies `expires_at IS NULL OR expires_at > NOW()`
unconditionally (mirroring the DB's `get_user_subscription()`, which drives the
`update_subscription_limits` role-sync trigger).
`classifySubscriptionStatus` did not: it gated the expiry check on a
`cancelled_at` stamp, so a live `payment_status` counted as entitlement however
long ago the paid period ended. One row, two verdicts — the app badged the user
FREE with a 3-workout limit while the create gate resolved their paid tier's
NULL limit and allowed unlimited creates. **This is the same dual-authority
trap `liveSubscriptionFilter`'s own docstring was written for, in the one
function that never got the guard.** FIXED: `hasLapsed()` lapses such a row
(reason `'expired'`; a `cancelled_at` stamp still wins so mobile keeps offering
reinstate over fix-your-card).

- **Verified on staging, not inferred.** `marcus.whitfield@demo.persistence.app`:
  `coach`, `payment_status: 'active'`, `cancelled_at: null`, `expires_at`
  2026-09-07 — one day past. Build confirmed pointing at staging
  `nxkhlrvjxotyjulodxzk` (local `.env` + eas.json staging profile).
- ⚠ **A period-end TIER CHANGE leaves the identical row shape** mid-window
  (status `active`, `cancelled_at` null, old `expires_at` past). The guard
  stands down when `resolveEffectiveScheduledTier` explains the boundary —
  without that, a paying user renewing onto another plan drops to free for as
  long as the provider webhook is late. Every caller now projects
  `cancelled_at` + `metadata`, so the rule is uniform across create_workout,
  ai_access, loadout, meal_ai, trainer_clients and the record-lock.

**⚠ `workout_limit IS NULL` meant two different things and only one was
handled.** The tier LEFT JOIN returns null both for a real catalog row that is
explicitly uncapped (premium, premium_plus, the coach ladder) and for NO ROW
JOINED. The code's own comment said the second case was "treated as 0 below";
it returned `allowed: true`. So anyone holding an off-catalog `tier_name`
created workouts without limit — reachable from
`20260526120000_simplify_tier_model.sql`'s DELETE of the retired rows, and from
any IAP/webhook write of a tier_name the catalog lacks. The status clamp cannot
catch it: an `active` row never clamps. FIXED via `tierRowJoined()`, which
discriminates on the join key and resolves the orphan case to the free tier.
It reads an UNPROJECTED column as "not joined", so a caller that forgets the
discriminator never gets handed the unlimited branch.

**Blast radius, measured:** production has **zero** rows of either shape today
(4 sub rows, 10 workouts total) — the fix is preventive there. Staging has
**7 of 11** sub rows lapsed-but-live, because the whole demo cohort's
`expires_at` fell on **2026-09-07**. That is why this surfaced on 09-08 and not
before.

**⚠ OPEN — staging demo cohort will read as FREE once this deploys.** All 7
demo accounts revert to free-tier rules. `alicia.bennett` (premium_plus, 7
workouts) lands OVER the free total and hits `evaluateWorkoutTotalCapLock` —
locked out of recording. Marcus (3 owned) sits AT the cap, so no new creates.
The cohort is NOT seeded from the repo (applied manually), so the fix is a
manual SQL bump of `expires_at`, Brad's to run:
`update user_subscriptions set expires_at = now() + interval '1 year' where user_id in (select id from auth.users where email like '%@demo.persistence.app');`

**Phantom creates (mobile) — FIXED.** `createWorkoutCommand` is optimistic
twice: it caches the workout AND bumps `quota.used`. Nothing undid either bet
when the create died, so a workout that never reached the server stayed on
screen looking synced and kept counting — locked out at "4 of 3" over a list
the server saw as 3. The drain now drops the row at every terminal transition
(permanent 4xx, exhausted retries, **exhausted DEFERRAL ceiling** — the route
an offline create actually takes, which raises no `SyncHttpError` and had no
coverage — and 402-blocked), and `removeCachedWorkout`'s decrement takes the
count with it. Not destructive: the payload stays on the queue entry, listed by
`/sync-failed` with a Retry that re-POSTs it, and `useAutoRetryOnUpgrade` fires
it after a 402 on upgrade. CREATEs only — a dead edit's row is last-known-good
server state, not a fabrication.

- ⚠ `removeCachedWorkout` now sweeps `cached_coach_workout_library` too.
  **#442's invariant comment predicted exactly this**: the quota counts
  coach-authored rows, but the decrement only fires where the row is FOUND, and
  a `?ctx=coach` create lives ONLY in the dedicated library slot.

**Two ungated create entry points — FIXED.** `CoachLibraryHubContainer`'s
contextual action and `CoachWorkoutLibraryContainer`'s Create pushed the
creator with no cap check, though those creates count server-side like any
other (`assertEntitlement` counts `created_by`, not the screen). Both now use
the new `useWorkoutCreateCapGate`, which reads the cached `mine` quota at
**press time** — reusing `useWorkoutTotalCapGate` would drag `useWorkouts()`
into the always-mounted coach hub, i.e. the launch fan-out #341 removed. It
fails open on a never-cached quota, matching the existing stance on an
unresolved read.

**Copy that stated a cap the client doesn't enforce — FIXED.**
`ProfilePresenter` hardcoded "Limit of 3 custom workouts" behind
`isFreeTier ?? true`, so it also showed whenever the subscription hadn't
loaded; and both it and `SubscriptionSelectionPresenter` advertised "N workouts
per month", promising a renewing allowance the backend does not grant (the cap
is a TOTAL).

**Tests.** The two joined NULLs are now pinned apart rather than sidestepped
(the old test mocked `workoutLimit: 1` with the comment "catalog still has the
row joined"); 14 sub-row fixtures gained the `catalogTierName` the real
projection returns; new `workoutsCreateHandler.entitlement.test.ts` runs the
REAL gate through the handler against a queued `COUNT(*)` — the handler suite
mocked the gate and the gate's suite mocked the DB, so "the 4th create is
refused" was asserted nowhere.

**⚠ Inspector Brad round 1 found the fix was two-thirds of a fix.** Four
material follow-ups, all landed:

1. **The lapse guard would have de-entitled PAYING customers.** RevenueCat
   reports `gives_access: true` with `current_period_ends_at` in the PAST for
   the whole of Apple's billing-retry window (up to 60 days, access intact),
   and `revenueCatSync` discarded `gives_access` and mirrored only
   `expires_at` — so a grace-period customer's row is byte-identical to
   Marcus's genuinely-lapsed one. Brad's call: **fix it at ingestion.** New
   `resolveAccessBoundaryMs` (revenueCatClient) refuses to mirror an
   already-past period end as the access boundary while the store still grants
   access — preferring RC's `grace_period_expires_at` when it gives a real
   future boundary, else `null` (open-ended, the meaning `parseRcTimestamp`
   already assigns it). ⚠ `billingCycle` is still inferred from the REAL
   period, or a grace window would stretch a monthly plan into an annual one.
2. **`computeIsFreeTier` was a THIRD, unaligned lapse rule** — and the only
   lenient one. It deliberately excluded `active` rows ("renewal in flight …
   kicking the user out would be hostile"), so Profile's card and Home's
   greeting badge rendered "Unlimited workouts" for the exact row every gate
   was 402ing and the record-lock was refusing. Now shares `hasLapsed`. The
   renewal-in-flight concern is answered at ingestion (item 1), where the
   store's verdict actually lives, instead of by a lenient exception in one
   display reader.
3. **The `cancelled_at` branch contradicted `hasLapsed` on a NULL expiry** —
   it denied, while the unstamped path treats absent as open-ended. The RC
   mirror stamps `cancelledAt` for ANY auto-renew-off sub (the ordinary
   "cancelled, still paid through" state) and `expiresAt` can be null when no
   period end parses, so the pair denied a customer who still had access. Now
   `cancelledAt != null && hasLapsed(expiresAt)`.
4. **The scheduled-change carve-out kept the OUTGOING tier's limits.**
   Suppressing the lapse for a resolved `scheduled_change` (correct) also left
   `workoutLimit` on the old tier, so a downgrading user kept their larger
   allowance for as long as the renewal webhook was late. Both workout paths
   now resolve the SCHEDULED tier's limit. ⚠ My first attempt at that wrote
   `scheduled?.workoutLimit ?? free` — **the two-NULLs bug again, in a third
   place**; a test caught it. Use `scheduled === null` for "no catalog row".

**⚠ CORRECTION to the orphan-tier claim above.** The brief billed it as the
"real backend hole", and it is NOT reachable through the database:
`user_subscriptions.tier_name` is NOT NULL with
`REFERENCES subscription_tiers(tier_name)` and NO ACTION on delete (verified
against staging), so an off-catalog write fails 23503 and a referenced tier row
cannot be deleted — which is why `simplify_tier_model`'s DELETE succeeded at
all. `tierRowJoined` stays as defence (the code no longer contradicts its own
comment) but it closed no live leak. **The Marcus incident was the lapse guard
alone.** Docstring softened accordingly; don't go hunting the FK-forbidden leak.

**Also from the sweep:** `getQuota` was re-deriving `tierRowJoined` inline as
`=== null` (fails open in exactly the way the helper exists to prevent) — now
calls the helper; the "all three agree on what live means" docstring overclaimed
(they still disagree on the STATUS dimension — `LIVE_SUBSCRIPTION_STATUSES`
counts `pending`/`past_due` as live while `classifySubscriptionStatus` denies
them; left alone deliberately, it's a product question and dormant while the
Stripe rail is parked); and `restoreReconciledWorkout` now puts a revived
create's workout AND quota back, since leaving `quota.used` one low waved a
capped user who just paid straight into a server 402.

**⚠ Inspector Brad round 2 found the grace fix traded one failure for
another.** Five more, all landed:

1. **Writing `expires_at: NULL` mid-grace removed the last TIME-BASED
   backstop.** NULL reads as open-ended everywhere, so nothing about the
   passage of time revokes it — only a later successful sync could. That hands
   indefinite paid access to the very case `liveSubscriptionFilter`'s docstring
   names (a terminal event that never arrives: RC exhausting retries on a 5xx,
   the shared-project `userExists` skip swallowing it, `RC_FETCH_TIMEOUT_MS`
   burning the budget). Fixed by BOUNDING the fallback:
   `periodEndMs + APPLE_BILLING_RETRY_CEILING_MS` (60 days — Apple's own
   documented retry maximum, not a product decision). ⚠ Anchored to the PERIOD
   END, not `now`, or repeated syncs ratchet it forward and it never expires
   either. Also fixed: the early `periodEndMs === null` return was discarding a
   real `grace_period_expires_at`.
2. **A revoked mirror kept reading as paid.** `cancelLiveByExternalId` /
   `cancelLiveSubscriptions` flip status to `cancelled` and never touched
   `expires_at`, so a row that passed through the NULL-boundary shape and was
   then genuinely revoked reported a paid tier to `computeIsFreeTier` forever,
   with nothing to heal it. Both now stamp
   `expiresAt: COALESCE(expires_at, NOW())` — COALESCE so a cancel inside a
   paid-through period still honours that period.
3. **`computeIsFreeTier` had lost the STATUS half.** Aligning it on expiry
   alone dropped `liveSubscriptionFilter`'s cancelled branch (live only while
   `expires_at` is non-null AND future). Restored. ⚠ A PRE-EXISTING test
   asserted `cancelled` + NULL expiry → NOT free; that encoded the divergence,
   not a decision — `liveSubscriptionFilter`'s docstring says outright that a
   cancelled row with no `expires_at` is lapsed.
4. **Loadout + Mealprint client gates denied the shape the server now grants.**
   Both used `cancelledAt === null || isExpiresAtInFuture(expiresAt)`, and
   `isExpiresAtInFuture(null)` is false — while `revenueCatSync` stamps
   `cancelledAt` for ANY auto-renew-off sub. Result: padlocked Loadout next to
   a plan card still showing Premium Plus. Both now mirror `hasLapsed`
   (absent = open-ended). ⚠ `useFeatureGate` is NOT affected — it ignores
   `cancelledAt` on an active row.
5. **`getQuota` still used the OUTGOING tier after a scheduled change.**
   `assertEntitlement` and the record-lock resolved the scheduled tier;
   `getQuota` did not, and it is both the "N of 3" display AND what the client
   cap gate reads — so the app would offer a create the server 402s, and via
   `evaluateWorkoutTotalCapLock` let a user finish a session that cannot be
   saved. Fixed. ⚠ `/subscriptions/me` still reports the outgoing tier's
   `workoutLimit`; dormant (scheduled_change is written only by the parked
   Stripe path, and RC sync overwrites `metadata` wholesale) but NOT closed.
6. **`restoreReconciledWorkout`'s dedupe guard missed the coach library.** It
   consulted only the detail cache, and `CoachWorkoutLibraryContainer` writes
   ONLY the library slice (no detail splatter) — so a coach-authored workout
   already back in the library would be prepended a SECOND time and
   `quota.used` pushed one ABOVE the server's count, tripping the cap a workout
   early. Guard now checks the slices it actually writes.

**Round 2 confirmed clean:** no import cycle; `hasLapsed` ≡ the old
`!isExpiresInFuture` apart from the injected clock; `requireFreeTierWorkoutLimit`
adds no round-trip on the common path (both `loadTier` calls sit inside
`scheduledTier !== null`); `user_subscriptions_active_unique` doesn't reference
`expires_at`; coach-mode eligibility feeds from `/subscriptions/me`, so the
`computeIsFreeTier` change cannot drop anyone out of coach mode; and
`body.data as Workout` is safe (both the create and the idempotent-replay
short-circuit return a full `WorkoutWithExercises`).

**Justified rather than changed** (both argued in comments): the bare paywall
route in `useWorkoutCreateCapGate` is CORRECT for a coach surface —
pre-selecting `premium` is the wrong-ladder harm `pickUpgradeTier` exists to
prevent; and the ambiguous "POST landed, response lost" window can't be
distinguished (`dispatch_count` is deliberately pessimistic), but removing the
row is the better trade — the workout returns on the next refresh or via
`restoreReconciledWorkout`, whereas keeping it leaves a PERMANENT phantom in the
common case.

**Gates:** workspace typecheck (incl. web), prettier, lint 0 errors, core
4696 tests @ 97.09% lines / 92.51% branches, mobile 6751 tests @ 95.98% /
90.68%. ⚠ Five heavy mobile container suites (EditProfile, Clients,
ProgramEditor, SubscriptionSelection ×2, useMySubscription) intermittently
time out under the parallel coverage run and pass standalone (64 tests, 5/5) —
`jest.config`'s own `_testTimeout_note` documents this exact pattern
("heavy container suites tip over jest's 5s default under parallel load").
Pre-existing, unrelated to this branch; verify standalone before believing a
FAIL from `bun run test:unit` at the workspace root. ⚠ `SubscriptionSelectionContainer.test.tsx` flakes under the parallel
coverage run (passes standalone 23/23; "worker failed to exit gracefully" in
the same run) — pre-existing, not this branch.

**⚠ NOT device-verified, and one diagnostic left open.** Why Brad's 4th create
never reached the server is still unknown: it was NOT a 402 and NOT the cap
(the fail-open would have allowed it), and nothing landed in staging that day.
The device `sync_queue` was not readable from the session and the staging API
Gateway logs were unreachable (`aws sts` — session expired, needs `aws login`).
The reconcile fix is correct regardless of the cause.

**Left deliberately unfixed (flagged, not changed):**
`resolveTrainerClientsEntitlement` has the identical orphan-tier NULL
conflation on `trainer_client_limit`. It fails closed on `isTrainerTier`
today, and `trainer_client_limit` enforcement is its own chipped workstream —
out of this brief's scope.

### 🟢 2026-09-08 — Offline hardening + reorder rebuild (branch `fix/onboarding-calorie-target-redirect`)

**One PR intended.** Twenty-odd commits, four workstreams.

⚠ **Device status, precisely:** the reorder interaction is device-verified on
the simulator (see workstream 4). Workstreams 1–3 and 5 were reasoned and
unit-tested only. `SMOKE_TEST.md` is the acceptance gate and it is Brad's to
run — the drag library is jest-mocked, so no test can prove gesture, geometry
or auto-scroll behaviour.

**1. Offline boot hang — FIXED.** With no connection the app sat on an
infinite spinner and never reached Home, even signed in with a valid cached
account.

- `SupabaseAuthAdapter.getAccessToken()` awaited `getSession()` unbounded. It
  refreshes over the network inside supabase's 90s expiry margin, is
  serialized behind the **global auth lock**, and has no timeout — so on a
  captive portal the lock is never released and EVERY request queues behind a
  promise that will not resolve. It also defeated the one guard meant to stop
  this, because `request()` awaited the token BEFORE arming its
  AbortController. Both fixed: the token read is bounded
  (`GET_ACCESS_TOKEN_TIMEOUT_MS` 3s, `..._EXPIRED_TIMEOUT_MS` 6s) with a
  fallback to the persisted session, and `request`/`requestRaw` now arm the
  abort wiring first so the caller's budget covers the whole operation.
  ⚠ A resolved `null` is still honoured as a real signed-out verdict — only a
  timeout or throw falls back. Do not collapse that distinction.
- `OnboardingProvider.isLoading` blocked AuthGate's redirect until the server
  read settled. It now means "nothing to route on at all", which a cached
  mirror clears.
- **REFUTED, do not chase:** TanStack `networkMode: 'online'`. `onlineManager`
  listens for `window` online/offline events that RN never emits, so it is
  permanently "online" and queries are never paused. Separately, it is NOT
  wired to NetInfo and there is no query persister, so the entitlement surface
  has no offline fallback (non-blocking; open).

**2. Offline onboarding journey — FIXED.** With no cached row and no network
the user hit a "temporarily unavailable" wall. The provider now seeds a local
journey when the read never reached the server (`network`/`timeout` only — a
reachable server that errored keeps the wall, since that IS evidence the
account read is broken). The seed is PROVISIONAL: memory-only, no upload,
until a real read confirms the account — otherwise the first Continue PUT its
defaults over a real in-progress row, which the repository accepts (its guard
only protects a terminal row). Provisional work survives a reconnect (and a
retry that fails again), an untouched seed never competes, and a terminal
local state is mirrored so "finish setup offline" survives a cold start. The
plan picker degrades to `OnboardingOfflinePlansPresenter`.

**3. Stale workout count — FIXED.** Four workouts on free, delete one, list
showed 3 but the limit screen still said 4 and kept the user locked out.
`removeCachedWorkout` rewrote each slice's payload without its `quota` (it
even SELECTed the column and ignored it); `createWorkoutCommand` had the
mirror-image gap. Both directions now move together, in-memory adapter at
parity.

**4. Reorder rebuilt — ONE gesture, with the compact view.**
`react-native-draggable-flatlist` is GONE, replaced by
`react-native-reanimated-dnd` behind
`src/ui/components/workouts/ReorderableList.tsx`.

**Hold a card's grip → the rows collapse to compact rows under your finger →
the same finger drags → the drop commits and the cards come back.** No button
in, no button out, no tap-out, no second hold.

⚠ **The "this library only drags uniform rows" claim was WRONG** — it is in
older versions of the brief and in earlier commits on this branch. The library
has a measured-height path and the real cards drag fine. The original failure
was passing ONE height for rows that were not that height. Two designs were
built on that wrong belief before it was checked.

How the single gesture is possible (the part worth keeping):

- `ReorderableList` composes its own `Gesture.LongPress` at **90ms**
  `Gesture.Simultaneous` with the sortable's pan, which activates at 200ms. The
  collapse therefore lands BEFORE the library measures anything. Collapsing
  after the drag starts is what made the first attempt drift — the row stayed
  anchored to heights that no longer existed.
- **The drag target sits OUTSIDE the row's body** — an invisible 56×56 Gesture
  Handler target over the row's top-left corner. A touch goes to the view the
  finger landed on, so a target inside the body would unmount when the body
  swaps and take the gesture with it. The cards keep drawing their own grip and
  keep its accessibility.
- **Compact heights are uniform and known**, so the new geometry is published
  synchronously — a measured height could not land inside the 110ms available.
- It drives `useSortable` directly rather than `SortableItem`, because that is
  what makes both of the above reachable.

⚠ **Two geometry rules that WILL bite again:**

1. **A row's resting top is computed once, at mount**, as
   `index × estimatedItemHeight`, and corrected only when the measured heights
   CHANGE afterwards. So NOTHING may remount the rows after the heights are
   known — that strands every row at the estimate (cards overlapping in the
   session, ~50pt of dead gaps in the editor). This is why `containerHeight`
   comes from the window at mount instead of being measured: measuring it means
   re-freezing it, re-freezing needs a remount, and the remount is fatal.
2. **The library compares the dragged row's TOP against the auto-scroll edges,
   in a row space whose origin is the first row**, while the scroll offset it
   compares to is the scroller's own. Content above the rows makes those differ
   and takes the edges with it — with a header and no compensation, the
   down-trigger sits below where a finger can reach. `ReorderableList` measures
   the rows' own offset and shifts the offset it hands them.

Also: heights are measured by `ReorderableList`, not the library — the
library's own `onLayout` measurement did not always fire. And Gesture Handler
finalizes FAILED/CANCELLED pans too, which the library forwards as drops, so a
real drag start has to be recorded before a drop is believed.

Device-verified on the simulator (iPhone 17 Pro Max), both surfaces: hold →
collapse → drag → drop commits, auto-scroll at both edges, a scroll swipe
starting on a grip still scrolls, and even card spacing. The compact swap was
verified indirectly — a 290pt drag moved a card 3 slots, which is compact
pitch, not full-card pitch.

**5. Onboarding Calories target (the branch's original bug) — FIXED, on the
third attempt.** Worth reading before touching it, because it was shipped
INERT twice with a passing test each time:

- Attempt 1 used `selfConfig.reload` — cache-only, and the target is computed
  server-side, so a cache re-read returns byte-identical rows.
- Attempt 2 chained the patch onto `refresh().then(...)` and read a
  render-assigned ref inside it. That callback runs as a microtask, BEFORE
  React commits the refreshed config, so it wrote the PRE-refresh target back.
- `useCachedResource.refresh` also REFUSES while another fetch is in flight and
  used to resolve `void` either way, so the one read this depends on could be
  dropped silently. It now resolves `false` when dropped, and the container
  ladders retries (~12.4s, sized against a cold-Lambda GET).
- The retry makes two landings possible and the first can be the collided
  fetch, carrying the OLD target — so the arm flag is not one-shot.
- ⚠ Every version passed its test until the test was made to dirty the draft
  first. Reaching the Fuel editor requires toggling Calories ON, which dirties
  the draft, and a dirty draft is exactly what makes the automatic re-seed
  stand aside — so an un-dirtied test never runs the patch at all. Both tests
  are now checked against the pre-fix container (they fail 2000/2200).

⚠ **Known trade-off, left as-is (documented in `OnboardingProvider`):** a
reconnect answered by a 5xx drops pages walked on a provisional onboarding
journey. Keeping them lets a local guess outrank the account's real row on the
next successful read and PUT over it. Fixing it properly needs a merge rather
than a pick — keep-but-do-not-promote, promoting only when the server's row
shows no progress of its own.

⚠ **Simulator gotcha that cost real time:** a RevenueCat "Error fetching
offerings" LogBox error opens on the simulator (no StoreKit config) and
**LogBox swallows every touch** — it presents as "taps do nothing / navigation
takes many clicks". Dismiss it before concluding anything about the app.

Ten Inspector Brad sweeps up to the first push; They caught genuine defects in my own fixes each
time — including a provisional-seed path that would have uploaded a reset over
real server-side onboarding progress, and the frozen-0 `containerHeight` that
made my own 6-row device check pass while any scrollable list would have
committed at the wrong index. Worth every pass.

⚠ **The device smoke test (`specs/milestones/REORDER-REBUILD/SMOKE_TEST.md`)
is the acceptance gate and is Brad's to run.** The drag library is jest-mocked
(it reaches react-native-worklets' native module at import), so NO test can
prove gesture or auto-scroll behaviour.

Gates on the final tree: prettier clean; typecheck 9/9; lint 0 errors;
build 14/14; mobile 526 suites / 6730 tests.

Test seam: `packages/mobile/__tests__/reorderable-test-api.ts`. The drag lives
in a HOOK (`useSortable`), so its callbacks cannot be fired through a rendered
view — the jest mock registers them per row id and tests drive
`collapse → dragStart → drop` through that API.

### 🟢 2026-09-06 — MARKETING-PLANS Sprint 1 (branch `feat/marketing-plans`, PR 1)

**The founding offer is a paid web purchase again.** Brad reversed the
2026-09-04 "granted, not sold" wording mid-session; the reversal is recorded
as a dated **2026-09-05 amendment** appended to
`specs/milestones/FOUNDING-OFFER/BRIEF.md § 2` (the older text is kept as
history). `/founding` now sells fixed-term, NON-RENEWING access through Stripe
Checkout in one-off `payment` mode — Premium £30/6mo and £60/12mo, Premium+
£50/6mo and £100/12mo — open until **30 September 2026**, then a closed state.
The coach tier stays admin/enquiry only. Admin grants (`founding` /
`complimentary`) remain the second route in.

Shipped (five commits, one per work package): WP1 `meta` campaign slug; WP2
`campaign` on `store_click`; WP10 the web checkout; WP11 entitlement-aware
onboarding; WP12 pay-up-front intro prices on the paywall.

**Scope changes Brad made mid-session — do not re-derive:**
- **WP8 (launch-access requests) is DROPPED.** It was built and then reverted;
  there is no `founding_requests` table, no `POST /leads/founding`, no
  `/admin/requests`.
- **WP3–WP6 (store-offer CTA + the admin Marketing section) are BUILT AND
  PARKED** on branch `feat/marketing-plans-admin` (4 commits, gates green at
  the time). That is PR 2 / Sprint 2 — do not rebuild them. WP3 is now
  optional.
- **WP9 (the sales page) is still blocked** on `LANDING_PAGE.md` landing in
  `specs/milestones/MARKETING-PLANS/`. A draft exists at
  `scratchpad/_lp_check/LANDING_PAGE.md` but has NOT been approved or moved.
  Every user-facing string on `/founding` and `/founding/thanks` is a
  `PLACEHOLDER` constant in `packages/web/src/marketing/foundingOffer.ts`;
  dropping the approved copy in is an edit to that one file.

**Things that will bite if forgotten:**
- `POST /founding/checkout` REQUIRES Turnstile — it returns 503 when
  `TURNSTILE_SECRET` is unset, unlike the lead routes which fail open. A hold
  there takes a place out of a capped pool for free, so an unguarded stage can
  be emptied by a script. `TURNSTILE_SECRET` (backend) and
  `VITE_TURNSTILE_SITE_KEY` (web build) are separate GitHub values; setting one
  without the other breaks every checkout while the lead forms keep working.
- Stripe Prices are resolved at RUNTIME by **lookup key**
  (`founding_premium_6m`, `_premium_12m`, `_premium_plus_6m`,
  `_premium_plus_12m`) — identical in test and live mode, so
  `STRIPE_SECRET_KEY` is the only per-environment value in the whole rail.
  There are no price env vars; do not reintroduce them. The resolver verifies
  each Price's amount and currency against
  `FOUNDING_PRICE_LOOKUP_KEYS` and fails closed with 503
  `founding_prices_unavailable`, so a dashboard edit cannot silently change
  what the page charges. The amount stored on a checkout is still read back
  off the Session.
- The webhook needs `checkout.session.completed`, `checkout.session.expired`
  AND `checkout.session.async_payment_succeeded` on the Stripe endpoint.
- **Do not enable Adaptive Pricing** on the Stripe account: the Session is
  created with a GBP Price and a converted currency would put the recorded
  amount out of step with the bank.
- `founding_checkout_sessions` holds a pool seat between "Buy" and the webhook.
  The reservation is taken INSIDE the pool advisory lock (`reserveSeatUnderPoolLock`)
  with a `reserved_<uuid>` placeholder, bound to the real Session afterwards.
  Check-then-act here oversells the last place.
- Migrations to apply staging → prod before the deploys:
  `20260905140000_founding_checkout_sessions.sql` (also widens the
  `founding_grants` payment-method CHECK to accept `stripe_checkout`).

Two local Inspector Brad sweeps found ten and then seven issues; all are fixed
except two deferrals written up in
`specs/milestones/MARKETING-PLANS/FOLLOW_UPS.md` § 1 (pre-flight checks for a
live store subscription and for coach demotion — both land in the audited
`needs_review` path with an alert and an email; pre-checking them on a public
unauthenticated route is a user-enumeration surface). Smoke test:
`specs/milestones/MARKETING-PLANS/SMOKE_TEST.md`.

Gates on the final tree: prettier clean; typecheck 9/9 packages; lint zero
errors; build 14/14; `bun run test:unit` **21/21 tasks** — core 357 files /
4,497 tests, web 36 files / 984 tests, mobile 525 suites / 6,655 tests.

### 📝 2026-09-04 — MARKETING-PLANS BRIEFS (branch `docs/marketing-plans-briefs`, docs only)

Four documents added under `specs/milestones/MARKETING-PLANS/`, no code:
`BRIEF.md` (coding-agent brief: `meta` campaign slug, `campaign` on
`store_click`, web-only store-offer CTA on `/meta`, and an admin "Marketing"
section — plans, channels, linked codes, hand-entered metrics, derived
attribution), `MARKETING_BRIEF.md` (the founders' offer × Meta plan in the
marketing source-of-truth format), `EXECUTION_PLAN.md` and `CREATIVE_BRIEF.md`
(structure and constraints only — Brad writes the ads). Decisions recorded:
two lanes (founding access granted, not sold, for warm traffic; an App Store
offer code, the only priced rail, for cold Meta traffic); Phase 0 decisions
P1–P5 baked in (codes customised in `/admin`, partner codes for partner
attribution, channel attribution from the campaign slug; four ASC pay-up-front
offers — Premium £30/6 mo and £60/12 mo, Premium+ £50/6 mo and £100/12 mo —
with caps/expiry set in ASC and mirrored into the plan; ESS not VAT-registered;
£10/day, £210 hard cap, declared stop rule). `START_HERE.md` carries the
kick-off prompt for the build agent. The build brief is based on
`main` after `codex/auth-cardio-logging` (merged 4 Sep) — that branch amends the
FOUNDING-OFFER grant model (`grant_kind`, optional contribution columns,
`founding_pool_limits`, `GET /founding/availability`) and these briefs are
written against it. Verified during drafting: `store_click` carries no
campaign slug today; `CAMPAIGNS` has no `meta` entry; the Meta ad account's
spending limit is £20/month and must be raised before any test; the Meta SDK
build is not yet submitted.

⚠ **Correction (2026-09-08):** the "no `SKAdNetworkItems` were found" note
above was a false negative — it grepped `app.json`/`app.config.ts` only. The
IDs are injected by the `react-native-fbsdk-next` config plugin
(`plugin/build/withFacebook.js` → `withSKAdNetworkIdentifiers`), which pushes
Meta's two IDs (`v9wttpbfk9.skadnetwork`, `n38lu8286q.skadnetwork`) onto
`ios.infoPlist.SKAdNetworkItems`. Confirmed present via
`expo config --type introspect`. Do NOT hand-add them to `app.json` — that
duplicates the plugin's output. See the build-49 entry below.

## ▶ START HERE — next session (rewritten 2026-08-04, post-Mealprint-merge)

### 🟡 2026-09-03 — FOUNDING-OFFER website work package A implemented (branch `feat/founding-offer-admin`)

Inspector follow-up hardened the founding/referral write paths before PR: all
claim, remove and paid-conversion lock operations now share a transaction-scoped
per-user advisory lock; same-code retries are idempotent even after a cap fills;
and founding grants require an eligible referral plus a successful claim in the
same transaction. Grant create/revoke and referral-code create/update now write
their admin audit entry inside the mutation transaction, so an audit failure
rolls the mutation back. PATCH rejects malformed dates instead of silently
dropping them. Real PGlite repository tests cover cap retry, lock-vs-replace
serialization, paused/future/expired/exhausted eligibility, and rollback for all
four audited mutation families. Focused result: 3 files / 20 tests pass; core
typecheck, touched-file ESLint/Prettier and `git diff --check` pass. The parent
release session owns the full workspace gates and PR creation.

A second Inspector pass closed the remaining cross-repository gaps. Pending
grants now reserve capped referral capacity at sale time; ordinary app claims
count those live pending reservations, while applying the reserved grant frees
and consumes its own slot in one transaction. Pending grant binding,
subscription creation, required attribution, lock and audit now commit or roll
back together. Manual admin attribution performs its serialized before-read,
claim and audit under the same per-user transaction. Referral-code PATCH takes
`SELECT … FOR UPDATE` before deriving the audit `before` image, so concurrent
PATCHes cannot both claim the same starting state. Real PGlite rollback/cap
tests plus handler wiring tests bring the focused result to **3 files / 24
tests**; core typecheck and touched-file format/lint/diff gates pass.

Final Inspector follow-up clarified reservation lifetime: mutable code state is
checked when a pending paid grant is recorded, not again when its buyer later
creates an account. Applying that grant now consumes the exact reserved code id
even if the campaign has since paused, archived or expired. If the account is
already locked to another attribution, purchased access still applies, the
existing attribution remains untouched, and the founding grant remains an
outstanding capacity reservation for its paid code; the audit records
`locked_conflict`. PGlite regressions cover all three mutable states and the
conflict/counter policy. Focused result: **3 files / 27 tests**; core typecheck,
touched ESLint/Prettier and diff-check pass.

The final cap-boundary correction excludes only the immediate existing-user
grant currently being finalized from the referral reservation subquery. It
still performs ordinary active/window/cap validation and counts every other
grant reservation. A direct real-repository regression proves a one-use code
with zero prior claims accepts the first immediate grant, atomically produces
one grant + one redemption + count 1, rejects the next grant, and leaves no
partial row. Focused result: **3 files / 28 tests**; core typecheck and touched
lint/format/diff gates pass.

The PR Inspector's final two leads were valid. When an email-keyed pending grant
exists, redemption now checks Supabase Auth's authoritative admin user record:
the subject must match, the email must be confirmed, and it must match the grant
email. Standard access tokens do not carry an invented `email_verified` claim.
Invite delivery, `invited_at` bookkeeping and resend auditing are reported
independently, so a successful Resend delivery is not presented as a failure
(and immediately retried) solely because a follow-up database write failed.
After a successful resend, `invited_at` and its mandatory admin audit now commit
or roll back in one transaction. Focused and real PGlite regressions cover these
cases.

The PR Inspector's low-severity month-boundary finding was valid: native
`Date.setUTCMonth` rolled late-month starts into the following month. Founding
expiry calculation now uses date-fns with its official UTC context, clamping
to the target month's final day while preserving the UTC time. Dedicated
normal, month-end, leap-year and immutability tests cover the helper.

The public `/founding` route now carries the approved £30 Premium, £50 Premium+
and £99 Start Up Coach+ six-month offers, the static consumer seat counter,
funding/redemption copy, optional bank instructions and per-tier Stripe Payment
Link buttons, 14-day cancellation acknowledgement, terms link and route SEO.
Home links to it from both the hero and download section; the route is in the
sitemap. There is no mobile-app link to the off-app offer (Apple 3.1.3(b)).

Every `MarketingLayout` route now normalises `?ref=` (upper-case, strips spaces
and hyphens, `[A-Z0-9]{4,24}`), stores it under session key `persistence.ref`,
and shows a dismissible referral notice without backend validation. Store-click
beacons include the stored `ref`; `/store-click` bounds it to 24 characters and
stores it in `analytics_events.properties`. A Meta-mapper regression test proves
the referral value is never forwarded in Meta custom data.

Verification: focused web and core suites pass (**52 core tests**); full web
suite **30 files / 875 tests** passed. Changed web logic coverage was **100%**
statements, **95.12%** branches, **100%** functions and **100%** lines. Root
typecheck passed **9/9** packages; root lint passed with zero errors (existing /
generated warnings only); web production build passed. Touched-file Prettier
and `git diff --check` passed. Root Prettier remains blocked by the unrelated,
pre-existing `adminFoundingGrantsHandler.test.ts`. Browser verification passed
in light, dark and 390×844 mobile layouts.

The approved public `VITE_FOUNDING_BANK_DETAILS` value is wired through both
deploy workflows and SST alongside the other founding-page variables; no actual
bank details are committed. Founding invite emails now set Resend `reply_to` to
the monitored admin address, so the existing invitation to reply does not route
to `no-reply@`. Brad approved the legal reconciliation on 2026-09-03: `/terms`
now distinguishes renewable app-store subscriptions from paid-once fixed-term
offers (including the founding offer), and its last-updated date is current.
Both deploy workflows forward the public Supabase anon key from the environment
variable `VITE_SUPABASE_ANON_KEY`; without it, `/admin/login` deliberately
renders “not configured”.

### 🟡 2026-09-03 — FOUNDING-OFFER backend (branch `feat/founding-offer-admin`, worktree `.claude/worktrees/founding-offer`)

New milestone `specs/milestones/FOUNDING-OFFER/` (BRIEF + BACKEND/FRONTEND briefs +
SMOKE_TEST) — a thin, **approved** slice of spec-32: founding-member offer (£30 →
6 mo `premium`, £50 → 6 mo `premium_plus`, 200 seats; £99 → 6 mo
`start_up_coach_plus`, 20 seats), internal admin API, referral codes with
one-attribution-per-user, admin audit log. Backend PR contents are on the branch:
migration `20260904120000_founding_offer_referrals.sql` (4 tables, additive),
Drizzle schema, `requireAdmin` on the JWT `app_metadata.admin` claim (NOT
`profiles.role` — the tier trigger rewrites it), `scripts/set-admin.ts`,
`/admin/*` (summary, users lookup, referral codes, attributions, founding grants
incl. **pending-by-email grants + Resend invite email**, audit log) and
`/referrals/{claim,me}`. Founding grants write a direct `user_subscriptions` row
(`external_subscription_id = founding_<grantId>`, `cancelled_at` set so the app
shows "active until"); RC sync supersedes it on a real purchase and never
revokes it (revocation only touches `rc_*`). Pending grants apply on the buyer's
first `GET /subscriptions/me`. ⚠ `adminRoutes` is mounted from
`subscriptionsRoutes`, not the root chain — a root `.use()` tripped TS2589.
`WEB_ORIGIN` env added to the core Lambda (infra/api.ts). Container-verified:
9-package typecheck, lint (pre-existing warnings only), core 349 files / 4,297
tests, api-utils 27, scripts 116, prettier on touched files.
**Web `/admin` panel landed the same day** (`packages/web/src/admin/`): magic-link
sign-in via GoTrue REST (no new dependency; session in `sessionStorage`),
`RequireAdmin` UX guard, dashboard (seat meters), founding grants with the
at-the-stand **New grant** form (live email lookup → account/pending, coach
demotion warning, confirm step, invite email, seats remaining), referral codes
(create/pause/archive/uses/copy link), lookup, audit log. Env:
`VITE_SUPABASE_URL` (from domains) + `VITE_SUPABASE_ANON_KEY` (deploy env) in
infra/web.ts. Web: 26 files / 860 tests, typecheck/lint/build green. **Not
yet**: `?ref=` capture + `/founding` landing section (FRONTEND_BRIEF § W3),
mobile code entry (§ Mobile), Supabase redirect-URL allow-list for
`/admin/callback`, staging smoke test, prod release. The worktree's `node_modules`
dirs are VM-generated junk — `rm -rf` them and `bun install` before local use.
### 🟡 2026-09-03 — ONBOARDING BACK TRANSITION + TEMPLATE VISIBILITY (branch `codex/profile-hide-template-workouts`)

Onboarding forward navigation now pushes each next page and Back uses Expo
Router `dismissTo`, producing the native reverse transition while retaining a
safe replace fallback for journeys resumed without local stack history. Android
hardware Back uses the same persisted transition, and pushed screens clear
their navigation guard on blur before later state reconciliation. Profile
Settings now exposes a default-on “Show template workouts” preference. The
preference is stored on `profiles.show_template_workouts`, written through the
offline sync queue, and applied when the Workouts tab regains focus; queued
profile PATCHes coalesce and unresolved preference writes remain ordered so the
latest user choice cannot be overwritten by an older retry. Migration
`20260903120000_profile_show_template_workouts.sql` must be applied before
deploying the matching core API projection. The full workspace test suite (21
tasks, including 6,558 mobile tests), repo typecheck, lint, build and scoped
formatting are green; the Settings screen also passed iPhone 17 Pro Max simulator
visual QA. The final local Inspector Brad sweep is clean. The repository-wide
formatter is blocked only by an unrelated untracked funding scratchpad, which
remains untouched.
PR #430's first clean-install CI run exposed a transitive-only
`@react-navigation/native` import in the onboarding container. It now uses
Expo Router's declared `useFocusEffect` API with a stable blur lifecycle; the
fresh CI typecheck failure is covered by the focused navigation regression.
The CI Inspector follow-up found terminal profile mutations were still treated
as live intent. A shared auto-resolvable queue predicate now excludes exhausted,
permanently-failed and entitlement-blocked rows from preference FIFO gating and
both UI reconciliation paths, so dead history neither blocks a newer toggle nor
shadows fresh server truth. New preference writes also bypass exhausted rows
and remove the superseded preference field from older recoverable failures,
preventing a later manual Retry from reversing the user's final choice while
preserving unrelated failed profile edits.
The follow-up CI coverage run exposed a timing-only test failure in the
upgrade auto-retry case: it waited on a fixture assigned before render and
then guessed that React Query would settle within 10ms. The regression now
waits for the subscription cache itself and explicitly publishes the initial
over-limit render before upgrading, preserving the product behaviour while
removing the full-suite load race.
### 🟡 2026-09-02 — MOBILE RELEASE READINESS (branch `codex/mobile-release-drag-loader-meta`)

Workout creation/editing and live sessions now use nestable draggable lists;
supersets move as indivisible blocks, handle long-press starts drag with haptics,
exact block positions persist, and accessibility actions/announcements remain.
Post-PR simulator QA found two iOS gesture regressions: Active Session now uses
one draggable list as its scroll surface instead of competing nested vertical
recognizers. Create Workout, Edit Workout and Active Session use non-dismissible
full-screen modal presentation, removing the iOS page-sheet pan recognizer that
continued to move despite `gestureEnabled: false` and stole handle drags. The
same simulated vertical gesture that previously dismissed the session now
leaves it open; simulator mouse input cannot reliably trigger React Native
long-press, so physical-device handle feel remains an owner check before release.
Create/Edit retain their normal full-card drag presentation. Active Workout
alone follows a dedicated compact reorder mode: starting a handle drag
automatically converts the whole list to fixed
72px rows for that same gesture, then releasing automatically restores the
full workout. The library first captures the original cell offset so the row
stays anchored beneath the held finger; `onDragBegin` then compensates the
compact offset and scroll position by the measured height removed above the
active row, synchronizes the active-cell/placeholder height, and preserves the
full list's scroll extent so lower rows cannot be displaced by native bottom
clamping. Superset names
are capped at two lines regardless of exercise or set count; Done is unnecessary
and the sticky Finish action is hidden only while dragging.
Autoscroll is intentionally less aggressive.
`react-native-draggable-flatlist` 4.0.3 remains the dependency.
An ExpoSQLite native rebuild exposed Xcode 26 resolving the system `sqlite3.h`
from CocoaPods' generated umbrella header, hiding Expo's renamed C symbols.
The source-controlled Expo config plugin now qualifies that generated import;
fresh Expo prebuild, pod installation and an iOS simulator build pass.
Native splash/bootstrap/auth-callback surfaces use the canonical dark background.
Optional native Meta install/open measurement is explicitly consent gated (plus
ATT on iOS), sends only the parameter-free activation event/advertising ID,
keeps automatic and purchase events disabled, fails closed when unconfigured or
on native/storage errors, and can be withdrawn/regranted in Privacy Settings.
Every withdrawal now advances the consent-intent generation, including a
deduplicated withdrawal already in flight, so a rapid OFF → ON → OFF sequence
cannot let the queued grant override the user's final denial.
The mobile/web policy and `docs/mobile-meta-attribution.md` document the scope.

Repository format/typecheck/lint/build and all monorepo unit suites are green;
mobile passes 521 suites / 6,546 tests.
Android debug builds with Temurin JDK 17; the unsigned iOS simulator build passes
with New Architecture, FBSDK and ATT linked. Before release, an owner must verify
Meta app/client-token and bundle/package associations, reconcile captured payloads
with App Store/Play disclosures, test Events Manager and consent/ATT on physical
iOS/Android devices, and visually verify drag/autoscroll plus light/dark launch on
both platforms. No store binary was submitted.
### 🔴 2026-09-01 — STAGING CORE API ROUTE STARTUP HOTFIX

After Spec 31 backend #426 deployed, every staging core API request returned
HTTP 500 during Lambda initialisation. CloudWatch showed Elysia/Memoirist
rejecting `/exercises/:exerciseId/performance-summary` because the existing
exercise family uses `:id` at the same dynamic segment. The performance route
now uses `:id` consistently, and the composed exercise-route test mounts both
detail and performance handlers so the pre-fix application-startup crash is a
regression failure rather than an isolated-handler blind spot. Focused route
tests pass 8/8, the full core suite and coverage pass, and repository
formatting, 9-package typecheck, lint and build are green (pre-existing lint
warnings only).

### 🟡 2026-09-01 — SPEC 31 PR #425 INSPECTOR FOLLOW-UP (branch `codex/spec-31-onboarding-polish`)

Inspector Brad's three default-off rollout findings were valid. Home now wraps
the shared weigh-in store action at the press-handler boundary, and the store
also normalises unexpected arguments so a React Native press event cannot
replace the measurement context. The legacy body-history route now accepts a
validated `metric` query parameter; You's Body Fat card and the disabled-polish
body-fat route preserve `bodyFat`, while missing or unknown values fail closed
to weight. Post-auth routing waits for onboarding state before choosing
onboarding or Home, preventing the tabs from flashing while the read is
unresolved. Failed onboarding reads no longer synthesize a fresh journey.
Product direction removed the onboarding environment/activation-date gate:
shipping the code sends every existing or new account without a terminal
`completed`/`dismissed` state through onboarding, independent of profile age.
The focused AuthGate/eligibility/provider suites pass 51 tests; the full mobile
suite passes 515 suites / 6,490 tests, and mobile typecheck and lint are green
(pre-existing warnings only). Staging applied the onboarding migration, but a
route-parameter collision crashed the core Lambda at startup and made Marcus
Whitfield's onboarding read return HTTP 500; backend hotfix PR #427 corrects
the collision and adds a composed-router regression.

### 🟡 2026-08-31 — GOOGLE PLAY WEBSITE LOGO (branch `codex/official-google-play-badge`)

The first implementation used Google's full black store badge, but that did not
fit the website's existing icon-led CTA design. Both Home download placements
now keep their original hero-pill and outlined-card styling and use only the
official multicolour Google Play prism, cropped from Google's web badge. The
buttons retain campaign attribution/click reporting, and the unavailable-listing
fallback remains plain text.

Light and dark desktop visual checks are clean for both placements. Focused
tests, web typecheck, lint, production build and full web unit suite are green
(22 files / 842 tests; coverage 89.94% statements, 89.43% branches, 88.36%
functions, 90.97% lines).

Follow-up accessibility fix: the global dark-theme anchor hover selector was
more specific than the button variants, so hovering an off-white store CTA
changed its text to cyan (the failure was visible only in the interactive
state). Anchor-backed button variants now explicitly retain their own foreground
tokens on hover, and buttons/store cards have a 3px high-contrast focus-visible
ring. Browser-computed contrast is 17.54:1 for the dark hero CTA, 16.11:1 for
the light hero CTA, and at least 4.40:1 for the focus ring against either page
background.
Approved dark hover/focus and light hover screenshots are stored under
`~/.codex/visualizations/2026/08/31/01a056b6-b878-7472-a1c0-67dce007be2d/`
with the `pr423-accessibility-` prefix.

The programme-assignment incident is a foreground-push-triggered mobile render
failure, not an API/AWS failure. Sentry issues PERSISTENCE-MOBILE-4/5 contain six
production iOS events on release `1.1.1+45`: notification refreshes completed
with 200 responses, then React Navigation's `BottomTabNavigator` external store
hit `Maximum update depth exceeded`. One symbolicated async stack was
mis-attributed to `useReflectStepsHabit`; the paired renderer stack and captured
component stack both identify the navigator itself. The tab layout now keeps its
`screenOptions`, `tabBar` callback and all six route-option objects referentially
stable across unrelated parent renders (including the state updates caused by a
foreground notification), while still changing the visibility options on a real
athlete/coach mode switch. A regression test asserts that identity contract.
Mobile typecheck and lint are green (pre-existing warnings only); the full
mobile suite passes 503 files / 6,391 tests.

### 🟡 2026-08-31 — OFFLINE READ-MODEL BASELINE (branch `codex/fix-auth-and-google-play`)

Follow-up device testing after the offline-session fix showed Fuel, You and
Exercises failing when those tabs had not first been opened online. Root cause:
authentication was restored globally, but the screen data caches were populated
only when their owning lazy tab/segment mounted. The authenticated app layout now
runs a bounded, sequential offline-data bootstrap after login and on reconnect:
sync queued writes, cache today's Fuel aggregate + targets, warm the full exercise
catalogue, then cache recipe/meal labels and the You progress read models
(streaks, achievements, monthly volume, 30-day body trend and 20 PRs). Individual
endpoint failure does not stop the remaining baseline.

Two independent blocking-error bugs were also fixed: You now distinguishes
"loaded but empty" read models from no data, and Exercises determines cache
availability from the unfiltered library rather than the visible filtered result.
Thus an offline refresh cannot replace cached body/achievement/profile content,
or a zero-result search over a populated library, with a full-screen error.

Verification green: full workspace prettier, typecheck, lint (0 errors;
pre-existing warnings only), build and `test:unit` (21/21 tasks); mobile 503
suites / 6,383 tests. New bootstrap changed-file coverage is 96.34% statements,
91.37% branches, 100% functions and 100% lines. Device QA still required: sign
in online, allow the initial background sync to complete, enable Airplane Mode,
cold-relaunch, then open Fuel, You and Train → Exercises without having opened
them online first. Offline remains bounded by the synced baseline: other dates/
history and explicitly online-only features (AI, uploads, live trainer
relationships) require prior cache coverage or connectivity.

### 🟡 2026-08-31 — GOOGLE PLAY LIVE + STAGING APPLE AUDIENCE DIAGNOSED (branch `codex/fix-auth-and-google-play`)

Google Play is live at
`https://play.google.com/store/apps/details?id=com.bradleyevans96.persistence`.
The web config now marks it available, all hero/download/banner/support/SEO
copy is cross-platform, and Android store clicks carry `store: "android"`
through first-party analytics and Meta custom data. `/g/:slug` Android scans
now redirect to Google Play and put campaign UTMs inside Google's URL-encoded
`referrer` parameter. The Android notify form retires automatically while the
shared download section exposes both stores.

The staging sign-in failure after PR #421 is NOT caused by offline-session
bootstrap code. Supabase Auth logs for staging project `nxkhlrvjxotyjulodxzk`
showed the exact rejection at 2026-08-30T11:40:14Z:
`Unacceptable audience in id_token: [com.bradleyevans96.persistence.staging]`.
The staging Expo build uses that bundle ID, but Supabase's Apple provider has
not accepted it as a native Client ID. Add
`com.bradleyevans96.persistence.staging` to Authentication → Providers → Apple
→ Client IDs in the staging Supabase project (preserve the existing IDs).
The dashboard session was signed out during this run, so this external setting
is still pending; the setup runbook now documents the required staging and
production audience lists and the characteristic error.

Verification green: focused web 9 files / 725 tests and core 2 files / 50
tests; full workspace prettier, typecheck, lint (0 errors; pre-existing warnings
only), build, and `test:unit` (21/21 tasks). Web coverage: 89.79% statements,
89.47% branches, 87.87% functions, 90.81% lines. Mobile light/dark visual
checks at 390×844 confirmed both live store buttons and cross-platform copy
with no overflow.

### 🟢 2026-08-26 — OFFLINE SESSION PERSISTENCE FIX (branch `claude/offline-session-persistence-m0sofs`, NOT device-verified)

Brad's report: using the app abroad on flaky signal, it kicks him to the
signed-out home screen even though a valid session existed from last time —
defeating "offline-first". Root cause was entirely in the **mobile auth
bootstrap** (`packages/mobile/src/ui/hooks/useAuth.tsx`); the data layer is
already cache-first (`useCachedResource` renders from SQLite offline). Two
ways the bootstrap logged the user out offline, both fixed:

1. **`getSession()` resolves to `null` offline.** supabase-js `getSession()`
   network-refreshes an expired access token; offline that fails (or hangs),
   and the old bootstrap's failure/3s-timeout paths both resolved to `null` →
   `AuthGate` redirects to `/(auth)/sign-in`. Fix: new **optional** port
   method `getPersistedSession()` reads the stored session straight from
   AsyncStorage (no network, any expiry) and the bootstrap resolves from it
   immediately (instant offline start), reconciling with `getSession()` once
   it lands. supabase-js keeps the stored session on a *retryable* (network)
   refresh failure, so reading it is safe.
2. **`INITIAL_SESSION` null clobbers a live session.** supabase emits
   `INITIAL_SESSION`/refresh events carrying `null` when it can't refresh
   offline. The listener now honours a `null` session ONLY on a `SIGNED_OUT`
   event (real sign-out / server-confirmed revocation); an `undefined` event
   (1-arg partial test doubles) stays authoritative.

⚠ **Design note — `getPersistedSession` is OPTIONAL on `AuthPort` on purpose.**
~56 test suites hand-roll partial `as unknown as Adapters["auth"]` fakes with
no shared factory; a required method broke them all. Optional + a defensive
call site keeps them valid (they resolve via `getSession()`), and both real
adapters (Supabase + `InMemoryAuthAdapter`) implement it. The Supabase adapter
now pins `storageKey` to the value supabase-js already derives
(`sb-<ref>-auth-token`, via exported `deriveAuthStorageKey`) so the read key
is known — identical to the historical default, so no signed-in user is
stranded on upgrade.

⚠ **Inspector Brad (real, @ high effort) caught a 🟠 RACE on the first push and
it is FIXED — do not reintroduce.** The two bootstrap reads (getPersistedSession
vs getSession) run concurrently; the old code concluded signed-out on a
getSession() failure ALONE, so if the offline network-refresh rejection landed
before the (slower) AsyncStorage read, the user was bounced to sign-in — the
exact bug. Fix: the signed-out conclusion now awaits BOTH reads (`Promise.all([
liveRead, persistedRead])`); a fresh getSession session still wins, the instant
offline-start from the persisted read is kept. Regression test
("race regression, IB 🟠") was verified to FAIL against the racy commit. The
in-memory fake's getPersistedSession resolves same-microtask, so the test DELAYS
it (setTimeout) to force the losing order — don't "simplify" that away.

Gates green locally: mobile typecheck 0, `expo lint` 0 errors, full suite
**502 suites / 6375 tests**, coverage 96.65/91.46/97.03/98.02 (useAuth.tsx 100%
lines & branches). ⚠ **NOT run on a device** — needs an on-device check: launch
signed-in, enable Airplane Mode, cold-relaunch → app must stay in and render
cached data, not bounce to sign-in. **PR [#421](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/421)** merged and deployed to staging.

### 🟡 2026-08-17 — `/g/:slug` EDGE REDIRECT BUILT, NOT DEPLOYED, NOT DEVICE-VERIFIED (branch `feat/edge-redirect-g-slug`, commit `25105b70`)

The device-aware short link a printed QR code encodes. iPhone → App Store with
that campaign's `pt`/`ct`/`mt`; Android, desktop, bots → the campaign's landing
page. Brief at `specs/milestones/M20-growth-loop/EDGE_REDIRECT_G_SLUG_AGENT_BRIEF.md`.

- **There is no server.** `packages/web` is `sst.aws.StaticSite`, so this is a
  **CloudFront Function** on FOUR ordered cache behaviours (`/g`, `/g/*`, `/G`,
  `/G/*` — `/g/*` does not match a bare `/g`, and CloudFront path patterns are
  case-sensitive; anything missing every pattern falls to S3 → index.html → no
  React route → blank page). SST's StaticSite owns the default behaviour's
  viewer-request function and a behaviour may carry only one, so this gets its
  own — which also keeps the blast radius off `/`, `/privacy` and every asset.
- **The function body is GENERATED at synth** from `CAMPAIGNS`
  (`marketing/edgeRedirectSource.ts`, imported by `infra/web.ts`). The
  `cloudfront-js-2.0` runtime has no modules, and a retyped slug table is how
  the `ct` on a fixed print run would drift from the `ct` on the web CTA.
  ⚠ `Boolean` is NOT in that runtime's documented globals — `filter(Boolean)`
  there is a 502 on every scan. 3.4 KB body, 10 KB cap.
- **All decisions live in `marketing/edgeRedirect.ts`** under vitest, because
  `infra/` has neither typecheck nor tests. `edgeRedirect.test.ts` EXECUTES the
  generated source and asserts parity with the reference implementation over a
  user-agent × path matrix, so the twins cannot drift silently.
- **Android now reaches the live Play listing** — `playStore.available` is true
  and `playStoreUrl` nests campaign UTMs inside Google's URL-encoded `referrer`
  parameter. The fixed artwork continues to use `/g/:slug`, so no reprint was
  needed when the listing launched.
- **Fixed a latent gap:** `banner` had been a `CAMPAIGNS` entry with no
  `<Route>` since the print assets were specced — a printed-banner scan would
  have rendered a blank page. `campaignWiring.test.tsx` now derives its slug list
  from the redirect table, so a `CAMPAIGNS` entry with no landing route fails a
  test. `buildRedirectTable()` also THROWS at synth on a slug outside
  `/^[a-z0-9-]+$/`, because both twins lower-case and split the URI before
  lookup — such a slug is unreachable and the parity tests are blind to it.
- **Carries the campaign-attribution wiring it depends on** (`campaign.ts`,
  `CampaignContext` in `MarketingLayout`, the CTA call sites, `CAMPAIGNS`) —
  that work was uncommitted in the working tree and on no branch.

Gates green: prettier, typecheck, build, `test:unit` 20/20 files (818 web tests;
687 of them in `edgeRedirect.test.ts` + `campaignWiring.test.tsx`, which cover
`edgeRedirect.ts`, `edgeRedirectSource.ts` and `campaign.ts` at 100%).
Inspector Brad @ `ef678832` (2026-08-18, post-rebase onto `origin/main`): no
blocking findings. Two 🟡 raised, BOTH deliberately left standing, neither on
the printed path (`/g/flyer` and `/g/banner` are the only URLs in artwork):
(a) iOS scans of the SOCIAL slugs (`/g/ig`, `/g/tt`, `/g/li`, `/g/social`) go
straight to the App Store, so no Meta pixel fires and `fbclid` is dropped —
which defeats the stated reason those slugs land on the site at all. Use `/ig`,
not `/g/ig`, in any Meta AD; awaiting Brad’s call on making the iOS branch
table-driven.

⚠ **NOT pushed, no PR, NOT deployed, NOT device-verified.** Before any leaflet
is printed: deploy to staging, then scan the real QR with a real iPhone AND a
real Android handset. `curl -A "<iPhone UA>" -I` is a smoke test only — and
plain `curl -I` hits the bot branch and returns the landing page, which is
correct behaviour, not a failure.

### 🟢 2026-08-12 — GROWTH INSTRUMENTATION (spec-30 / M20-P1) BUILT — backend/web-only, binary frozen (branch `feat/growth-instrumentation-spec`)

Server-side growth instrumentation for the launch funnel, built under the
zero-`packages/mobile`-diffs constraint (both apps in review). Spec triplet at
`specs/30-growth-instrumentation/`. All four workstreams in ONE PR (Brad's
call). Gates green: core 336 files/4176 tests, coverage 97.97% (analytics +
leads 100%); web 11/69; workspace typecheck + lint + prettier clean.

- **WS1 — first-party events.** New `analytics_events` table
  (`supabase/migrations/20260812120000_analytics_events.sql` + schema.ts
  mirror) — append-only funnel log AND the Meta CAPI outbox. Best-effort
  `emitEvent` (`application/analytics/`) writes one row, never throws (HC-2).
  Emitters wired into: the RevenueCat webhook (trial_started /
  subscription_purchased[value+currency] / renewal / cancellation / expiration,
  after sync, before mark-done), the session-record handler (session_completed,
  gated on clientSessionId so legacy clients can't double-emit), the two
  `/leads/*` routes (lead_captured + audience). `registration_completed` is
  written by an ADDITIVE `auth.users` trigger
  (`20260812130000_registration_analytics_event.sql`) — profiles are created by
  a DB trigger, so there is no Node path at registration. analytics_events added
  to the nightly `dataRetentionSweep` (12-month prune).
- **WS2 — Meta CAPI (server-side, no SDK).** `metaCapiClient.ts` (native fetch,
  SHA-256 email/external_id, no-op when unconfigured), `metaEventMap.ts`
  (analytics→Meta standard events), and the **outbox drainer** (Option B, Brad's
  pick): `meta-capi-forward` Cron (rate 5 min, `infra/api.ts`) drains
  `meta_forwarded_at IS NULL` rows → CAPI, at-least-once (Meta dedups on
  event_id). Drainer ages-out rows past Meta's 7-day window (bulk, unbatched)
  so a rollout backlog / bad token can't stall the queue or grow it unbounded.
  `analytics_events` has a partial UNIQUE on event_id + `ON CONFLICT DO NOTHING`
  so a webhook retry can't double-count. Secrets `META_DATASET_ID`/
  `META_CAPI_ACCESS_TOKEN`/`META_TEST_EVENT_CODE` — OPTIONAL + fail-safe.
- **WS3 — web (`packages/web`).** Meta Pixel (`lib/metaPixel.ts`, no-op without
  `VITE_META_PIXEL_ID`) + PageView on route change; click-capture (fbclid→fbc,
  _fbp, event_id) in `useLeadSubmit` forwarded to `/leads/*` and deduped with the
  server Lead; **Turnstile** on the forms (`VITE_TURNSTILE_SITE_KEY`) + server
  verification (`leads/turnstile.ts`, fail-safe: no-op until `TURNSTILE_SECRET`
  set) — R3.3 gate before public linking; campaign routes `/uon` `/flyer`
  `/qr/:slug` + `appStoreUrl`/`playStoreUrl` attribution helpers in
  marketing/config (ready; outbound decoration activates when `appStore.available`
  flips true). CSP in `infra/web.ts` extended for facebook + cloudflare.
- **WS4 — subscriptions verification.** No code-side price/offering list (catalog
  = `subscription_tiers` DB row + store consoles; entitlements.ts is structural
  mapping, not pricing). Coach Pro EUR-annual defect (16.7% vs 29.9% GBP) is a
  **console-only fix — raise the EUR monthly in ASC/Play/RC (Brad's action)**,
  nothing in this repo. Promo-grant handling verified + tested (R4.3).

**Meta Pixel consent gate (spec-30 R3.5/R3.6, added to this PR 2026-08-13):**
the pixel no longer loads at first paint — it initialises ONLY after explicit
opt-in via a `ConsentBanner` (equal-weight Reject/Accept, withdrawable via a
"Cookie settings" footer link that clears `_fbp`/`_fbc`). `/privacy` cookies
section rewritten to match (names Meta Platforms Ireland, consent-gated,
withdrawal route). `initMetaPixel`/`trackPageView`/`trackLead` all no-op unless
`getConsent()==='granted'`. This is the gate that makes `VITE_META_PIXEL_ID`
**safe to set on the Production environment**.

**"Make Meta ads runnable" (R2.7/R2.8/R3.7/R3.8, added 2026-08-13):** resolved
the pixel-vs-CAPI question — keep both, but (a) **web-only CAPI sink**: app/
server events stay in analytics_events for funnel maths but never forward to Meta
(unattributable without an in-app SDK — `extinfo`/`advertiser_tracking_enabled`);
(b) **fail-closed consent gate** on forwarding — `profiles.marketing_consent`
(migration `20260813120000`, nullable, ⚠ MANUAL PROD APPLY; nothing writes it yet
since the web has no sign-up) for user rows, `properties.marketing_consent`
(carried from the browser) for anonymous leads/store-clicks; (c) **App Store-
click conversion** `store_click`→Meta custom `AppStoreClick`, deduped browser↔
server via `event_id`, sent by `navigator.sendBeacon` — the optimisable ads
signal. New public `POST /store-click`; new shared `AppStoreCta` component (live
copy activates when `config.appStore.url` is set). Privacy copy fixed in all 3
web spots (SEO/how-we-use/lead) + new "Advertising and measurement" section
(Meta named as server-side recipient, hashed email, consent-based) + **mobile
Section 4** in sync (ships next app build; the live app copy is NOT false in the
interim because app data is never sent to Meta). Both blanket "not used for
advertising" claims removed; the advertising wording is scoped/protective —
⚠ **DPO/solicitor pass recommended before flipping the Production pixel on**.
Gates green: core 4185 tests / 97.97% cov, web 113, mobile presenter 15,
workspace typecheck 9/9. ⚠ Brad ALSO must create the `AppStoreClick` Custom
Conversion in Meta Events Manager before running a campaign.

**⚠ Brad's manual actions before this is live:** (1) apply both migrations to
prod (manual) — now THREE: analytics_events, registration trigger, AND
`20260813120000_profiles_marketing_consent`; (2) set SST secrets per stage:
`MetaDatasetId`, `MetaCapiAccessToken`, optional `MetaTestEventCode`,
`TurnstileSecret` (Meta creds already in GitHub: dataset/pixel `2072560130045942`,
`META_TEST_EVENT_CODE=TEST8583` staging-only); (3) set web build vars
`VITE_META_PIXEL_ID` (=`2072560130045942`) + `VITE_TURNSTILE_SITE_KEY`; (4) verify
in Meta Events Manager → Test Events before driving traffic; (5) **create the
`AppStoreClick` Custom Conversion** in Events Manager to optimise campaigns on;
(6) raise EUR Coach Pro monthly in the store consoles; (7) DPO/solicitor pass on
the advertising privacy copy. **Build-2 backlog** (queued, needs a binary):
client-side event emitter, Meta/FB SDK, MMP, SKAdNetwork/AEM, ATT prompt, share
card, referral codes — no install-level SKAN attribution until the SDK ships
(server signals suffice; playbook gates Meta spend to month 3+).
`microservices/core/probe-steps.ts` is a pre-existing untracked file that fails
lint/prettier locally — NOT part of this PR.

### 🟢 2026-08-12 — BOTH APPS SUBMITTED · PLAY CONSOLE RUNBOOK COMPLETE (Brad, confirmed in Cowork session)

**iOS and Android are both submitted and sitting in store review as of
2026-08-12.** The full Play Console operational runbook from the 2026-08-07
Android entry below is DONE (Brad): app/payments profile created and verified,
Health apps access approved, Android RevenueCat public key in EAS, the twelve
Play base-plan products created and attached to the `default` offering,
RevenueCat + EAS service-account credentials uploaded, RTDN configured and
tested. The "Still required before calling the whole Android release ready"
list in the 2026-08-07 block is SUPERSEDED by this entry — the remaining
Android caveat is whatever physical-device QA was outstanding at submission
time, plus anything App Review itself raises.

Launch is now gated purely on review outcomes (both stores). RevenueCat
**Shipaton 2026 is registered** (submit by 30 Sep 23:45 PDT; release must land
1 Aug–30 Sep; grand prize judged on post-release traction — every review day
counts). Next actions: daily review-queue watch with same-day responses;
Devpost submission drafting underway (Cowork 2026-08-12); launch-day assets
being banked under `marketing/launch-assets/`. Growth-instrumentation
(backend-only, no new binary) brief handed to Claude Code 2026-08-12 — see
that session's spec when it lands.

### 🟡 2026-08-10 — ANDROID PLAY BUILD + STORE WIRING IN PROGRESS

Branch `codex/public-account-deletion` / PR #388 now also carries the Android
release-rail fixes. Production GitHub releases build both iOS and Android;
Google Play submission is gated by the `GOOGLE_PLAY_SUBMIT_ENABLED` repository
variable until its service-account credential is installed. Manual dispatches
can still target one platform or skip submission.
Staging remains manual, with its dormant push conditions made safe for both
platforms if re-enabled.

RevenueCat project `b408fd30` now has Google Play app `app4f48073f5e` for
`com.bradleyevans96.persistence`; its public `goog_...` SDK key is wired into
the staging, play-testing and production EAS profiles. The Play service-account
JSON and Google developer notifications are not configured yet.

GitHub Actions run `31405965473` was dispatched as an Android-only staging
build with submission disabled and completed successfully as EAS build
`f7391e03-933f-40b0-ab25-a168dc6a11f8`: app `1.1.1`, version code `2`, target
SDK 36. The validated AAB is saved in Play Internal testing draft release
`1.1.1 (2) - Android internal`; it has not been published.

The Health declaration is saved with Activity and fitness, Nutrition and weight
management, and Sleep management selected. It is waiting in Publishing overview
and has not been sent for review; do not submit it without Brad's action-time
approval. Separate EAS and RevenueCat service accounts, RTDN, internal rollout,
and physical Android QA remain. Google Cloud requires a fresh company-account
password verification before the two service accounts can be created.

### 🟢 2026-08-07 — ANDROID LAUNCH RAIL IMPLEMENTED (external activation + device QA remain) — ⚠ runbook items below SUPERSEDED by 2026-08-12 entry

Android no longer selects the health stub. `packages/mobile` now includes
`react-native-health-connect@4.1.3` and a real `HealthConnectAdapter` for steps,
active/basal calories, weight, body fat, heart rate and sleep; confirmed
weigh-ins write weight/body fat and confirmed sleep logs write sleep sessions.
The Health settings surface is platform-aware, links to the provider when it is
missing/outdated, and visibly surfaces the latest heart-rate sample so every
declared permission has a demonstrable product use. No backend change was
required.

Native config targets Android API 36 and declares only the ten permissions
used by those features. The custom Expo plugin generates a dedicated privacy
rationale activity plus both Android 13 and Android 14+ manifest entry points;
an actual `expo prebuild --platform android --no-install` verified the manifest
and Kotlin output. The hosted and in-app privacy policies now name Health
Connect. Play declaration copy and the device test checklist live in
`specs/milestones/ANDROID-LAUNCH/HEALTH-CONNECT-DECLARATION.md`.

Verification: mobile/web typecheck and lint have no task errors; root build
passes; focused health/privacy/purchase tests pass; new health adapter
changed-file coverage is 100% statements/branches/functions/lines. The
complete mobile run passes all 496 suites and 6,248 tests. `actionlint` passes
both build workflows. Android visual/native behavior remains unverified
because this environment has no Android SDK/emulator.

The native RevenueCat rail is now shared by iOS and Android. Android selects a
dedicated `goog_…` public key, reads Google base-plan products and trial phases,
uses Play's replacement mode for same-store plan changes, restores purchases,
and opens RevenueCat's originating-store management URL. Purchase copy, legal
links and icons are platform-correct. The manifest includes Play Billing and a
config plugin generates RevenueCat's required `singleTop` activity mode. A
production-package `play-testing` build plus draft internal/production submit
profiles and both Android workflow legs are configured; workflow submission is
pinned to the exact build ID produced by its run. Purchase and restore fail
closed until RevenueCat confirms the Supabase user identity, with automatic
retry after transient binding failures. The exact Console,
RevenueCat, RTDN, product and acceptance checklist is in
`specs/milestones/ANDROID-LAUNCH/REVENUECAT-PLAY-SETUP.md`.

~~Still required before calling the **whole Android release** ready~~
(**✅ ALL DONE 2026-08-12 — see the entry above; Android is submitted**): create and
verify the Play Console app/payments profile; approve Health apps access;
publish the updated web privacy page; add the Android RevenueCat public key to
EAS; create/import the twelve Play base-plan products and attach them to the
existing `default` offering; upload RevenueCat and EAS service-account
credentials; configure/test RTDN; and complete physical Android 13 + 14+
health/purchase QA. No secret credential belongs in this repository.

### 🟢 2026-08-07 — MEALPRINT PORTION TRUST BOUNDARY

Branch `codex/mealprint-portion-guardrails` fixes the second half of the staging
Mealprint incident: corrected kcal values exposed that OFF's 100 g nutrition
reference had been presented to the model as a real serving, and a suggestion
could consume the user's whole remaining-day allowance as one meal.

- reference-only OFF rows (no positive `serving_quantity`) are excluded from AI
  pools but remain searchable/loggable;
- candidates carry declared/saved/reference provenance plus a two-serving AI cap;
- the draft carries its selected meal count through swap/accept and the mobile
  serving stepper is capped to the same two-serving server policy;
- suggestion, day-plan and swap prompts now receive server-derived per-item and
  per-meal ceilings (including the lower snack ceiling), with the same policy
  enforced after model output and again at durable plan accept/replace writes;
- the exact corrected lentil/rice/curry plate (~1,036 kcal) is a regression and
  fails the 608 kcal one-plate ceiling for a 1,800 kcal / four-meal day;
- plan meals fail soft as `flaggedPortion` (swap required); swaps fail 422;
  cheat `Have it` retains its positional remaining-budget exemption within a
  separate generous one-plate ceiling.

No migration or seed is required. Existing OFF energy reconciliation remains
unchanged.

### 🟢 2026-08-07 — ADAPTIVE-SUITE SUBSCRIPTION-LAPSE LOCKS

`main` now includes #368 (OFF tag seed repair), #369 (Mealprint occasions,
day-scoped shopping, Fuel preferences entry and subscription navigation fixes)
and #370 (Edit/Clear plan from Fuel). Branch
`codex/subscription-lock-adaptive-data` adds the missing effective-downgrade
contract across Loadout, Mealprint and saved gyms:

- scheduled cancellation/downgrade keeps access through the paid-through
  `expires_at`; expiry, failed payment or an effective downgrade locks access
  from the stored boundary even if the terminal provider webhook is delayed;
- all Mealprint plan/preferences/shopping reads and writes and all saved-gym
  reads/writes now enforce the live server entitlement (`402`);
- retained Loadout variations are filtered from generic workout lists and
  direct workout/history/update/delete/session-record paths are gated;
- mobile stops entitled reads, masks cached Mealprint ghost rows and adapted
  workout cards, hides the Fuel-targets preferences row, and redirects stale
  plan/shopping/preferences/Loadout/adapted-workout routes;
- no downgrade deletes product data. Resubscription restores it. Logged Fuel
  entries and completed training sessions remain ordinary user history. A
  pre-expiry in-progress adapted session is retained locally but locked until
  the subscription is restored, and no new session can be hydrated from the
  retained adapted template after expiry.

Still required before a production build: merge this branch, complete the
on-device regression pass (the staging dev build previously wedged), and finish
the existing ASC/RevenueCat/default-offering + demo-account launch runbook. No
schema migration is introduced by this branch.

### 🟢 2026-08-06 — POST-MERGE SNAPSHOT (read this first; it supersedes the dated blocks below)

**FIVE PRs merged to `main`; the subscription restructure + Mealprint Phase 2 + the
workout-limit fix are CODE-COMPLETE for launch. What remains is OPERATIONAL (Brad's).**

| PR | commit | what |
| --- | --- | --- |
| #361 | `ff832899` | spec-29 Phase 2 IAP **coach ladder** (6 tiers; migration `20260805120000_coach_ladder_restructure`) |
| #363 | `b9740b4a` | Mealprint **Phase 2 mobile** (plan flow + Fuel) + replace-meal route |
| #362 | `3ce04ca2` | Codex **GTM D9 subscription rails**: `packages/subscription-catalog` (single source of truth, mobile+web), paywall revamp, web `Pricing` + **dev-only** `OrganisationAdmin`, `AIFailsafePresenter`. Prices from StoreKit/RC (mobile) + live API (web). **⚠ ALSO ACTIVATES tiers** (`20260805180000_activate_iap_coach_ladder`: `is_active=true` on all 6; `start_up_coach_plus` annual → **£289.99**) |
| #364 | `b38ce8d9` | Mealprint **gap-1/2** (`kind` + per-serving macros → recipe/meal accept + per-item serving stepper) |
| #365 | `bfda611c` | **Free = 3 workouts TOTAL + over-limit hard-lock** (create counts total; `sessionsRecordHandler` lock before `canSkipGate`; mobile lock screen + stranded-session recovery) |

All IB-clean + CI-green; staging auto-deployed on each merge.

**🔴 THE ONE GUARD:** #362 set `is_active=true` on all six tiers. Fine on staging (testing),
but **active tiers with NO ASC/RevenueCat products = the 2.1(b) rejection** AND exposes the
un-seeded, un-device-verified Mealprint. **Do NOT cut a prod release / App Store build until
the ASC + RevenueCat products + `default` offering are configured.** The prod release IS the
launch gate now.

**▶ THE OPERATIONAL PATH TO LAUNCH IS WRITTEN DOWN:**
[`specs/milestones/GO-LIVE-2026-08/TEST_AND_LAUNCH_RUNBOOK.md`](specs/milestones/GO-LIVE-2026-08/TEST_AND_LAUNCH_RUNBOOK.md)
— OFF seed, staging `premium_plus` entitlement (with the role-demotion trigger trap), prod +
staging catalog verification, ASC/RC store config, and device QA. All Brad's.

**Remaining CODE (none launch-blocking):** Mealprint Phase 3 (week/shopping/adherence — not
started); Loadout Phase 4 program import (spec-22, eval-gated, zero code); spec-29 Phase 1
pooled AI budget (not started — `AIFailsafePresenter` UI exists ahead of it); 🔵 chip: remove
the orphaned monthly workouts counter (dead DB state); a CLI-pin chore PR (`chore/post-merge-prep`
pins `supabase/setup-cli` → `2.111.0`; a `latest` rate-limit failed the staging deploy 2026-08-06).

**⚠ NOTHING on the entitled path has run on a device** — the whole entitled Mealprint flow,
the workout-lock flow, and the #362 paywall are unit-proven only.

### 🟢 2026-08-05 (late) — FOUR PRs merged; subscription + Mealprint now code-nearly-complete

**Merged to `main` this session (in order):**
- **#361 `ff832899`** — spec-29 Phase 2 IAP **coach ladder** (Premium/Premium+/Start Up
  Coach/Start Up Coach +/Coach/Coach Pro; migration `20260805120000_coach_ladder_restructure`).
- **#363 `b9740b4a`** — spec-26 **Mealprint Phase 2 mobile** (plan flow + Fuel) + replace-meal route.
- **#362 `3ce04ca2`** — Codex **GTM D9 subscription rails**: adds the shared
  `packages/subscription-catalog` (single source of truth, consumed by mobile + web), the
  paywall revamp, web `Pricing` rewrite + a **dev-only** `OrganisationAdmin`, and
  `AIFailsafePresenter`. Prices now come from **StoreKit/RC on mobile, live API on web** (no
  baked-in prices). Reconciled cleanly onto #361 (touched no backend entitlement files).
- **#364 `b38ce8d9` (MERGED)** — Mealprint **gap-1 + gap-2** (`kind` + per-serving
  macros on the draft item → recipe/meal accept + per-item serving stepper). IB-clean.

**⚠⚠ #362 ACTIVATES the tiers — the one guard to remember.** #362 carries
`20260805180000_activate_iap_coach_ladder.sql` (`SET is_active = true` on all six + Start Up
Coach + annual → **£289.99**, the nearest permitted ASC GBP price point). **Merging → STAGING
auto-deploys → tiers active on staging (good for testing).** 🔴 **Do NOT cut a prod release /
App Store build until the ASC + RevenueCat products + `default` offering are configured** —
active tiers with no purchasable products re-triggers the **2.1(b)** rejection and exposes the
un-verified, un-seeded Mealprint. Activation is now coupled to ASC/RC readiness; the prod
release IS the gate.

**✅ WORKOUT LIMIT — free = 3 TOTAL + over-limit lock — MERGED (#365 `bfda611c`).**
Brad's call: free = 3 TOTAL (not per month), hard-lock (option A) an over-limit free user from
starting/recording any workout until they delete to ≤3 or upgrade. Fixed: (1) `create_workout`
now counts TOTAL workouts, not the monthly `subscription_limits` counter; (2) new
`evaluateWorkoutTotalCapLock` + deny reason `workout_limit_exceeded`, run in `sessionsRecordHandler`
**before** `canSkipGate` (closing the owned-template bypass — the actual abuse vector); (3) mobile
`useWorkoutTotalCapGate` + `WorkoutLimitLocked` screen on the start paths, reason threaded end-to-end.
IB-swept: enforcement/isolation/boundaries clean; fixed a 🟠 (a session finished in the fail-open
window was silently STRANDED on the delete-to-resolve path — new `useAutoRetryOnWorkoutLimitResolved`
hook re-drives blocked entries when the count clears, not just on upgrade) + a 🟢 (replay bypasses
the lock). Never auto-deletes. ⚠ 🔵 chip filed: the old monthly `subscription_limits` workouts
counter is now dead DB state (trigger still writes it) — cleanup migration pending.

**⚠ RESUBMIT ≠ LAUNCH — but note main now carries ACTIVE tiers (via #362).** A build cut from
current main has `is_active=true`, so it is NO LONGER a clean "inactive tiers, reviewer can't
reach them" resubmit. To resubmit safely you now EITHER configure ASC/RC products first, OR
ship a build that pre-dates #362 / temporarily deactivates. The two rejection items are still
Brad's ops: 2.1(a) **coach demo code**; 2.1(b) **RevenueCat `default` offering / ASC products**.

**Remaining to LAUNCH:** the workout-limit total-cap+lock fix · spec-29 Phase 0/1 (cost eval +
pooled AI budget) · Mealprint Phase 3 + device pass + OFF re-seed · Loadout device pass +
Phase 4 import (eval-gated) · ASC/RC products + coach demo code · `user_subscriptions` reset
(clean slate; authorised) · legal sign-off. Full task list given to Brad in chat 2026-08-05.

### 🔴 2026-08-05 — APP STORE: a THIRD rejection is OPEN, and it is NOT the two you think

**Build 1.0 (40) was rejected AGAIN on 2026-08-04** (submission
`9b3438b9-0ed2-4a46-9ebb-78faa0e495b5`, status Unresolved Issues, iPhone 17 Pro Max + iPad
Air 11-inch M3). The 2.1-PassKit and 4.0-Apple-logo reasons this repo's briefs were written
for were **NOT re-cited** — build 40 carried both fixes and they appear cleared. The two
LIVE reasons are new, and **neither is a code defect**:

1. **2.1(a) Information Needed** — Apple wants a **coach invite code** in App Review
   Information to assess the coach↔client flow. Brad's, operational.
2. **2.1(b) App Completeness** — "In-app purchase products … could not be found in the
   submitted binary." The app-side code is CORRECT (verified: `revenuecat.adapter.ts`
   reads offering `default`; product ids match ASC byte-for-byte). Points at the RevenueCat
   `default` offering (`ofrng79adc3c998`) / RC↔App Store product mapping — a dashboard
   config fix, Brad's.

**Full detail + the ASC product state (six subs, all Ready for Review, no `premium_plus`
product exists) is in [`specs/milestones/GO-LIVE-2026-08/RESUBMISSION_BRIEF.md`](specs/milestones/GO-LIVE-2026-08/RESUBMISSION_BRIEF.md)**
(TASK 0 done; the release PR #344 exists and is green; prod migrations are AUTOMATIC on
release, not manual). ⚠ **There is NO outstanding CODE work for the resubmission** — it is
all Brad's operational/dashboard work.

### ⚠ M21 IS DESCOPED (Brad, 2026-08-04) — plan of record changed

The Premium+ launch bundle is now **Mealprint + Premium+ + the new subscription layers on
ONE new build**; M21 (the B2B org rail ≡ spec-29 Phase 3) is deferred. `PLAN.md` Stage 5
reflects this. ⚠ Consequence: the `useLoadoutGate` / `/subscriptions/me` `loadout_access`
projection fix that was scheduled to "land with M21" is orphaned — fold it into spec-29
Phase 2 (`PAYWALL_SURFACES_BRIEF.md` task 2.8). Also settled: `small_business` +
`medium_enterprise` are RETIRED, replaced on the IAP ladder by `coach` + `coach_pro`
(a `tier_name` change in substance — safe only because of the authorised prod+staging data
reset; no grandfathering).

### 🎯 SIGN-OFF SCOPE for the launch build (Brad, 2026-08-05) — the finish line

Brad's "main pieces" + the order to the App Store submission:

1. **Mealprint (spec-26)** — backend done (#350/#357); REMAINING = replace-meal route
   (small), **Phase 2 mobile** (plan-flow UI + Fuel integration, the big chunk), and
   **Phase 3** (week gen, shopping list, adherence). ~half the feature by user surface.
2. **Loadout single-workout (spec-21)** — feature-complete & merged; REMAINING = a device
   pass on an EAS build with an entitled account.
3. **Loadout Phase 4 / program import (spec-22) — IN SCOPE** (Brad: "we've done a lot of
   the leg work"). ⚠ **Honest caveat recorded:** the reused leg-work is the single-workout
   ADAPTATION engine; the IMPORT half (extraction from screenshot/PDF/link + exercise-name
   resolution) is **net-new AND eval-gated** — Phase 0 is an accuracy+cost eval and NO code
   ships until it clears the C2 bar (~85 % field accuracy, no whole-workout drops, ≥95 %
   auto-match). The eval is the first step, not skippable.
4. **Subscription DESIGN revamp (mobile paywall) — do FIRST, before web.** The catalog+code
   is done (PR #361); this is the incoming **Claude Design subscription-layout revamp** of
   the paywall screens (PAYWALL_SURFACES_BRIEF § "sequence 2.7 with the revamp"). ⚠ Needs
   the design source / the `mcp__claude-design__*` connector RE-AUTHORISED (not available in
   a non-interactive session) — a Brad dependency.
5. **Web — pricing page + read-only, to START with.** Rewrite `packages/web/Pricing.tsx` to
   the new 6-tier catalog/prices (it is STALE — £12.99 Premium, old structure) + in-app
   read-only for web tiers. **This is a FOLLOW-UP after the mobile revamp.**
6. **Stripe / org rail (spec-29 Phase 3) — PARALLEL with App Review, NON-BLOCKING for
   submission** (Brad). Build it in web while the app approval is in flight; it does not
   gate the submission.

**Not blocking submission:** spec-29 Phase 1 (pooled AI budget — margin protection) and the
org rail (#6). **App Store submission happens only when ALL the above sign-off code is
done** (Brad — do not submit early).

### ✅ 2026-08-05 — Mealprint spec-26 PHASE 2 BACKEND is MERGED to `main` (PR #357, `3f047bec`)

Inspector Brad clean @ `270870d3`; all 5 CI checks green; squash-merged. **Staging deploy
fired on merge and auto-applied the `20260804120000_mealprint_plans.sql` migration there.**
Nothing user-reachable (`premium_plus` inactive, no mobile caller). ⚠ CI caught one thing
the local scoped lint missed — a `react/no-unescaped-entities` error in the mobile privacy
bullet; fixed in the same PR. **Lesson: run the mobile package's own `expo lint`, not just
`bunx eslint` on core dirs, before pushing anything touching `packages/mobile`.**

What shipped (all spec-26 Phase 2 backend, the whole loggable loop server-side):
`meal_plans` + `meal_plan_meals` migration/schema · `mealPlanRepository` ·
`resolveByIds` (accept/swap macro-recompute boundary) · `POST /nutrition/plans` (accept) ·
`GET /plans/active|/plans|/plans/:id` · `PATCH`/`DELETE /plans/:id` ·
`POST /plans/:id/meals/:mealId/log` · `POST /nutrition/ai/plan-generate` +
`plan-meal-swap` + `planModel` · infra ceilings (`AI_MEAL_PLAN_DAILY_LIMIT=5`,
`AI_MEAL_SWAP_DAILY_LIMIT=10`) · privacy-policy "Meal plans" bullet in BOTH copies.

⚠ **IB's first sweep found a real 🟠 isolation leak (fixed in the merged PR,
revert-verified):** `resolveByIds` read `foods` UNSCOPED, reopening the PR #124 private-food
leak — a user could pull another user's custom food's macros into their plan via the accept
body. Fixed to mirror `foodRepository.getByIds` (`createdBy = userId OR source =
'openfoodfacts'`). The test had certified the leak; rewritten. **Lesson restated: a
mocked-DB test can pin a security hole as correct — assert the scope, not the absence of
it.**

**Two decisions still open for Brad (do not guess):**
1. **`ai_generated` recipes on accept?** Design § 3 says accept "creates ai_generated
   recipes"; the accept handler currently stores one-off item lists instead. Recommend
   minting a recipe only on an explicit "save as recipe", NOT per accepted plan. UNBUILT
   either way.
2. **Loadout Phase 4 / programme import** — ✅ **COMBINED SPEC WRITTEN 2026-08-05:
   `specs/22-program-import-and-adaptation/`** (triplet). Phase 4 MOVED there from
   spec-21 (spec-21 keeps the single-workout engine + § 2.4 columns). Cap confirmed 10.
   **Eval-gated: Phase 0 is an accuracy+cost eval, no code until it clears.** Includes
   the source-keyed `extraction_cache` (content-hash, copy-on-import, public_url shared
   / upload per-user — Brad greenlit the direction). Shared cross-user library PARKED
   (design § 9). ✅ **Both checkpoints RESOLVED (Brad, 2026-08-05): C1 = Option A**
   (public-URL shared cross-user, uploads per-user, NO exclusion list); **C2 = framing
   + starting thresholds accepted** (~85 % field accuracy, no whole-workout drops,
   ≥95 % auto-match precision; Phase-0 eval validates). Recorded in design § 10/§ 11.
   Still ZERO code — spec only; Phase 0 (the eval) is now unblocked to start.

**NEXT SLICE for "whole of Mealprint" — pick up here:** the post-accept **replace-meal
ROUTE** (`replaceMeal` exists on the repo + swap returns the meal, but no route wires them —
small, do this first); **Phase 2 MOBILE** (tasks 2.6/2.7 — plan flow UI + Fuel integration,
the big chunk, `packages/mobile`, ⚠ run `expo lint` locally); **Phase 3** 3.2–3.5 (week
plans, shopping list, adherence; 3.1 async spine already shipped). The paywall-surfaces work
(`PAYWALL_SURFACES_BRIEF.md`, spec-29 Phase 2) is parallelisable and independent.

---

**The two paths below (A subscription-restructure, B go-live) still hold, but note the two
blocks ABOVE supersede their framing: a THIRD App Store rejection is open, and M21 is
descoped.** Read those first.

### The one thing that is NOT done on Mealprint

⚠ **The entitled half of Mealprint has never executed on a device.** Everything
locked/pending/stalled is device-verified; every path a Premium+ user takes is proven
only by unit tests. It is merged because it is gate-green and design-signed-off, not
because it has run. **Before it reaches a real user it needs:**

1. A `user_subscriptions` row on staging (`nxkhlrvjxotyjulodxzk`) with
   `tier_name='premium_plus'`, `payment_status='active'`. ⚠ Read § "The RevenueCat
   claim in the old brief was WRONG for staging" and the trap warnings there FIRST —
   the `update_subscription_limits` trigger sets `profiles.role='user'` for any
   non-trainer tier, which will knock Brad's account out of coach mode. Use a second
   test account or accept the flip knowingly.
2. The device pass in § "What IS device-verified" — specifically the suggest sheet's
   draft-stage scroll, the pinned footer, and the `KeyboardAvoidingView` on the
   preferences wizard (simulator hardware keyboard cannot prove the last one).
3. Prod is `opcvjypsoivaxerahbal`. **Do not touch it.**

### A · Subscription restructure — `specs/29-subscription-restructure/`

⚠ **UPDATE 2026-08-05: Phase 2 (the IAP coach ladder) is BUILT on branch
`claude/spec29-phase2-coach-ladder` — not yet a PR.** Two pricing decisions
resolved this session and recorded in `design.md` § 1: (1) coach-ladder annual
discount extended to **approximately 30 % across the board** (Start Up Coach
£159.99, Start Up Coach + £289.99 — nearest permitted ASC GBP price point —,
Coach £499.99, Coach Pro £839.99; consumer annuals unchanged at
£139.99 / £249.99); (2) the six-tier IAP ladder is final. What shipped on the
branch: migration `20260805120000_coach_ladder_restructure.sql` (rename
individual_trainer→"Start Up Coach" + reprice; insert `start_up_coach_plus` /
`coach` / `coach_pro` suite-bearing, `is_active=false`; retire
`small_business`/`medium_enterprise` as inactive tombstones); both
`SubscriptionTierName` unions; `RC_ENTITLEMENT_IDS`/`TIER_RANK`/`tierFromProductId`;
both gate Records; paywall rail; `MONTHLY_ONLY_TIERS` now empty; and three
untyped-literal survivors fixed (GreetingSection map + two deep-link checks now
derive from `TRAINER_TIER_NAMES`). **Gates all green** (prettier · typecheck 8/8 ·
core 3880/3880 · mobile 5928/5928 · build 13/13); Inspector-Brad-local
**clean @ `adf7111e`**; **PR [#361](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/361)
MERGED**. The historical migration remains immutable; activation follows in a
new forward migration.

⚠ **ACTIVATION + PRICE-POINT FOLLOW-UP:** migration
`20260805180000_activate_iap_coach_ladder.sql` activates the six IAP paid tiers
and updates Start Up Coach + annual from £293.99 to ASC's supported £289.99 price
point. The original merged migration remains unchanged so this runs on databases
that already recorded it.

⚠ **Design call baked in:** `individual_trainer` (entry coach rung) LOSES the
suite; the paid coach tiers carry it; a coach denied the suite upsells
`start_up_coach_plus` (not premium_plus — that would strip coach mode). This
collapsed the old `PREMIUM_PLUS_ONLY_FEATURES` split entirely.

⚠ **The RC/ASC/Stripe alignment RUNBOOK was delivered to Brad in chat this session
(not committed, per `feedback_setup_briefs_as_chat_copy`).** It covers ASC product
ids to create/retire, RС entitlements + the `default` offering (the 2.1(b)
rejection fix), and the web org-tier Stripe products (forward-setup only; org rail
descoped).

⚠ **`scripts/ai-cost-model.ts` TIERS now DISAGREES with the DB catalog** — Phase 2
repriced the DB but the script deliberately still holds the OLD live prices until
Phase 1 lands. Reconcile when Phase 1 (pooled AI budget) is built. NOT stale by
accident.

**Phases 0, 1 and 3 remain.** Start at `tasks.md` **Phase 0** (no code) for the
rest; ⚠ run checkpoint C5 FIRST before any Phase-1 pricing/budget task.

⚠ **Run checkpoint C5 FIRST, before any pricing task.** `recipe_extract` on Opus is
$0.0355/call — 55 % of Premium's whole worst case and 44× the cheapest endpoint. If it
holds quality on a cheaper vision model the number becomes ~$0.007 and most of the
margin problem, including the Start Up Coach cap-binding in AC 2.3a, dissolves. Every
other pricing decision is downstream of that one measurement.

Then C2 (measure the 7 estimated unit costs), then Phase 1 (the pooled budget, which
retro-protects margin on everything already shipped). The App Review question (C1)
gates Phase 3 **only** — do not let it block Phases 0–2.

**Two prices are still open, and both are recorded as open, not guessed:**
Start Up Coach £14.99 vs £17.99 (AC 2.3a), and whether the ~30 % annual discount
applies to the coach ladder or only the two consumer rows (design § 1).

### B · Go-live — `specs/milestones/GO-LIVE-2026-08/PLAN.md`

Five ordered stages with done-when criteria per stage. Unchanged by this session.

### ⚠ Standing hazards, all easy to trip

- `specs/stripe-rail-removal/` must **NOT** be executed — the rail is the coach-tier plan.
- Never rename a `tier_name` — RevenueCat entitlement ids **are** the tier_names.
- **`bun run prettier:check` fails at repo root** on two of Brad's UNTRACKED files
  (`.agents/skills/sst-resource-change/SKILL.md`, `microservices/core/probe-steps.ts`).
  Not a regression; scope the check to your own diff.
- Cost figures: `bun run scripts/ai-cost-model.ts`. **Never quote them from prose** —
  that is why they live in a tested script, and it has gone stale twice.
  ⚠ Its `TIERS` mirrors the **LIVE DB catalog**, not spec-29's proposal — they
  deliberately disagree until the Phase 1 migration lands.
- **Brad authorised a full prod + staging data reset (2026-08-04)** — only test
  accounts and his own exist, so zero-grandfathering for repricing holds. No agent has
  touched prod/staging data; the reset is Brad's to run.

### ⚠ The lesson this branch cost six review sweeps to learn

Every one of the first five sweeps found that the **previous sweep's fix had created
the next defect**, all in one container, and the suite stayed green through all of it.
Two tests — and a third on this last commit — **passed against their own reverted
fix**. The discipline that actually worked: *when you add a test for a fix, revert the
fix and watch it fail.* Reading the test is not evidence. Also: the in-memory storage
fake never self-notifies, so a whole family of `useCachedResource` staleness bugs is
invisible unless a test calls `storage.emitChange(...)` explicitly.

## Current state (2026-08-02)

### ⚠ PLAN OF RECORD — the Premium+ launch is now a BUNDLE (Brad, 2026-08-02)

**`premium_plus` does not go active until Loadout Phase 4, spec-26 Mealprint AND
the M21 B2B org layer are all shipped.** Brad's call, made after the Loadout
athlete flow signed off. This supersedes the previous plan, in which T-P0.10
(the ASC + RevenueCat flip) followed the Loadout release on its own, and it
supersedes `GTM-EXPANSION/BRIEF.md`'s sequencing, which puts M21 **post**-launch
on a pilot trigger.

Two things make the bundling coherent rather than merely bigger:

- **The catalog row already promises Mealprint.** The `premium_plus` row's
  `features` jsonb is `{"loadout": true, "mealprint": true}`, and
  `SubscriptionSelectionPresenter` renders a "Mealprint — AI meal planning
  around your targets" bullet off it. Flipping `is_active` today would put a
  £29.99/mo card on the live paywall advertising a feature with **zero code**.
- **B2B changes the entitlement SEAM, not just the surface.** M21's
  org-aware resolution ("live personal sub, else highest active grant") rewrites
  how `assertEntitlement` resolves a tier. Landing that before the tier is
  purchasable means it is never retrofitted underneath paying subscribers.

⚠ **The honest cost:** the consumer subscription now waits on an enterprise
layer whose own brief says "build trigger: a real pilot conversation (Brad says
go), not the calendar" — and no pilot is recorded. If revenue timing starts to
bite, the separable piece is M21: Loadout Phase 4 + Mealprint alone close the
"paywall promises what it cannot deliver" gap, which is the launch-blocking half.

**Step 0 (the shared async-job spine) is SHIPPED as of 2026-08-03**, and
**spec-26 Mealprint's BACKEND (Phase 0 + Phase 1) shipped the same day** — see
§ Mealprint below. Phase 4 and M21 remain zero code; Mealprint's MOBILE half
(tasks 0.6, 1.5) is also still zero code. See § Next plan of action.

### spec-26 Mealprint — ✅ MERGED to main 2026-08-04 (design pass + 6 review sweeps)

> **Merged after SIX Inspector Brad sweeps.** Sweeps 1–5 each found that the previous
> sweep's fix had created the next defect; sweep 6 returned MERGE and independently
> confirmed the monotonic-latch fix holds under StrictMode, the change-bus flush and
> the user-change path. Its four residual findings (one 🟡, three 🟢) were fixed in
> `0c1ce767`, each with a test verified to fail against its own reverted fix.
>
> **✅ MERGED as `fa0567fc` (PR #352), all 5 CI checks green.**
>
> ⚠ **The sweep was on `0c1ce767`; TWO commits landed after it and Inspector Brad never
> saw them.** One is docs. The other, `949436ef`, is a PRODUCT change: `onGenerate` read
> `gate.allowed` without `gate.isResolved`, so a tap inside the `/subscriptions/me`
> first-fetch window sent an entitled Premium+ user to the paywall to buy the tier they
> already own. It is covered by a revert-verified test and it is a strictly narrowing
> guard — but it is unreviewed, and it was found by CI failing twice on two DIFFERENT
> tests in this suite, not by review. **If anything in Mealprint misbehaves around
> entitlement, start there.**
>
> ⚠ **Still not device-verified on the ENTITLED path** — see § START HERE item A.1.
>
> Everything below this line is the build history — the design pass, the five sweeps
> and the allergen-wipe routes. Kept because the allergen-wipe record is the reason
> that container is the way it is, and a future session must not "simplify" it.

**Branch `claude/mealprint-mobile-ui-9347a0`, HEAD `ac3a7ac5`** (updated from
`main` @ `dcc9726a`; PR still NOT raised). T-0.6 + T-1.5 plus a design pass over
all four surfaces. Gates: prettier, full-workspace typecheck (8/8, web's Eden
client clean), mobile lint 0 errors, build 13/13, **476 suites / 5910 tests**.

⚠ `bun run lint` FAILS at the workspace level on `microservices/core/probe-steps.ts`
— an UNTRACKED local scratch file of Brad's with 4 `no-explicit-any` errors. Not on
the branch, so it cannot reach CI; but it will keep failing the local gate until
Brad deletes or fixes it.

#### ⚠ The stale-bundle diagnosis was RIGHT, and it is now fixed

The previous session's three "misses" were all the stale bundle, exactly as
diagnosed. A fresh `expo run:ios --device <udid>` from this checkout (build
succeeded, `PersistenceStaging` scheme) resolved all three: the Mealprint card
renders on Fuel, the "Food preferences" row renders on Fuel Targets, and
`/(app)/fuel/preferences?mode=wizard` deep-links correctly instead of bouncing to
Home. **Do not re-diagnose these as rendering bugs.**

#### ⚠ The RevenueCat claim in the old brief was WRONG for staging

A promotional entitlement is needed for TestFlight/production, **not** for staging.
A direct `user_subscriptions` row is sufficient, and the code path was verified
here: `subscriptionRepository.findForUser` (`:512`) and `assertMealprint` both
`innerJoin subscription_tiers ON tier_name` with **no `is_active` filter**, so
`premium_plus` resolves despite its inactive catalog row.

**⚠ BLOCKED, not done.** The Supabase MCP connector only exposes
`persistence-prod` (`opcvjypsoivaxerahbal`); staging (`nxkhlrvjxotyjulodxzk`) is not
in its project list, so the row could not be written. Needs either the connector
re-scoped to the staging project or Brad running the SQL. **And the write needs a
decision first** — see the trap below.

⚠ **The `update_subscription_limits` trigger will DEMOTE the account.** Verified in
`supabase/migrations/004_subscriptions_and_roles.sql:95-121`: the role is derived
solely from `is_trainer_tier`, and `premium_plus` ships `is_trainer_tier = false`
(`20260725194527_premium_plus_tier.sql:62`). So the trigger sets `role = 'user'` —
which knocks a `personal_trainer` out of coach mode **and would demote an `admin`
too**, since the else-branch is an unconditional `'user'`. The brief flagged the
coach case; the admin case is worse and was not flagged. Decide between switching
the main staging account and using a second test account BEFORE writing the row.

What shipped:

| Slice | Contents |
| --- | --- |
| T-0.6 | `domain/models/mealprint.ts` (wire contract + vocabularies mirrored from the backend + the two pieces of contract copy), api-port/SST-adapter methods, `cached_mealprint_preferences` SQLite table, an offline-queued coalesced write command, the wizard/editor at `/(app)/fuel/preferences`, and both entry points (Fuel card, Fuel Targets row) |
| T-1.5 | `useMealSuggest` (imperative, never queued, five-way failure taxonomy), the suggest sheet, draft-confirm, and logging by REFERENCE through the existing `POST /nutrition/entries` |

Decisions worth not re-deriving (all in docstrings):

- `useMealprintGate` grants **premium_plus ONLY** — mirrors `mealprint_access`, not
  `loadout_access`. Upsell target is premium_plus even for a coach.
- The entry card has **FOUR** states. `pending` and `stalled` exist so a paying
  subscriber never meets a padlock during the cold-start round trip, and a hung
  socket never renders as a paywall. `GymsSegmentContainer` is the precedent.
- The label-check disclaimer renders on `labelCheckRequired` (always true), never
  on `containsUnverified`. Defaults to `true` when a result omits the field.
- Preferences are **ungated** on both endpoints and both surfaces — the paywall is
  on generation, and an expired subscriber must still be able to read and correct
  their allergen list.

#### The design pass (2026-08-04) — and the one place the prototype is WEAKER

There was no Mealprint design at port time. Brad supplied the **AnyMeal GTM D8
standalone HTML** (a Claude Design bundle); its JSX unpacks from the
`__bundler/manifest` script as `anymeal-parts/screens/sheets.jsx` + `ui/icons/iOS`
— that is the design source of record for this feature, and it post-dates
`~/Downloads/handoff/design-source/`, so `feedback_prototype_first_source_of_truth`
has no older prototype to defer to.

⚠ **The Claude Design connector is NOT authorised** — `mcp__claude-design__*` returns
"run /design consent", which cannot be granted in a non-interactive session. The
pass was done from the HTML bundle instead. Re-consent before relying on the
connector.

**Accent decision: Mealprint is GOLD, not cyan.** The design makes nutrition gold
throughout and our Fuel tab already agrees (`MacroHeroPresenter` is "a single gold
ring"); the card had shipped `primary`, the one cyan object on a gold screen. The
rule now written into the docstrings: **gold marks Mealprint where it is being
OFFERED or GENERATED; cyan stays the control accent where preferences are SET;
amber is reserved for safety and never competes with a gold fill in the same block.**

⚠ **NOTHING outside Mealprint was restyled, and that was Brad's explicit
instruction** (2026-08-04): the design source never saw our tokens, so differences
from it are often OUR palette being right. The hero ring, `MacroHeroPresenter`,
`QuickAddRowPresenter` and every other Fuel surface are **untouched** — the gold in
the Mealprint card comes from `$gold`/`$goldDim`/`$goldInk`, which already existed.
The only non-Mealprint files in the diff are `BottomSheet.tsx` (a new OPTIONAL
`footer` prop; no other caller passes it, verified no regression) and
`FuelPresenter`/`FuelTargetsPresenter`, which only compose the Mealprint surfaces
and pass them props. **Do not "finish the job" by aligning the rest of Fuel to the
prototype.**

⚠ **The prototype's chip treatment was REJECTED, deliberately.** `AMChip` makes
allergens and dietary patterns both pills, separated by hue alone (gold patterns vs
amber allergens). That is weaker than what shipped and would breach AC 1.2 — ours
keeps amber + square-shouldered (radius 8) + warning glyph against the patterns'
cyan pill (radius 19), so the distinction survives greyscale. Strengthened further:
the allergen SECTION now carries the alert glyph and an amber sub-line. **If a
future pass "aligns the chips to the prototype", that is a regression.**

#### ⚠ `BottomSheet` gained a `footer` — and it is a correctness fix, not styling

The draft stage stacks items + meal picker + two conditional caveats in an 86 %
sheet, so `Log N kcal` sat below the fold — on the step that writes to a food log,
for reasons the user does not control. Reachability was a property of content
length. The confirm (and the setup stage's Generate) now live in
`BottomSheet.footer`, a flex **sibling** of `BottomSheetScrollView` inside the same
definite-height column, with the bottom safe-area inset handed from the scroll
content to the footer. Ports the prototype's `AMSticky`. The wizard's
"Save and continue" got the same treatment as a plain sticky footer.

⚠ **A footer nested INSIDE the scroll view satisfies a naive test and reintroduces
the whole bug.** The first version of the structural test only proved the CTA sat in
a node *named* footer; it passed against the reverted fix. It now asserts against
`BottomSheetScrollView` directly. Same class of error bit the day-nav test below.

#### What IS device-verified (iPhone 17 Pro, fresh build) — and what is not

✅ Verified end-to-end: the Fuel entry card in **locked** state (gold wash, padlock,
PREMIUM+ pill, gold CTA, no price literal); the "Food preferences" row; the
preferences **editor** rendering, scrolling, selecting an allergen, showing
`LABEL_CHECK_COPY` verbatim, saving, and the summary row updating to
"1 allergen avoided · 4 meals a day · balanced"; `MEDICAL_SCOPE_COPY` at the foot;
the **wizard** via deep link with its pinned CTA holding through a full scroll.

❌ **NOT verified, and all of it needs the staging entitlement:** the unlocked card,
the suggest sheet (shape toggle, steer, generating), `no_candidates`, the happy
path, and — the one that matters most — **the draft stage scrolling to its pinned
confirm inside gorhom**. The pinned-footer mechanism is proven on the preferences
screen, but that is a plain `View`, not a `BottomSheet`; the gorhom container is
unproven on device. Jest mocks gorhom, so no test can close this.

❌ **The KeyboardAvoidingView fix on the wizard is NOT device-verified** — the
simulator had a hardware keyboard connected, so the software keyboard never
appeared. It follows `CreateExercisePresenter`'s reference implementation verbatim,
which IS device-proven for this exact case, but that is inheritance, not proof.

#### The follow-up Inspector Brad sweep — fixes sound, one SIBLING missed

A second sweep on the fix commit mutation-tested the two load-bearing assertions and
confirmed none of the fixes was itself the new defect (the failure mode this branch
hit twice before). It found what the first sweep had missed: **the false "today"
claim removed from the entry card was still live in the SHEET the card opens** — and
the sheet is where the write happens (it generates and logs against
`useFuelSheets().date`). Same defect class, one component over, on the only path the
card leads to. Now `isToday`-aware in both places, with off-today copy that says
plainly that anything logged goes to that day.

⚠ **The lesson: fixing a copy-vs-data-source mismatch on one surface does not fix
its siblings.** Grep for the claim, not the component.

#### 🔴 THE THIRD ROUTE INTO AN ALLERGEN WIPE — found by Brad, on device

He asked why the wizard has no Cancel, only a Skip. The missing button and a
data-loss bug were the same defect, and this one is reachable in **normal use**:

1. `useMealprintEntry` reads preferences **cache-only** (deliberate — an eager fetch
   on the Fuel tab was part of the launch fan-out).
2. So on a reinstall / new device / sign-out-in, `data === null` → the card reports
   `needsSetup` → it opens the **wizard**.
3. The wizard's container *does* fetch, succeeds, and seeds the form with the user's
   real allergen list — so `isUnseeded` is **false**.
4. Dismiss fell through to `commit(DEFAULT_MEALPRINT_PREFERENCES)`. One tap on the
   only exit offered, allergens gone.

⚠ **`isUnseeded` cannot catch this, because the read SUCCEEDED.** The earlier 🔴 was
this wipe via a *failed* read. So the guard is not "did we read the row" but
**"does the row contain anything worth keeping"** — `hasSavedChoices`
(`data !== null && data.isDefault !== true`). Dismiss now leaves without writing
whenever there are saved choices.

⚠ **The write still happens on a genuine first run, and must.** AC 1.4: persisting
the skip is what flips `isDefault` and stops the card re-offering the wizard forever.
Not writing when choices exist is safe precisely because `isDefault` is already
false there.

**The label follows the behaviour** (`dismissLabel`, container-supplied, NOT derived
from `mode`): "Skip" only on a genuine first run, "Cancel" otherwise. So does the
intro copy — "or skip it entirely" would promise to discard what is now kept.
Both verified on device.

**The generalisable lesson:** three separate routes have now produced the same
allergen wipe, and each guard was written against the route that had just been
found. A destructive default is not made safe by guarding the path you noticed —
`PUT /nutrition/preferences` is a full last-write-wins replacement, so **every**
exit from that form is a candidate wipe until proven otherwise.

#### ⚠ Nine review findings across THREE Inspector Brad sweeps. One was serious.

| # | Finding | Where |
| --- | --- | --- |
| 🔴 | A failed preferences GET turned the wizard's **Skip into a delete button** | `MealprintPreferencesContainer` |
| 🟠 | `labelCheckRequired` defaulted false → suggestions with no disclaimer | suggest container |
| 🟠 | The server's `partialEnforcementOnly` had no reader at all | suggest container/presenter |
| 🟠 | `reset()` left `inFlightRef` set with no signal → dead Generate button | `useMealSuggest` |
| 🟠 | …and the FIX to that left `lastInputRef` nulled → dead retry (2nd sweep) | `useMealSuggest` |
| 🟡 | `summarisePreferences` threw on an unknown `effortLevel` mid-render | `models/mealprint.ts` |
| 🟠 | …and the FIX to *that* was committed with no test, the count unchanged (3rd sweep) | `useMealprintHooks.test.tsx` |
| 🟢 ×2 | A test comment promising an absent assertion; a docstring describing an unreachable path | — |

**The 🔴 is the one to remember.** `PUT /nutrition/preferences` is a full
last-write-wins replacement and the form renders empty defaults until it is
seeded — so on a device with an empty cache (reinstall, new device, sign-out/in) a
failed read left the whole form live with four empty arrays in it. And that is the
DEFAULT path: an empty cache makes `useMealprintEntry` report `needsSetup`, so the
first thing a reinstalled device does is open the wizard. Skip then queued a write
that deleted the user's allergen list, dietary pattern and both free-text lists,
silently. Fixed in two places deliberately (`commit()` refuses an unseeded write;
the presenter replaces the whole form with a retry panel), because the general
lesson is that **a seed latch protects the FORM from a late fetch and protects
nothing at all from an unseeded write — those are two guards, not one.**

Second lesson, from the pair of `useMealSuggest` findings: when a guard says "this
in-flight request still owns the state", it owns ALL of it. Fixing the stage and
leaving the input was half a decision, and half a decision read as a whole one is
how the second sweep found a bug the first sweep's fix created.

⚠ **Third lesson, and the cheapest one to repeat: a `cd` inside a compound command
can fail and silently skip everything `&&`-chained after it.** The fix commit
claimed a regression test it did not contain — the edit never ran, and jest going
green on the UNCHANGED file read as confirmation. A third sweep caught it (suite
count identical at both commits, which is the tell). The test now exists and was
verified BOTH ways: passing with the guard, failing with 1 call where 2 are
expected without it. **Verify a test by making it fail on purpose, not by watching
it pass.**

#### Backend, for reference — MERGED 2026-08-03 (PR #350, `d1c40b30`)

**Phase 0 (0.1–0.5) + Phase 1 (1.1–1.4) + the `meal_ai` gate + infra config are on
`main`.** 6 commits squashed; all 5 CI checks green. Staging deploy fired on merge,
which auto-applies the three migrations there.

Nothing is user-reachable: `premium_plus` is `is_active = false`,
`mealprint_access` is granted to that tier only, and no client calls the endpoints.

**Endpoints:** `GET`/`PUT /nutrition/preferences` (404-free, returns defaults) and
`POST /nutrition/ai/meal-suggest` (auth → `meal_ai` 402 → ceiling 429 → pipeline).
`AI_MEAL_SUGGEST_DAILY_LIMIT` = 20/day, `AI_MEAL_MODEL_ID` Haiku-class, both
registered in `infra/api.ts`. Mounted inside `nutritionRoutes` — the root chain in
`api.ts` is at TS's TS2589 ceiling.

**⚠ THE OFF RE-SEED IS OUTSTANDING AND THE FEATURE LOOKS BROKEN WITHOUT IT.** The
tag columns are NULL on all ~144k seeded rows, and `avoidanceFilter` treats a NULL
`allergen_tags` as unknown-and-unsafe — so every curated food is excluded from any
allergen-filtered pool. Brad's job; recipe is in the migration header AND
`seedOpenFoodFacts.ts`. ⚠ Release FIRST, then seed: the script writes
`allergen_tags` and 42703s before the migration lands.

#### ⚠ `mealprint_access` diverges from `loadout_access` — Brad review pending

`loadout_access` = Premium+ **and all three trainer tiers**; `mealprint_access` =
**Premium+ only** (no coach surface in v1; `individual_trainer` is already the most
cost-exposed tier). This is the subject of the open pricing gate above — do not
flip `is_active` until it is settled.

⚠ It also forced a fix the existing code did not anticipate: `pickUpgradeTier`
returned `individual_trainer` for a `personal_trainer` BEFORE looking at the
feature, so a coach denied `meal_ai` would have been upsold a £14.99 tier that
still locks them out. Hence `PREMIUM_PLUS_ONLY_FEATURES`, checked before the role
branch.

#### ⚠ `avoidanceFilter` took FOUR review passes and 23 findings. Read this before touching it.

It is a CLAUDE.md dangerous area and the review history is the documentation:

| pass | findings | commit |
| --- | --- | --- |
| Sweep 1 | 4 ways a restricted eater could be served an excluded food | `52b93df0` |
| Sweep 2 | 9 | `a389968e` |
| Verification | 4 (1 🔴) | `141e5c57` |
| Verification, fresh inspector | 6 (2 🟠) | `501d6a86` |

**Every pass found the previous fix incomplete, and passes 3 and 4 each found that
the FIX was the new defect.** The two general lessons:

1. **An allergen tag's SILENCE is not evidence about an axis it was never about.**
   Three successive gates (`allergenTags === null`, `tagsUsable`, "did it make a
   complete `[]` claim") all leaked, because all three asked the wrong question.
   The pattern name channel is now **unconditional**; false positives are held off
   by POSITIVE evidence only — `negators`, `clearedBy`, `tokenQualifiers`.
2. **⚠ OFF's `categories_tags` is HIERARCHICAL and that cuts both ways.** It is why
   a vegan cheese carries `en:vegan-cheeses` AND `en:cheeses` — and why
   `en:plant-based-foods` is an ancestor of breads/pastas/sauces. Letting any
   marker-bearing tag clear an axis served an **All Butter Croissant** to a
   dairy-free user. A marker now only clears an axis when its tag is ABOUT that
   axis (matches the axis' `categorySubstrings` OR its `tokens`).
3. **Qualifier DIRECTION is a property of the entry, not the rule.** Preceding-only
   breaks `Red Kidney Beans` (qualifier is the head noun that follows); either-side
   breaks `Maliban Butter Coconut Biscuits` (trailing co-ingredient). Hence
   `{ before?, after? }`, with `kidney` the lone `after`.

⚠ **NO finding in any pass was allergen-grade.** The allergen chip path is
tag-derived, fails closed, and was verified still to do so on every leaking product.
Everything above is the PATTERN channel.

⚠ **218 tests, and green gates prove nothing here.** Each pass's tests pinned the
cases its fix was written for; the next pass's findings were all outside them.
**Verify a change by RUNNING `assessAvoidance` against real UK product names**, not
by reading it — that is what caught every one of the 23.

#### Accepted residuals, tested and documented

- `Alpro Soya Chocolate Milk Drink` excluded for `dairy_free` (qualifier 3 tokens
  away). Both inspectors agreed; UK labelling law forbids "milk" on plant products
  so the en-GB slice says "Oat Drink" anyway.
- `Egg Fried Rice Noodle Box` — genuinely ambiguous, no direction rule fixes it.
- `Shepherd's Pie` needs the possessive-"s" skip in `everyOccurrenceQualified`.

#### Chipped follow-ups

- ✅ DONE in the mobile slice: the label-check copy renders on `labelCheckRequired`,
  never on `containsUnverified` — and defaults to `true` when a result omits the
  field, because `suggestMeals` is an unvalidated cast over the wire.
- Recall gaps are inherent to a name-token heuristic; they shrink as the re-seed
  populates category tags.

#### What is left before a user can reach Mealprint

1. **Raise the PR** for `claude/mealprint-mobile-ui-9347a0` (not done — Brad's
   call whether to review the commits as-is or squash).

   ⚠ **The PR body must state plainly which surfaces have executed and which have
   not.** The ungated half is now device-verified (see § What IS device-verified);
   the **entire entitled half has still never run**. A clean sweep line is true and
   does NOT mean the feature works — and the two things most likely to be wrong are
   still exactly the two static review cannot reach: the draft stage's pinned confirm
   inside gorhom, and the `no_candidates` path, which is the FIRST thing a real
   entitled user will see until the re-seed lands.

2. **Write the staging entitlement row.** ⚠ Read the trigger warning above first —
   this demotes `personal_trainer` and `admin` to `'user'`. Blocked on connector
   access. The write, once the account question is settled:

   ```sql
   -- 0. VERIFY (staging nxkhlrvjxotyjulodxzk — NOT prod opcvjypsoivaxerahbal)
   select tier_name, is_active, mealprint_access, is_trainer_tier
     from subscription_tiers where tier_name = 'premium_plus';
   -- expect mealprint_access = true (migration 20260803120200, auto-applied on
   -- merge to main). If false, the gate denies with no useful error.

   select p.id, p.role, s.id as sub_id, s.tier_name, s.payment_status
     from profiles p
     left join user_subscriptions s
       on s.user_id = p.id
      and s.payment_status in ('active','pending','trialing','past_due')
    where p.email = '<the staging account>';
   -- ⚠ If a LIVE row exists, UPDATE it. A second INSERT violates
   -- `user_subscriptions_active_unique` (one live sub per user).

   -- 1a. No live row → insert
   insert into user_subscriptions (user_id, tier_name, payment_status, starts_at)
   values ('<uuid>', 'premium_plus', 'active', now());

   -- 1b. Live row exists → switch it (records what it was, so it can be put back)
   update user_subscriptions
      set tier_name = 'premium_plus', payment_status = 'active',
          metadata = coalesce(metadata,'{}'::jsonb)
                     || jsonb_build_object('device_qa_prev_tier', tier_name)
    where user_id = '<uuid>'
      and payment_status in ('active','pending','trialing','past_due');
   ```

   Then verify by calling `GET /subscriptions/me` as that user and checking
   `tierName` comes back `premium_plus`. **A row that exists but does not resolve is
   the failure mode to look for.** Reversible: restore `tier_name` from
   `metadata.device_qa_prev_tier` and the trigger restores the role.

3. **The OFF re-seed.** Brad's, operational. Until it runs, every allergen chip
   empties the candidate pool and the sheet correctly answers
   `emptyReason: "no_candidates"`. QA the happy path with NO allergen chips.
4. **Finish the device pass** on the entitled half once 2 lands — the suggest
   sheet's six stages, and above all the draft stage's pinned confirm inside gorhom.
   Also worth a look with a SOFTWARE keyboard (disable Connect Hardware Keyboard in
   the simulator's I/O menu): the wizard's KeyboardAvoidingView fix is unverified.
5. **The coach/Premium+ pricing decision** still gates T-P0.10 and therefore
   `is_active`. Unchanged by this slice.

## Superseded state (2026-07-31)

- **⚠ APP STORE: build 1.0 (39) REJECTED under Guideline 4 (Design)** — the Sign
  in with Apple button used app-drawn logo artwork. Fixed on **PR
  [#340](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/340)**
  (`claude/signin-apple-design-fix-78rvv9`, see § Last session). Needs a new
  build + resubmission once merged.
- **⚠ PR #337 is MERGED but UNRELEASED — production still has the SQLSTATE 23514
  session-rating bug.** `c8a0b6d` sits above the latest tag
  `persistence-v1.10.0` (`1ad9caa`). Shipping it needs a release PR + prod
  deploy. An Apple reviewer tripped a production Sentry error on 2026-07-30
  22:26 UTC while prod was unpatched; whether it is this error is UNVERIFIED
  (Sentry connector was down — see § Last session).
- **Sentry production hotfix — MERGED to `main` 2026-07-30 as `c8a0b6d`
  (PR #337), NOT yet in any release tag.** The shipped
  mobile app asks only for a 1–10 difficulty rating but serializes it into both
  `sessionRating` and `difficultyRanking`; production's legacy
  `session_rating` column has a 1–5 check, causing SQLSTATE 23514 for answers
  6–10. All backend session record paths now persist only
  `difficulty_ranking`; `sessionRating` remains a deprecated 1–10 wire alias
  for installed clients. The PATCH path normalizes the alias too. No migration
  or mobile rebuild is required. Verified with a sensitive repository
  regression test, 71 focused tests, prettier, forced typecheck, lint, build,
  and forced full unit suite (19/19 tasks).
- **Loadout Phase 2's SCREENS + Phase 3's scan — MERGED via PR
  [#339](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/339)**
  (2026-08-02, off `main` @ `c7ad458`). Supersedes **#328**, which should be
  closed; the mirror branch `claude/pr-339-review-ci-7f7ydu` is stale too.
  Inspector Brad **clean @ `61698f8`** after 6 sweeps / 22 findings, all 5 CI
  checks green, 1 × 🟢 chipped (replace-path parent-404 gets the saved-setup
  copy — the mirror of a create-path nuance already fixed; the clean fix is a
  distinct `PARENT_NOT_FOUND` backend code, which also deletes the `isReplace`
  param).
  - **⚠ NEXT ACTION: the post-merge staging deploy is the first time the mobile
    client and the API agree — re-run the device pass once it lands.** Until
    #339, `PUT /workouts/:parentId/variations/:variationId` did not exist on
    staging at all, so every device run to date tested a mismatched pair. See
    § Loadout (spec-21) for the full feature status.
  - **⚠ The first cut of #339 was rebased from a STALE snapshot of #328 and
    silently dropped `edeb93f`'s fixes** — five files' changes were missing
    entirely (`exercisesSubstitutesHandler` + its test, `exerciseRepository` +
    `exerciseRepositoryLoadout.test.ts`, `.env.example`) along with three
    in-file guards in `LoadoutFlowContainer` (`saveRunRef`, `gymCreateKey`, the
    undecided-`intensity_mismatch` drop filter). **The CI failure was NOT the
    only problem, and the green-after-one-fix state was misleading**: the
    typecheck error was real but shallow, and fixing it alone would have merged
    a PR missing eight Inspector-Brad fixes. The branch was rebuilt from
    `edeb93f`'s content onto `c8a0b6d` instead. **LESSON: when a PR is "a
    rebase of another PR", diff the two branches' CONTENT — a green pipeline
    says nothing about whether the rebase captured the source branch's head.**
  - **The load-bearing loss was `EMPTY_EQUIPMENT_CONTEXT`** on the create AND
    replace variation handlers. Without it an empty kit left
    `containmentContext.length > 0` false, so **equipment containment was
    SKIPPED entirely and `EQUIPMENT_NOT_AVAILABLE` could never fire** — any
    exercise saveable against any kit, i.e. the guard the whole review step
    exists to enforce, silently absent. It would have merged looking green.
  - The 2026-07-30 CI failure itself was a real merge-state type error: current
    `main` removed the Stripe `Adapters.payments` rail, while five Loadout-only
    test fixtures still supplied it. Those stale fixture properties are removed.
  - **Gates after merging current `main`:** forced typecheck 8/8, build 13/13,
    forced full-workspace unit tests, full mobile test 466 suites / 5,528 tests,
    focused affected mobile suites 5/5 (150 tests), focused backend 90 tests,
    tracked-file Prettier/diff checks clean, and mobile/core ESLint zero errors.
    Whole-tree Prettier/lint remain blocked only by unrelated untracked
    `.agents/skills/sst-resource-change/SKILL.md` and
    `microservices/core/probe-steps.ts` (four `no-explicit-any` errors).
  - **Local Inspector Brad follow-up:** the first sweep found and this branch now
    fixes eight edge cases: Loadout is available on every readable parent
    (AC-1.2), undecided intensity mismatches are actually dropped, swap search
    covers the visibility-scoped pool and reports slicing, explicit empty kit
    snapshots 400 on create/replace, stale gym-create/save completions cannot
    mutate a newer flow, workout-A variations never paint under workout B, and
    failed saved-gym deletes show an actionable error. The locked-card tests now
    wait for their async entitlement verdict before pressing, removing the one
    full-suite timing failure exposed under parallel load. A second sweep found
    and this branch now fixes three more boundary cases: saved-gym creation is
    keyed by name as well as kit, substitute name search runs server-side before
    the 400-row cap, and create/replace reject every empty equipment context
    (including omitted snapshots and empty saved gyms). The final closed sweep
    also aligned punctuation tokenisation across the picker and repository
    (`bench-press` remains visible after the debounced response) and returned
    `INSPECTOR_VERDICT: CLEAN`.
  - The local Claude agent (`~/.claude/agents/inspector-brad.md`), Codex agent
    (`~/.codex/agents/inspector-brad.toml`) and manual GitHub workflow
    (`.github/workflows/claude-review.yml`) use the same impact-graph review
    contract. The CI action remains human-triggered only; Codex did not fire it.
  **NOT device-verified** — that is the review Brad asked for and it needs an EAS
  dev build against staging. The PR body carries a ~40-item checklist. This is the
  first user-reachable Loadout surface.
  - ⚠ An entitled test account needs a RevenueCat **promotional entitlement** —
    `premium_plus` is still `is_active = false`, so there is no purchasable card.
- **2026-07-30 follow-ups (originally `b9bdeba7` on #328) are carried in #339's
  squashed commit.** Saved setup
  detail now offers **Re-adapt** against the
  ROOT workout; `PUT /workouts/:parentId/variations/:variationId` atomically
  replaces the owned variation's metadata + exercise rows while preserving its
  id, `created_at` and session history. Every save freezes the server-resolved
  equipment snapshot. Variation summaries include the linked gym's current kit,
  so exact set comparison can flag equipment additions/removals (order and
  duplicates ignored). Review exercise names push the normal exercise-detail
  page without losing flow state. Workout detail itself is now a normal pushed
  page; temporary filters, create/edit and active-session steps remain
  intentionally modal.
  - **Gates:** typecheck 8/8, build 13/13, full test 19/19 (mobile 467 suites /
    5,561 tests), focused backend 128 tests and focused mobile 256 tests. New
    replacement handler: 100% lines/statements/functions, 97.77% branches.
    Changed-file Prettier + ESLint are clean. Whole-tree Prettier/lint are
    blocked only by unrelated untracked `.agents/skills/sst-resource-change/SKILL.md`
    and `microservices/core/probe-steps.ts` (four `no-explicit-any` errors).
  - **Visual pass:** current staging simulator workout detail remains correctly
    laid out as a pushed page. Re-adapt, gym-change and review drill-in states
    are covered by presenter/container render tests; the OS custom-scheme
    confirmation prevented non-interactive navigation into the saved variation
    for an additional device screenshot.
- **Last CODE change on `origin/main` = `f0e8929`** (PR #326, Loadout **Phase 3
  equipment scan + Phase 2 foundation**, merged 2026-07-27, branch deleted). Released
  to production: **v1.8.0**.
  - Stated as the last code change rather than the literal `HEAD`, because a
    ledger update is itself a commit — quoting the head sha here guarantees this
    line is one commit stale the moment it lands. `git log --oneline -20` is the
    authority for the head; this line tells you what the last SUBSTANTIVE change
    was, which is the thing worth knowing.
- **⚠ Production is one release behind `main`, and the gap is now much bigger
  than migrations.** Open release PR
  **[#319](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/319)
  (v1.9.0)** is the only thing that ships it. Merging it publishes the release;
  the prod deploy then migrates and deploys.
  - **Migrations pending on prod: exactly Loadout Phase 0's four.**
    `20260720230030_data_sharing_consents.sql` also shows in the diff but is
    ALREADY applied (present at tag `persistence-v1.8.0`); only its comment header
    changed in #317, and `supabase db push` keys on version, not content, so it
    will not re-run. **Phase 1 added NO migration.**
  - **⚠ #319 now also carries Loadout Phase 1's engine and its two new
    endpoints** (`POST /workouts/:id/loadout/preview`,
    `GET /exercises/substitutes`), plus Phase E's eval scripts. It stopped being
    "the Phase 0 migration carrier" the moment #322 merged. Nothing on it is
    user-reachable — no mobile surface calls either endpoint yet, and `loadout`
    is gated on `premium_plus`, which is seeded `is_active = false` — but the
    Lambda will be serving them.
  - ~~**⚠ Phase 1's model path needs Haiku 4.5 in the PRODUCTION Bedrock
    account.**~~ **RESOLVED — Brad confirmed both model ids granted and complete in
    prod, 2026-07-27** (§ Ops / launch).
- `premium_plus` / `loadout_access` **are** already on prod (verified present at
  tag `persistence-v1.8.0`). The tier row is deliberately `is_active = false`.
- Feature state: coach mode complete; spec-19 Programs shipped; nutrition (incl.
  Snap AI) shipped; consent (spec-28) + read-audit shipped; coach↔client
  offboarding shipped; **Loadout Phase 0 (data model), Phase E (eval) and
  Phase 1 (adaptation engine) are ALL MERGED to `main`. Phase 2 (mobile athlete
  flow, with the Phase 3 scan inside it) is next** — it needs the design handoff
  at `~/Downloads/Any Gym/project/`.
- **Loadout's athlete flow is now COMPLETE end to end on the branch above** —
  entry card, collect, scan, manual picker, adapting, review with per-row swap,
  save / save-and-start, success, and saved-gym management in Profile. What
  remains before it is real: merge, and a device pass.
- **On `main`, Loadout is BACKEND-COMPLETE for the single-workout athlete flow,
  INCLUDING the equipment scan, and still has ZERO user-facing surface.** Phase 2's foundation
  (ports/adapters, the pure review-copy + save-path logic, the step machine) is
  **MERGED to `main`** (#326), but **no screen exists**, so nothing in
  `packages/mobile` yet calls the preview, the substitutes feed or the scan. The
  screens (T-2.2…T-2.9, T-3.4) are what make the feature exist for a user, and they
  are the NEXT slice — to be reviewed in a local dev build against the staging
  backend (Brad, 2026-07-27).

### Releasing an additive migration alongside an OFF re-seed — checked 2026-08-03

Brad asked, before releasing spec-26's three migrations to production, whether the
**already-shipped mobile build** would break. It does not, and the reasoning
generalises to any future additive migration, so it is recorded rather than
re-derived:

1. **Additive DDL is safe under migrate-then-deploy.** `production-deploy.yml`
   migrates BEFORE `sst deploy`, so the previous release's Lambda briefly serves
   against the new schema. `ADD COLUMN` / `CREATE TABLE` / `CREATE INDEX` are all
   fine there. A drop or rename is NOT, and still needs expand/contract across two
   releases.
2. **Drizzle's bare `select()` expands from the caller's OWN `schema.ts`,** so an
   old Lambda never names a column it does not know about. This is why the window
   is safe in the forward direction — and why the REVERSE (new code, old database)
   is the dangerous one.
3. **⚠ The wire shape is what actually matters to a shipped app, and an explicit
   DTO mapper is what protects it.** All four `foods` reads are bare `select()`, so
   the three new tag columns would have started appearing in API responses — except
   `toFoodDTO` maps field by field and does not include them. Every
   `subscription_tiers` read projects explicitly too, and `listActive()` omits
   `mealprint_access`. **When adding a column, grep for the DTO mapper, not just
   the query.**
4. **Denormalised macros are why a re-seed cannot rewrite history.**
   `nutrition_entries` stores `kcal`/`protein_g`/`carbs_g`/`fat_g` at write time,
   and `recipes`/`meals` totals are materialised on write — so refreshing ~144k
   catalogue rows from a newer OFF dump does not retroactively change anyone's
   logged days.

⚠ **ORDER: release first, then re-seed.** The seed script writes `allergen_tags`,
so running it before the migration lands fails with Postgres 42703 on every batch.
Harmless but wasted.

💡 A re-seed is not a novel operation — the daily OFF delta cron already upserts
these rows through the same code path. And if the cron fires mid-backfill from the
OLD Lambda, its `onConflictDoUpdate` set does not list the tag columns, so it
cannot null out work in progress.

## Verified facts

- SST 3.19.3 (Ion). Workspaces: `packages/` (api-utils, db, mobile, seed, web) +
  `microservices/core`.
- **Database is Supabase Postgres reached with `postgres.js` over TCP** — NOT
  Neon, NOT `neon-http` (that driver speaks Neon's proprietary HTTP protocol and
  produced opaque 500s here; never reintroduce it). Transaction-mode pooler on
  **:6543**, `prepare: false` mandatory for pgbouncer.
- Supabase projects: staging `nxkhlrvjxotyjulodxzk`, prod `opcvjypsoivaxerahbal`.
  (The old `dfeyebgdktfteqlacmru` is dead and 401s.)
- **Production migrations are AUTOMATIC**: `production-deploy.yml` runs
  `supabase db push --linked` (after a `--dry-run`) on `release: published`, and
  migrates **before** `sst deploy`. Do not hand-apply. Staging auto-applies on
  merge. ⚠ Migrate-then-deploy is only safe for **additive** migrations — a
  drop/rename leaves the old Lambda on the new schema for the deploy window and
  needs expand/contract across two releases.
- AWS profiles: `ess-dev` (dev/staging), `ess-prod` (production), both via the
  `ess-dev` SSO session. Dev account `111315405717`, prod `465891279888`.
- **Bedrock model access is PER-ACCOUNT and PER-MODEL.** Haiku 4.5 and Opus 4.6
  are granted in both; **Opus 5 is UNGRANTED in prod**. Staging green says nothing
  about prod. `eu.anthropic.claude-opus-4-6-v1` looks malformed (no `:0`) but is
  valid. **Never use a `global.` inference profile** — it routes outside the EU
  and breaks the DPIA's data-residency commitment.
- Mobile env source of truth = `packages/mobile/eas.json` `build.*.env`.
- Legacy mobile app (the port reference) at sibling path `../persistence-mobile/`.
- Slack progress channel `#brad-claude-agents` = `C0ATYL6T11V`.
- `specs/milestones/ROADMAP.md` § Phase status lags. This file + `git log` win.

## Active gotchas — these will bite

- **Turbo caches `typecheck` AND `test:unit`.** `supabase/migrations/**` is not an
  input to `@persistence/core#test:unit`, so editing a migration leaves a stale
  green. Run `TURBO_FORCE=true` on both before pushing. Cost two red CI runs.
- **The staging deploy runs `prettier --check .` over the whole tree**; the PR
  prettier job is change-scoped only. A green PR does not mean a green deploy.
- **`bun run test:unit` is NOT a typecheck.** Run `tsc` separately, always.
- **Never interpolate a JS array before a `::uuid[]` cast in a Drizzle `sql`
  template.** ``sql`${ids}::uuid[]` `` renders `($1, $2)` — a Postgres ROW
  constructor — and dies at execution: `cannot cast type record to uuid[]` with
  2+ ids, `malformed array literal` with one. Use the `uuidArray()` helper in
  `exerciseRepository.ts` (`ARRAY[$1, $2]::uuid[]`, still one placeholder per
  id). This 500'd Loadout's preview on device 2026-07-28, and two of the four
  call sites had carried the bug since 2026-04-20 without anyone noticing —
  the mobile exercise library filters locally from its SQLite cache and never
  sends `targeted_muscles_any`/`equipment_any`, so nothing had executed them.
  **A green render test is not proof:** `exerciseRepositoryLoadout.test.ts` had
  rendered the SQL via `PgDialect` and asserted the *broken* shape, pinning it.
  `exerciseRepositoryArrayPredicates.test.ts` now bans the paren form
  mechanically and exercises both arities.
- **`equipment_types.description` is in `schema.ts` but NOT in the live DB.** A
  bare `select()` 500s. Project columns explicitly. Same class of drift:
  `listActive()` on `subscription_tiers` must omit young columns.
- **`assertEntitlement`'s catch-all** — `if (feature !== "create_workout") return
  { allowed: true }` — means any new feature name added without an explicit
  routing line **silently allows everyone**, with no type error.
- **A Bedrock failure is logged nowhere**, and both AI surfaces collapse every
  non-429 error into "Couldn't estimate that — try rephrasing"
  (`QuickAddSheetContainer.tsx:267`, `SnapAISheetContainer.tsx:100`). If AI
  "mysteriously stops working", that is why. The fix exists on the **closed**
  branch `claude/ai-model-preflight` (HEAD `844fd01`, deliberately unmerged per
  Brad) — cherry-pick it, don't rebuild it.
- **`@persistence/core#test:unit` flakes under parallel load** — `returns 401 when
  unauthenticated` tests in `application/nutrition/ai/*` time out at vitest's
  5000 ms. Passes in isolation (99/99). Re-run a single-suite failure alone before
  chasing it.
- **`packages/web`'s Eden `treaty<CoreApi>` sits at TS's instantiation ceiling** —
  backend route changes can flip TS2589/TS2578 in web with no web file touched.
  Run a full-workspace typecheck.
- **Reusing a parameterised `sql` expression in SELECT + GROUP BY** gives
  different bind slots → Postgres 42803. Group by ordinal.
- **The mocked-`getDb` blind spot**: unit tests mock the DB, so SQL bugs ship
  green. Render the real `WHERE`/projection via `PgDialect` in a test.
- **⚠ A literal U+0000 in a `.tsx` file passes EVERY gate and breaks git.**
  Prettier, ESLint, Babel and `tsc` all accept it; git's binary heuristic then
  reports the file as `Bin 0 -> N bytes`, GitHub renders it as "Binary file not
  shown", and it cannot be 3-way merged or rebased. One reached a commit on the
  Phase 2 branch (an array-separator string) and only Inspector Brad caught it.
  Check with `file <path>` — "data" instead of "text" is the tell.
- **⚠ A NEW heavy container test suite needs `jest.setTimeout(15_000)`/`(20_000)`,
  and CI is where you find out.** Nine existing suites already set it
  (`ProfileContainer`, `ExerciseListContainer`, `SubscriptionSelectionContainer`…)
  because a case that mounts the real Tamagui provider + a React Query client +
  gorhom sheets costs ~200 ms locally and ~7× that on a runner sharing itself with
  459 other suites — past jest's 5 s DEFAULT. **The tell is the SUITE's duration,
  not "it passes in isolation"**: Loadout Phase 2's flow suite was 7.6 s locally
  and 50.76 s on CI. Two red runs were spent chasing individual tests before
  reading that number.
- **⚠ Testing Library's `fireEvent.press` honours `accessibilityState.disabled`,
  the device honours the `disabled` prop.** So a component carrying both — which
  it should — will always report one of them as a SURVIVING mutant, because each
  covers for the other in exactly one environment. Annotate rather than chase, and
  do not "simplify" by deleting one.
- **A store action named `use*` trips `react-hooks/rules-of-hooks` at every call
  site** ("cannot be called inside a callback"). `loadout-flow`'s were renamed
  `selectGym` / `selectEquipmentIds` for this. Don't name zustand actions `useX`.
- **Worktree cwd drifts mid-session** and edits land on the wrong branch. Prefix
  every tool path with the worktree path; re-check `pwd`. Never `git checkout --`
  a file with uncommitted work.

## Lessons learned

### ⚠ `bunx vitest` at the repo ROOT silently installs the LATEST vitest and invents failures

2026-08-04, and it cost a false bug report to Brad. There is **no `vitest` in the root
`package.json`** — it lives in the workspace packages (`scripts`, `microservices/core`,
`packages/web`, …), pinned at **2.1.9**. So `bunx vitest run scripts/__tests__/...` from
the root resolves vitest from the registry and runs **4.1.10**.

Vitest 4 changed how `new`-ing a mock behaves: it now CONSTRUCTS the implementation, so
`mockImplementation(() => ({...}))` on an arrow function throws *"is not a constructor"*.
`reconcile-stripe.test.ts` uses exactly that shape for `new Stripe(key)`, so **3 tests
"failed"** — and I reported them to Brad as a pre-existing regression in a script that
guards against DB errors being silently reported as COMMITTED.

**They were never broken.** Under the project's own runner all 116 pass:

```bash
cd scripts && bun run test:unit
```

⇒ **Always run a workspace's OWN test command** (`bun run test:unit`, or
`turbo run test:unit` from the root). If you reach for `bunx vitest`, you are testing
against a version this repo has never used. A second tell was there and I ignored it:
the first run printed *"Resolving dependencies / Saved lockfile"*, which a pinned local
binary would never do.

Related trap: `bunx vitest run scripts/__tests__/` also collects a duplicate copy from a
stale worktree at `.claude/worktrees/adoring-morse-78ba5f/`, so the same failure appears
twice and looks like six.

- **Commit with explicit pathspecs and inspect `git diff --cached --name-only`.**
  `git commit` takes the whole index — pre-staged WIP rides along (caused #159;
  nearly swept Brad's untracked `docs/app-store/` + `marketing/` twice since).
- **Mutation-test every new guard — it is the only thing that catches a test that
  cannot fail.** Repeat offenders: asserting a property of your own mock;
  asserting the mock's return instead of the SQL projection; using an error shape
  the driver never produces; an assertion both branches satisfy.
- **A default standing in for "not applicable" is a value that cannot fail.** An
  eval metric returned `1` for plans with nothing to measure and was averaged in,
  misstating three published figures. Use `null`.
- **When catching a Postgres error by SQLSTATE, walk `.cause`** — Drizzle puts the
  code there, not on the thrown error. A duplicate-name 500'd instead of 409'ing.
- **If a doc quotes a measurement, ship the command that regenerates it.**
  Hand-derived figures drift from the data (a cost table used the wrong
  denominator).
- **Deciding a spec question means sweeping every doc that assumed the old
  answer** — flipping D7 left five surviving contradictions, the worst in the
  section another spec mirrors. Grep for the old premise; don't just add the new
  section.
- **When de-claiming a feature, trace every channel it reaches the user through**
  — the same string lived in an unreachable code branch, hardcoded JSX, and a
  seeded DB `description` column that TypeScript cannot reach.
- **Don't take a single Inspector Brad sweep at face value on a "this doesn't
  exist" claim** — grep for the endpoint. One sweep wrongly flagged a shipped
  feature as unbuilt.
- **Cap Inspector Brad at two sweeps + one CLOSED verification pass** ("confirm
  these N items, findings only"). Five open-ended sweeps on one PR burned a large
  share of a context window.
- **"Passes in isolation" diagnoses nothing on its own.** It is true of a
  load-sensitive assertion, a suite over its time budget, AND a genuine race —
  so it cannot distinguish them, and treating it as an all-clear cost two red CI
  runs on the Phase 2 PR. Both real causes were only visible in numbers next to
  it: a two-round-trip chain racing `waitFor`'s 1 s default (which was hiding a
  real UX wart — a deleted row reappearing until the server answered), and a
  suite at 50 s on CI versus 7.6 s locally.
- **A mutation surviving has three possible causes, and only one is a test gap.**
  Either the test is missing (write it), or the branch is genuinely dead (delete
  it), or two layers legitimately guard different channels (annotate it). The
  Phase 2 sweep hit all three; guessing wrong in either direction costs real
  quality — a test that cannot fail, or a deleted safety net.
- **Ask recon agents for conclusions with `file:line` pointers**, not quoted code.

## Open items

### DECIDED by Brad 2026-07-27 — Loadout Phase 1. Do not re-raise.

Swept through code, `infra/api.ts`, `requirements.md` AC-10.2 and `tasks.md`
T-1.9 — no doc still describes these as open.

- **Re-map daily ceiling = 30/day.** `AI_LOADOUT_REMAP_DAILY_LIMIT` is no longer a
  placeholder. At $0.0057/adaptation that is ~$0.51/user/month at realistic use and
  ~$5.13 if an abuser consumes the lot, against £29.99 — abuse control, not unit
  economics, and deliberately generous because the bad failure is a real athlete
  hitting it mid-session.
- **Re-map retry = keep `createWithRetry`** (12 s × 2). The retry path is only
  reached after an actual first failure, where a ~24 s worst case beats failing
  outright. ⚠ **NOT abandoned:** the single ~20 s attempt still has to be built for
  the scan (T-E1.6), and this decision can be revisited once that harness exists
  and is measured.
- **A Bedrock failure stays a 503** — no silent fallback to the § 6.2 ranker.
  Ranker-only output is what the bake-off rejected 4-50 (`Barbell Deadlift → Atlas
  Stones` in a bands-only context), so a visible outage beats a quietly worse plan
  under a Premium+ badge.
- **Equipment-scan ceiling = 6/day** (Claude recommended, Brad accepted
  2026-07-27 — "go with your recommendation, calculated against all costs from one
  user vs their subscription"). NOT design § 8.1's proposed 10, and the 10's
  reasoning was the flaw: it was analogised from Mealprint's daily-use surfaces,
  but **a scan is a once-per-GYM action** because `saved_gyms` persists it. At
  $0.0272/scan, 6/day is ~$4.90/user/mo worst case — parity with the re-map's
  $5.13, so both Premium+ AI surfaces together are ~$10/mo against ~$32 net.
  10/day would have been $8.16 for one endpoint. The asymmetry with the re-map's
  30 is deliberate: hitting this cap blocks no workout (AC-2.1/AC-2.2 are the
  floor, not fallbacks), whereas the re-map has no alternative path. Revisit if
  § 8.1's 640 px downscale is ever measured.

### ⚠ OPEN BRAD DECISION, GATES PRODUCTION — how coaches get Premium+ (2026-08-03)

**Brad, 2026-08-03: "premium plus needs reviewing on how we give it to coaches,
alongside the ability to train as we have a bit of a pricing dilemma here (maybe
we sell it as a way to upgrade their membership), but before we go live in
production with this, we need review this approach."**

A **go-live gate**, not a background nicety — and it must be decided as ONE
question rather than per-feature, because the two adaptive-suite flags currently
answer it in opposite directions:

| flag | premium_plus | trainer tiers | decided by |
| --- | --- | --- | --- |
| `loadout_access` | ✅ | ✅ all three | Brad 2026-07-27, "live with it for now" |
| `mealprint_access` | ✅ | ❌ none | Claude 2026-08-03, this slice |

Neither is obviously right, which is the dilemma:

- **Granting trainer tiers the suite** (Loadout's answer) means a coach gets at
  £14.99 what an athlete pays £29.99 for. `individual_trainer` is already the
  most cost-exposed tier at ~212 % of net at saturated ceilings; adding
  Mealprint's ~£7/mo would make the worst tier materially worse.
- **Withholding it** (Mealprint's answer) is coherent on cost and on scope — no
  coach surface exists in v1 — but coaches ARE athletes too, and telling a paying
  coach to buy a second consumer subscription to plan their own eating is a bad
  product answer. It also breaks the "role beats feature" upsell rule and needed
  `PREMIUM_PLUS_ONLY_FEATURES` so they are not sold a tier that stays locked.

**Brad's own steer is the third option: sell it as an UPGRADE to their coach
membership** — a coach add-on rather than folding the suite into the trainer tiers
wholesale. Nothing is built for that, and it is worth recording what it would
need before it can be costed: a purchasable coach-facing SKU in ASC +
RevenueCat, a catalog representation (either new tier rows like
`individual_trainer_plus`, or a separate entitlement the webhook grants alongside
a trainer tier), and a decision on whether Loadout Phase 4's coach programme
adaptation rides on the base trainer tier or on the upgrade.

⚠ **Do not flip `premium_plus.is_active` (T-P0.10) before this is settled.** The
paywall's tier set and the coach upsell path both depend on the answer, and
repricing or re-scoping after real subscribers exist is the expensive version.

⚠ **Nothing shipped is hard to change** — both flags are catalog columns and the
upsell is one set in `assertEntitlement`. Deferring the decision is cheap;
shipping the wrong one to paying users is not.

### ⚠ The Lambda timeout was 20s, not 30s — FIXED, and it had bitten Snap AI already

**`coreAPI.route("$default", …)` set no `timeout`, and SST defaults a function to 20
seconds** (`.sst/platform/src/components/aws/function.ts` — `timeout ?? "20 seconds"`).
Every AI adapter comment in the repo was budgeting against the **30 s API Gateway
integration ceiling**, which was never the binding constraint. Found by Inspector
Brad on the Loadout Phase 2/3 sweep; `infra/api.ts` now sets
`timeout: "29 seconds"` explicitly.

Two consequences, and the second is the one that costs money:

- **`createWithRetry` is 2 × 12 s = 24 s, so on the Snap AI photo path the RETRY
  could never finish** — the function was killed ~8 s into the second attempt. That
  is a **pre-existing latent bug on `main`**, not something Loadout introduced.
- **A Lambda hard-kill does not run the handlers' `finally` blocks**, so **no
  `ai_usage_log` row was written for an inference Bedrock had already performed and
  billed.** The request escaped the per-user daily ceiling entirely. At $0.0272 a
  scan that is the most expensive failure mode in the feature.

⚠ **Do not lower that route timeout without re-deriving `CLIENT_TIMEOUT_MS` and
`EQUIPMENT_SCAN_TIMEOUT_MS`** — both docstrings now say so.

### ⚠ Daily AI ceilings are not concurrency-safe — recorded, deliberately unfixed

`countForUserToday` reads BEFORE the inference and the usage row is written after,
so N requests inside that window all see the same count and all proceed: ~100
parallel POSTs at count 0 yield ~100 inferences. On the scan that is ≈$2.72 in one
burst against a ceiling meant to bound $4.90/month.

**Left as-is on purpose.** This is the #156 pattern that **all seven** AI endpoints
share, and making one transactional would leave it enforcing a different contract
from its six siblings. The real fix belongs in `AiUsageLogRepository` for all of them
at once — a reserve-then-reconcile row, or a conditional insert. Exposure needs a
deliberate parallel burst from an authenticated, entitled, paying account.

### 🔵 TIER + PRICING RESTRUCTURE — Brad's decisions 2026-08-04, numbers PROPOSED

> ### ⚠⚠ READ THIS BEFORE ANY NUMBER BELOW — `specs/29-subscription-restructure/` IS NOW CANONICAL
>
> Brad approved two changes late on 2026-08-04 that invalidate figures in the
> sub-sections below. **The spec triplet has them right; this section has them wrong.**
>
> 1. **Apple commission is modelled at 30 %, not 15 %.** Brad applied for the Small
>    Business Program and it was **NOT approved**. Decision: model everything at 30 %
>    so the numbers stay good if we never get in, or later fall out. ⇒ § "Apple takes
>    15 %, not 25 %" below is **superseded** — its net-revenue figures are ~21 % too
>    high, and every "% of net" derived from them is too low.
> 2. **Premium → £14.99/mo** (annual £124.99). ⇒ § "Premium: HOLD £12.99" below is
>    **reversed**. The reason it flipped is (1): £12.99 at 30 % nets $11.43, which is
>    less than that tier's own worst-case AI spend.
> 3. **Budget rule is `max(3.5 × typical, 33 % of net)` capped at 40 % of net**, over a
>    **rolling 30-day** window. ⇒ § "Pooled AI budget — VALIDATED at 33 % of net" is
>    superseded; recompute from `specs/29-subscription-restructure/design.md` § 2.
>
> **A finding I first OVERSTATED, corrected by Brad:** Start Up Coach is the one tier
> where the 40 % cap binds before the 3.5× usage floor is reached — but at **3.3×, a 6 %
> shortfall**, not the 2.9× I first reported. The 2.9× priced it with the endpoint set
> of the LIVE `individual_trainer` row, which has `loadout_access = true`; the PROPOSED
> Start Up Coach carries **no suite** — six endpoints, not nine. ⇒ **Accept 3.3× and
> record it; do not reprice the tier for this.** spec-29 AC 2.3a.
>
> ⚠ The real consequence of "no suite at the entry rung" is that it **REMOVES Loadout
> from `individual_trainer`**, which holds it today. Free (nothing is purchasable) but
> it is a takeaway, and `TIER_GRANTS_LOADOUT` in `useLoadoutGate` grants all three
> trainer tiers — the client mirror must move with the catalogue or the gate will
> disagree with the server.
>
> **⚠ 4. VAT — added 2026-08-04, and it is the LARGEST error the model has had.**
> Brad asked whether prices should be adjusted now so VAT can be baked in later. They
> should — but the reasoning is the reverse of the question. **Apple is the merchant of
> record on IAP: it deducts VAT before commission, whether or not we are VAT
> registered.** Being under the £90k threshold does not help, because the liability on
> that consumer sale is Apple's — nothing to defer, nothing to reclaim.
> `scripts/ai-cost-model.ts` had **no VAT term at all**, so every net figure it or this
> file ever produced was **~17 % too high**. Now fixed (`IAP_VAT_RATE`) with a test.
> Premium £14.99 nets **$10.99**, not $13.19. Premium+ £29.99 nets **$22.00**.
>
> ⇒ **RESOLVED by Brad, 2026-08-04: Premium → £16.99, Start Up Coach → £18.99.**
> Every tier now clears the 3.5× floor with nothing capped (3.50×–9.56×). ⚠ I had
> recommended HOLDING Premium at £14.99 on a MyFitnessPal-£9.99 comparison; **Brad
> corrected the premise** — MFP Premium offers no AI barcode/photo logging at all, so it
> is not like-for-like and the £9.99 anchor was not a real ceiling. Annuals: Premium
> £139.99, Start Up Coach £189.99 (⚠ its old £149.99 would have been 34 % off at the new
> monthly — deeper than the consumer discount, by accident).
>
> ⚠ **The one price change to make NOW: quote the WEB tiers "+ VAT".** That rail is the
> only place VAT genuinely is deferrable (we are MoR, below the threshold) — and quoting
> VAT-inclusive there turns registering later into a silent 16.7 % cut on every existing
> contract. B2B buyers expect ex-VAT and reclaim it, so the label is free.
>
> **The biggest lever is not a price at all** — spec-29 **C5**. `recipe_extract` on
> Opus is $0.0355/call: **55 % of Premium's entire worst case** and 44× the cheapest
> endpoint. On a cheaper vision model it is ~$0.007 and most of the margin problem,
> including AC 2.3a, dissolves. Run it in Phase 0 alongside C2.

**Supersedes the § below where they disagree.** Brad opened this to settle how the
adaptive suite (Loadout + Mealprint + the coming programme import and AI workout
generation) is priced across athlete and coach personas. Nothing is purchasable yet
— **no ASC products are live**, so every price and tier name below can still change
with zero grandfathering. That window closes at launch.

#### Decided by Brad

1. **Coaches get Mealprint access.** Structure coach tiers so they move with BOTH
   client count and features, not client count alone.
2. **Loadout + Mealprint stay Premium+-only on the CONSUMER track.** Metering them
   into Premium is rejected — it makes Premium+ feel lesser.
3. **⚠ A 3/day Mealprint allowance on Premium was proposed and REJECTED, and the
   reason generalises:** metering only converts if the median user hits the cap. At
   ~2/day typical use a 3/day allowance converts nobody and spends the feature's
   exclusivity for nothing. **Do not re-propose a small daily allowance as an
   upgrade lever.**
4. **AI ceilings are a BACKEND FAIL-SAFE, never an advertised product quota**, and
   should be a TOTAL per-user budget rather than a per-feature one — a user should
   not have to care what each feature costs. See the pooled-ceiling design below.
5. **Programme import belongs to athlete Premium+ as well as the coach tiers** — an
   imported programme is just a collection of workouts, so it is athlete-shaped too.
6. **`individual_trainer` → display name "Start Up Coach"**, plus a suite-bearing
   "Start Up Coach +". ⚠ See the rename hazard below — change `display_name`, NOT
   `tier_name`.
7. **AI workout generation is a FUTURE Premium+ addition** built on top of Loadout
   and Mealprint. It is not in scope now, and it is the justification for a future
   price rise rather than a current one.

#### ⚠ The pooled cost ceiling — the structural fix

**Per-feature ceilings make the worst case ADDITIVE**: it is the sum of 9 (soon 12)
independent daily caps, which is the entire reason every tier looks underwater at
saturation. A single **cost-weighted daily budget per tier** makes the worst case a
number you CHOOSE.

- Weight by COST, not call count. The endpoints differ ~44× ($0.0008 ingredient
  resolve vs $0.0355 recipe extract), so a pooled *call* count would let a user
  spend the whole budget on the dearest endpoint. `scripts/ai-cost-model.ts`'s
  `costPerCall` is already the function needed, and `ai_usage_log` already records
  per-inference rows to sum.
- **KEEP the per-feature ceilings as a secondary bug-guard**, raised so the pool is
  what normally binds. Defence in depth: the pool protects margin, the per-feature
  caps stop one runaway client loop draining a whole day's budget. Deleting them
  would make a single retry bug a full outage of every AI surface.
- Never advertised. Sized so a real user does not reach it.

Sizing is a dial with an explicit trade-off (Premium, net $13.88/mo, typical
$0.047/day):

| Pool as % of net | Premium $/day | × typical | worst-case gross margin |
| --- | --- | --- | --- |
| 20 % | $0.093 | 2.0× | 80 % |
| 25 % | $0.115 | 2.4× | 75 % |
| **33 %** | **$0.153** | **3.3×** | **67 %** |
| 50 % | $0.231 | 4.9× | 50 % |

**Recommended 33 %.** 3.3× typical daily spend is generous for a real user and
guarantees a 67 % gross margin against a determined abuser — against today's 91 %
worst case (9 % margin) or Premium's current 167 % (negative).

#### Coach brackets — the 2 → 30 gap is genuinely anomalous

Reviewed against ABC Trainerize (Aug 2026, USD, monthly): Basic free/1 client ·
Grow $9/2 · Pro 5 $23 · Pro 50 $120 · Pro 200 $199+ · Studio Plus $248/location for
500–1,000. **Their granularity is concentrated in the 5–50 client band** — exactly
where Persistence has nothing between 2 and 30.

⚠ **The finding that matters most: Trainerize charges $20–45/mo EXTRA for the
nutrition add-on** ($20 on Grow/lower Pro, $45 on Pro 30–200). Persistence bundles
AI nutrition. So like-for-like at 30 clients, Trainerize is ~$85 + $45 = ~$130
(~£102) against a proposed £89.99. **The coach ladder is UNDER-priced relative to
the market, not over-priced** — which is where the headroom is, and it is not on
Premium+ (see below).

#### ~~PROPOSED tiers~~ — TABLE REMOVED 2026-08-04, see `specs/29-subscription-restructure/design.md` § 1

> ⚠ The ladder that was here was an **earlier draft** and had already diverged from the
> spec on three rows (it had Studio at 30 clients in-app; the spec has Coach Pro £99.99
> at 30 as the top IAP rung, and Studio £179.99/75 as WEB-only). Two divergent ladders
> in one repo is precisely the drift that made the cost figures go stale twice, so the
> copy is deleted rather than corrected. **One ladder, in the spec.**
>
> What still holds from the reasoning that produced it: the middle rungs are where money
> was being left; Enterprise leaves the self-serve ladder; client counts mirror
> Trainerize's own rungs so a coach can compare; 30 clients is the top in-app rung.

⚠ **REVISED 2026-08-04 after Brad supplied the Trainerize add-on screenshots** (see
the competitive block below). Two changes from the first draft: the MIDDLE rungs went
up — that is where the most money was being left — and Enterprise left the self-serve
ladder. Client counts now mirror Trainerize's own 5/15/30/100 rungs so the comparison
is legible to a coach evaluating both.

The suite/no-suite split exists at **entry only** — that is the one price point where
it bites (a pure coach should not pay for AI they will not use), and above it a
professional coach will want the suite anyway.

⚠ **Premium+ should NOT be raised on the current feature set.** £29.99 = **$38.09**
at $1.27/£, against Ladder and Juggernaut AI at $29.99–34.99 — Premium+ is already
the most expensive in its comparable set in dollar terms. Raise it when AI workout
generation ships, not before.

#### ⚠ RENAME HAZARD — change `display_name`, never `tier_name`

`RC_ENTITLEMENT_IDS` in `revenuecat/entitlements.ts:16-22` **are the tier_names**,
and `user_subscriptions.tier_name` is an FK to `subscription_tiers.tier_name`. So
renaming the key is a cross-system change (DB rows + RC entitlement ids + ASC
product mapping) for **zero product benefit** — the user only ever sees
`display_name`. Keep `individual_trainer` as the key and display "Start Up Coach".
The last tier rename (`20260526120000_simplify_tier_model.sql`) needed a
copy → migrate-FKs → delete dance; do not repeat that voluntarily.

#### Every place a tier change has to land

1. `subscription_tiers` catalog row — migration.
2. **App Store Connect** — a subscription product per tier per billing cycle.
3. **RevenueCat** — entitlement id + offering/package mapping.
4. `revenuecat/entitlements.ts` — `RC_ENTITLEMENT_IDS` **and** `TIER_RANK` (rank
   decides which entitlement wins when RC reports several — insert correctly).
5. `packages/mobile/src/domain/services/purchaseOfferings.ts` —
   `tierFromProductId`'s substring ladder (⚠ order-sensitive: longer names first,
   as `premium_plus` must precede `premium`) and `MONTHLY_ONLY_TIERS`.
6. `IOSPurchaseFlowPresenter.tsx:200-249` — the trainer rail is a **hardcoded
   allow-list** `["individual_trainer","small_business","medium_enterprise"]`. New
   coach tiers are invisible until added here.
7. `assertEntitlement.ts` — `nextTrainerTierUp` upgrade ladder.
8. `useLoadoutGate.ts` / `useMealprintGate.ts` — hardcoded tier→boolean Records
   (they mirror the migrations because `/subscriptions/me` projects neither column).
9. Seed-guard tests: `subscriptionTierSeed.test.ts`, `premiumPlusTierMigration.test.ts`.

#### ⚠~~Apple takes 15 %, not 25 %~~ — SUPERSEDED 2026-08-04: model at **30 %**

> Small Business Program applied for and **NOT approved**. Every net figure in this
> sub-section is ~21 % too high. Canonical: `specs/29-subscription-restructure/`.

`net $/mo` in the cost model is already `gross × (1 − Apple) × (1 − RevenueCat)`, so
every margin figure here is AFTER the storefront cut. The rate is **15 %** (Small
Business Program, applied and confirmed 2026-07-25 —
`marketing/FUNDING_AVENUES.md:39-41`) plus RevenueCat 1 %.

Worked example, Start Up Coach at £14.99: gross $19.04 → net **$16.02** → AI budget
46 % = $7.37 → **$8.65 left = 54 % of net, 45 % of gross** at full saturation, and
~75 % of gross at typical use.

⚠ **Crossing $1M/yr in proceeds removes Small Business Program eligibility and Apple
reverts to 30 %** — ~18 % less net revenue on an unchanged price. Growth triggers it,
so it is a planning scenario, not a tail risk. Now modelled: `tierCost` takes an
injectable commission and the report prints IAP-now / IAP-past-$1M / web per tier.

**This is also the strongest argument for the split rail, and the single-commission
model was hiding it:** Stripe's ~3 % does not scale with revenue, so the web rail's
advantage over IAP roughly DOUBLES past the threshold — 13 points today, 27 after.

#### ~~Premium: HOLD £12.99 monthly~~ — REVERSED 2026-08-04: Premium → **£14.99**

> Flipped by the 30 % commission finding above. The ANNUAL conclusion in this
> sub-section still stands (~30 % off ⇒ £124.99); only the monthly reversed.

Brad asked whether £12.99 is too cheap. **It is not, and it should not move.**
MyFitnessPal Premium in the UK is **£9.99/mo** — so Premium is already ~30 % ABOVE
the category price anchor most users carry, while including AI photo/free-text food
logging that MFP puts in a higher tier. Raising it to £14.99 would put us 50 % over
MFP on the volume tier, which is the one place price sensitivity actually bites
(Free → paid conversion is far more elastic than Premium → Premium+).

⚠ **The real gap is annual.** MFP is **£49.99/yr** (58 % off their monthly); ours is
£129.99 (16.7 % off — the "2 months free" formula, 10× monthly, applied to every
tier). On annual we are **2.6× MFP**. Annual prepay is the strongest lever available
for cash flow and churn, and a 16.7 % discount is too shallow either to compete or to
drive the switch. **Proposed: deepen the consumer annual to ~30 % off** (Premium
≈ £109.99, Premium+ ≈ £249.99) and drop the universal 10× rule. Not MFP's 58 % —
that is an acquisition loss-leader — but competitive.

This supersedes the "£1 = every paid tier offers annual ≈ 2 months free" line in
`marketing/WEBSITE_PRICING_SPEC.md` § intro.

#### ~~Pooled AI budget — VALIDATED at 33 % of net~~ — RECOMPUTED 2026-08-04

> Rule is now `max(3.5 × typical, 33 % of net)` capped at **40 %**, over a **rolling
> 30-day** window. Table: `specs/29-subscription-restructure/design.md` § 2. Brad's
> headroom condition (D9) IS met on call count (~8/day typical vs ~27/day allowed on
> Premium) — but on COST MIX only because the window is monthly, not daily.

Brad's condition was that the budget beat typical usage with room for heavier users.
It does, at every tier. Typical is $0.047–0.066/day (cost-model median column):

| Tier | £/mo | net $/mo | budget $/mo | budget $/day | × typical |
| --- | --- | --- | --- | --- | --- |
| Premium | 12.99 | 13.88 | 4.58 | $0.153 | **3.3×** |
| Premium+ | 29.99 | 32.05 | 10.58 | $0.353 | **6.4×** |
| Start Up Coach | 14.99 | 16.02 | 5.29 | $0.176 | **2.9×** |
| Start Up Coach + | 34.99 | 37.39 | 12.34 | $0.411 | **6.7×** |
| Coach | 59.99 | 64.08 | 21.15 | $0.705 | **11×** |
| Studio (web) | 109.99 | 135.42 | 44.69 | $1.490 | **24×** |

What the TIGHTEST budget buys, per day, at Start Up Coach's $0.176: 4 recipe extracts
**or** 11 Snap photos **or** 88 free-text estimates **or** 29 coach summaries. A
5-client coach doing four recipe extractions *and* eleven food photos every day is not
a real usage pattern. Premium at $0.153/day: five photo-logged meals costs $0.078 —
51 % of budget, so a heavy legitimate day still has headroom.

⚠ **This whole sub-section is the 15 %-commission, £12.99-Premium draft — superseded.**
Canonical table: `specs/29-subscription-restructure/design.md` § 2. Two errors in it
worth naming so they are not re-derived: every net figure assumes Apple 15 % (now 30 %),
and Start Up Coach's 2.9× priced the LIVE `individual_trainer` endpoint set rather than
the proposed no-suite one (corrected to 3.3× — see AC 2.3a).

#### 🔴 DO NOT EXECUTE `specs/stripe-rail-removal/` — the rail is the coach-tier plan

**The Stripe rail is still live and it is now load-bearing again.** `/stripe/webhook`
is mounted at `microservices/core/src/api.ts:270`, and the handler, `reconcile`,
`stripeIdempotency`, `subscriptionState` and `alerts` are all intact. Only the
**mobile** PassKit / in-app-payments path was removed (PR #336, App Store Guideline
2.1) — the backend rail survived that and was subsequently parked for deletion.

Deleting it would destroy the enabler for the highest-margin part of the business,
and rebuilding a subscription rail with webhook idempotency and reconciliation is
months of work already paid for.

**The split-rail plan (Brad's question, 2026-08-04 — "am I cutting my nose off by
putting everything through RevenueCat"):**

- **Consumer tiers via Apple IAP.** At £12.99–29.99 these are impulse purchases and
  the ~16 % (Apple 15 % + RevenueCat 1 %) buys one-tap Face ID conversion.
- **Coach tiers via web/Stripe.** At £109.99/mo Apple takes £16.50/mo = **£198/yr
  per coach**; at 100 coaches, **£19,800/yr**.

⚠⚠ **CORRECTED 2026-08-04 — the split is NOT "consumer vs coach". Guideline
3.1.3(c) draws the line at ORGANISATION vs SINGLE USER, and a solo coach is a
single user.**

The three candidate carve-outs, read against the actual guideline text:

- **3.1.3(b) Multiplatform Services** — may allow access to items bought on your
  website *"provided those items are also available as in-app purchases within the
  app."* Parity required, so it saves nothing unless the user chooses web.
- **3.1.3(f) Free Stand-alone Apps** — companion to a paid web tool, *"provided there
  is no purchasing inside the app."* **Does not apply**: Persistence sells consumer
  tiers by IAP, so it is not a free stand-alone app.
- **3.1.3(c) Enterprise Services** — *"If your app is only sold directly by you to
  organisations or groups for their employees or students … you may allow enterprise
  users to access previously purchased content or subscriptions. **Consumer,
  single-user or family sales must use in-app purchase.**"*

⇒ **A solo PT buying for themselves and five clients is a single-user sale and must
use IAP.** The compliant line therefore sits partway UP the coach ladder, where the
buyer genuinely becomes an organisation:

| Rail | Tiers | Basis |
| --- | --- | --- |
| **Apple IAP** (15 % + 1 %) | Premium, Premium+, Start Up Coach, Start Up Coach +, Coach | single-user sales — 3.1.3(c) requires it |
| **Web / invoice** (~3 %) | Studio, Studio Pro, Enterprise | sold to gyms, studios, clinics, teams — organisations under 3.1.3(c) |

**This is exactly why merging the coach platform with B2B is the right call (Brad's
own suggestion): 3.1.3(c) tells us WHERE the merge line sits.** Studio and above are
positioned and sold as organisation products — multiple trainers, a business buyer,
invoice or web checkout — which is the same rail § 3's B2B plan already specifies
("manual invoice — no in-app purchase, no card entry in v1").

Also true, and separate: UK link-out is not permitted yet (the CMA gave Apple
Strategic Market Status; conduct requirements expected within ~12 months; the EU has
the External Purchase Link Entitlement at 17 %, or 15 % within 7 days of a tap). So
there must be **no purchase CTA and no link-out for the web tiers anywhere in the
app** — the in-app coach surface says "manage your plan on the web", nothing more.

⚠ **This is my reading of guideline text, not advice, and the downside is a 3.1.1
rejection on a product that has already been rejected twice (2.1 PassKit, 4.0 Apple
logo). VERIFY with App Review before building** — pre-submission questions are free,
and getting a written answer on "may a studio subscription be sold off-app while
consumer tiers use IAP" is worth the week it costs.

The arbitrage worth knowing: **web pricing can UNDERCUT and net the same.** £109.99
via IAP nets £93.49; to net that on Stripe at ~3 % you need charge only **£96.99** —
below Trainerize's ~£102 equivalent, same money retained.

#### Competitive data — ABC Trainerize, from Brad's screenshots 2026-08-04

Their ladder is **Pro 5 / 15 / 30 / 50 / 100 / 200** (confirmed by the add-on
tiering "Pro 5, 15" and "Pro 30 to Pro 200"), against our two rungs.

⚠ **Their "Advanced Nutrition Coaching" add-on IS Mealprint Phase 2/3** — 7-day meal
plans, shopping lists, 2,400 recipes, custom recipes — at **$20/mo (Grow, Pro 5/15)
and $45/mo (Pro 30–200)**, included only in Studio. **And it is not AI**: it is a
recipe-database template planner. Mealprint generates against actual remaining macros
from real product data, so we are building the strictly better thing and pricing it
below the lesser one. Other add-ons: Business $25/mo, Video Coaching $10/mo, Custom
Branded App $169 one-time.

All-in cost for a working coach (base + Advanced Nutrition only, at $1.27/£):
5 clients ≈ £34 · 15 ≈ £51 · 30 ≈ £102 · 50 ≈ £130 · 200 ≈ £192 · Studio Plus £195
for 500–1,000 with every add-on included.

⇒ **Enterprise should LEAVE the self-serve ladder.** At 500 clients Trainerize is
£195 all-in; £299.99 through Apple cannot win that. § 3's B2B plan is already manual
invoice — let anything above ~100 clients be invoiced and stop competing on that rung.

#### Still open

- **Coach entry £14.99 — SIGNED OFF (Brad 2026-08-04).** Pooled budget at 33 % —
  SIGNED OFF, conditional on beating typical usage, which it does (table above).
  Split rail — SIGNED OFF in principle, subject to the App Review verification above.
- Remaining: the deeper annual discount (~30 %); whether Start Up Coach needs a
  bespoke pooled percentage at 2.9×; programme-import ceiling (needs the ROADMAP § 5.3 Phase-0 eval first — it will be
  the most expensive endpoint in the app at an estimated $0.10–0.20/import).
- **`AI_RECIPE_DAILY_LIMIT` should become MONTHLY, not smaller.** Recipe extraction
  is bursty-then-dormant (digitise ten recipes one evening, none for a month); a
  daily cap either throttles the legitimate burst or permits the abuse. 60/month
  allows the burst and takes the worst case $12.78 → $2.13. Same shape for programme
  import. This supersedes action 3 in the § below ("12 → ~4").

### ⚠ Pricing vs AI cost — three tiers are theoretically underwater (2026-07-27)

**Run `bun run scripts/ai-cost-model.ts` for the live table. Do not quote figures
from here — quote the command.** The last time this was answered in prose
(2026-07-05, "~£7.30/mo worst case vs £12.99") it went stale twice without anyone
noticing, which is why it is now a tested script (`scripts/ai-cost-model.ts`, 34
tests) with the assumptions declared at the top.

At every reachable ceiling, every day, for 30 days — against net revenue (Apple
15 % Small Business + RevenueCat 1 %, £1 = $1.27):

- **`individual_trainer` (£14.99) is the MOST exposed tier at ~212 % of net.** Cause:
  `20260725194527_premium_plus_tier` granted `loadout_access` to all three trainer
  tiers, so a coach gets Loadout at £14.99 while an athlete pays £29.99 for it.
  **DECIDED by Brad 2026-07-27: LIVE WITH IT for now.** Loadout is a **Premium+**
  feature by intent; the trainer-tier grant is an accepted constraint, not the
  design. Coaches will eventually need *some* route to it (Phase 4 adapts a client's
  programme, which cannot work without one) but that is its own slice, and coaches
  are not expected to use the athlete flow normally. **Do not "fix" the migration**,
  and do not re-raise this as a cost finding — it is a known, accepted gap.
- **`premium` (£12.99) is ~167 %**, and **Loadout is not why** — it cannot reach
  either Loadout endpoint. **~55 % of its exposure is ONE endpoint: Recipes AI photo
  extraction** at 12/day × ~$0.0355, the most expensive call in the app. Nobody
  extracts 12 recipes from photos a day; that ceiling is the loosest thing we ship
  relative to its unit cost. Cutting it to ~4/day would halve the tier's worst case
  and cost no real user anything.
- **`premium_plus` (£29.99) is ~104 %** — i.e. the tier that adds the most AI is the
  *least* over-exposed of the three, because the price rises 2.3× while the added
  cost is ~$10. **The two Loadout surfaces total ~$10.03 and are the only MEASURED
  figures in the table.**
- `small_business` (50 %) and `medium_enterprise` (13 %) are comfortable.
- **TYPICAL use is 5–11 % of net on every paid tier (~$1.40–1.83/mo).** So none of
  this is a live margin problem — it needs a determined abuser hitting six or seven
  endpoints daily for a month while paying. It is a tail-risk and pricing-coherence
  finding, not an incident.
- **Infrastructure is negligible**: ~$185/mo fixed (Supabase/AWS/Expo/Sentry) plus
  ~$0.02/user marginal → **$1.87/user at 100 subscribers, $0.20 at 1,000, $0.04 at
  10,000.** Serving requests is not what this platform costs; AI inference is.

**⚠ SIX OF THE EIGHT UNIT COSTS ARE ESTIMATES.** Only the re-map ($0.0057) and the
scan ($0.0272) were measured against real Bedrock calls (Phase E). The nutrition and
Recipes AI figures are derived from declared token profiles, and **those surfaces are
the larger half of every exposed tier's total** — so the two headline percentages
above rest mostly on guesses. Also: the prices used are **Anthropic list, not
Bedrock partner prices**, which the eval itself flagged as unchecked.

Actions, in order of value:

1. **Measure the nutrition + Recipes AI unit costs** — from `ai_usage_log` (it
   already records per-inference byte sizes and duration; token counts would need
   adding) or off the AWS bill. Until then no tier's number is quotable.
2. **Decide the `individual_trainer` × `loadout_access` question** (Brad).
3. **Consider `AI_RECIPE_DAILY_LIMIT` 12 → ~4.**
4. **Register `AI_RECIPE_ESTIMATE_DAILY_LIMIT` in `infra/api.ts`** — it is currently
   unset and silently uses its code default of 30, so it is invisible to a cost
   audit of the env block where every other ceiling lives.
5. **Check Bedrock's actual prices** against the Anthropic list prices assumed.

### Brad's decisions — Loadout (spec-21), still open

- **Programme cap** — 120 workouts stands, but its rationale changed (it is now
  120 model calls, ~5 min, ~$0.69, not "nearly free").
- **Target transform** (`4×4-6 → 3×12-15` when the kit cannot load a strength
  row) — spec it as its own slice, or accept flag-only for v1 (AC-3.5b ships the
  flag either way).
- **Does the equipment scan still ship inside Phase 2**, or split so the re-map
  lands on measured ground first? (`requirements.md` § Open sequencing decision.)
- **~30 real gym photos** — to turn E1's provisional go into a real one; ideally
  with Brad-confirmed ground-truth labels rather than Claude's.
- ~~**A "Gym" tab inside Train**~~ — **RESOLVED 2026-08-02. It REPLACES the
  Profile · Account list; it does not complement it.** Brad: "i don't want it
  there." Built as a `Gyms` segment in the Train hub on **PR #346** (branch
  `feat/loadout-gyms-train-segment`, raised 2026-08-02, **NOT merged**), with
  AC-7.2 rewritten and AC-7.2a/7.2b added plus design § 10.1. The Profile row, its handler, the `Stack.Screen` and
  the route file are deleted, so there is exactly one way in.

### Next plan of action — the Premium+ launch bundle (2026-08-02)

⚠ **ORDER CHANGED 2026-08-03 (Brad): Mealprint goes NEXT, ahead of Loadout
Phase 4.** Phase 4 is coach-facing and gated on an open cap decision; Mealprint is
what the live paywall already advertises, so it is the delivery risk. Phase 4
slots in after it. Nothing about the dependency graph forces the old order — both
consume the same spine, which is now built.

**0. The shared async-job spine — ✅ SHIPPED 2026-08-03.**
PRs [#348](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/348)
(`c8624248`) + [#349](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/349)
(`6f756b82`). Spec triplet at `specs/_shared/async-jobs/` — the ONE place the
job-table design lives; the consuming specs defer there. `ai_jobs` table, SQS
queue + DLQ + 15-minute worker, claim/checkpoint/resume/poll, `GET /jobs/:id`,
nightly maintenance sweep, DLQ + worker-error alarms. Deployed to staging, green.

Consuming it is: register a `JobKind` (`registry.ts` ships EMPTY on purpose) and
call `enqueueJob()`. The spine owns claim, checkpoint, heartbeat, time-budget
yield, retries, failure taxonomy and staleness — a consumer reimplementing any of
those is a spine bug.

⚠ **Three things a consumer MUST know:**

- **`ai_jobs` migration `20260802120000` is NOT APPLIED** to staging or prod.
  Manual. Nothing runs until it is.
- **The two `ai_usage_log` endpoint keys must differ** — one row per JOB for the
  ceiling, one per MODEL CALL for telemetry. `registerJobKind` throws if they are
  equal, because a 120-inference job under one key trips its own ceiling on run
  one.
- **`maxInvocations` defaults to 20, sized on Loadout's ~20 s steps.** A kind with
  slower steps must raise it or it dies mid-progress.

⚠ **STAGING LAMBDA QUOTA IS 10, and it is now a blocker rather than trivia.** It
broke the first deploy of the spine (`reserved: 5` cannot leave 10 unreserved), it
makes any load test measure the quota rather than Supabase, and — critically —
before ANY kind is registered it must be resolved, or five 15-minute workers take
half the staging account and throttle the API into the same 503s that got build 39
rejected. Staging is a DIFFERENT AWS account from production; the 2026-08-01 raise
to 1000 covered prod only. Three routes, recorded in `infra/jobs.ts`: raise the
staging quota (also unblocks load testing — preferred), cap `maximumConcurrency`
at 2 on non-production, or give `coreRoute` a reservation.

Six local Inspector Brad passes found 30 findings on the spine, so the concurrency
semantics are subtle by nature — read `design.md` § 3.1 and § 3.4 before touching
anything near the claim. Also worth carrying forward: the break was in `infra/`,
which has NEITHER typecheck NOR tests, and CI gates say nothing about whether
`infra/` will apply.

**1. spec-26 Mealprint — BACKEND PHASES 0 + 1 SHIPPED 2026-08-03** (§ spec-26
Mealprint above). 9 of ~23 tasks built, all backend.

⚠ **The immediate next slice is Mealprint's MOBILE half (T-0.6, T-1.5)** — PR 2
on `feat/mealprint-phase-0-1`. Without it nothing calls either endpoint and the
feature does not exist for a user. Then Phase 2 (day plans), then Phase 3 (week
plans, which is where the async-job spine gets consumed — and where the staging
Lambda quota becomes a hard blocker, see § 0).

**2. Loadout Phase 4 — coach programme adaptation.** T-4.1…T-4.5. Needs the
programme-linkage migration (`parent_program_id`, `variation_kind`,
`source_gym_id`, `source_equipment_type_ids` on `workout_programs` — design
§ 2.4; none of these columns exist), a programme-level preview/create-variant
that assembles the candidate pool ONCE for the union of all muscles, the 120-cap
with a 413 rather than silent truncation, assign-from-variant behind
`assertTrainerCanActForClient`, coach UI, and an ex-coach-gets-403 test.
⚠ Brad checkpoint still open in design § 7.3: **confirm the 120 cap** — its
rationale changed (it is now 120 model calls, ~5 min, ~$0.69, not "nearly free").

**3. M21 B2B org layer.** ⚠ **It has no spec triplet.** `specs/23-organizations/`
and `specs/milestones/M21-b2b-orgs/` are both referenced by
`GTM-EXPANSION/BRIEF.md § 5` and **neither exists** — M21 is one brief section
plus design task D5. Writing the triplet is step one (Kiro discipline). The
load-bearing change is org-aware entitlement resolution; the rest (org tables,
invite codes mirroring `trainer_invite_codes`, the founder ops console,
aggregate-only dashboard with cohort suppression below 5) is comparatively
mechanical.

**4. Then and only then, T-P0.10** — flip `is_active`, attach and submit the two
ASC products. Brad's runbook, chat-only.

#### ⚠ Four traps that will bite this bundle

0. ⚠ **The staging Lambda quota (10) must be resolved before ANY job kind is
   registered.** See § 0 above — it is the same limit that broke the spine's first
   deploy, and with a kind registered it would throttle the API into 503s on the
   staging account.
1. **`assertEntitlement`'s catch-all silently allows everyone.**
   `assertEntitlement.ts:730-735` documents it: a feature name added to the
   `EntitlementFeature` union **without** its routing line falls through to
   `{ allowed: true }` — a paid gate becomes a no-op with no type error and no
   test failure. Mealprint's `meal_ai` and any Phase-4 programme feature each
   need that line. Note three keys are ALREADY stubs returning `allowed: true`:
   `ai_workout`, `gym_buddy`, `unlimited_exercise_library`.
2. **`useLoadoutGate` mirrors the tier→flag map CLIENT-SIDE by hand.**
   `/subscriptions/me` still does not project `loadout_access`, so
   `TIER_GRANTS_LOADOUT` is a hardcoded `Record` over the tier union. **B2B makes
   this actively wrong**, not just ugly: an org seat grants a tier the client
   cannot see. Retire it — project the flag on `subscriptionRepository.findForUser`
   + `MySubscription` + the mobile read. ~4 lines, and it should land with M21.
3. **The coach/athlete Loadout price hole becomes a product surface at Phase 4.**
   All three trainer tiers carry `loadout_access`, so a coach gets Loadout at
   £14.99 while an athlete pays £29.99. Brad's 2026-07-27 decision was "LIVE WITH
   IT for now" — Phase 4 is the point where that stops being invisible.
4. **Two briefs in the tree are stale and will mislead.**
   `TRAINER-CLIENT-CAPS-BRIEF.md` says `trainer_client_limit` is unenforced; it
   has since been **enforced** (`trainers/seats/trainerSeats.ts` is the surface,
   guarded at four call sites). And `GTM-EXPANSION/BRIEF.md`'s paywall table
   still prices Premium+ at £19.99 and specifies a free taster of 3 — the price
   is £29.99 and the taster was **killed** (spec-21 AC-9.3, spec-26 decision 2).

### Loadout — the Gyms segment slice (PR #346, MERGED 2026-08-02)

**MERGED as `5370abb8`.** Its sibling **PR #345 (`8fcfd5c7`) is MERGED too** —
the device-pass fix that found Loadout's whole Phase 3 scan path was a dead end
on device (gorhom fires `onClose` on a PROGRAMMATIC close, so each sheet CTA's
own `goToStep` was overwritten a beat later; neither exit ever reached an
adaptation). Both green on CI, Inspector Brad clean. `main` is at `8fcfd5c7`.

Saved-gym management moved from Profile · Account into a fourth **`Gyms` segment
in the Train hub**. Three things, not one:

1. **The segment**, alongside Training / Workouts / Exercises. `TrainSegment`
   gains `"Gyms"`, which widens `isTrainSegment` — the validator for the
   **device-global** key `persistence.train.segment`.
2. **⚠ Gym CREATION, which did not exist at all.** On `main`, `createSavedGym`
   had exactly two call sites and both were inside `LoadoutFlowContainer`
   (commit-time create + the save-time fallback). `SavedGymsContainer` was
   manage-only and its empty state told the user to go adapt a workout and tick
   "Save" — coherent for a footnote under Profile, a dead end for a hub tab on a
   new account. `useSavedGyms.create` already existed with no consumer.
   `editing.gymId === null` is the new-gym draft and shares the editor card, so
   the empty-kit block and the 409 name-taken field error hold on both paths.
3. **Shown-but-locked when unentitled.** ⚠ Locked is **not** a taster (design
   § 5.2): `GymsSegmentContainer` does not MOUNT `SavedGymsContainer` when the
   gate denies, and that non-mounting IS the enforcement, because `useSavedGyms`
   fetches on mount. There is a **third** body state — pending — because a TAB
   has no tap to swallow the way `WorkoutDetailContainer` does, so rendering the
   pitch during the cold-start `/subscriptions/me` round trip would show the
   paywall to a subscriber on every launch. And a **fourth**, stalled: that
   request has no client-side timeout, so a half-open socket never rejects and
   `isResolved` never flips.

**⚠ Two traps this slice hit, both worth carrying forward.**

- **`refetch()` does not reissue a hung FIRST fetch.** TanStack gates
  `cancelRefetch` on `state.data !== undefined`; with data undefined it returns
  the same pending promise and issues nothing — and undefined data is the only
  state a "Try again" is reachable from. `useLoadoutGate.refetch` has to
  `queryClient.cancelQueries(...)` first, for BOTH queries. A retry button that
  merely calls `refetch()` is decorative.
- **`Segmented`'s scroll gates were guesses about text metrics, twice.** First
  `width < 360`, then `options.length >= 4`; both left real devices clipping the
  trailing segment with no scroll path. It now always wraps
  (`flexGrow: 0` keeps a fitting track pixel-identical) — which put RN's
  **keyboard tap-capture on every consumer in the app**, so
  `keyboardShouldPersistTaps="handled"` is now load-bearing there. Note
  `MealPickerPresenter` was already a 4-option consumer inside three sheets.

Device-verified against staging: segment renders inset correctly, creating a gym
persists and appears in the collect step (the first `POST /saved-gyms` from
outside the adapt flow), the 3-option and 4-option tracks are unchanged. NOT
verified: the locked/pending/stalled states (the test account is entitled) and
the keyboard tap-through (the simulator has a hardware keyboard attached).

### Loadout (spec-21) — where the whole feature stands, 2026-08-02

**Merged: P0 (tier code), Phase 0, Phase E, Phase 1, Phase 2, Phase 3.** #339
was the last of those and closed the athlete flow. Nothing in Loadout is on an
unmerged branch any more.

**NOT built:** Phase 4 (coach programme adaptation, T-4.1…T-4.5) — not started,
zero code. Phase 5 (second engine) — judged unlikely on E2's evidence.

**NOT verified:** the athlete flow has never had a clean device pass. Every run
so far was a mobile build against a staging backend missing this PR's routes.
**#339's merge is what fixes that** — `deploy-staging.yml` fires on push to
`main`, so the deploy that follows the merge is the first time the client and
the API agree. Re-run the device pass after it lands, not before.

⚠ **`tasks.md` checkboxes lie in BOTH directions here.** T-P0.1…T-P0.11 and
T-E1.5…T-E1.7 are unticked but the code is present and merged
(`revenuecat/entitlements.ts`, `subscriptionsCreateHandler`,
`AI_EQUIPMENT_SCAN_MODEL_ID` in `infra/api.ts`, the `premium_plus` +
`loadout_access` migration). Verify against the tree, not the ticks.

**The one thing genuinely blocking consumer launch is ops, not code:**
`subscription_tiers.premium_plus` exists on staging at £29.99 with
`loadout_access = true` but **`is_active = false`**, so no athlete can buy it.
That is T-P0.10 — the ASC + RevenueCat product config, Brad's runbook, chat-only.

💡 **You do NOT need a RevenueCat promotional entitlement to device-test.**
`individual_trainer` (£14.99, active, purchasable) carries `loadout_access` and
is in `TIER_GRANTS_LOADOUT`, so a trainer account reaches the flow today. The
PR body's note about needing a promo entitlement applies only to testing the
consumer *paywall*.

T-2.2…T-2.9, T-3.4 and T-3.5's mobile half are all ticked, and `tasks.md`
§ "Landed in Phase 2's screens beyond the checklist" holds the architecture
decisions. Do not re-derive them; the short version:

- The flow is the **`/(app)/loadout` route** (`fullScreenModal`); the store is
  the STEP machine, not the navigation. The swap/scan sheets are siblings of the
  step inside that route so they layer above it. ⚠ Two earlier shapes were tried
  ON DEVICE and both broke — an absolute View sibling of the Stack rendered
  *behind* the workout detail (which is itself `presentation: "modal"`), and
  wrapping it in an RN `<Modal>` was worse: it froze the screen with an
  invisible presented modal eating touches. Do not "simplify" it back.
- `adapting` is bound to the request; the prototype's 1700 ms timer is absent.
- `others` is the incompatible list **only when a kit context was supplied**.
- The swap sheet's containment context is **`preview.equipmentTypeIds`** (the
  server-resolved kit), not the client's saved-gym row.
- **No taster meter** and **no price literal** — the upsell reads the catalog and
  renders correctly with no price, which is the state until `premium_plus` goes
  active.

**⚠ The one recorded follow-up: `/subscriptions/me` does not project
`loadout_access`,** so `useLoadoutGate` mirrors the migration's tier set
client-side (the 402 remains the real gate). Adding the column to
`subscriptionRepository.findForUser` + `MySubscription` + the mobile mirror is a
~4-line change and retires `TIER_GRANTS_LOADOUT`. Left out only because that
slice was mobile-only.

**⚠ BLOCKED ON PR #332, which is a separate branch.** Brad's device run hit a
500 behind "Couldn't adapt this workout": the `${array}::uuid[]` bug above, in
`ExerciseRepository.listAdaptationCandidates`. The fix was split out to
`claude/fix-uuid-array-predicates` (PR #332) at Brad's request so it can land
without waiting on this review — **this branch stays mobile-only.** Loadout
cannot work on device until #332 is merged AND staging is redeployed
(`deploy-staging.yml` accepts a `workflow_dispatch`).

**Also changed off the back of that run:** the "Save this gym for next time"
toggle now creates the gym when the user COMMITS the kit, not when the variation
saves. It used to be contingent on the adaptation succeeding, so a 503 / 429 /
dropped connection lost the named kit and every ticked chip. `save()` awaits the
in-flight create rather than racing it into a 409.

**Still to do on this branch:** device-verify on an EAS dev build against
staging using the PR checklist, then merge. Gates green
(prettier / typecheck 8/8 / lint 0-err / build 13/13 / test:unit 19/19),
2 IB passes clean — but the IB sweeps predate the backend fix and the
route conversion, so **one more sweep is owed before the PR**.

**⚠ The safe-area bug and the trap inside it — FIXED, and worth reading before
touching any inset in this app.** Brad's second screenshot showed the collect
step's header flush against the status bar, its title overlapping the clock — on
the same `LoadoutScaffold` that had rendered correctly inset one run earlier.

**`SafeAreaView` from `react-native-safe-area-context` is a purely NATIVE view
and never reads `SafeAreaInsetsContext`.** It measures its own window. That is
why every other screen in this app works despite there being **no
`SafeAreaProvider` mounted anywhere** — and why this route did not: it is a
`fullScreenModal`, which react-native-screens presents as its own view
controller, and the native measurement there came back zero. Intermittently,
which is the signature of a measurement race.

So adding a provider alone would have fixed NOTHING. The fix is both halves:
a `SafeAreaProvider initialMetrics={initialWindowMetrics}` on the route, and
`LoadoutScaffold` / `LoadoutSavedStep` switched to `useSafeAreaInsets()`, which
is the API that actually reads it. ~~`SavedGymsPresenter` deliberately keeps
`SafeAreaView` — it is an ordinary Stack screen, outside that provider, where the
native path works.~~ **No longer true from 2026-08-02:** the saved-gyms surface
moved into the Train hub as the `Gyms` segment, so `SavedGymsPresenter` is hub
BODY content and renders no `SafeAreaView` at all — `TrainHubContainer` owns the
chrome and has already applied `insets.top`.

**Still open, app-wide:** with no root provider, every `SafeAreaInsetsContext`
consumer OUTSIDE the Loadout route still reads zero — including `BottomSheet`
(`BottomSheet.tsx:96` documents the `?? 0` fallback), so sheet CTAs get no
home-indicator padding anywhere else in the app. One `SafeAreaProvider` at the
app root fixes it and changes the bottom inset of every sheet — a real
improvement, and not one to make inside a feature branch without a device pass.

### Data bugs — open, not blocking Phase 2's critical path

- **T-E.10: `Leg Press` and `Leg Curl` carry `equipment_required = '{}'`** because
  their seeded equipment names have no `equipment_types` row (`Leg Press Machine` /
  `Leg Curl Machine`) and `seedExercises.ts`'s `resolve()` drops unmapped names
  **silently**. Since `x @> '{}'` is always true, **a bands-only athlete keeps the
  leg press** — in the seeded "Lower Body" and "Full Body Starter" workouts, i.e.
  the first two a new account owns. Needs a data migration **and** a seeder guard
  that fails loudly. It is not an engine bug, and it makes Loadout look broken on
  the default workouts, so it wants doing before Phase 2 is device-demoed.
- **T-E.11: `movement_type` is NULL for all 2281 seeded rows.** Only worth a
  backfill if a deterministic-only engine is ever revisited (Phase 5); recorded so
  the absence is not rediscovered.

### Ops / launch

- **⚠ Triage the ~7 open Dependabot alerts (3 CRITICAL).** Needs Brad's browser
  session or a `gh` re-auth with `security_events` — the CLI cannot enumerate them
  (see § Dependabot above). Before the App Store submission; the repo is PUBLIC.
- ~~**Verify Haiku 4.5 + the Opus-class scan model in the PRODUCTION Bedrock
  account.**~~ **DONE — Brad confirmed 2026-07-27: both model ids are granted and
  complete in production.** That covers `AI_LOADOUT_REMAP_MODEL_ID`
  (`eu.anthropic.claude-haiku-4-5-20251001-v1:0`) and `AI_EQUIPMENT_SCAN_MODEL_ID`
  (`eu.anthropic.claude-opus-4-6-v1`), so Loadout has **no prod Bedrock grant
  blocker**. ⚠ The per-account lesson still stands for any FUTURE model id —
  `eu.anthropic.claude-opus-5` remains UNGRANTED in prod, and assuming otherwise is
  what caused the 30-day silent outage.
- **Merge release PR #319** — see Current state. It now ships Loadout Phase 0's
  four migrations **AND** Phase 1's engine + two endpoints, not just the
  migrations. Verify the prod Haiku 4.5 grant first (item above): after this
  release the Lambda serves a model-backed route.
- ~~**PR #321** (`claude/loadout-phase-e`)~~ — **MERGED** as `e2bc595`.
- ~~**PR #322** (`claude/loadout-phase-1`)~~ — **MERGED** as `1a7b956`.
- **Carried forward from the archived log, still open** (they lived in session
  entries rather than the head sections, so the trim would otherwise have buried
  them — all three also persist in `memory/MEMORY.md`): `POST /sessions/record` is
  **not idempotent** (duplicate sessions on retry) and stuck-`failed` sync mutations
  are silent (`project_sync_architecture_audit`); **`supportsTablet: true` with no
  tablet layout** plus a fixed 170 px carousel that clips
  (`project_responsive_layout_audit`); and invite-QR / expo-clipboard were never
  device-verified — they need a **fresh EAS dev build**.
- **`premium_plus` launch flip** — `UPDATE subscription_tiers SET is_active = true
  WHERE tier_name='premium_plus';` in its own migration, **plus** attaching and
  submitting the two ASC products, **only** at the Loadout launch build. The
  products exist but are deliberately unsubmitted (an IAP product shipped with a
  build that offers no way to buy it is its own rejection).
- **Confirm the Supabase Data API is explicitly off** — the staging check returned
  `PGRST002` (schema-cache) rather than a clean 404, consistent with disabled but
  not proof. Verify in the dashboard.
- **Marketing site branch was never PR'd or deployed** —
  `claude/persistence-marketing-landing-3987c2`. Gates + IB were clean at the
  time; the waitlist/founding-discount section is deliberately excluded.
- **PR #21** (14 April, AI PT spec pack) — open 3½ months. Close or merge.
- **spec-26 Mealprint** has its own 6 open checkpoints (see `specs/26-.../BRIEF`
  § 9): AnyMeal branding/trademark, suggestion-tier + taster, ceiling numbers,
  marketing-site Premium+ copy, allergen vocabulary + disclaimer sign-off, P3
  timing.

### Dependabot — ⚠ ~7 alerts OPEN incl. 3 CRITICAL, and the CLI cannot see them

**⚠ DO NOT trust `gh api .../dependabot/alerts` in this repo — it silently returns
an INCOMPLETE list.** The push banner (server-side, full visibility) reported
**8 vulnerabilities: 3 critical, 5 high**, while both the REST alerts endpoint and
the GraphQL `vulnerabilityAlerts` query returned exactly **one** alert of any
state, and an explicit `?severity=critical` filter returned **zero**.

**Cause: the `gh` token lacks the `security_events` scope**
(`X-Oauth-Scopes: admin:org, admin:public_key, gist, repo, workflow`), which is
what GitHub requires for Dependabot alert visibility. The banner is the reliable
number — proven live, not cached: dismissing the one visible HIGH moved it from
"3 critical, 5 high" to **"3 critical, 4 high"** on the very next push.

**So ~7 alerts remain open, 3 of them CRITICAL, and their identity is UNKNOWN
from the CLI.** Brad must open
`https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/security/dependabot`
— or re-auth `gh` with `security_events` — before any agent can triage them.
**Worth doing before the App Store submission**, and note the repo is PUBLIC.

The one alert that WAS visible: **`react-router` 7.13.0 in `packages/web`** (high
— "RSC Mode CSRF Bypass"), patched only in **8.3.0, a major bump**. **Dismissed as
`not_used`** on Brad's call, and that analysis is independent of the count
problem: the advisory needs React Router's RSC mode with server actions, and
`packages/web` imports react-router purely for client-side routing
(`BrowserRouter` / `Routes` / `Route` / `Link` / `useLocation` — no
`react-router/rsc`, `routeRSCServerRequest` or `createCallServer` anywhere) and
ships as an SST `StaticSite`, so there is no server to execute an action on. The
vulnerable path is unreachable. **Revisit if `packages/web` ever adopts RSC mode
or a server runtime.**

### Closed by Brad 2026-07-27 — do not re-raise

BRIEF-7 device-QA batch (all ~20 bugs, signed off) · the one-time
`UPDATE profiles SET is_profile_public = false` · ASC support email + web custom
domain · App Store 3.1.2 Terms-of-Use link in ASC metadata · legal sign-off on
consent copy, privacy section and governing law · the OFF re-seed backfilling
`serving_quantity` across the ~143k seeded rows.

## Last session

**2026-08-05 — GTM D9 subscription UI implemented in isolated worktree.** Branch
`codex/gtm-d9-subscription-ui`, worktree
`/private/tmp/persistence-gtm-d9-subscription`, based on the Phase-2 coach-ladder
commit `adf7111e`. Added `@persistence/subscription-catalog` as the UI layout and
feature source of truth; rebuilt the iOS persona/plans/manage rail and AI fail-safe; rebuilt web
pricing for individuals, coaches and organisations; and added the aggregate-only
organisation-admin preview with sub-five cohort suppression. IAP prices now resolve
from StoreKit/RevenueCat by product id, with `/subscription-tiers` as the fallback;
there is no second build-time activation switch. Organisation plans remain
web-only/read-only in-app. Premium+ and suite-bearing coach/org tiers
lead with Loadout + Mealprint; no surface names competitors, adds a VAT caveat, or
lists “AI Workout Suggestions”.

- **Deployment requirement:** read-only checks of both public production and staging
  `/subscription-tiers` endpoints still returned the OLD five-row catalog
  (`premium` £12.99/£129.99, `individual_trainer` £14.99/£149.99, plus retired
  business tiers). Apply `20260805180000_activate_iap_coach_ladder.sql`; IAP CTAs
  become transactional only when a matching RevenueCat/StoreKit package exists.
- Gates: catalog typecheck + 4/4; web lint/typecheck/build + 32/32 with 85.61%
  statement coverage; mobile lint/typecheck + 5908/5908. The first full mobile
  run exposed an old rail contract: Restore Purchases must be visible on the
  initial screen. The persona screen now carries restore + legal footer; the
  targeted regression passed and the whole suite passed on the clean rerun.
  Desktop, 390 px, all audience tabs and the suppressed admin state were visually
  verified in the in-app browser with no horizontal overflow.

**2026-08-04 (later) — Mealprint MERGED, and the pricing model moved to a 30 % Apple
rate.** Sixth Inspector Brad sweep returned MERGE; its four residuals were fixed in
`0c1ce767` with revert-verified tests, and the branch landed on `main` as `fa0567fc`
(PR #352).

- **The sweep-5 monotonic latch holds.** Sweep 6 attacked it from every angle named in
  the brief (ref-mutation during render under StrictMode, the change-bus flush ordering,
  the `useCachedResource` user-change path) and could not break it. The cross-user latch
  leak is real in the abstract but unreachable, because sign-out tears down the `(app)`
  group and the ref dies with the container. **It becomes a 🔴 the day this screen is
  made to survive a session flip.**
- **The 🟡 was a timer, not a wipe.** The 900 ms post-confirm dismiss called `close()`
  unconditionally, so it closed whichever sheet happened to be open when it fired —
  and its uncancelled handle was the "jest did not exit" warning that had been masking
  real open handles.
- **⚠ A CI "flake" was a real bug, and my first fix for it was wrong.** Two consecutive
  runs failed on two DIFFERENT tests in one suite, both stuck at the same stage. I
  raised RTL's `waitFor` budget — treating a correctness bug as a timing budget, which
  only moved which test lost the race. The actual cause: `onGenerate` treated "gate not
  yet resolved" as "denied" and paywalled an entitled user. **A flake that moves between
  tests is a race with a wrong outcome, not slowness.** Fixed properly by making the
  harness await the query's own promise, plus the `isResolved` guard the hook had always
  exposed for this.
- **⚠ A third test passed against its own reverted fix.** The NaN-guard test asserted
  before the seed effect had run, and the fallback value equals the initial state, so it
  proved nothing. Third occurrence in one branch. **Revert and watch it fail — always.**
- **Apple Small Business was NOT approved**, so every model now assumes 30 %. That
  reversed the earlier "hold Premium at £12.99" call (→ £14.99), tightened the budget
  rule to `max(3.5 × typical, 33 % of net)` capped at 40 %, and exposed one tier the
  rule cannot satisfy (Start Up Coach — spec-29 AC 2.3a, left OPEN rather than papered
  over). Superseded STATE.md sub-sections are struck through in place, not deleted.
- **The real finding is not a price.** `recipe_extract` on Opus is 55 % of Premium's
  worst case on its own. A cheaper vision model is worth more than every pricing lever
  in spec-29 combined — filed as C5 and flagged to run first.
- **Answering "will a normal user hit the cap?": no.** ~8 AI calls/day typical against
  ~27 allowed on Premium. But the pool is spent in **money**, not calls, and one
  endpoint is 44× another — so the honest answer required making the pool a rolling
  30-day window (AC 2.3b). On a daily window, a Sunday recipe-digitising batch fires
  the fail-safe and D9's headroom condition is **not** met.

**2026-08-04 — spec-26 Mealprint: the design pass, and the first time any of it
ran.** Branch `claude/mealprint-mobile-ui-9347a0` @ `9ca501f8`, updated from `main`
@ `dcc9726a`. Full detail in § "spec-26 Mealprint" above. The
four things worth carrying forward:

- **The stale-bundle diagnosis was right.** A fresh `expo run:ios` fixed all three
  "misses" at once. The ungated half now demonstrably works end-to-end, including a
  real save round trip. The entitled half has still never executed.
- **A design pass found a defect static review didn't.** The draft stage's confirm
  button sat below the fold in an 86 % sheet — on the step that writes to a food log.
  Fixed structurally with a new `BottomSheet.footer` region rather than by hoping the
  body scrolls. The device pass then found a second one nobody had seen: a section
  sub-label clipped off the right edge of the preferences form.
- **⚠ Two structural tests PASSED against the reverted fix on their first draft.**
  One asserted the CTA sat in a node *named* footer (true either way); the other used
  `/left today/`, which also matches the generic fallback copy "…you have left
  today". Both were caught only by deliberately reverting the fix and watching. The
  third-sweep lesson generalises: **a first-draft assertion is a hypothesis about
  your test, not just about your code — revert and watch it fail, every time.**
- **The brief's RevenueCat instruction was wrong for staging and I could not do it
  anyway.** A plain DB row suffices (verified in the repo); the Supabase connector
  only exposes prod. And the `update_subscription_limits` trigger demotes not just a
  coach but an **admin** to `'user'` — a trap the brief half-flagged.
- **⚠ Brad found a 🔴 by asking a UX question.** "Why is there no cancel button, only
  a skip?" was the third route into the allergen wipe — reachable in normal use on any
  reinstall, and invisible to the two guards written for the earlier routes. A
  destructive default is not made safe by guarding the path you happened to notice.
- **Brad's standing instruction on the design pass:** the design source never saw our
  tokens, so differences from it are often our palette being RIGHT. Nothing outside
  Mealprint was restyled — the hero ring and the rest of Fuel are untouched, and
  should stay that way.

**2026-08-03 (cont.) — PR [#351](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/351)
follow-up: Brad's 3 decisions applied, and BOTH deferred items built rather than
parked. The policy no longer has any claim without a mechanism behind it.**

- **Age floor DROPPED to 13, App Store content rating stays 9+ (Brad's call).**
  My recommendation was to raise the store rating to 16+ instead; Brad chose 13
  (the DPA 2018 s.9 statutory age). **⚠ CONSEQUENCE, now owed as its own
  workstream: a 9+ content rating is evidence the service is "likely to be
  accessed by children", so the Children's Code / Age Appropriate Design Code
  applies** — DPIA addendum, age-appropriate privacy wording, and a decision on
  whether an adult coach may see a 13-year-old's body-composition data. The
  policy now carries an under-18 warning about coach visibility, which is a
  mitigation, NOT compliance with the Code.
- **The retention prune is now REAL** —
  `application/retention/dataRetentionSweep.ts` + `dataRetentionRepository.ts`,
  riding the nightly `accountPurgeCron` in its own try/catch after the
  compliance-critical purge (same isolation pattern as `aiJobMaintenanceSweep`).
  Deliberately implemented as **backend Drizzle deletes, NOT a call to
  `cleanup_old_health_data()`** — that function is admin-gated on `auth.uid()`,
  which is NULL on the pooler the cron uses, so wiring it up would have failed
  every night while looking correct. The SQL function stays as manual tooling.
  Policy wording tightened from "periodically" to a firm 12-month ceiling with
  nightly deletion, because it is now true.
  - **⚠ A real bug found by writing the test:** my first cutoff used
    `setUTCMonth(m - 12)`, which OVERFLOWS rather than clamping — 29 Feb 2028
    minus 12 months gave 1 Mar 2027, moving the cutoff FORWARD and deleting a day
    of data the policy promises to keep. Silent leap-year data loss, not a crash.
    Now clamps to the last valid day of the target month.
- **Coach AI summaries are now DELETED at teardown**, in the same transaction as
  the assignment deletes, scoped to `(client_id, trainer_id)` and counted in the
  `relationship_terminated` audit payload. Reason it had to be a delete and not a
  read gate: teardown is a soft end and reconnecting **revives the same
  relationship row**, so summaries keyed on the pair silently came back. The read
  guard was working as designed; the rows should not have survived.
- **Stripe is NOT dead after all — Brad may keep it for business deals via the
  website.** Supersedes the "historic subscriptions only" wording I shipped
  earlier today and the removal recon in `specs/stripe-rail-removal/RECON.md`.
  Policy now describes it as card processing for subscriptions paid directly
  rather than through the App Store.
- **⚠ THE STALE BASE WAS A CORRECTNESS PROBLEM, NOT HOUSEKEEPING — IB caught it.**
  Mealprint (#350, `6c77dfe3`) merged to `main` DURING this review and carries two
  things the policy is supposed to enumerate:
  - **`POST /nutrition/ai/meal-suggest` is a mounted, live Bedrock endpoint**
    (`nutritionRoutes.ts`), absent from the §5 AI list → the exact Art 13(1)(c)
    gap this PR was raised to close, reopened by a merge.
  - **`nutrition_preferences` holds a SECOND special-category type the policy had
    no basis for.** `dietary_patterns` permits `'halal'` and `'kosher'`, which
    reveal **religious belief** — a *separate* Art 9(1) category from health, so a
    9(2)(a) basis worded only around "health and body metrics" did not reach it.
    `avoid_allergens` is the FIC-14 list (health). Art 9(2)(a) is now rewritten to
    cover both, and §3 has a "Food preferences" bullet.
  - **LESSON: rebase BEFORE the final review pass on anything that enumerates the
    system.** A policy, a route inventory or an entitlement matrix can be made
    stale by someone else's merge, and both "discloses every AI path" tests passed
    against the incomplete list — a hardcoded enumeration cannot detect an
    ADDITION. Mitigated with a ⚠ pointer comment at the AI route mounts.
- **Verified and worth keeping: the allergen/religious data never reaches
  Bedrock.** `forbiddenAllergenTags` / `forbiddenPatternAllergenTags` filter the
  candidate shortlist server-side; `composeSuggestions` gets only shape,
  remaining macros, steer, candidates, likedFoods, effortLevel, locale — then
  `verifySuggestions` re-checks. The policy says so, which is a genuinely
  favourable and accurate claim.
- **A firm published promise needs an alarm, not just a log line.** The retention
  catch now calls `captureFatal` — without it the swallowed error left the
  Lambda's `Errors` metric at zero, so `cron-errors-account-purge-sweep` never
  fires and the dead-man's switch only sees non-INVOCATION. The sweep could have
  been broken from night one while looking wired up.
- **`daily_activity_data.activity_date` / `sleep_data.sleep_date` are Postgres
  `DATE`, and the Drizzle mirror's `text(...)` is STALE**
  (`001_initial_schema.sql:629,644`; `health/sleep/sleepDate.ts` already
  documents it with a real 22008 symptom). My first comment reasoned about
  lexicographic text ordering, which is not what executes. ⚠ PgDialect renders
  byte-identically for `text` vs `date`, so the mocked-DB blind spot is NOT
  closed by a rendered-SQL assertion — pin the PARAMS.
- Added `20260803180000_client_data_access_log_created_at_idx.sql`: neither
  existing index leads with `created_at`, so the prune was a seq scan on a
  high-volume table — worst on the first run, which faces the entire
  never-pruned backlog.
- Gates on the rebased base: prettier, typecheck 8/8, lint 0 errors, **full core
  suite 311 files / 3786 tests green with `application/retention` at 100%**, 27
  web page tests, 14 presenter tests.

**2026-08-03 — PRIVACY POLICY revision against Brad's legal brief. Branch
`claude/persistence-privacy-policy-1857c8`, PR #351. Every factual claim was
checked against the code; two of the brief's own assumptions turned out wrong.**

- **The in-app policy was a DIFFERENT DOCUMENT from the hosted one, and the brief
  didn't know it.** `PrivacyPolicyPresenter.tsx` still carried the legacy port —
  "Last Updated: January 2025", age floor **13**, "analytics providers" we don't
  use, no legal bases, no coach-sharing section, no transfer position. Two
  contradicting live policies is itself an Art 5(1)(a) accuracy breach, so Brad
  chose to replace the in-app body with the canonical copy. **Content parity beat
  port fidelity here** — layout/styles/props/testIDs untouched. Both files now
  carry a "change both together, or neither" header comment.
- **The brief's `[two] years` for the consent + access log was wrong both ways.**
  `data_sharing_consents` is `ON DELETE CASCADE` off `profiles` → deleted **with
  the account**, never pruned otherwise. `client_data_access_log` is **12 months**,
  not 24 (`20260721000000_client_data_access_log.sql`). The accurate position is
  more privacy-favourable than the draft, so the policy now says both are deleted
  with the account, access log on a 12-month rolling window.
- **⚠ The 12-month prune is ADMIN-GATED AND MANUAL — no pg_cron is wired up.**
  `cleanup_old_health_data()` raises unless `auth.uid()` is an admin, and nothing
  schedules it. The policy's "up to 12 months" is therefore a claim Brad cannot
  currently enforce. There IS already a nightly `sst.aws.Cron` (`accountPurgeCron`)
  to hang it off. **Same gap on the 6-year transaction claim:** `stripe_webhook_events`
  / `revenuecat_webhook_events` have no FK to `profiles` and are in NO deletion
  plan, so they persist **indefinitely** — retention is currently longer than the
  policy states, which is the direction that actually bites.
- **Meal photos are genuinely never stored — verified, and worth saying loudly.**
  `nutritionAiEstimateHandler` takes base64 in the request body, forwards to
  Bedrock, persists nothing; the only bucket in `infra/storage.ts` is `Avatars`;
  `ai_usage_log` stores sizes/ms only; `meals.photoUrl` exists but no code path
  ever sets it. AI runs on `eu.anthropic.*` inference profiles from eu-west-2, so
  the "UK and EU" claim is accurate too.
- **Transfers → the brief's Version B** (Stripe/RevenueCat/Sentry/Expo are all
  US-HQ). **Cookies → strictly-necessary only, verified:** zero analytics deps,
  zero external CDN/font hosts, the only `localStorage` is the theme toggle plus
  the Supabase auth session. No banner needed, and the policy says so.
- **Stripe is now described as historic-only.** Only `/stripe/webhook` is mounted;
  there is no checkout endpoint and mobile Stripe was stripped in #336. If prod
  has zero legacy Stripe subs, drop it from the provider list entirely (recon
  already parked at `specs/stripe-rail-removal/RECON.md`).
- **Also disclosed, because the code says so:** the `Avatars` bucket is
  `access: "public"`, so a profile photo is reachable by URL. The policy now says
  that plainly rather than implying strict scoping.
- **Left OUT deliberately, pending Brad:** the "we review our security
  arrangements periodically" bullet (unverifiable), and Supabase MFA — Brad
  confirmed **AWS only**, so the bullet says "our hosting console", not "all
  systems". Age floor set to **16**; this MUST be reconciled with the App Store /
  Play age rating, which is not in the repo.
- **⚠ INSPECTOR BRAD FOUND THE BIGGEST GAP, and it was the opposite of
  over-claiming: the policy disclosed AI on PHOTOS ONLY.** Five further Bedrock
  paths are live and were undisclosed — `/nutrition/ai/estimate-text`,
  `/resolve-ingredient`, `/estimate-recipe`, the Loadout remap, and worst,
  `POST /trainers/me/clients/:id/ai-summary`, which sends a client's first name,
  weight/goal weight, PRs and 28-day adherence to Bedrock **and persists the
  generated narrative** in `client_ai_summaries`. Art 13(1)(c)/(e) gap on
  special-category data. §5 is now "AI features and what they do with your data"
  with all five paths, and the coach summary is called out as the one output that
  IS stored.
  - **Sub-finding I nearly shipped:** I first wrote that the summary is deleted
    "when the coaching relationship ends". It isn't —
    `relationships/endCoachClientRelationship.ts` deletes ONLY
    `programAssignments` + `workoutAssignments`. The row survives teardown;
    access is cut by the relationship-status gate. Wording corrected.
- Other IB fixes: transaction retention is now "**at least** six years" with the
  real payload described (billing email, card type/last4 — the column is the whole
  webhook event, not just id + plan); the 12-month claims softened to periodic
  removal since nothing schedules the prune; geography unified on "UK or EEA
  regions"; the cookies section's sign-in clause dropped (**packages/web has no
  auth at all** — `Login.tsx` is a placeholder, the only browser storage is the
  theme key); "restore by signing back in" corrected to require the confirm that
  calls `POST /account/restore`; ⚠ pointer comments added on `photoUrl` in
  `mealsCreateHandler` / `recipesCreateHandler`, since the not-stored claim holds
  only because no client sets them.
- **⚠ IB's second-order trap on the obvious prune fix:** hanging
  `cleanup_old_health_data()` off `accountPurgeCron` will FAIL — that Lambda uses
  the RLS-bypassing pooler where `auth.uid()` is NULL, so the function's admin
  guard raises `Authentication required` every night. Needs a separate
  `SECURITY DEFINER` entry point or a service-role branch in the guard first.
- **Also flagged, not fixed:** `POST /subscriptions` is still mounted and still
  creates live Stripe subscriptions from a `payment_method_id`. No shipping client
  calls it, so "we never see or hold your card details" stays literally true (it
  takes a token), but the endpoint is warm — so "historic subscriptions" is a
  statement of intent, not of what the API can do.
- **⚠ MY OWN FIX FOR THAT INTRODUCED A NEW FALSE CLAIM, caught on the re-sweep:**
  I wrote "Recipes from a photo **or link**" into the AI section. The link path
  has **no AI at all** — `recipesImportHandler` is deterministic Schema.org
  `ld+json` scraping ("no AI fallback (Conflict C3)"), and `grep -ril
  "bedrock|anthropic" recipes/` is empty — AND `recipes.source_url` **is
  persisted**, so the blanket "not stored" sentence was false for it too. Wrong
  in both directions at once. Now a separate "Importing a recipe from a link"
  subsection: no AI, our servers fetch the page so the destination site sees a
  request from US not the user (an outbound-processing fact the policy had never
  mentioned), and the stored link is carved out of the not-stored sentence.
  **LESSON: broadening a disclosure is not automatically safer — a too-wide claim
  is as inaccurate as a too-narrow one.**
- Also from the re-sweep: coach↔client teardown is a SOFT end and re-accepting
  **revives the same relationship row**, so every `client_ai_summaries` row from
  the previous cycle becomes readable again (keyed `(trainer_id, client_id,
  covers_date)`, never deleted on teardown). Policy now says so. The alternative —
  deleting those rows in the teardown transaction, which already runs deletes —
  is a behaviour change and deliberately NOT in this PR.
- Added `packages/web/src/pages/__tests__/Privacy.test.tsx` — the hosted copy, the
  higher-exposure one, had NO tests while the in-app copy had nine. Review was the
  only parity control, and review is exactly what failed and produced the
  divergence. Two assertions mutation-checked (reverted, watched fail, restored).
  The suites are now symmetric — the loose-retention assertions exist on BOTH
  sides, because tightening "at least six years" or "periodically" is precisely
  the edit that re-creates the false claim. The heading inventory earned its keep
  immediately: it caught a stale web assertion left behind when the recipe bullet
  was renamed.
- Gates: prettier, typecheck (8/8), lint (0 errors), 11 presenter + 23 web page +
  90 meals/recipes handler tests green. Hosted page verified rendering in the
  browser. **The in-app screen was NOT device-verified** — the worktree can't boot
  the app (`.env` is gitignored and `EXPO_PUBLIC_SUPABASE_*` wouldn't inline even
  after a cache-clear). Residual risk is only "does a taller ScrollView scroll",
  with byte-identical styles on a screen that already scrolled.

**2026-08-03 — spec-26 Mealprint T-0.6 + T-1.5, the mobile half.** Branch
`claude/mealprint-mobile-ui-9347a0` @ `257ec1b1`, 5 commits, PR NOT raised. All
five gates green (476 suites / 5878 tests, ≥ 90 % coverage on every new file); NOT
device-verified, and the simulator attempt failed on a stale bundle rather than on
the code — details and the remaining checklist are in § "spec-26 Mealprint — MOBILE
HALF BUILT" above. THREE Inspector Brad sweeps found 9 issues including one 🔴 where
the wizard's Skip could silently delete a user's saved allergen list; all fixed. The
part worth remembering: sweep 2 found a bug that sweep 1's fix created, and sweep 3
found that sweep 2's fix had shipped with no test at all.


**2026-08-02 — PR [#339](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/339)
REBASED onto `main` @ `c7ad458`, given the Inspector Brad sweep it had never had,
Brad's two device-QA reports root-caused, and MERGED. IB clean @ `61698f8`, all
5 CI checks green. The device pass is deliberately AFTER the merge: the deploy
it triggers is what first puts this branch's API behind the mobile client.**

- **⚠ BOTH device-QA reports were the SAME thing, and neither was a defect in the
  branch: staging is running `main`, and this PR's backend is not deployed.**
  `workoutVariationsReplaceHandler` is the only backend file the PR ADDS, and
  `deploy-staging.yml` fires on `push: branches: [main]` only. So
  `PUT /workouts/:parentId/variations/:variationId` has never existed on the
  staging API, while the device build carried this branch's client.
  - *"Couldn't save this setup — Not found"* was **Elysia's ROUTER**, not either
    handler. The handlers' own 404 always carries `loadoutCode: "not_found"`; the
    bare string `"Not found"` is `coreErrorHandler`'s `codeToLabel("NOT_FOUND")`.
    That distinction is the whole diagnosis — worth remembering next time a
    Loadout call 404s.
  - The false *"your gym equipment has changed"* traces to the same gap.
    Verified in staging SQL, not inferred: `saved_gyms` `Mock Gym` (904cfa01)
    holds 3 ids with `updated_at == created_at` — **never modified** — while
    `Upper · Mock Gym` (f5bd83e2) has `source_equipment_type_ids = '{}'`.
    `main`'s create handler has ZERO occurrences of `EMPTY_EQUIPMENT_CONTEXT`,
    so the deployed backend still persists `[]` where this branch 400s and falls
    back to the resolved gym kit.
  - **LESSON: when device QA fails on a feature branch, check what the API
    actually has before reading client code.** Mobile ships through EAS
    independently of the backend; a client ahead of the deployed API is a real
    and recurring shape, not just a test artefact. Two reports, hours of client
    reasoning, one `git cat-file -e origin/main:<handler>` would have said it.
  - **⚠ That stale row is unrepairable** — the kit that produced the adaptation
    was never recorded. The banner no longer fires on it (fix below), but delete
    it if it gets confusing.
- **Three fixes came out of it that stand on their own.** `hasGymEquipmentChanged`
  treats an EMPTY frozen snapshot as *unrecorded* rather than *changed* (nothing
  the user can do makes 0 and 3 agree). Every save-failure code gets copy naming
  what to do — only 2 of 9 did, so seven codes plus 404/402/500 all read "Check
  your connection", which is why the report was undiagnosable from the screen —
  with a `never` assertion so a tenth code is a compile error, and tests derived
  from `LOADOUT_ERROR_CODES` rather than a hand-copied list. And a 404 carrying
  no `loadoutCode` reads "not available right now" instead of "your setup is
  gone".
- **⚠ `ess-dev` / `ess-prod` AWS SSO are EXPIRED** — no CloudWatch access this
  session, which is why the 404 was diagnosed from `git` and staging SQL instead
  of from logs. `aws sso login --profile ess-dev`. Prod Supabase via MCP also
  returns "no permission"; staging (nxkhlrvjxotyjulodxzk) works.

- **The rebase conflicted on exactly two files, and the conflict was the
  interesting part.** `SwapExercisePopover.tsx` + its test, against **#340** —
  the App Store hotfix that also fixed a bug Brad hit live (active workout →
  swap → Create exercise → back → not in the list) by re-running the picker's
  cache read on the exercise change bus. **This branch deletes that picker**:
  T-2.7 makes it a thin adapter over `<EquipmentAwareSwapSheet>`, whose list is
  `GET /exercises/substitutes`. Neither side was resolvable alone — keeping
  #340's three regression tests tests a component that no longer exists;
  dropping them reopens the bug, because `createExerciseCommand` is offline-first
  (`local-<uuid>` into `cached_exercises`, enqueue `POST /exercises`, no inline
  flush) so a server-backed list cannot return a just-created exercise, and the
  sheet's own header CTA is the route to creating one.
  - Restored where the list now lives: `localOnlyCandidates` feeds pending-sync
    rows into the sheet under "CREATED ON THIS DEVICE", invalidated by the same
    two signals #340 used. Keyed on the `local-` id prefix, NOT `isCustom` — a
    synced custom exercise has a server id and the endpoint ranks it, so
    `isCustom` would list every one of them twice.
  - `STATE.md` was the third conflict; both sides' session entries kept.
- **⚠ LESSON, and it generalises past this PR: a textual conflict is a signal,
  not the finding.** Two files conflicted; a third file (`EquipmentAwareSwapSheet`)
  auto-merged clean and was where the actual regression lived. Git also
  auto-merged #340's three appended tests into the branch's rewritten test file,
  where they would have failed — the only reason the loss was visible at all.
  When a rebase crosses a behavioural rewrite, diff the INTENT of both sides.
- **Inspector Brad: 5 sweeps, 19 findings, clean @ `f2879d5`.** No sweep had ever
  been recorded on this PR. The two that would have shipped real bugs:
  - 🟠 the in-session swap **422'd on an unsynced source** — `forExerciseId` is
    UUID-validated and a session row legitimately holds a `local-…` id after you
    swap in an exercise you just created, so the sheet blamed the network for a
    row the server had never heard of;
  - 🟡 **review decisions survived a re-collect** — `droppedRows`/`acceptedRows`/
    `pickedNames` are keyed by parent `sortOrder`, and `acceptedRows` now decides
    whether a row is SAVED, so an accepted `intensity_mismatch` could be written
    with no UI ever showing it. Fixed with a `collectRev` counter on the store:
    the same-gym re-collect needs the collect EVENT, not the context value,
    because stage 2 of the adaptation is an LLM.
  - Also: ~800 un-virtualised rows after `CANDIDATE_LIMIT` went to 400 (capped at
    50 rendered per group, sliced AFTER matching); a stale debounced search term
    across a clear-and-retype; and **five separate instances of the same
    close-animation bug** — `BottomSheet` keeps children painted through the
    slide-down, so clearing `isLoading` / `result` / `error` / `query` /
    `pendingOverride` on the close edge each gave the user a frame of the list
    they just tapped turning into an empty state. Reset on the OPEN edge, in the
    render phase.
- **Recurring shape worth remembering: `visible` is not a lifecycle.** #341/#343
  established that closing a sheet is not an unmount, for FETCHING. The same fact
  governs RENDERING — and the correct gate differs per concern: fetch on
  `visible`, reset on the open edge, and cache-read on a `hasOpened` latch (an
  ungated read put a full `cached_exercises` scan on the active-session first
  frame, which is the #341 shape exactly).
- Every fix carries a test verified by MUTATION, not assertion — reverted, watched
  fail, restored.
- **⚠ Untracked local files break the root gates and are not on any branch:**
  `microservices/core/probe-steps.ts` (4 × `no-explicit-any` + prettier) and
  `.agents/skills/sst-resource-change/SKILL.md` (prettier). Don't let
  `probe-steps.ts` get swept into a commit.

**2026-07-31 — APP STORE REJECTION (Guideline 4) + swap-picker refresh bug. PR
[#340](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/340)
OPEN off `main`, branch `claude/signin-apple-design-fix-78rvv9`. Full mobile
suite green: 459 suites / 5304 tests, typecheck clean, prettier clean, lint
clean (2 pre-existing `react/display-name` errors in `__tests__/setup.ts` are
baseline, not from this branch). NOT device-verified — the Apple button is a
native view that cannot render under Jest, so no test proves how it looks.
Check it on a real build, ideally on iPad (the review device was an iPad Air
11-inch M3).**

- **Rejection cause: we drew the Sign in with Apple button ourselves.** Both
  auth screens rendered a generic `<OAuthButton>` with `icon={""}` — the
  Apple logo private-use glyph in the app's own font. Apple's wording was "logo
  artwork that is not downloaded from Apple Design Resources". The whole control
  was app-drawn (our border, surface, typeface, copy), so it failed on every
  axis, not just the mark.
  - Fixed with `<AppleSignInButton>` (`src/ui/components/AppleSignInButton.tsx`),
    a thin wrapper around `expo-apple-authentication`'s
    `AppleAuthenticationButton`. **No assets were downloaded and none are
    needed** — Apple's component supplies artwork, label, typeface,
    localisation, and light/dark variants natively. The dependency and its
    config plugin were already in `app.json` for the auth flow itself.
  - `buttonType=CONTINUE` (copy unchanged from what shipped), `buttonStyle=WHITE`
    (dark-only app), `cornerRadius=14`, height 52 to match the Google button so
    SIWA is no less prominent (HIG).
  - **Do not re-skin this.** No image, icon font, or glyph; no `backgroundColor`
    / `borderRadius` via `style`; no overlay on the artwork. The loading state
    dims + blocks rather than swapping in a "Connecting..." label, because
    obscuring the button is itself a Guideline 4 failure.
- **Swap picker didn't show exercises created mid-flow** (Brad hit this live:
  active workout → swap → create exercise → not in list). `SwapExercisePopover`
  memoised its cache read on `[storage, cacheVersion]`; `cacheVersion` only bumps
  after a *stale 24h* refresh, and the popover stays mounted between opens. So a
  freshly created exercise landed in `cached_exercises` and the list never
  re-read. Added `useCacheRevision(EXERCISE_TABLES)` + `useExerciseLibrary`
  revision — **the exact wiring `AddExercisePopover` already had**; the swap
  picker was simply missed when that fix went in. 3 regression tests, verified
  failing without the fix.
- **⚠ #337's SQLSTATE 23514 fix is merged to `main` but in NO release tag.**
  `c8a0b6d` sits above `persistence-v1.10.0` (`1ad9caa`, 2026-07-29). Production
  therefore still has the session-rating bug. An Apple reviewer hit a production
  Sentry error at **2026-07-30 22:26 UTC** on iPad Air 11-inch (M3) — after #337
  merged (15:37 UTC) but while prod was still unpatched. **Not confirmed to be
  the same error** — the Sentry MCP connector was disconnected this session, so
  the issue (137728287) could not be read. If it is 23514, resubmitting the app
  alone will NOT fix it; it needs a release + deploy.
- **⚠ OPEN, deliberately deferred off PR #340: two more `cached_exercises`
  readers have no exercise-cache invalidation.** `WorkoutsListContainer` (memo
  deps `[saved, templates, storage]`) and `WorkoutDetailContainer` (`[workout,
  storage]`) both call `storage.getCachedExercises()` but are driven off
  `useCacheRevision(WORKOUT_TABLES)`, which does not move on an exercise write.
  Cold start renders Train before `refreshExerciseCache` lands → split badges /
  muscle pills / equipment eyebrow compute against an empty library and never
  recompute. Self-heals on the next focus `rereadCache`, so it is a first-paint
  degradation, not a stuck state — that plus PR #340 being an App Store release
  blocker is why it was left out. Fix is `useCacheRevision(EXERCISE_TABLES)`
  folded into each memo, same one-liner as the other five surfaces, **with a
  revert-checked regression test each** (see below).
- **Lesson from #340, worth keeping: do NOT blanket-propagate the exercise
  change bus.** It is correct for LIST-shaped reads (`getCachedExercises()`),
  which re-read and find a row under its new key. It is WRONG for
  `useExercise`, a single-id read: the sync drain rekeys `local-*` → server id
  via DELETE+INSERT, so the bus makes `initial` recompute to null, blanks a
  loaded row, and re-arms the one-shot fetch against the dead id → 404 (and on
  the editor, discards in-progress form input). This was actually shipped in a
  #340 commit and reverted after Inspector Brad demonstrated it. `useExercise`
  now carries a regression test that fails if someone re-adds the bus.
  - **Still open (pre-existing, also on `main`, NOT caused by #340): a detail
    screen already open when the drain fires keeps the dead `local-*` id in its
    route param**, so `ExerciseDetailContainer.onEdit` → `ExerciseEditorContainer`
    mounts on it, misses cache and 404s. Delete has the same shape. The list fix
    only closes *fresh* navigation. Real fix is the drain publishing the old→new
    mapping, or the route swapping its param — not a bus subscription.
- **Parked, not started: "Create & Add" CTA in the create-exercise flow.** Brad
  asked, gated on difficulty. It needs pending-intent plumbing (the picker must
  close for the full-screen creator, so `pickerMode` can't just persist), a
  route param, a presenter CTA, and a focus-time dispatch in
  `ActiveSessionContainer` — a real slice touching the active-session state
  machine. Deliberately kept out of a release-blocking hotfix branch.

**2026-07-28 — HOME TRAIN RING + WORKOUT DURATION bug fixes. PR
[#334](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/334)
OPEN off `main`, branch `claude/fix-train-ring-and-duration` (5 commits, head
`25189f22`). All gates green; 4 Inspector-Brad passes (8 + 6 + 4 findings fixed,
final pass clean). NOT device-verified — and that matters more than usual here,
see below.**

- **Both reported bugs were hardcoded constants, not broken maths.**
  - Workout duration was always 30: V2 dropped legacy's `calculateWorkoutDuration`
    at port time and kept only its fallback constant, the form seeded 30, and the
    backend's `?? 30` therefore never fired. Ported the heuristic to
    `application/workouts/estimateDuration.ts` and made it SERVER-side so all three
    authoring paths share it.
  - Train ring read 45% for a heavy session: it was weekly volume ÷ a hardcoded
    20,000 kg (8,960 ÷ 20,000 = 44.8%). Now daily HealthKit active energy. Weekly
    volume was already on the Home card + You VolumeStats, so nothing was lost.
- **Move's goal now reads the user's Steps habit target** (`habit_configs`), falling
  back to 10k. Active energy has no habit equivalent — `calories` there is nutrition
  INTAKE (`within_tolerance`, feeds Fuel) — so its goal is a **500 kcal stopgap**.
- **⚠ OPEN PRODUCT QUESTION for Brad, recorded as spec 06 AC 1.2b.** Move and Train
  now BOTH read HealthKit, so a user who declines Health permissions sees the hero
  dial at a permanent 0%, even right after logging a workout. Before this, Train came
  from server-side volume and moved without device permission. Options: gate
  Move/Train like Fuel, or rely on the connect prompt. Recommended gating; not decided.
- **⚠ TWO migrations need manual prod apply**: the duration backfill
  (`20260728121000_backfill_workout_estimated_duration.sql`) and SQLite migration 1
  (ships with the app, clears `cached_home`).
- **Latent bug this surfaced: HealthKit energy reads had no explicit unit.**
  `preferredUnits(for:)` returns kJ on AU/NZ devices and for anyone with the Health
  app set to kJ — 4.184× high. Both energy reads now pass `unit: "kcal"`. Pre-existing;
  the new ring is what would have made it visible.
- **The backfill nearly destroyed real data — twice.** First scoping assumed a stored
  30 could only be the V2 default; the still-live LEGACY app sends
  `max(15, 2n + totalSets)` EXPLICITLY, which is exactly 30 for 5 exercises × 4 sets.
  Then the same flip-flop reappeared via the edit path (the editor sent the full plan
  on every PATCH, so a rename re-derived). Both closed. **Backfill validated against
  STAGING read-only** — SELECT + EXPLAIN + case-by-case discriminator check.
- Unrelated pre-existing flake noted: `useAutoRetryOnUpgrade › flip-flop mid-flush`
  fails intermittently under full-suite parallelism, passes 7/7 in isolation.

**2026-07-28 — LOADOUT Phase 2's SCREENS + Phase 3's scan sheet. Branch
`claude/loadout-phase-2-screens` (3 commits off `dfeed666`), NOT merged, NOT
device-verified. The first user-reachable Loadout surface: before this, every
Loadout phase was contract, engine and step machine with nothing attached.**

- **Shipped T-2.2…T-2.9, T-3.4 and T-3.5's mobile half.** Entry card + locked
  upsell, collect (scan / picker / saved gym), manual checklist with name +
  save toggle, adapting skeleton, review with per-row reasons and swap, saved
  setups on the parent, save and save-and-start, success, and saved-gym
  management under Profile · Account. Recreated in the app's primitives and
  tokens from `~/Downloads/Any Gym/project/` — no lifted prototype JSX.
- **The load-bearing decisions are in `tasks.md`
  § "Landed in Phase 2's screens beyond the checklist"** and § Open items above.
  The two most likely to be undone by a well-meaning refactor: the flow is the
  **`/(app)/loadout` route** (`fullScreenModal`) — NOT a root-mounted overlay,
  which was tried twice and broke on device both times (see § Loadout Phase 2's
  screens) — and the swap sheet's containment context is
  **`preview.equipmentTypeIds`** — the kit the SERVER resolved — never the
  client's saved-gym row.
- **Fixed in passing, each found by building against it:** `SnapAISheetContainer`
  resized **width-only** under a comment promising a long edge, so every portrait
  photo shipped ~1/3 over the token budget and small ones were UPSCALED (now a
  shared `resizeToLongEdge`, used by the scan too, which matters more there —
  Opus-class at $0.0272 an inference); `SwapExercisePopover` listed the **local,
  not-visibility-aware** exercise cache and so could not enforce AC-3.6 (now
  `/exercises/substitutes`, with a refresh-and-retry guard because
  `applyPickerSelection` resolves the pick through that cache and returns
  **silently** on a miss); the in-memory adapter's saved-gym 409 carried no
  `loadoutCode`, making the rename-vs-fail branch untestable.
- **⚠ A REAL bug the mutation sweep surfaced, not the tests:** "Choose one" on an
  `unresolved` row opened an EMPTY picker. An unresolved row has
  `exerciseId: null` by definition, so ranking against it sent
  `forExerciseId: null` — on the one row that most needs replacing.
  `adaptWorkout` sets `substitutedFromExerciseId` to the source precisely so the
  original stays reachable; the container now falls back to it.
- **⚠ A literal U+0000 reached a commit and passed EVERY gate.** It was the array
  separator in `EquipmentAwareSwapSheet`. Prettier, ESLint, Babel and `tsc` all
  accepted it while git treated the file as BINARY — so the one component that
  derives `isUserOverride` rendered as "Binary file not shown" and could not be
  3-way merged. Only Inspector Brad caught it. `file <path>` saying "data" is the
  tell; § Active gotchas now records it.
- **IB: 1 sweep (10 findings: 1 🔴 / 2 🟠 / 5 🟡 / 2 🟢, all addressed) + 1 CLOSED
  verification pass (7 of 8 confirmed closed, 4 residuals + 1 🔵, all addressed).**
  The 🔴 was a permanent hang: the preview request's dedup key was never cleared,
  so re-adapting the same (workout, gym) pair after a close issued no request and
  left the skeleton forever — with no retry affordance, because that only renders
  on an error. The closed pass then found the SAME hang by a second route (a fresh
  `context` object with identical contents cancelled the in-flight request and
  declined to replace it). Two 🟠: the flow's saved-gym list was fetched once per
  app *session*, feeding a stale kit to the swap sheet's containment context; and a
  throw in the scan's image pipeline stranded the sheet on a spinner with no exit.
  **CI action NOT fired** — 1 sweep + 1 closed pass, per the two-sweep cap.
- **LESSON — a surviving mutant has three causes and only one is a test gap.**
  Missing test (write it), dead branch (delete it), or two layers guarding
  different channels (annotate it). This slice hit all three: a real gap in the
  drop filter, a genuinely unreachable un-drop-on-pick branch that was deleted,
  and the touch-vs-a11y `disabled` pair that must stay. Guessing wrong either way
  costs quality — a test that cannot fail, or a deleted safety net.
- **Gates:** prettier (whole tree) · typecheck 8/8 · lint 0-err · build 13/13 ·
  test:unit 19/19 (mobile **460 suites / 5409 tests**; core 285 files / 3123;
  scripts 3 / 112). Mobile coverage 96.55 / 91.01 / 96.63 / 98.01; every new
  Loadout presenter at or near **100 %**. ~60 mutations applied across the new
  guards; all caught bar three annotated redundant-by-design pairs.
- **PR #328 raised; TWO red CI runs before green, both my own doing, and the
  pattern is the lesson.** Run 1 failed on the saved-gym delete test — which I had
  already seen fail locally once and dismissed as the known parallel-load flake.
  It was not: confirming a delete cleared `pendingDeleteId`, which swapped the
  confirm card back for the ROW, and `remove()` takes TWO sequential round trips
  before the list re-reads — so the row the user just deleted **reappeared** for
  that whole window, reading as "the delete didn't work". Fixed with an optimistic
  hide (restored on failure; both directions mutation-verified), and the assertion
  now waits for the cause before the effect. Run 2 failed on a different test with
  a 5000 ms **per-test timeout** in a suite CI took **50.76 s** to run: the six new
  suites were missing the `jest.setTimeout` every other heavy container suite here
  already sets. Green on run 3.
- **⚠ NEXT: device-verify on an EAS dev build against staging (the checklist is in
  the PR body), then merge.** Nothing else is outstanding on the branch.

**2026-07-28 (cont.) — Brad's device run, and the three things it found. All on
the same branch; the flow is STILL not verified working end-to-end by me.**

- **The screens were unreachable, twice, for two different presentation
  reasons.** Attempt 1 mounted the flow as an absolute-fill sibling of the Stack;
  the entry point is `workouts/[id]/index`, which is `presentation: "modal"`, so
  the whole flow rendered *behind* the workout sheet and tapping the card did
  nothing. Attempt 2 wrapped that in an RN `<Modal>` and was **worse** — a
  root-mounted modal cannot present over an already-presented route, so it froze
  the screen with an invisible modal swallowing touches. Brad's detail
  ("if i swipe away the workout, the rest of the screen freezes") is what
  identified it. Now the `/(app)/loadout` route. **The lesson is that I reached
  for fix 2 without re-examining fix 1's premise.**
- **⚠ A BACKEND 500 was the real blocker behind "Couldn't adapt this workout",
  now SPLIT OUT to PR #332 at Brad's request — I could not have found it from
  the mobile side** — the client only sees a
  generic error. Brad pasted the stack trace and it was immediate:
  ``sql`${array}::uuid[]` `` renders a ROW constructor. Four predicates in
  `exerciseRepository`; two of them three months old and never executed, because
  the exercise library filters locally from its SQLite cache. See § Active
  gotchas. **#332 must merge AND staging must be redeployed
  (`deploy-staging.yml` takes a `workflow_dispatch`) before the flow can work on
  device.**
- **⚠ A render test that PINNED the bug.** `exerciseRepositoryLoadout.test.ts`
  already rendered the predicate through `PgDialect` — exactly the guard the
  previous SQL incident prescribed — and asserted `($1)::uuid[]`, the invalid
  shape, as correct. Rendering closes the mocked-`getDb` gap only for defects the
  author knows to look for; it says nothing about whether Postgres can execute
  the result. The replacement bans the bad form mechanically and runs both
  arities, because one id and several fail with *different* errors.
- **"Save this gym for next time" was contingent on the adaptation succeeding.**
  The gym was created inside `save()`, so Brad's 500 lost the named kit and every
  ticked chip — the toggle's label promises something about the KIT, not about
  the variation. It now fires when the user commits the kit, alongside the
  preview rather than before it (that request already spends 2.6 s p50 in
  Bedrock), and `save()` awaits the in-flight create instead of racing it into a
  duplicate-name 409.
- **⚠ The safe-area bug was NOT what it looked like.** `SafeAreaView` from
  `react-native-safe-area-context` is a purely native view that never reads
  `SafeAreaInsetsContext` — so the missing root `SafeAreaProvider` I had flagged
  was a real finding but the WRONG fix, and adding one alone would have changed
  nothing. Inside the `fullScreenModal` route the native measurement returned
  zero, intermittently. Fixed with both halves: a route-scoped provider seeded
  from `initialWindowMetrics`, and the two Loadout presenters moved to
  `useSafeAreaInsets()`. The tests assert the actual numbers (44 / 34), because
  a truthy check passes on `paddingTop: 0` — which is the bug.
- **NOT done, deliberately:** the Gym-tab-in-Train idea (Brad: "worth keeping an
  eye on") — logged under § Open items. And the app-wide root `SafeAreaProvider`,
  which would give every other sheet in the app its home-indicator padding back.


**2026-07-27 (cont.) — LOADOUT Phase 3 backend + Phase 2 FOUNDATION. MERGED as
PR [#326](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/326)
(squash `f0e8929`), branch deleted; all 5 CI checks green. The scan endpoint is complete;
the mobile flow has its contract, its pure logic and its step machine, and **ZERO
screens** — nothing is user-visible or device-verified.**

- **`POST /ai/equipment-scan` SHIPPED** (T-3.1…T-3.3, `46b19d9`). Guard order cloned
  from `nutritionAiEstimateHandler` verbatim because that order IS the cost-safety
  contract and this endpoint is 5× the unit cost. Mounted in `loadoutRoutes`;
  `/ai/equipment-scan` is fully literal so no matcher can capture it, and it did NOT
  tip `packages/web`'s Eden treaty (typecheck 8/8).
- **⚠ SCAN CEILING DECIDED: 6/day, not design § 8.1's 10** (Brad: "go with your
  recommendation… calculated against all costs from one user compared to their
  subscription"). **The 10's reasoning was the flaw** — it was analogised from
  Mealprint's suggest/day-plan/swap ceilings, which are daily-use surfaces, whereas
  **a scan is a once-per-GYM action** because `saved_gyms` persists the result. At
  $0.0272/scan, 6/day = ~$4.90/user/mo worst case, i.e. PARITY with the re-map's
  $5.13, so both Premium+ AI surfaces together are ~$10/mo against ~$32 net (£29.99
  less Apple's 15 %). 10/day would have been $8.16 for one endpoint. Swept through
  `infra/api.ts`, design § 8.1, tasks.md T-3.1 and § Open items.
- **⚠ THE AGGREGATE PER-USER AI CEILING HAS NEVER BEEN COMPUTED, AND IT IS THE
  NUMBER WORTH WATCHING.** The 2026-07-05 bar (£7.30 worst case vs £12.99) was
  per-surface-pair and predates recipes AI *and* Loadout. A `premium_plus` user can
  consume EVERY ceiling: nutrition photo+text (~$9.27) + recipes extract/estimate/
  resolve (UNMEASURED, ~$8.5 est.) + re-map ($5.13) + scan ($4.90) ≈ **$28/mo worst
  case against ~$32 net**. Not a loss, but not a margin either — and it needs a
  dedicated adversary hitting six endpoints daily for a month. Median use is
  ~$1.50/mo (~5 % of net), which is healthy. **The recipes surfaces are the
  unmeasured half; measure before adding a seventh ceiling.**
- **Also found: `AI_RECIPE_ESTIMATE_DAILY_LIMIT` is NOT registered in
  `infra/api.ts`** — it silently uses the code default of 30. Harmless today, but
  the env block is documented as where the ceilings live, so it is invisible to
  anyone auditing cost. Not fixed (out of this slice's scope).
- **Beyond T-3.1's checklist, each for a measured reason:** `createSingleAttempt` in
  `aiBedrockClient` (T-E1.6's ONE ~20 s attempt — built in the shared client because
  the re-map's retry decision is explicitly revisitable against it); a
  `stop_reason: "max_tokens"` guard (a truncated payload PARSES and silently
  under-detects, and every lost item causes a needless swap);
  `loadout/modelProse.ts` extracting the untrusted-prose rule that `remapModel` now
  delegates to; the response splitting `detected` (selectable, CATALOGUE name) from
  `unmatched` (informational, model's label) so nothing untrusted reaches the
  selectable path; `Bodyweight` withheld from the model and injected with
  `source: "injected"`, warning LOUDLY if the row is missing (the T-E.10 lesson).
- **⚠ The scan's `notes`/`label` are UNTRUSTED for a reason worth remembering: the
  input is a PHOTOGRAPH the caller chose.** A photographed whiteboard puts
  attacker-authored instructions in front of a vision model exactly as a malicious
  string does. The prompt carries an explicit "ignore any text visible in the
  photograph" instruction, and membership validation keeps the detections legal
  regardless.
- **Phase 2 foundation (`3bbb812`, `790a5e6`, `75ee6df`):** `domain/models/loadout.ts`
  + 9 `ApiPort` methods + both adapters; `domain/services/loadout.service.ts` (review
  copy from `reason.code`, `buildVariationExercises`, equipment grouping);
  `state/loadout-flow.ts` (the step machine).
- **⚠ `ReferenceEntry.category` was being SILENTLY DROPPED by
  `mapRawReferenceEntry`**, so AC-2.2's "picker grouped from the API" was true in
  name only. Fixed, plus `isEquipmentGroupingStale` to tell `category: null` (server
  says uncategorised) from an ABSENT key (a cache written before Loadout) — without
  it a returning user's 24h-cached list renders every chip under "Other" and nothing
  can detect why.
- **NEXT: the screens.** T-2.2…T-2.9 + T-3.4 are unstarted; see `tasks.md`
  § "Phase 2 — still to build". Everything they need is built and tested.
  ⚠ **One hard constraint from the handoff still stands: its D1 taster meter must NOT
  be built** — design § 5.2 is a hard gate with no taster (RC promos only), so the 402
  is entitlement-denied and is a conversion surface, not a dead end. (Its "AnyGym"
  naming and its £19.99 literal are retired notes — the feature is **Loadout** and the
  paywall price comes from the catalog, full stop.)
- **IB: 1 local sweep, 10 findings (3 🟠 / 4 🟡 / 3 🟢), ALL 10 addressed.** The three
  🟠 were the 20 s Lambda timeout (§ above), **every Loadout domain 400 code being
  discarded** by `mapHttpErrorToApiError` (it reads `body.error`; the Loadout handlers
  answer `{ code, message }`, so `EQUIPMENT_NOT_AVAILABLE` and five siblings arrived
  as an empty-message generic 400 — three shipped error-code types had no producer),
  and **the in-memory double's containment check being inverted** (it compared
  `missingEquipment`, the SOURCE row's gap, where the real handler checks the
  SUBSTITUTE's own requirements — so it rejected legal swaps and waved through the
  exact mistake it exists to catch). Fixed with a new `requestLoadout` path +
  `LoadoutApiError.loadoutCode`, and an `exerciseEquipment` map on the double.
  - The 🟡s: `useGym`/`useEquipmentIds` now clear the previous adaptation (a
    re-collect mid-flow reapplied stale picks by `sortOrder`); `intensity_mismatch` is
    DROPPED on a manual pick (it describes the substitute being replaced, so keeping
    it persisted misinformation into the provenance jsonb); `rowsNeedingAttention`
    now takes `manualPicks` (else a flagged row could never be resolved and a
    Save gate would deadlock); a server-INJECTED `Bodyweight` detection can no longer
    be deselected. The concurrency finding is recorded above rather than fixed.
  - The 🟢s: blank unmatched labels dropped, `deriveVariationName` cuts on a code
    POINT via a new `shared/utils/text.ts` (twin of the backend's `modelProse` —
    mobile shares no package with core), and `describeLoadoutRow` gained a `default`
    branch because `substitution_reason` is untyped jsonb read back for AC-3.3.
  - **Then 1 CLOSED verification pass, which found 5 more (1 🟠 / 4 🟢) — including a
    real bug in my own fix.** The `loadoutCode` union named
    `duplicate_name`/`unknown_equipment`, which are `SavedGymCreateResult` **repository
    statuses** the handlers translate and never serialise; the wire codes are
    `SAVED_GYM_NAME_TAKEN` / `UNKNOWN_EQUIPMENT_TYPE`, and
    `UNKNOWN_SUBSTITUTED_FROM_EXERCISE` was missing entirely. **And the test I wrote
    asserted a hand-invented body the server never sends, so it passed while the
    contract was wrong** — the same "test that cannot fail" class this file already
    has a lesson about. Now a `const LOADOUT_ERROR_CODES` array transcribed from the
    handlers, with the regenerating grep in its docstring
    (`grep -rn 'code: "' microservices/core/src/application/loadout`), a real runtime
    membership check replacing an `as` cast that let `ENTITLEMENT_DENIED` in, and the
    three dead per-endpoint code unions DELETED rather than corrected.
  - **LESSON — a union transcribed from a repository result type is not a wire
    contract.** Read the handler, not the repository, and grep for `code: "` rather
    than inferring. Two of ten members were wrong and two were missing.
  - **CI action NOT fired** — 1 sweep + 1 closed pass locally, per the standing rule
    and the two-sweep cap. The last round of fixes was verified by grepping the
    handlers directly (the authoritative source for a wire contract) plus mutation
    tests, rather than by spending a third pass.
- **Gates:** prettier (whole tree) · typecheck 8/8 · lint 0-err · build 13/13 ·
  test:unit 19/19 (core 285 files / **3123 tests**; mobile 452 suites / **5193
  tests**; scripts 3 files / 112). Changed files ≥ 90 % on all four axes — the three
  new mobile files are **100 %** across the board; scan handler 100/98/100/100, scan
  model 100/95.34/100/100, `modelProse` 100 %. **38 mutations applied across the new
  guards, all 43 caught** — including the exact inverted-containment regression IB
  found and the wrong saved-gym wire code the closed pass caught.



**2026-07-27 — LOADOUT Phase 1 (adaptation engine + preview) — MERGED.
PR [#322](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/322)
squashed to `1a7b956`; branch `claude/loadout-phase-1` deleted. Backend only: no
migration, no mobile, no scan endpoint. All of T-1.1…T-1.11 ticked in
`tasks.md`.**

- **The engine is the HYBRID D7 selected by measurement** (design § 6.0):
  deterministic § 6.2 shortlist (top 25/row) → model selection over that
  shortlist → model reasons. Stages 1, 3 and 4 stayed deterministic, so the model
  changes *which* exercise is picked, never *whether* the pick is legal.
  New `microservices/core/src/application/loadout/engine/` —
  `rankSubstitutes.ts` (pure § 6.2 weights), `adaptWorkout.ts` (partition /
  shortlist / stage-3 assembly), `remapModel.ts` (the forced-tool Bedrock
  adapter), `reasons.ts`, `intensityMismatch.ts`, `types.ts`. Plus
  `loadout/preview/workoutLoadoutPreviewHandler.ts` and
  `exercises/substitutes/exercisesSubstitutesHandler.ts`. New env in
  `infra/api.ts`: `AI_LOADOUT_REMAP_MODEL_ID` (Haiku-class) and
  `AI_LOADOUT_REMAP_DAILY_LIMIT` (shipped as a placeholder 30, **promoted to a
  decision later the same day** — see § Open items → § DECIDED). No IAM change
  needed — the existing Bedrock wildcards cover the model id.

  **The contract Phase 2 consumes** (so it need not be re-derived from code):
  `POST /workouts/:id/loadout/preview` takes EXACTLY ONE of `savedGymId` or
  `equipmentTypeIds` (both, or neither → 400 `EQUIPMENT_CONTEXT_REQUIRED`; both
  keys with the unused one `null` is fine). It returns rows carrying
  `status: kept|swapped|unresolved`, the parent's targets UNCHANGED, an
  `exercise` display block, and `reason = { code, missingEquipment, matchedOn,
  flags, note, selectedBy }`. **`code` drives the copy — the backend emits no UI
  strings.** ⚠ **`reason.note` is UNTRUSTED model prose** (capped at 300 chars,
  unpaired surrogates stripped): a stranger's PUBLIC workout is adaptable
  (AC-1.2) and neither `workouts.name` nor `exercises.name` is length-bounded, so
  **Phase 2 must render it as plain text — never markup, a link, or anything
  actionable.** On the save path, the "doesn't fit your kit" acknowledgement MUST
  set `isUserOverride: true` or the deliberate pick is rejected 400
  `EQUIPMENT_NOT_AVAILABLE`.
- **⚠ `GET /exercises/substitutes` tipped `packages/web`'s Eden treaty into
  TS2589, and it CANNOT be nested out of trouble.** It must precede the
  `/exercises/:id` matcher, so a late-mounting sub-app cannot hold it. TWO nesting
  variants were measured — pairing it with `exercisesSearchHandler`, and
  collapsing all ten exercise routes into one sub-app — and **both moved the same
  error into `microservices/core`'s own `api.ts`**, i.e. from an unused client into
  the build everything depends on. Annotating the handler's response type
  explicitly did not help either: the cost is the extra ROUTE, not its shape. So
  `packages/web/src/lib/eden.ts`'s `@ts-expect-error TS2589` is back — which is the
  remedy that file itself prescribes for this case, and the client has 0
  call-sites. **Don't re-attempt the nesting; it is measured and worse.**
- **⚠ `sort_order` IS NOT A ROW IDENTITY.** No unique constraint
  (`001_initial_schema.sql:699-702` indexes only workout_id / exercise_id /
  superset_group) and `toWorkoutExerciseInsert` writes the client's value verbatim,
  so two rows can share one. Keying the shortlist map on it collapsed one row's
  candidates into another's and produced a **cross-muscle substitution (a squat for
  a bench press) through the guards rather than around them** — reachable via a
  stranger's PUBLIC workout, which AC-1.2 makes adaptable. Fixed with
  `PlanRow.rowKey` (position in the ordered plan). The tool field the model sees is
  still named `sortOrder`, deliberately, so the prompt stays byte-identical to the
  arm E2 measured.
- **Brad's three Phase-1 checkpoints were DECIDED later the same day** — ceiling
  30/day, keep `createWithRetry`, keep the 503 (see § Open items → § DECIDED).
  They shipped as flagged placeholders/recommendations and were promoted to
  decisions in a follow-up, with every doc that assumed "open" swept.
- ~~**Bedrock grant NOT re-verified this session**~~ (**since RESOLVED — Brad
  confirmed both ids in prod, 2026-07-27**) — both SSO tokens were expired and
  refreshing needs an interactive login. The ledger's evidence stands (Brad granted
  Haiku 4.5 in prod 2026-07-26); the check is queued in § Open items rather than
  claimed as done.
- **A model failure is a 503, never a silent downgrade to the § 6.2 ranker.**
  Shipping ranker output under a Premium+ badge is exactly what the bake-off
  rejected (it lost 4-50 and produced Atlas Stones in a hotel room). Raised for
  Brad rather than treated as settled.
- **IB: 2 local sweeps (9 findings, then 3) + 1 closed verification pass (which
  REFUTED one of my own fixes).** 12 defects fixed across 3 commits.
  **The `@inspector-brad` CI action WAS fired this time — at Brad's explicit
  request, not pre-emptively — and came back CLEAN @ `e2ebbbb` with zero
  findings** (`claude-opus-4-7` / `high`). The standing rule still holds by
  default: it bills Brad's subscription and is his to trigger. Worth knowing the
  two gates agreed. The refutation is
  worth remembering: reserving the model's picks to stop a repair cascade
  **traded a filled row for a hole** and then reported `no_candidate` for a row
  that had a candidate. A closed pass asked to verify "(c) no row can now be
  starved" is what caught it — the question was worth asking explicitly.
- **LESSON — a mutation that survives is not always a test gap.** Three surviving
  mutants were EQUIVALENT: the reservation loop's legality / membership /
  prior-use screens change no behaviour, because the repair re-filters all three
  itself. The right response was deleting the dead conditions, not writing tests
  that pretend to pin them. A fourth survivor was a real gap (a KEPT row's
  selection must reserve nothing) and got a test.
- **LESSON re-confirmed — `bun run test:unit` is NOT a typecheck.** `res.json()`
  returns `unknown`; the whole new handler-test suite was green while `tsc` had 19
  errors.
- **LESSON re-confirmed — the shell cwd drifts.** Three commands failed on
  relative paths after an earlier `cd` into `microservices/core` persisted. Prefix
  every path with the repo root.
- **Gates:** prettier · typecheck 8/8 · lint 0-err · build 13/13 · test:unit 19/19
  (core 281 files / **3027 tests** / 98.37 % overall). Every changed file ≥ 90 % on
  lines, branches AND functions; the engine is 100 % lines / ≥ 97 % branches.
  **48 mutations applied to the new guards, all caught.** All 5 CI checks green on
  #322 before merge; the staging deploy fired on merge (Lambda-only — Phase 1 has
  no migration).


**2026-07-26 (cont. 3) — LOADOUT Phase E eval spike. D7 DECIDED BY EVIDENCE:
the HYBRID wins. Branch `claude/loadout-phase-e` (HEAD `d4139d4`, 2 commits),
PR not yet raised. NO product code — script + dataset + verdict + spec updates.**

- **E2 bake-off ran: 3 arms × 80 fixtures (20 workouts × 4 equipment contexts,
  58 of them swap-bearing, 171 swap rows), identical candidate sets, blind
  judge (Opus 4.6) on plans anonymised in hash-determined order.**
  | | legal | muscle fid | pattern/coherence/reason (blind 1–5) | cost/adaptation |
  |---|---|---|---|---|
  | A ranker only | 80/80 | 0.968 | 3.07 / 3.21 / 2.62 | $0 |
  | B model, full pool | 80/80 | 0.822 | 4.43 / 4.10 / 4.02 | $0.0199 |
  | **C hybrid (SHIPS)** | 80/80 | 0.930 | 4.07 / 3.93 / 3.81 | **$0.0057** |
  Head-to-head: **B beat A 52–5, C beat A 50–4, C vs B 25–25 with 8 ties.** So
  the hybrid is judged-equivalent to the full-pool model arm at **28.7 % of its
  cost**, and the § 6.2 ranker survives **as the shortlister** (top 25/row) —
  T-1.2 stays in Phase 1's scope.
- **⚠ ARM A DID NOT LOSE NARROWLY, AND THE REASON IS STRUCTURAL.** § 6.2's
  scoring is dominated by primary-muscle overlap and its `movement_type` signal
  has **no data** — NULL for all 2281 seeded rows (only
  `exercisesCreateHandler`/`exercisesUpdateHandler` ever write it, for
  user-created exercises), so it degrades to `category`, which is `strength` for
  1976/2281. Result: equipment-legal but unshippable swaps — **Barbell Deadlift →
  Atlas Stones** in a bands-only context, **Machine Bicep Curl → Floor Rope
  Climb**, rear-delt fly for a lateral raise. A deterministic-only engine would
  need `movement_type` backfilled across the catalogue FIRST (T-E.11).
- **E1 RAN (Brad supplied 7 photos, 6 stock + 1 real phone photo, "this can do
  for now"). VERDICT: PROVISIONAL GO — and it overturned two design choices.**
  Opus 4.6: **recall 0.966** (28/29), 3 FPs, **0 hallucinated ids**, 23 items
  correctly returned `null`+label; **1.000 on the one real phone photo** (n=1).
  Haiku 4.5: 0.759 recall, 7 FPs, **2 hallucinated ids**, only 3 null-labelled,
  **0.500 on the real photo**, and it missed **`Squat Rack` in 3 of 7 photos**.
  - **⚠ Stock photos are EASY MODE, so 0.966 is a CEILING, not a real-world rate.**
    Scan is a provisional go **as a confirmed draft (AC-2.3)**, NOT established as
    the only collect path. The real ~30-photo set is still wanted (phone, in the
    room, not stepped back, commercial floor with equipment behind equipment).
  - **⚠ design § 8's "Haiku-class first (the task is far simpler than food
    estimation)" is WRONG — it's HARDER. Use the Opus-class id.** Haiku fell for
    both planted look-alikes in the real photo (road bike → `Exercise Bike`, rubber
    floor tiles → `Yoga Mat`) and barely used the `null` escape hatch, i.e. it
    **forces real kit onto the nearest catalogue row** — worse than a miss.
  - **⚠ `createWithRetry` is NOT usable as-is for the scan.** Measured Opus **mean
    10.1 s / max 12.3 s**, and the max already exceeds its own 12 s per-attempt
    timeout → realistic worst case is timeout-then-retry ≈22 s + overhead against a
    hard 30 s. Needs ONE attempt at ~20 s (what GTM § 3 P2 asked for) or a smaller
    image — E1 ran 1568 px/~3000 tokens where prod food photos run 640 px.
  - Scan costs **$0.0272** — ~5× the re-map. At 10/day that's $8.16/user/month
    worst case, which is material against £29.99; first real argument that the scan
    ceiling needs to be low. Also: **exclude `Bodyweight` from scan output** (true
    of every gym; inject server-side).
- **⚠ BRAD'S CRITIQUE WAS RIGHT, AND IT'S A GAP NEITHER ARM CLOSES.** He said
  equipment+muscle matching misses whether the muscle is worked "in the same
  manner", and that a swap may not be able to do it. Measured on the winning arm:
  **10 of 171 swaps put a strength-range row (reps ≤ 6) onto kit that cannot load
  it** — `Barbell Deadlift 4×4-6 → Band Good Morning 4×4-6`, `Barbell Back Squat
  5×5 → Band Front Squat 5×5`, clustered in `bands_only` + strength templates.
  **The exercise choice in those rows is CORRECT (hinge→hinge) and the prescription
  is still unusable** — so no ranker or model improvement fixes it. Cause is § 1
  rule 2 (targets copied from the parent, never model-authored).
  - **My E2 rubric never scored this** — the judge was asked about pattern
    fidelity/coherence/reason quality, never "is this viable at the stated
    intensity". Second time in this eval the instrument was the weak point.
  - **Phase 1 ships DETECTION only** (new **AC-3.5b** + **T-1.11**, design § 7.1b):
    a deterministic check (strength-range parent AND replacement lost every
    loadable equipment type) → `intensity_mismatch` flag through the existing
    AC-3.4 machinery. No model, no cost, no ceiling.
  - **Changing the target to suit the kit (4×4-6 → 3×12-15) is a BRAD DECISION
    with its own slice** — it relaxes § 1 rule 2. Explicitly NOT for the ranker to
    do implicitly.
- **⚠ SPEC CONSEQUENCES ALREADY FOLDED IN — a model is now on the re-map path.**
  `AC-10.2`'s old text ("the deterministic re-map has no ceiling and writes no
  usage rows — it costs nothing to run") is **VOID** and rewritten; new
  **AC-10.3**: programme-level MUST be an async job (120 workouts = 120 model
  calls ≈ 5 min ≈ $0.69, far past the 30 s API Gateway ceiling that § 7.3
  previously said "does not bind"). **That job infrastructure is shared with
  spec-26 Mealprint — build it once.** design § 1 (the canonical section spec-26
  mirrors) also updated; it had still described stage 2 as an open bake-off.
- **⚠ LIVE DATA BUG FOUND (T-E.10, not an engine bug):** `Leg Press` and
  `Leg Curl` resolve to `equipment_required = '{}'` because their seeded
  equipment names have no `equipment_types` row (`Leg Press Machine` /
  `Leg Curl Machine`) and `seedExercises.ts`'s `resolve()` **drops unmapped names
  silently**. `x @> '{}'` is always true, so **a bands-only athlete keeps the leg
  press** — in the seeded "Lower Body" and "Full Body Starter" workouts, i.e. the
  first two a new account owns. Needs a data migration + a seeder guard that
  fails loudly. The blind judge flagged it unprompted on both arms.
- **⚠ OPEN BRAD CHECKPOINTS (see § Open items above for the live list):** the **re-map** daily ceiling
  (deliberately NO number proposed — hitting a cap mid-gym is the bad failure),
  the equipment-scan ceiling (10/day) and the programme cap (120 workouts, whose
  rationale changed even though the number survives).
- **Bedrock:** Haiku 4.5 and Opus 4.6 both re-verified callable in `ess-dev`
  eu-west-2 before the run. Haiku 4.5 is granted in **both** accounts so the
  re-map has no prod grant blocker — but re-verify per account before shipping
  (the 2026-07-26 outage lesson). `assertDevEnvironment()` now refuses to run the
  harness unless `AWS_PROFILE=ess-dev` and the model id starts `eu.`.
- **LESSON — two eval metrics COULD NOT FAIL, and both changed published
  numbers.** `muscleFidelity` returned a fiat `1` on the 22 zero-swap fixtures
  and was averaged over all 80, compressing every arm's gap (real figures are
  0.968/0.822/0.930, not 0.977/0.871/0.949); `nearDuplicatePairs` used an
  asymmetric `i ⊆ j` subset test so detection depended on which row a pick landed
  on (arm B was 13, not 11). Same class as PR #317's three tests that couldn't
  fail. **A default that stands in for "not applicable" is a value that cannot
  fail — use `null`.**
- **LESSON — hand-derived numbers in a document drift from the data.** The first
  verdict's cost/latency/token table was arithmetic in prose on a divisor of 60
  when only 58 fixtures bear a swap. Fixed by making the figures a command
  (`src/resummarise.ts`, free and offline, recomputes from the committed dataset)
  rather than re-spending ~$1.50 on Bedrock. **If a doc quotes a measurement,
  ship the command that regenerates it.**
- **LESSON — deciding a spec question means sweeping every doc that assumed the
  old answer.** Flipping D7 left five surviving contradictions, the worst being
  design § 1 — explicitly "the canonical statement… spec-26 mirrors it" — still
  offering three arms as live options. IB found all five; grep for the old
  premise, don't just add the new section.
- **IB: 1 sweep (18 findings: 2 🟠, 6 🟡, 7 🟢, 3 🔵) + 1 closed verification
  pass.** Both 🟠 were the metric/arithmetic defects above. CI action NOT fired.
- **Gates:** prettier · typecheck 8/8 · lint 0-err · build 13/13 · test:unit
  19/19 (`TURBO_FORCE` on typecheck + test:unit). No coverage claim — the eval
  harness is throwaway scratchpad code and deliberately untested; nothing under
  any package `src/` changed.

**2026-07-26 (cont. 2) — LOADOUT Phase 0 MERGED + production AI outage diagnosed.
`origin/main` HEAD = `86a03a7` (squash of PR #317). Next up: spec-21 Phase E.**

- **PR #317 MERGED** (squash `86a03a7`) — all 5 CI checks green, IB clean @
  `6652a29`. Branch deleted. The four migrations auto-applied to STAGING on merge.
- **⚠ CORRECTION TO A LONG-STANDING LEDGER CLAIM: "PROD MIGRATION APPLY IS
  MANUAL" IS WRONG.** Repeated across many earlier entries in this file, and it is
  stale. `production-deploy.yml` runs `supabase db push --linked` (with a
  `--dry-run` first) as part of the **Deploy Production** job, which fires on
  `release: published` — i.e. when the release-please chore PR is merged and its
  release is published. That workflow has run successfully 8+ times, most recently
  `persistence: v1.8.0` on 2026-07-26. **Production migrations are automatic on
  the release deploy. Do not hand-apply them** (Brad confirmed 2026-07-26).
  - **And the ordering is already correct**: the workflow migrates BEFORE
    `sst deploy`, so the database is always ahead of the code. That is the safe
    direction for the additive Loadout columns — `workoutRepository`'s full-row
    `select().from(workouts)` reads and `GET /exercises/equipment`'s `category`
    projection would 42703 only on the reverse order (new Lambda, old schema),
    which this workflow cannot produce. **The deploy-order hazard flagged on #317
    is handled by CI; no manual sequencing needed.**
  - Residual caveat for a FUTURE change: migrate-then-deploy is only safe for
    ADDITIVE migrations. A destructive one (drop/rename) leaves the old Lambda
    running against the new schema for the length of the deploy — that needs
    expand/contract across two releases, not a workflow change.
- **⚠ PRODUCTION AI OUTAGE — ROOT-CAUSED AND FIXED (by Brad, in the AWS console).
  Claude Haiku 4.5 was never granted in the PRODUCTION Bedrock account**
  (`465891279888`), though it was granted in Development (`111315405717`).
  `POST /nutrition/ai/estimate-text` (5/5 requests) and
  `POST /trainers/me/clients/:id/ai-summary` (8/9; the one 200 was a
  `client_ai_summaries` cache hit) **returned 503 to every production user for 30
  days** while passing every test and working perfectly in staging. Photo
  estimation was fine — different model (`eu.anthropic.claude-opus-4-6-v1`).
  Brad granted Haiku 4.5; production now verifies OK on both ids.
  - **LESSON — BEDROCK MODEL ACCESS IS PER-ACCOUNT AND PER-MODEL.** Staging green
    says NOTHING about production. `eu.` ids are cross-region inference profiles;
    `eu.anthropic.claude-opus-4-6-v1` looks malformed (no `:0`) but is valid —
    don't chase that. `eu.anthropic.claude-opus-5` is still UNGRANTED in prod.
  - **LESSON — the failure was invisible by construction, and this is unfixed.**
    Bedrock's `AccessDeniedException` is a 403 → `isRetryable` declines a 4xx →
    `AiUnavailableError` → the handler **RETURNS** a 503 body → `coreErrorHandler`
    only logs uncaught throws → **not one log line existed for any failure**. The
    provider's explicit "AWS Marketplace subscription cannot be completed" text
    was captured into an error string and discarded. Mobile then relabelled the
    503 as "try rephrasing", advice that could never work.
  - **How to diagnose this class of bug fast:** the API Gateway access log
    (`/aws/vendedlogs/apis/persistence-api-production-apicore-rmbczern`) has
    per-route status + latency. A ~380ms 503 means the provider rejected us
    outright (a 4xx isn't retried); a ~24s 503 means timeouts. Then
    `aws bedrock-runtime invoke-model --model-id <id>` per account for the exact
    exception. AWS profiles: `ess-dev` (dev/staging), `ess-prod` (production —
    Brad added it this session), both via the `ess-dev` SSO session.
- **⚠ PR #318 (deploy-time Bedrock model preflight + failure logging + mobile
  status-aware error copy) was CLOSED UNMERGED at Brad's instruction** — the grant
  is fixed so he doesn't want the gate. **Branch `claude/ai-model-preflight`
  (HEAD `844fd01`) is left in place, NOT deleted.** It contains a working
  `scripts/check-bedrock-access.ts`, `infra/aiModels.ts` (model ids as a single
  source of truth), the `createWithRetry` logging and a shared
  `aiEstimateErrorMessage`. **Do NOT rebuild it from scratch** — cherry-pick if
  the class of failure recurs. Brad's call; don't re-litigate unless asked.
- **STILL TRUE AND UNFIXED (deliberately, per Brad):** a Bedrock failure is
  logged nowhere, and both AI surfaces collapse every non-429 error into
  "Couldn't estimate that — try rephrasing" (`QuickAddSheetContainer.tsx:267`,
  `SnapAISheetContainer.tsx:100`). If AI ever "mysteriously stops working" again,
  that is why, and the fix is on the closed branch.
- **Security audit (Brad asked): server-side entitlement enforcement is REAL, not
  frontend-only.** All six AI endpoints assert `ai_access` before the model call;
  `create_workout` on `POST /workouts` + the fresh-workout branch of
  `POST /sessions/record`; `trainer_clients` on the roster; `loadout` on the new
  variation create. Guard order correct everywhere (entitlement before the model,
  ceilings count actual inferences only, so a 402 never burns quota). The one
  systemic risk: `assertEntitlement`'s catch-all
  `if (feature !== "create_workout") return { allowed: true }` — any new feature
  name added without an explicit routing line **silently allows everyone**, with
  no type error. The three current stubs are deliberately open and nothing on the
  paywall sells them, so there's no live leak.
- Incidental: the prod access log is full of bots probing `/.env`,
  `/.aws/credentials`, `/.git/config` — **all 404, nothing exposed.** Noise.

**2026-07-26 (LOADOUT Phase 0 — backend data model). PR [#317](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/317) MERGED (squash `86a03a7`); was branch `claude/loadout-phase-0`, HEAD `6652a29`.**

- **Scope:** spec-21 Phase 0 = T-0.1…T-0.11, backend only. 4 migrations
  (`saved_gyms`; `workouts` parent linkage; `workout_exercises` provenance;
  `equipment_types.category`), `schema.ts` mirror, `SavedGymRepository` +
  service + 4 CRUD handlers, `GET`/`POST /workouts/:id/variations`, the
  `loadout` EntitlementFeature + `assertLoadout`, feature-aware
  `pickUpgradeTier`, `isNull(parentWorkoutId)` on BOTH `mine` paths, new
  `loadoutRoutes.ts` sub-app.
- **⚠ MANUAL PROD MIGRATION ×4 + DEPLOY ORDER.** Migrations must land BEFORE
  the Lambda: `workoutRepository`'s four full-row `select().from(workouts)`
  reads now emit the new columns and `GET /exercises/equipment` projects
  `category`, so a Lambda ahead of the migrations 42703s **every workout read
  and the shipped mobile equipment picker** — features older than Loadout.
  Accepted, not fixed (explicit projections would restate ~13 columns 4×).
  ~~**`20260725194527_premium_plus_tier.sql` is STILL PENDING on prod and must
  land first**~~ — **STALE, corrected 2026-07-26 (cont. 3): verified present at
  tag `persistence-v1.8.0`** (`git cat-file -e persistence-v1.8.0:supabase/...`),
  and that release deployed, so `loadout_access` IS on prod. What is NOT yet on
  prod is Phase 0's four migrations + the spec-28 consent migration — they sit on
  `main` behind **open release PR #319 (v1.9.0)**; merging it publishes the release
  and the prod deploy applies them.
- **`loadout_access` is deliberately NOT in the shared `loadTier` projection** —
  it's on the hot path of `create_workout` + `ai_access`, so a young
  hand-applied column would break features older than itself.
  `loadFreeTierLoadoutAccess` confines the blast radius to Loadout.
- **A root `.use(loadoutRoutes)` HELD** — no TS2589, including packages/web's
  Eden treaty. The nutritionRoutes comment's "any new leaf route MUST join an
  existing sub-app" is over-cautious for ONE grouped sub-app. Verified with a
  full-workspace `TURBO_FORCE=true typecheck`.
- **SIX equipment categories, not design § 2.3b's five** (Brad's steer). The
  five left bands/ropes/sled/foam roller/yoga mat/box homeless, and "bands only"
  is one of E2's four canonical contexts. `accessories` is the sixth; bench +
  squat rack sit with free weights. design § 2.3b + AC-2.2 updated to match.
- **Two Phase-1 guards PULLED FORWARD** (recorded in tasks.md § "Landed in
  Phase 0 beyond the checklist"): exercise read-visibility on every submitted
  row (new `ExerciseRepository.findUnreadableExerciseIds`), and saved-gym
  ownership when `sourceGymId` is claimed. T-1.6 keeps only the containment half.
- **`GET /workouts/:id/variations` has NO parent read gate, deliberately.** It
  was redundant (response only contains `created_by = caller`) and harmful:
  parent read access is REVOCABLE, so a spec-25 offboarding would have made the
  athlete's own variations unreachable from every surface at once (hidden by
  `parent_workout_id IS NULL` + 404 here).
- **Housekeeping:** `specs/26-coach-data-sharing-consent` → **`specs/28-`**
  (26 was used twice; 45 inbound refs fixed). The applied `20260720230030`
  migration's `COMMENT` still says "(spec 26)" — deliberately unedited.
  **tasks.md T-P0.10 amended**: create the Premium+ ASC products but leave them
  UNSUBMITTED/UNATTACHED until the Loadout launch build.
- **Gates:** prettier · typecheck 8/8 · lint 0-err · build 13/13 · test:unit
  19/19 (core 270 files / **2791 tests**, mobile 449 suites / 5046). Every
  changed file ≥90% (new handlers + savedGymService 100%).
- ~~**⚠ OPEN Brad checkpoints, NOT decided:** equipment-scan ceiling (proposed
  10/day) and programme cap (proposed 120 workouts) are still Claude proposals.~~
  **The scan ceiling was DECIDED 2026-07-27 at 6/day, not 10** (§ Open items →
  § DECIDED). The programme cap is still open. § Open items is the live list.
  **Phase E blocked on ~30 real gym photos from Brad** (E1's dataset).
- **IB: clean @ `6652a29`** — 2 sweeps (7 findings, then 5) + 1 closed
  verification pass. CI action NOT fired. The sweep-2 🟠 was a genuine
  production bug: **`isSavedGymNameConflict` read `code` off the thrown error,
  but Drizzle puts the SQLSTATE on `.cause`** — so every duplicate gym name
  500'd instead of 409'ing, and the test fixture used a flat error shape the
  driver never produces. `stripe/pgErrors.ts` already documented the cause-chain
  walk. **LESSON: when catching a Postgres error by SQLSTATE, walk `.cause` —
  and model the fixture on what the driver actually throws, or the test proves
  nothing.**
- **LESSON — three tests I wrote could not fail.** One asserted a property of
  its own mock fixture (`expect(tx).not.toHaveProperty("update")`); one asserted
  the mock's return value instead of the SQL projection (so dropping a column
  from a `select()` stayed green — the mocked-getDb blind spot in a new
  disguise); one used the wrong driver-error shape. All found by mutation
  testing, all now sensitive. **Mutation-test every new guard — it is the only
  thing that catches a test that cannot fail.**
- **LESSON re-confirmed — `git add -A` swept in Brad's pre-existing untracked
  `docs/app-store/` + `marketing/*.md`.** Caught before committing (the #159
  lesson). Stage with explicit pathspecs and inspect `git diff --cached
  --name-only` first.
- **LESSON re-confirmed — the shell cwd drifts.** Running vitest from the repo
  root instead of `microservices/core` produced 20/20 phantom failures (wrong
  config resolution) that vanished from the package dir. Always `cd` with an
  absolute path before a test run.

**2026-07-25/26 (LOADOUT kickoff + App Store 3.1.2 rejection fix). THREE PRs ALL MERGED to `main` at Brad's instruction: #312 spec triplet (`e7d9556`), #314 marketing copy (`2ae43ad`), #313 M19-P0 + paywall truth pass + Apple compliance (`fe28bd8`). `origin/main` HEAD = `fe28bd8`.**

- **A — spec-21 triplet authored** (`requirements.md` / `design.md` / `tasks.md`), superseding `BRIEF.md`. Loadout = ADAPT an existing workout/programme to available kit, saved as a variation under the parent; original never mutated. Phased P0 → 0 (data model) → 1 (ranker + adaptation) → 2 (mobile) → 3 (scan) → 4 (coach programmes), one phase per PR. Twinned with spec-26 Mealprint § 1 (design § 1 is the canonical statement of the candidate-constrained contract).
- **⚠ TWO PREMISE CORRECTIONS — do not re-inherit the old ones.** (1) **There is NO deterministic substitute ranker to reuse.** `BRIEF.md` § Reuse and the GTM brief both say there is; what exists is the orphaned Postgres fn `get_alternative_exercises` (`002_functions_and_triggers.sql:432`, 50/20/15/±15 weights, **zero TS callers, no route, no tests**) plus `SwapExercisePopover`'s unranked muscle filter. The ranker is net-new Phase-1 work; formula inherited, implementation not. (2) **`equipmentAny` is array OVERLAP (`&&`); Loadout needs CONTAINMENT (`@>`)** — new `equipmentSubsetOf` axis, and `COALESCE(equipment_required,'{}')` is load-bearing (legacy NULL rows). Also `profiles.available_equipment` is write-only/unvalidated — `saved_gyms` supersedes it.
- **⚠ The GTM brief's "mobile paywall is catalog-driven, verify it degrades gracefully" is FALSE.** Both presenters — including the LIVE iOS rail — did `find(t => t.tierName === "premium")`. A new catalog row rendered **no card at all**. P0 rewrote both to iterate non-trainer catalog rows.
- **B — M19-P0 shipped on `claude/m19-p0-premium-plus`** (shared prerequisite with spec-26 — built once, do NOT build twice). Migration adds the `premium_plus` row (£29.99/£299.99) + `subscription_tiers.loadout_access` (true for premium_plus + 3 trainer tiers). No enum — `tier_name` is text+unique, so a new tier is just a row. Registered in `SubscriptionTierName`, `coerceTierName`, `nextTrainerTierUp`, `RC_ENTITLEMENT_IDS`, `rcEntitlementToTier`, `TIER_RANK` (renumbered, premium_plus above premium), `resolveTrial` (shares `has_used_user_trial` with premium), and the mobile maps.
- **⚠ THE ROW IS SEEDED `is_active = false` ON PURPOSE.** `listActive()` filters on it and the new paywall renders every active non-trainer row — an active row publishes a buyable £29.99 card selling a tier whose differentiator doesn't exist. **Launch = a one-line `UPDATE subscription_tiers SET is_active = true WHERE tier_name='premium_plus';` in its own migration, once Phase 2 is device-verified.** The row still exists so the `user_subscriptions` FK resolves and RC promotional entitlements can be granted pre-launch.
- **⚠ `listActive()` now projects explicitly** (omitting `loadout_access`). A bare `select()` emitted every `schema.ts` column, so a Lambda deployed before the hand-applied prod migration would 42703 the PUBLIC `GET /subscription-tiers` and show every user "Failed to Load Subscription Options". **Deploy-order hazard both ways:** the reverse (RC `premium_plus` entitlement arriving before the catalog row is on prod) FK-fails the webhook into a retry loop.
- **⚠ MANUAL PROD MIGRATION** `20260725194527_premium_plus_tier.sql` (staging auto-applies on merge). **ASC/RC ops runbook handed to Brad in chat, NOT committed** — products at £29.99/£299.99, RC entitlement **lookup_key literally `premium_plus`** (`revenueCatClient.ts:107` reads `lookup_key`, not product id), both attached to the `default` offering. Product ids must contain the literal `premium_plus` — `tierFromProductId` is a substring ladder and `premiumplus`/`premium.plus` would silently grant Premium.
- **Deliberately NOT built in P0:** the `loadout` EntitlementFeature + `assertLoadout` (Phase 0), and feature-aware `pickUpgradeTier` — `loadout` doesn't exist as a feature yet, so that branch was unreachable and only passed coverage behind a `v8 ignore`. Reverted and moved to Phase 0. **No taster code anywhere** — hard gate, RC promos only.
- **Gates (P0):** prettier · typecheck 8/8 · lint 0-err · build 13/13 · test:unit 19/19 (core 268 files/2700 tests/98.47% cov, mobile 448 suites/5032 tests).
- **LESSON re-confirmed (twice):** `bun run test:unit` is NOT a typecheck. After reverting the `pickUpgradeTier` signature the suite was green while `tsc` failed on the stale two-arg test calls. Run `TURBO_FORCE=true bun run typecheck` separately, always.
- **LESSON:** three DIFFERENT suites flaked under parallel load this session (`ClientDetailContainer`, `trainersMeGenerateClientAiSummaryHandler`, `useMySubscription` — the last has a pre-existing "Jest did not exit" open handle). All passed in isolation. Don't chase a single-suite failure before re-running it alone.
- **LESSON:** local `main` was **stale by one merge** (#311 Loadout rename + £29.99 reprice + spec-26 Mealprint). I flagged three "drift" items to Brad that were pure stale-checkout artefacts. **`git fetch` before trusting the working tree at session start.**
- **B is PR [#313](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/313); marketing companion is [#314](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/314).** Five IB sweeps on #313.
- **⚠ UNBUILT-FEATURE SWEEP (Brad, 2026-07-25): "the only scope we have are the two — Loadout and Mealprint".** Analytics, data export, **Gym Buddy** and **"N AI-generated workouts per month"** were all sold across the paywall and NONE exist (no analytics screen, no export path, `gym_buddy` is an `assertEntitlement` stub with no backend surface or UI, no workout-generation path in `application/workouts`). Took FOUR passes to find them all because the same string lives in three kinds of place: (1) `getFeaturesList`'s `isTrainer` branch — **UNREACHABLE at runtime** (coach tiers render via `TrainerSubscriptionCard`, which doesn't take it); (2) hardcoded JSX in `TrainerSubscriptionCard` — what coaches actually saw; (3) **`subscription_tiers.description`**, seeded in 004, rendered verbatim in the Profile Drawer for EVERY user (free users too, via the synthesised free row) — TypeScript cannot reach it, needs a data migration. **LESSON: when de-claiming a feature, trace every channel it reaches the user through, not just the string you found first.**
- Replacement copy: the consumer card now shows **AI nutrition logging (Snap AI, shipped)** where the AI-workout count was — without it Premium's card read identically to Free's. KEPT because real: "AI supported reporting" on the coach card (`POST /trainers/me/clients/:clientId/ai-summary`, rendered in coach Client Detail) — one IB sweep wrongly flagged it as unbuilt; an earlier sweep had verified it. **Don't take a single sweep at face value on a "this doesn't exist" claim — grep for the endpoint.**
- **STILL OPEN (Brad's):** "(Save 20%)" on the yearly toggle — every seeded annual price is 16.7% off. Pre-existing, on an App Store review surface.
- **LESSON — turbo caches `test:unit` too.** `supabase/migrations/**` is NOT an input to `@persistence/core#test:unit`, so editing a migration doesn't invalidate the cache and a stale green hides a real failure (cost a red CI run on #313). **Run `TURBO_FORCE=true bun run test:unit` before pushing**, same as typecheck.
- **LESSON — the shell cwd silently reverted from the worktree to the main checkout mid-session** and a fix landed on the wrong branch; a later `git checkout --` (cleaning up after mutation testing) then reverted an uncommitted edit in the worktree. **Prefix EVERY tool path with the worktree path, and never `git checkout --` a file with uncommitted work in it.**
- **Mutation-test every new guard.** Three tests I wrote could not fail (one asserted `toBeLessThanOrEqual(1)` where both branches gave ≤1; two asserted substrings that the migration's own comment prose satisfied). All found by IB, all now verified by breaking the implementation and watching them fail.
- Restored the 2026-07-23 BRIEF-7 ledger entry, which was written but never committed (it was sitting uncommitted in the working tree and #311 landed a 07-24 entry on top of it).

### 2026-07-26 additions (same workstream)

- **⚠ APP STORE REJECTION (2026-07-26), Guideline 3.1.2** — no functional Terms
  of Use (EULA) link in metadata. Decision: **Apple's STANDARD EULA**, no custom
  agreement uploaded. Runbook is Brad's `docs/app-store/`. Code side landed in
  #313: `domain/models/legal.ts` (single source of truth for
  `TERMS_OF_USE_URL` / `PRIVACY_POLICY_URL` / `SERVICE_TERMS_URL`; `consent.ts`
  re-exports), `SubscriptionLegalFooter` rendered on BOTH paywall rails.
- **⚠ 3.1.1 FIXED, and it was the bigger risk.** The annual Small Business /
  Medium-Enterprise tiles rendered a **"Contact Sales" mailto** — selling a
  subscription that unlocks in-app coach functionality OUTSIDE IAP, from the
  paywall. Annual IAP isn't possible for both anyway (**£3,000/yr is above
  Apple's standard price points**). Those tiers are now hidden on the yearly
  cycle (`MONTHLY_ONLY_TIERS`) + an explanatory note; `handleContactSales`,
  `SALES_CONTACT_EMAIL` and `contactSalesMode` all deleted. **Do not
  reintroduce a sales mailto on a purchase surface.**
- **⚠ `NSHealthUpdateUsageDescription` was FALSE** — claimed "We do not write or
  modify your health data" while `writeSleep`/`writeBodyWeight` are live and
  write scopes are requested. Rewritten. Purpose strings must match behaviour.
- **Disclosure copy is STORE-AWARE** — `rail="store"` resolves Apple vs Google
  Play by `Platform.OS`, so a future Play submission needs no call-site change.
  `rail="card"` for the Stripe rail.
- **PAYWALL TRUTH PASS (Brad, 2026-07-25): only unshipped features we advertise
  are Loadout and Mealprint.** Analytics, data export, **Gym Buddy** and
  **"N AI-generated workouts per month"** were all sold and NONE exist
  (`gym_buddy` = entitlement stub, no workout-generation path anywhere).
  Stripped from `getFeaturesList`, `TrainerSubscriptionCard`,
  `SubscriptionSuccessContainer`, the tier `description` column (migration step
  4 — the Profile Drawer renders it verbatim, TypeScript can't reach it) and
  the marketing site (#314). Replaced on the consumer card with the row
  `ai_access` really unlocks: **AI nutrition logging** (Snap AI, shipped).
  "AI supported reporting" on the coach card KEPT — the AI weekly client
  summary is real.
- **"(Save 20%)" → "(2 months free)"** — every annual price is exactly 10x
  monthly, i.e. 16.7%, so the old copy overstated on a review surface.
- **⚠ SPEC RE-SEQUENCED (Brad, 2026-07-26): new Phase E eval spike.** The scan
  was sequenced LAST despite being the highest-value AND highest-risk piece.
  **E1** measures whether a vision model can actually read a gym (needs ~30
  real gym photos — **Brad's input, currently blocking**); the scan endpoint
  then ships INSIDE the Phase 2 slice. **E2 is a bake-off**: deterministic
  ranker vs candidate-constrained AI composition, scored blind — **D7 is now
  decided by evidence, not asserted.** Hallucination is NOT a reason to prefer
  deterministic: under D6 the model picks ids from a server-built list.
- **⚠ DO NOT submit the `premium_plus` ASC products with the next build** —
  the tier ships `is_active = false`, so a reviewer can't reach it and an
  unreachable IAP product is its own rejection. Create, leave unsubmitted,
  attach at the Loadout launch build.
- **Design handoff stays at `~/Downloads/Any Gym/project/`** — Brad confirmed
  2026-07-26 it's a stable path and won't move, so it is deliberately NOT
  committed. The old readiness-brief action to commit it is CLOSED.
- **LESSON (cost):** five Inspector Brad sweeps on one PR, each with an
  open-ended "find anything new" prompt, burned a large share of the context
  window. Cap at two sweeps + one CLOSED verification pass ("confirm these N
  items, findings only"), and ask recon agents for conclusions with file:line
  pointers rather than quoted code.
- **LESSON (worktrees, again):** the shell cwd silently reverted from the
  worktree to the main checkout mid-session and an edit landed on the wrong
  branch. **Always pass absolute paths inside a worktree; re-check `pwd`.**

### 2026-08-06 — GTM D9 daily-cap copy correction

- `AIFailsafePresenter` is mounted only for Loadout's `429 ai_daily_limit`
  branch. Its former “short break / little while” copy misrepresented a limit
  scoped to workout adaptations and a 00:00 UTC boundary; the presenter now
  names that feature-specific ceiling and uses timezone-neutral reset wording
  while retaining the manual-workout path.
- Regression coverage asserts the scoped daily-reset copy and rejects vague
  timing language and the locally ambiguous “tomorrow”. Focused presenter +
  Loadout flow: 70/70 tests passed.
- 390 × 844 visual baseline: `/Users/bradleysimms-evans/.codex/visualizations/2026/08/05/019fd228-9f67-7fa0-913e-7e03bd314bff/ai-failsafe-daily-limit.png`.

### 2026-08-06 — Web pricing visual polish

- Corrected the pricing section's inherited `.sec-head` flex layout so the
  eyebrow, title, description and cadence control follow the centred hierarchy
  in the GTM D9 web handoff. The adaptive-suite definition is centred with the
  same composition.
- Brought the desktop grid back to the handoff's proportions: 1048px content
  inside the 1160px marketing container at 1440px, 16px gutters and 18px card
  radii. Removed the compounded 37px subtitle-to-suite dead zone; cards now use
  16px into the suite strip and 18px into the feature list.
- All cards now carry a consistent base shadow and a stronger lift/border glow
  on hover or keyboard focus, with reduced-motion handling. Organisation
  highlights use cyan rather than inheriting the consumer gold treatment.
- Visual baselines:
  `/Users/bradleysimms-evans/.codex/visualizations/2026/08/05/019fd228-9f67-7fa0-913e-7e03bd314bff/web-pricing-polish-individual.png`
  and
  `/Users/bradleysimms-evans/.codex/visualizations/2026/08/05/019fd228-9f67-7fa0-913e-7e03bd314bff/web-pricing-polish-organisation.png`.

### 2026-08-07 — Staging full-suite timeout correction

- The post-#371 staging run failed only in `useAutoRetryOnWorkoutLimitResolved`'s
  upgrade case: its async assertion retained RTL's 1-second default while the
  equivalent deletion case already allowed 5 seconds. The behavior passed in
  isolation and five consecutive stress runs; the full 494-suite mobile run
  passed 6,217/6,217 after aligning the upgrade assertion to the established
  5-second bound.

### 2026-08-31 — Offline bootstrap and Android launch hardening

- Critical Fuel, You/Progress and exercise read models now warm after auth and
  on genuine reconnects, so a user does not have to visit every tab online
  before those screens work offline.
- Startup connectivity observation is race-safe and probe failures are handled;
  a stale async snapshot can no longer suppress a later reconnect warm.
- Fuel bootstrap never replaces optimistic SQLite state while a contributing
  nutrition mutation is pending, failed or entitlement-blocked, nor when the
  queue drain itself fails.
- Campaign banner/nav jumps retain the landing pathname before `#download`, so
  App Store `ct` and Play Install Referrer attribution survive platform choice.
- Full pre-PR gates passed: formatting, typecheck, lint (0 errors; existing
  warnings only), build and all unit tests, including mobile 503 suites / 6,390
  tests.

### 2026-09-01 — Spec 31 Inspector follow-up

- Validated both CI Inspector findings on backend PR #426. Athlete relationship
  reads previously repeated the seven-query coaching aggregate for every active
  specialist; they now batch all trainer IDs into one fixed seven-query read,
  while the coach-detail single-relationship contract delegates to the same
  implementation.
- Pending habit JSON can no longer override its canonical effective `from`
  date; the typed field is applied after spreading the stored configuration.
- Regression coverage includes PT + physio batching, per-trainer aggregate
  isolation, SQL-enforced per-trainer programme/workout/brief bounds, and an
  untrusted `pending.config.from` collision.

### 🟢 2026-09-04 — FOUNDING-OFFER post-review hardening (branch `feat/founding-offer-admin`)

Security review findings F1–F10 are now captured under
`specs/milestones/FOUNDING-OFFER/SECURITY_REVIEW-2026-09-04.md`; its seven
hardening work packages are implemented. The public founding page is
informational only: bank details, Payment Link buttons, their build variables,
and deploy wiring are removed. Payment remains out of band and privately
coordinated.

Founding grants now refuse a live `rc_` subscription unless an admin explicitly
accepts the sync risk; pending redemption defers against one and writes one
audit marker. Bank-transfer and privately sent Stripe-link grants require a
trimmed payment reference. No-account invites and the public page state the
90-day redemption window.

Applied payment records survive profile deletion through `ON DELETE SET NULL`.
`applied_at`, not a nullable `user_id`, defines pending state, so a retained
`account_deleted` grant stays counted and cannot attach to a replacement
account with the same email. A real PGlite lifecycle test covers retention,
non-redemption, seat accounting, and a legitimate repurchase.

The web and in-app Privacy Policy copies both carry the 4 September 2026
founding-purchase retention disclosure. Visual baseline:
`/Users/bradleysimms-evans/.codex/visualizations/2026/09/04/01a06cdf-2dcb-78e3-b9c3-b1b10954f357/founding-privacy-retention-wp6.png`.
Production Confirm email was reported ON; staging remains Brad's dashboard task
and is the first staging smoke-test precondition. The original founding
migration was verified absent from the connected production migration history
and founding tables were absent, so it was safely corrected in place.

Verification after WP6: root typecheck **9/9** packages; lint zero errors
(existing warnings only); root tests green after one isolated rerun of two
unrelated web timeouts (**353 core files / 4,340 tests; 30 web files / 879
tests; 523 mobile suites / 6,594 tests**); production web build green. Final
full gates and the local Inspector Brad sweep remain the WP8 pre-push gate.

WP8's first full-branch Inspector sweep found five additional release defects,
all fixed before push: the CloudFront CSP now permits the stage Supabase origin
used by admin magic-link auth; `granted_by` retains an immutable issuer UUID
without an FK that could block administrator deletion; store-subscription
guards use the shared expiry-aware live predicate; accounts inside the soft
deletion window are refused a paid grant; and the once-only deferred audit is
enforced by a partial unique index plus conflict-ignore insert. Behavioural
tests cover the CSP input, user lookup/store provenance, deleted-account admin
rendering, the new 409, expired store rows, issuer deletion, and concurrent
audit deduplication. The final root gate is green: Prettier; typecheck **9/9**;
lint zero errors (existing warnings only); build **14/14**; unit tests **21/21**
tasks, including **354 core files / 4,352 tests**. Hardening-diff coverage is at
least 90% for statements, branches, functions and lines; the pre-existing
whole-PR coverage debt remains tracked separately from this post-review scope.

The CI Inspector follow-up on `b0a77209` found a pending-grant/RevenueCat
TOCTOU. RevenueCat activation and founding subscription writes now share a
transaction-scoped per-user advisory lock, and both pending application and
immediate grant creation recheck live store entitlement after taking that lock.
The default path leaves the seat pending; the admin's explicit store override
still permits supersession. Regression coverage proves a store winner does not
populate `user_id`, `applied_at`, or `subscription_id`. The complete root gate
remains green after the fix: Prettier, typecheck, lint (existing warnings only),
build, and all unit-test tasks.

The same PR now treats individual and coach pricing as live: every IAP plan
card links to the existing cross-platform `/#download` section with “Get the
app” instead of rendering a disabled “Coming soon” placeholder. The
organisation sales CTAs are unchanged. Regression coverage is revert-checked.
Visual baselines:
`/Users/bradleysimms-evans/.codex/visualizations/2026/09/04/01a06cdf-2dcb-78e3-b9c3-b1b10954f357/pricing-live-cta-consumer-cards-light.png`,
`/Users/bradleysimms-evans/.codex/visualizations/2026/09/04/01a06cdf-2dcb-78e3-b9c3-b1b10954f357/pricing-live-cta-coaches-dark.png`,
and
`/Users/bradleysimms-evans/.codex/visualizations/2026/09/04/01a06cdf-2dcb-78e3-b9c3-b1b10954f357/pricing-live-cta-consumer-mobile.png`.

### 🟡 2026-09-04 — AUTH + CARDIO/ACTIVITY LOGGING (branch `codex/auth-cardio-logging`)

Password inputs on sign-in, sign-up and password reset now have accessible
show/hide controls, disable keyboard correction/capitalisation, and show live
confirmation match state without altering the submitted password. Exercise
creation supports strength, cardio and plyometric categories; cardio no longer
requires a muscle group. Active sessions persist each exercise category and
show category-specific logging: weight/reps for strength, time plus km/mi for
cardio, and reps plus jump distance in cm/in for plyometrics.

The Workouts screen can start a retrospective workout with a past local date
and explicit duration. Cardio sessions can be marked indoor/outdoor and given
an optional location; those values, logged activity time and distance appear in
the completed-workout summary. Distance and time records are calculated by the
core service and rendered on exercise detail/progress surfaces. Canonical stored
units remain seconds and metres. Migration
`20260904130000_session_activity_metadata.sql` adds session environment,
location metadata and the per-session exercise-category snapshot, and must be
applied before deploying the matching API.

Formatting, all nine package typechecks, lint (zero errors), all fourteen build
tasks and the full unit suite are green (**524 mobile suites / 6,623 tests**;
**21 workspace tasks**). Visual QA was attempted but is blocked locally: the
generated iOS build cannot resolve the React-Core-prebuilt pod source, while the
installed staging dev client lacks ExpoTrackingTransparency and cannot load
this checkout's bundle. No generated native project was retained.

The mandatory local Inspector Brad pre-PR pass found seven category and edge
case defects. All are fixed with regressions: cardio PRs are category-gated,
summary activity totals include completed cardio sets only, offline cardio PR
prediction matches the server, retrospective mode survives pointer recovery,
category edits recompute muscle arrays, malformed activity inputs clear stale
values, and retrospective duration is bounded to 24 hours. The complete gate
suite above was rerun after these fixes. The follow-up Inspector pass found two
lifecycle-boundary defects: server PR semantics depended on an exercise's
current category, and upgraded local active sessions could resume without a
category. Session exercises now store the category snapshot used when they were
logged, and SQLite upgrades/backward reads restore it from the cached exercise.
The complete gate suite is green after both fixes; a closed Inspector re-sweep
then caught two alternate-entry-path gaps. Trainer-recorded sessions now accept
the same activity metadata/category fields as self-recording, and piecemeal
session exercise creation resolves visibility and snapshots the source exercise
category. Regressions cover both paths, the complete gate suite is green, and
the final closed local Inspector Brad sweep returned clean.

The PR #434 CI Inspector follow-up found two mobile boundary cases. Cardio
duration/distance fields now preserve focused, in-progress text while SQLite
echoes canonical values back through the parent, then canonicalise on blur.
Retrospective dates are displayed from device-local calendar components rather
than a UTC string slice, and same-day logging before noon clamps completion to
the current instant instead of rejecting the selected day. Focused regressions
cover the command-echo and timezone/calendar-day paths. The full repository
gate is green (**524 mobile suites / 6,627 tests; 21 workspace tasks**) and the
local Inspector Brad follow-up is clean.

A second PR #434 CI Inspector follow-up found that retrospective session setup
backdated the still-live session clock, and that exercise detail filtered a
globally limited PR response. Retrospective sessions now keep `startedAt` at
the actual start instant and derive their historical interval only when they
are finalised. The PR endpoint accepts an exercise scope that is applied in SQL
before ordering/limiting, with matching offline-cache behaviour. The
retrospective production date path now uses a direct `date-fns` dependency
(`4.4.0`) for local-day parsing, validation and date arithmetic. Regression
tests cover both review leads, and the full repository gate is green (**524
mobile suites / 6,628 tests; 21 workspace tasks**).

### 🟡 2026-09-03 — FOUNDING-OFFER MOBILE REFERRAL ENTRY (branch `codex/founding-referral-ota`)

Work package B is implemented from store-build base `ea85b774` at app version
`1.1.2`, isolated from the native Meta/ATT/ExpoSQLite changes on
`codex/mobile-release-drag-loader-meta`. The mobile adapter now covers
`GET /referrals/me`, `POST /referrals/claim` and `DELETE /referrals/me`; the
user-scoped React Query hooks use `['referral', userId]`. The shared plan
surface shows optional referral entry on both native-IAP and catalogue rails,
with onboarding success, unlocked Change, locked read-only, verbatim neutral
server errors, and explicit abort of an in-flight claim when Skip is pressed.

No package, Expo config, permission, runtime-version, or other native change was
made. Mobile typecheck and lint pass (13 pre-existing warnings, zero errors),
and the full non-coverage Jest suite passes (**516 suites / 6,516 tests**).
Changed referral UI/hooks coverage is **100% statements/functions/lines** and
**93.93% branches**. Staging/production EAS Updates and iOS/Android device checks
remain deliberately unperformed pending release approval and a deployed staging
backend.

Brad approved the founding-access copy on 2026-09-03. Rows whose
`externalSubscriptionId` starts with `founding_` now remain technically
cancelled-at-period-end but render as active fixed-term access: “Access active”
and “will not renew automatically”, with no reinstatement instruction. The iOS
manage screen uses the same semantics.

### 2026-09-01 — Spec 31 onboarding and experience polish

- Implemented the once-only, seven-page onboarding journey with persisted
  server/SQLite state, Welcome whole-journey Skip, later page-level Skip, two
  role tiles, single-select Nutrition/Train choices, and the existing profile,
  Habit Setup and subscription experiences. Recommended plans retain live store
  pricing, restore, legal copy, `Show other plans`, and `Continue with Free`.
- Added separate Weight and Body Fat history pages from You/Progress, an
  exercise-detail Estimated 1RM banner, OTA-safe block reorder across create,
  edit and live workouts, and athlete-safe coaching assignments in the existing
  Train surface. Home and the tab structure remain unchanged.
- Backend additions: user-scoped onboarding state, analytics allowlisting,
  exercise performance-summary aggregation, and a purpose-built athlete
  coaching aggregate;
  migration `20260901120000_onboarding_states.sql` enables RLS and keeps writes
  on the authenticated backend rail.
- Onboarding has no environment rollout switch or account-age cutoff: when
  this mobile release ships, every existing or new authenticated account with
  no terminal onboarding state enters at Welcome, while an `in_progress`
  account resumes at its persisted page. Only `completed` or `dismissed`
  accounts enter Home directly. Experience-polish surfaces have no environment
  rollout switch either and ship enabled with this mobile release. Native iPhone
  16 Pro visual QA and Android emulator QA caught and corrected wrapped headings;
  evidence is in the Codex visualizations folder for this task. DOB uses the
  existing JS calendar extraction, so this release needs no new native binary.
- The local Inspector Brad sweeps found and the implementation now fixes
  serialized onboarding writes, body-fat-only logging, immediate history
  refresh, recommendation Skip, relationship focus refresh, legacy brief
  attribution, assisted 1RM exclusion, coach measurement attribution, and the
  complete Spec 31 analytics surface. Follow-up findings also hardened
  same-day measurement merging, queued-measurement identity, relationship
  cache races, local-date DOB bounds, and cross-coach brief privacy. The final
  local Inspector Brad sweep returned `INSPECTOR_VERDICT: CLEAN`.
- Replaced the narrow Estimated 1RM transport with the authenticated
  `/exercises/:exerciseId/performance-summary` contract. One aggregate query
  now returns actual 10RM, heaviest set at any rep count, best single-set
  volume, lifetime exercise volume, estimated 1RM and estimated 10RM with
  source provenance. Mobile caches the whole user/exercise summary, while Spec
  31 continues to render only its compact Estimated 1RM banner so a future
  carousel remains additive.
- Staging sign-in returned 500 for every core route after the backend merge,
  including onboarding. CloudWatch identified an Elysia/Memoirist cold-start
  collision between `/exercises/:id` and the newly registered
  `/exercises/:exerciseId/performance-summary`; it is unrelated to RevenueCat,
  and migration `20260901120000_onboarding_states.sql` did apply successfully.
  Backend hotfix PR #427 standardises the internal parameter name to `:id`
  without changing the public URL shape and adds a composed-router regression.

### 2026-09-20 — Founding admin actions and cross-email claims

- Added complimentary founding tier changes preserving payment, expiry and
  founding place, plus admin full-remaining Stripe refunds with automatic
  access revocation, durable retry tracking and webhook reconciliation.
- Added signed-in purchase-email verification so Apple private-relay accounts
  can claim their original pending founding grant without changing accounts.
  Codes are account-bound, time-limited and rate-limited; activation and proof
  consumption share one transaction.
- Local Inspector Brad final sweep: clean. Full checks passed: formatting,
  typecheck, lint, non-mobile build and unit tests (core 4,984; web 1,415;
  mobile 6,840). Fixed an existing mobile readiness timeout exposed under full
  suite load. Desktop and narrow-screen UI previews checked using synthetic
  data; screenshots retained in the workspace founding-access-review folder.
- Apply migrations 20260920120000 and 20260920121000 through the normal release
  pipeline before using these features. No deployment, native app build,
  live refund or live account change was performed. Apple relay sender
  configuration was not inspected. Required slack-progress-updates skill was
  unavailable, so no external completion notification was sent.

### 2026-09-21 — Programme foundations and nutrition recovery

- Nutrition targets now expose required, tappable profile fields with drawer-based DOB,
  calculation sex, height and weight entry through existing offline commands.
- Recipe import accepts nested structured recipes and grouped instructions, with
  a source-preserving paste/manual recovery flow for unreadable pages.
- PER-5/W1 now has an executable isolated explicit-schedule/revision model and
  integration contract. It is not wired to production routes. Spec 38 defines
  coach-authored meal plans and recipient-owned recipe sharing for the next stage.
- Review screenshots and validation context: docs/reviews/programme-nutrition-2026-09-21.
  No native app build or deployment initiated. Exact failing recipe URL is still
  needed to reproduce Brad's reported source.
- Final validation: core 5,047 tests; mobile 6,894 tests; all remaining
  workspace test tasks passed. Formatting, typecheck, lint and non-native
  workspace build passed. Local Inspector Brad full-diff sweep: clean,
  after fixing delayed-response overwrites of pending and acknowledged edits.

- Review correction: quick-fill uses the shared BottomSheet and DatePickerField,
  with pinned Save/Cancel actions and keyboard-aware numeric fields. Keep visual
  evidence outside the PR; screenshots removed from the diff.
- Drawer correction validation: 6,895 mobile tests passed; typecheck, lint and
  formatting passed; local Inspector Brad correction sweep clean.

- Measurement follow-up: quick-fill height supports cm, m+cm, inches and ft+in;
  nutrition weight reuses the shared weigh-in view, now supporting kg, lb,
  and st+lb. Inputs convert to existing cm/kg storage, accept decimal
  commas, and preserve target drafts during onboarding.
- Weight follow-up: removed ounces, unified Geist typography and centred split
  fields, contained the body-fat percentage, and rounded displayed/saved weights
  to one decimal including Health prefill. Final mobile suite: 6,953 tests passed;
  formatting, typecheck, lint and non-mobile build passed; local Inspector clean.

- Calendar follow-up: the weigh-in date icon opens the shared DatePickerField
  (iOS subdrawer, Android native picker, web calendar), bounded to today. Older
  dates stay absolute across midnight; recent-day shortcuts remain current.
  55 focused tests passed, with mobile typecheck and targeted lint; Inspector clean.

- Date-row layout correction: compact proportional shortcuts keep the calendar
  and all four dates on one line, visually checked at 375px. Onboarding still
  opens every required profile drawer and preserves the target draft; 73 tests
  passed across onboarding targets and weigh-in. Local Inspector clean.

- Recipe import follow-up: reproduced Pip Coaching's plain-HTML page and added
  metadata → labelled HTML → bounded AI fallback. Real public page now extracts
  17 ingredients,3servings and published macros without AI. AI uses complete
  source-line ingredients, no tools, guarded fetch, entitlement and atomic
  per-user daily reservations; review screen identifies its extraction method.
- Added explicit Paste URL with clipboard validation. Full backend:5,140 tests;
  final focused backend:177; mobile import/review:105. Typecheck,lint,format and
  non-mobile build passed; local Inspector clean. No deployment/native build or
  paid AI invocation. Browser fixtures checked phone-width paste/review UI.

### 2026-09-21 — RevenueCat CI expiry fixture

- Staging run 35626969128 failed because the ends_at fallback test used a fixed
  timestamp that expired at 14:13:20 UTC today, entering the existing billing
  retry path. Reproduced the exact CI assertion locally before changing it.
- Reused the existing future PERIOD_END_MS fixture in both input and expectation.
  No production subscription/access logic changed. All 91 RevenueCat tests
  passed; formatting and diff checks passed.

### 2026-09-21 — Deploy coverage scheduling parity

- Staging run 35630909480 timed out the voucher page's 501-code CSV template
  test while backend and web coverage ran concurrently. PR checks already
  serialized workspace suites to prevent runner contention; deploy workflows
  had missed that fix.
- Added the same Turbo --concurrency=1 setting to staging and production test
  steps. Preserve runner-internal parallelism, coverage, failure gating and
  the existing mobile exclusion. No retries, timeout increases or test changes.
- Two uncached runs of the complete deploy test command passed: 18 tasks and
  6,855 tests each (5,143 core; 1,483 web; 229 shared/scripts). The failing
  voucher test completed in 1.267s and 1.636s against its existing 5s timeout.
- actionlint, workflow formatting and diff checks passed; local Inspector Brad
  found no actionable issues. Keep test scheduling aligned across PR, staging
  and production workflows when changing CI resource controls.

**2026-07-24 (AnyGym readiness sense-check + spec-26 AnyMeal authored — scoping session, docs-only PR off `main` `4cb7a38`, branch `claude/anygym-nutrition-scoping-g4n54n`).**

- **AnyGym verdict: brief-ready, NOT build-ready.** `specs/21-adaptive-workout-ai/` holds only the Phase-0 BRIEF (no triplet); designs are ready per Brad but live off-repo (`~/Downloads/design_handoff_site_and_anygym/` — commit them somewhere durable); 2 data-model decisions open (parent↔variation linkage, saved-gyms — recommended defaults in the brief); tier-gating divergence GTM-brief-vs-pricing-spec must resolve to the pricing spec (hard Premium+ gate; NB the 2026-07-17 site-copy revision dropped the free AI taster — Free's cap is "3 Custom Workouts" — so taster existence is an open Brad call for both AnyGym and AnyMeal). Full sense-check appended to the spec-21 BRIEF. Next step = one authoring session for the triplet.
- **spec-26 AnyMeal authored** (`specs/26-anymeal-meal-planning/` requirements + design + tasks): Premium+ AI meal planning — fill-my-macros suggestions (P1 hook), day-plan generation (P2), week+shopping list (P3, needs the async-job infra shared with spec-20). Core design mirrors AnyGym: **candidate-constrained composition** — deterministic layer owns all macro numbers (verified `foods` rows) + allergen/avoidance filtering enforced deterministically twice; model composes only; draft-confirm always. UK-first localisation (curated OFF seed + locale tags + "hard to find" feedback). New tables: `nutrition_preferences`, `meal_plans`, `meal_plan_meals`, + `foods` tag columns via seed-ETL extension. Log keeps its 4 slots (plans map onto them — no hot-table migration). Market research 2026-07-24: Eat This Much = the generator benchmark; MFP Premium+ ($24.99/mo) validates tier + is US-locked on groceries; MacroFactor has NO planning; allergen unreliability is the industry's weak point → our deterministic posture is the differentiator.
- **⚠ Open Brad checkpoints (spec-26 § Open checkpoints):** AnyMeal branding/trademark; suggestion-tier + taster; ceiling numbers; marketing-site Premium+ copy; allergen chip vocabulary + disclaimer sign-off; P3 timing. **Shared prerequisite flagged:** M19-P0 `premium_plus` tier restructure is needed by BOTH spec-21 and spec-26 — build it once, first.
- Claude Design Brief for AnyMeal screens handed to Brad in chat (not committed, per feedback_setup_briefs_as_chat_copy).
- **SAME-DAY FOLLOW-UP (Brad decisions, 2026-07-24 — ALL spec-26 + spec-21 checkpoints CLOSED):** (1) **Premium+ REPRICED £19.99 → £29.99/mo · £299.99/yr** on pricing research (AI-programming apps alone at $29.99–34.99/mo — Ladder/Juggernaut; MFP meal-planning tier $24.99; Premium+ now spans tracking+AnyGym+AnyMeal). Live site updated in the same PR (`Pricing.tsx` price + "Flagship · AnyGym + AnyMeal" ribbon + AnyMeal feat + FAQ; `Support.tsx`; SEO line) — done while Premium+ is non-purchasable (no ASC products/catalog row → zero grandfathering). Rationale ledgered in `WEBSITE_PRICING_SPEC.md § 1`. (2) **NO taster, adaptive-suite-wide** — hard Premium+ gate; promos via RevenueCat promotional entitlements only. (3) **AnyMeal + AnyGym branding CONFIRMED** — ⚠ web check found **AnyGym Ltd (UK gym-access company, any-gym.com, est. 2016)** 🟠 and an "AnyMeal — Food Diary" App Store app 🟡; no registered marks surfaced; formal UK IPO search still advised before marketing spend (findings in `WEBSITE_PRICING_SPEC.md § 5`; fallback name "Kit-Aware"). (4) Ceilings 20/5/10 locked. (5) Allergen set + disclaimer signed off. (6) **P3 (week plans + shopping list) IS v1 scope** → async-job infra in-scope, coordinate with spec-20. (7) spec-21 data-model defaults CONFIRMED (parent_workout_id linkage + saved_gyms). (8) **AnyGym design pass is running in parallel (Brad-driven)** — the executing/authoring agent gets the design brief IN CHAT at session start; do NOT block on committed design files, ask if missing.
- **RENAME (Brad, 2026-07-24, later same session): AnyGym → "Loadout", AnyMeal → "Mealprint" — both old names RETIRED** after Brad asked for unique names with zero legal budget (AnyGym Ltd + AnyMeal-app collisions). Full rename executed: site (`Home.tsx` incl. section id `#loadout`, `Pricing.tsx`, `Support.tsx`, nav/footer, CSS classes `anygym*`→`adapt*`), tests (now assert old names never resurface, flagship asserts 29.99 + both new names), spec dir `26-anymeal-*`→`26-mealprint-meal-planning` (+ `mealprint_ingredient_feedback` table name), spec-21 rename banner (design-handoff assets still SAY AnyGym — read as Loadout), pricing spec §5 decision record. **NEW: Mealprint SECTION added to the Home page** (sibling of the Loadout block — steps + plan mock + pricing CTA; there was NO specced site section for the meal feature before, the site predates spec-26). Brad's follow-ups: free UK IPO word-mark searches (classes 9/41/42/44) + optional £170 self-filing; grab mealprint domains/handles.

**2026-07-23 (BRIEF-7 device-QA sweep — ALL 20 bugs, ONE PR). PR #303 MERGED to `main` (squash `006c0e0`); CI all-green + Inspector-Brad-local clean @ `d79f0c9` (full whole-PR audit). Brad authorised + I merged. Branch `claude/brief-7-device-qa-sweep` deleted; #302 (QA-9-only) closed + folded in.**

- **Scope:** all 20 device-QA bugs (QA-1..QA-20) from Brad's 2026-07-22 TestFlight testing, fixed in ONE PR at Brad's request (overrode one-PR-per-workstream). Verified each hypothesis in code first (5 parallel Explore agents); several brief hypotheses were wrong.
- **Owner design calls (AskUserQuestion):** QA-10/11 = MINIMAL not remodel — root cause was a stray legacy per-row `assignment_notifications` Postgres trigger, NOT the data model (dropped it + one app-level notify + `getTodaysTraining` date filter). QA-14 = cache-invalidation not realtime (domain lists use custom `useCachedResource`+SQLite, NOT TanStack Query — Brad's premise corrected). QA-5/7 = follow user's preferred volume unit, **litres default** (cups only for imperial), display-only conversion, keep both water targets editable, NO schema/migration; coach sets a client's water target in the CLIENT's unit (exposed client `preferredUnits` on ClientDetail).
- **Fixes:** A(QA-1..4) backend derives Gym(sessions)+Calories(within-tolerance) per-day into Home grid via `getHabitCompletions?includeDerived` + steps/sleep bridge-on-write + derived rows kept out of SQLite/sync and held in in-memory ref across reload(). QA-6 shared habit UI locked coach-assigned habits for the coach too (`locked = config.locked && !isCoach`) + Saved toast. QA-9 bounded auto-retry in useProfilePage + drawer error/retry (deferred #296 follow-up). QA-12/13 drain sync queue before library GET + focus-refetch. QA-14 fixed useCachedResource in-flight latch (thrown fetch stranded inFlightRef→all refresh() no-op) + roster-slot invalidation on accept/decline/invite/deep-link. QA-18 past-due-only count + ADHERENCE_MIN_SAMPLE=3 grace→null "Not enough data yet". QA-19/20 Fuel day-nav (chevrons + calendar modal, past+today only) + selected day threaded into all log flows. QA-8/15/16/17 hitSlop / name-placeholder / dead-nav / mode-switch reorder.
- **Gates:** typecheck 8/8, lint 0-err, build 13/13, backend **2680 tests/98.46% cov (≥90% held)**, mobile **444 suites/4992 tests**. IB found+fixed one real 🟠 mid-sweep (derived tiles blanking on grid toggle); final whole-PR audit clean, 3 inert 🔵.
- **⚠ OPEN (Brad's):** (1) **MANUAL PROD migration** `supabase/migrations/20260722120000_drop_assignment_notifications_trigger.sql` — MUST apply WITH the prod deploy or QA-10 flood persists in prod (staging auto-applied on merge). (2) **Device-verify** on next EAS build (habit auto-complete, 1-notif programme assign, Fuel day-nav, clients-list refresh). (3) inert IB 🔵: cross-user derived-row ref capture in useGetHabits (can't mistick — per-user goalIds).
- **LESSON:** local `bun run typecheck` is turbo-CACHED and masked a real TS2741 (a test fixture missing a new field I forgot to stage) → cost a red CI run. Before pushing a big branch run `TURBO_FORCE=true bun run typecheck` + prettier on the COMMITTED tree (stash untracked) so local matches CI's cold checkout.
- See `memory/project_device_qa_bugs_brief7.md` + `specs/milestones/GO-LIVE-FINAL/BRIEF-7-device-qa-bugs.md`.

**2026-07-20 (Coach↔client OFFBOARDING — spec 25, go-live blocker). Single PR off `main` `59d0354`; gates green + Inspector-Brad-local clean (1🟡+1🟢 fixed); Brad pre-authorised merge on green CI + coverage + IB. Branch `claude/coach-client-offboarding`.**

- **Why:** there was NO way to end an active coach↔client relationship (only `terminated` writes were guarded to `status='pending'` = declining a pending invite). Coach access was effectively permanent. Net-new (legacy never had it).
- **Decisions (Brad, 2026-07-20):** bidirectional (`DELETE /trainers/me/clients/:clientId` coach-removes + `DELETE /clients/me/relationships/:relationshipId` client-leaves); **soft-end** (`status='terminated'`+`end_date`, row kept, seat freed, re-invitable); **HYBRID teardown** — DELETE coach→client workout+programme assignments, KEEP habits+goals (honors **spec-18 locked decision 6**: habits transfer to client via the status-computed edit-lock — lifts automatically, NO teardown code). Resume = assignments fresh, habits re-lock, notes/history carry over. AI access = tier-derived no-op.
- **Backend:** `endCoachClientRelationship.ts` (one tx: conditional soft-end guard → delete programmeAssignments [cascades occurrences] → delete ad-hoc workoutAssignments → audit `relationship_terminated`), 2 endpoint handlers, `coachClientOffboardingRoutes` sub-app nested in `trainersOnBehalfRoutes` (root chain hit **TS2589** — depth ceiling), best-effort `notifyRelationshipEnded`. 2 idempotent enum migrations (`20260720120000` action_type, `20260720120100` notification_type). **B7 seat/roster + B8 re-invite = already handled by existing code, verified no-change.**
- **Health-data guard fix (folded in):** migrated `trainersClientBodyTrendHandler` + `trainersClientActiveProgrammeGetHandler` off inline guards onto shared `assertTrainerCanActForClient` (adds role + trainer-soft-delete checks). Audit found coaches see only curated metrics; raw HealthKit (sleep/steps/HR) is self-only.
- **Mobile:** kebab→"Remove client" (was dead), "Leave coach" on Profile active-trainer rows, ports+adapter, SQLite invalidation + refocus-refresh. IB 🟡 fix: `onDismiss` resets the double-tap guard (Android tap-outside left the button dead).
- **Gates (root):** prettier · typecheck 8/8 · lint 0-err · build 13/13 · test:unit **core 2557 / mobile 4765 / web 13**, coverage ≥90%.
- ⚠️ **PROD migration apply = MANUAL** (both enum ADD VALUEs). ⚠️ **NOT device-verified** (rides next EAS build). ⚠️ Go-live flags surfaced to Brad (not bugs): **no explicit consent construct** for coach health-data sharing (implicit in active relationship); **no read-audit** of coach health-data views.
- See `memory/project_coach_client_offboarding.md` + `specs/25-coach-client-offboarding/`.

**2026-07-19 (hide public sharing for v1 launch — Apple Guideline 1.2 UGC de-risk). PR [#269](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/269) raised off `main` `7b833cf`; gates green + Inspector-Brad-local clean @ `d4f9718`; awaiting Brad's merge.**

- **Why:** the app exposed stranger-facing public sharing with NO discovery UI and NO moderation (no report/flag/block). Removed the user-facing public surface for v1; public sharing returns WITH moderation later. Brad authorised the port-fidelity deviation (intentional reduction). NO backend/schema/migration change — `"public"` stays valid server-side; friends + coach→client + system/template (`createdBy IS NULL`) workouts untouched.
- **Changes (packages/mobile, presentational only):** (1) `WorkoutFormBody` — dropped "Public" from selectable `VISIBILITY_OPTIONS` (Private/Friends only); kept the type-union + icon "public" key; editing an ALREADY-public workout shows a **disabled read-only "Public" chip** (one-way off-public). (2) `EditProfilePresenter` — public-profile Switch no longer rendered (import removed; props kept on type/container wiring for a moderated re-launch). (3) `PrivacySettingsPresenter` — whole **Profile Visibility** section hidden (lone "Private" row = no real choice); Legal + Delete Account intact; removed orphaned `IconCheck`/`optionSelected`/`optionDescription`. (4) `ProfileDrawerPresenter` — Privacy row subtitle `"Profile visibility · Data & policy"` → `"Data & policy · Account"`.
- ⚠️ **LAUNCH DATA-OP REQUIRED (Brad's call, NOT in this PR):** already-public *profiles* (legacy app / earlier build) have no in-app off-ramp now. Brad chose to ship fully-hidden + run a **one-time `UPDATE profiles SET is_profile_public=false` (all users) at launch** so nobody is stranded publicly discoverable. Run against STAGING + PROD before submission.
- **Gates (root):** prettier clean · typecheck 8/8 · lint 0-errors · mobile `test:unit` **430 suites / 4686 tests, coverage ≥90%**. New/updated tests: WorkoutCreator (no Public chip), WorkoutEditor (read-only public edge case + one-way-off), EditProfile (switch never renders), PrivacySettings (section/options gone, Legal+Delete present). ⚠ **`@persistence/web#build` fails LOCALLY** (missing `@fontsource-variable/geist` in local `node_modules`) — PRE-EXISTING on clean `main`, mobile-only PR, CI (fresh install) unaffected.
- ⚠️ **NOT device-verified** — rides the next EAS dev build: picker shows only Private/Friends; no Public Profile toggle; Privacy Settings has no visibility section; seeded/legacy public workout shows the read-only Public chip.
- Slack/ntfy ping attempted at handoff (see notification rule).

**2026-07-17 (Train-hub pre-launch tidy — GO-LIVE-FINAL/BRIEF-5 Phase A). PR #264 raised off `main` `1fae2af`; committed + gates green + Inspector-Brad-local clean; merging on green per Brad. This is the LAST app-code before the launch build.**

- **A1 — Goals HIDDEN for launch (decision C).** Goals were inert/half-shipped and the athlete `<GoalSheet>` was NEVER mounted in the app tree (only its own test rendered it) — so the whole goal UI stack was already dead in-app. Removed the Goals surface from `TrainOverviewContainer`/`TrainOverviewPresenter`; DELETED the genuinely-dead `GoalsSection.tsx` (+ test + barrel), the orphaned untested `useGetGoals.ts`, and the hardcoded-zero backend `dashboardRepository.getActiveGoalsWithProgress` + `DashboardData.activeGoals` (no consumer) + its mobile model/fixture mirror. **PARKED** (kept + still test-covered) the reusable building blocks for the future make-real spec: `GoalSheet.tsx`, composite `GoalCard.tsx`, `goal-sheet` store, `goals.command.ts`. Backend `/goals` handlers + DB + the `Goal` model + SQLite storage slots UNTOUCHED (shared plumbing). **Brad's steer: goals WILL be re-added (a future spec) — hence park, not full-delete.**
- **A2 — Training segment GATED on an active human coach.** `TrainHubContainer` derives `hasCoach` from the EXISTING `useClientRelationships("active")` hook — **NO backend change / NO migration** (the endpoint already encodes `clientId=me AND status='active' AND isAiTrainer=false`; the brief's suggested new endpoint was unnecessary). No-coach athletes default to Workouts + the Training tab is hidden + the redirect persists (changes the deliberate M16 "lead with Training" default for no-coach athletes — **confirmed with Brad**). Gate uses an `effectiveSegment` in-render coercion + a persist effect.
- **Inspector-Brad found a real 🟠 High on the first pass** (now fixed + regression-tested): the network-only signal starts `data=[] isLoading=true`, and reading that as "no coach" made the gate coerce a coached athlete to Workouts AND **persist** it → permanent demotion off Training. Fix: `showTraining = hasCoach || (coachLoading && segment === "Training")` so Training is held during the round-trip for anyone already on it; coercion/persist only fire once resolved-no-coach. New test drives `data=[]+isLoading=true+segment="Training"` and asserts no demotion (fails against the naive impl). Re-reviewed **clean @ f18e4e7** (code sha; docs commits added on top don't change the reviewed code).
- **Gates (root):** prettier clean · typecheck 8/8 · lint 0 errors · build 13/13 · **core 2518 + mobile 4670 tests, coverage ≥90%.** Two judgment calls flagged in the PR: park-not-delete the goal machinery; reuse the existing hook vs a new endpoint.
- **Docs updated this session + folded into #264:** this ledger entry + `app-store-tracker.html` (header stamp → v1.2.1 / `1fae2af` / 17 Jul; "Athlete Training page" note = goals hidden + Training gated; "Programs tab" note refreshed for the #260 unified-hub slice) + the tracker Artifact republished (same URL). ⚠ **NOT device-verified** — rides the next EAS dev build alongside the coach-tooling (#260) verify.
- Slack/ntfy pings still unavailable this session (Bash `curl` sandbox-denied + Slack connector not authorized) → none sent.

**2026-07-17 (marketing WEBSITE — executes GO-LIVE-FINAL/BRIEF-4-website) — built + **PR #261 MERGED** (squash → `main` 20:04Z; all 5 PR-Checks green, MERGEABLE/CLEAN; Inspector-Brad-local clean @ `cf13aae`). The public marketing site + Support-URL App-Store gap are DONE.**

- **Shipped into `packages/web`** (Vite/React/Tailwind v4; scoped `.mkt` warm-dark editorial theme + a derived light variant; self-hosted Geist + Instrument Serif): **`/` landing** (hero, feature marquee, three pillars, AnyGym, coach, app-store, footer), **`/pricing`** (athlete Free/Premium/Premium+ + 3 coach tiers + Teams + monthly/annual toggle + FAQ), **`/support`** (contact + quick links + FAQ — **closes the App-Store-required Support-URL gap**). `/privacy`+`/terms` restyled into the same shell (content unchanged, paths stable); `/login` left a stub. Default **dark** + minimalist nav theme-toggle (`ThemeProvider defaultTheme="dark"`, affects the whole web app).
- **Hero + coach phone mocks MIRROR the real app** — pure-CSS screens rebuilt from the actual `packages/mobile` presenters (HomePresenter+habits / ActiveSession / Fuel; CoachHome / ClientsList / ClientDetail incl. the flagship **AI weekly summary**). Auto-crossfade (keep cycling on hover), reduced-motion-safe, `aria-hidden`. `config.heroScreenshot` can drop a real capture into the frame but isn't needed.
- **HARD EXCLUSION honoured:** NO founding-waitlist / early-bird-discount anywhere (Brad reviews discount mechanics separately). App-Store CTAs are non-linking **"Coming to the App Store"** (`packages/web/src/marketing/config.ts` › `appStore.available=false`; flip to go live + unlock an iTunes-lookup rating badge). Fabricated 5-star row dropped; hero leads offline-first.
- **Branding/SEO:** real ring-less Persistence logo (mobile `apple-touch-icon`) in nav/footer + full favicon set + `site.webmanifest` (PWA `manifest:false`); shadcn brand token reconciled orange→cyan; per-route `useSeo` title/meta/canonical, JSON-LD (Organization + MobileApplication), `robots.txt`, `sitemap.xml`, Nottingham/UK keywords. OG image = logo tile (a designed 1200×630 banner is an optional follow-up). ⚠ **OPEN Brad decision (parked, cosmetic):** brand/logo is BLUE `#1E9BFF` but the site accent is prototype CYAN `#4FE3F0` — keep cyan or retune the accent to blue.
- Fixed an unformatted Brad-dropped `public/site.webmanifest` that would have failed the tree-wide `prettier --check .` in CI. Local gates all green (prettier whole-repo / typecheck 8·8 / lint 6·6 / build 13·13 / test 19·19). Repo is **PUBLIC** at merge time (Brad accepts; going private soon) — no secrets in the committed docs (scanned).
- **Website launch line-item DONE.** Supersedes the earlier "`/` is a placeholder + Support URL missing" finding. Competitor sense-check (Brad ask) vs Trainerize (coach-first B2B) + Hevy/Strong/Fitbod → positioned Persistence as "athlete tracking + built-in coaching, offline-first, UK".

**2026-07-17 (coach-tooling IA slice — the HARD pre-build blocker) — spec-24 authored + built end-to-end, gates green, IB-local clean, **PR #260 MERGED** (squash → `origin/main` HEAD `6156380`; all 5 CI checks green pre-merge, MERGEABLE/CLEAN). The pre-build blocker is now CODE-COMPLETE; **device-verify is the only remaining gate before the next EAS build.****

- **Scope shipped (specs/24-coach-authoring triplet = source of truth):** (1) coach **Programs tab → unified hub** (Programmes | Workouts | Exercises), modelled on the athlete `TrainHubContainer` — new `useCoachLibrarySegment` store + `CoachLibraryHubContainer` own the chrome (eyebrow "LIBRARY" + segment title + segment-aware top-right create + `Segmented`); bodies = `ProgramsListContainer` (presenter now BODY-ONLY, HeaderBar dropped) · `CoachWorkoutLibraryContainer embedded` · `ExerciseListContainer` reused. (2) **Coach exercise creation** now reachable (hub Exercises segment → `/exercises/create`; backend already ownership-generic, unchanged). (3) **You-tab "Workout library" card RETIRED** (Programs→Workouts is canonical; `workouts/library.tsx` route left for deep links). (4) **Exercise visibility NARROWED (backend, data-isolation change).**
- **Brad decisions locked (via AskUserQuestion, 2026-07-17):** exercise visibility = **narrow to assignment-scoped** (was: all-or-nothing per PT relationship — an athlete saw EVERY exercise any linked coach authored, incl. via search). Now `exerciseRepository.buildVisibilityCondition` grants a coach exercise to an athlete ONLY when it's in a workout in a **live** programme assigned to them (`program_assignments`→`program_workouts`→`workout_exercises`, covers not-yet-materialised future weeks) OR in **any** assigned workout (`workout_assignments`, any status → history preserved). system/own branches unchanged; `created_by=pt` filter now surfaces only *assigned* PT exercises (intended). **Pure query change — NO migration.** Also: **remove** the You card (done); **defer** client "from my coach" discoverability (assigned exercises show through the programme/workout views — the workout payload embeds exercise fields WITHOUT the visibility predicate, so assigned-workout rendering is unaffected).
- **Tests / gates (authoritative, run from root):** prettier clean · typecheck 8/8 · lint 6/6 0-errors · build 13/13 · **test:unit 19/19 (core 2520, mobile 4674 pass), coverage thresholds met.** New `exerciseRepository.visibility.test.ts` renders the real WHERE via `PgDialect` (guards the mocked-`getDb` blind spot) — asserts the new joins + live-status + client-scoping present and `pt_client_relationships` visibility branch GONE (fails against the old impl). Visibility subqueries use drizzle **`QueryBuilder`** (connection-free) so the SQL renders in tests.
- **Inspector-Brad (local):** 1 🟡 (duplicate persistent "Create workout" CTA — hub contextual action + embedded body CTA both rendered) → **FIXED** (body CTA suppressed when `embedded`; hub owns create), re-verified. Visibility SQL semantics + created_by=pt composition + no-orphaned-imports all traced clear by IB. **`🕵️ Inspector Brad (local): clean @ 51c80f3`** for the PR body.
- **STILL OPEN (Brad's):** (a) ~~review + merge PR #260~~ **DONE — merged `6156380`**; (b) **DEVICE-VERIFY** on a fresh EAS dev build (gorhom sheets mocked in CI): Programs segments switch + each body renders; coach creates an exercise end-to-end; an athlete assigned a programme with a coach-custom exercise opens it + sees full detail, while a non-assigned athlete does NOT see it in search. (c) **Perf follow-up:** `workout_exercises(workout_id)` has NO index declared in `schema.ts` and it's on the hot visibility path — but schema.ts mirrors live Supabase "as-is" so an index may exist there; verify against the live DB (Supabase MCP staging / prod SQL editor) and add a migration only if missing.
- **Lesson:** early Edits/Writes used the MAIN-repo absolute path instead of the worktree path (`git rev-parse --show-toplevel` in Bash resolved to the worktree, but tool paths pointed at main) → work landed in the wrong tree. Consolidated into the worktree + `git restore`/`git clean` reverted main. **In a worktree, ALWAYS prefix tool paths with `.claude/worktrees/<name>/`.**
- ntfy/Slack pings attempted at handoff (see notification rule).

**2026-07-17 — build bring-up + device-test fixes + pre-launch plan. `origin/main` HEAD = `143dd5e`. Long multi-part session; Brad now parallelising the rest across separate sessions (briefs handed off in chat).**

- **Merged this session (all CI-green + Inspector-Brad-local clean):** **#254** `@sentry/cli` direct dep (fixes the EAS iOS "Upload Debug Symbols" `MODULE_NOT_FOUND` — bun isolated `.bun` layout gave the transitive `@sentry/cli` no top-level symlink; proven by a full local `.ipa` archive). **#256** drawer/sheet screen-reader a11y (`BottomSheet` `accessibilityViewIsModal` + title `role=header`). **#257** template/example workouts seed (`seedWorkouts.ts` + `workouts.json` + `ensureSystemUser` extracted + `seed-database.yml` `workouts` dataset). **#259** bottom-sheet SCROLL fix (see lesson). Docs `143dd5e` = pre-launch plan + briefs.
- **release-please was NOT broken** — last night's red runs were a transient GitHub 500 ("Unicorn" page); it recovered and cut **1.2.0 + 1.2.1**. **Prod backend deployed v1.2.1** (production-deploy green ×3). Manifest/version/tags consistent at 1.2.1.
- **Supabase MCP reauthed** → reaches **staging `nxkhlrvjxotyjulodxzk`** + old shared `dfeyebgdktfteqlacmru` ONLY; **prod `opcvjypsoivaxerahbal` is a DIFFERENT org → MCP can't touch it** (prod dedup/seed must go via prod SQL editor / CI). Seeded STAGING via MCP: (a) **coach grant** to `bradley.simmsevans@gmail.com` (`bfd83ba5…`) → tier `individual_trainer`, role `personal_trainer` (⚠ real staging tiers are `free/premium/individual_trainer/small_business/medium_enterprise` — the `_pro/_standard` names in migration 004 were later consolidated); (b) the **3 example workouts** (Upper/Lower/Full-Body, system-owned `00000000…`, `visibility=public`) — same rows #257's idempotent script will skip.
- **Brad decisions (2026-07-17):** launch line = **ship athlete-MVP + coach-mode now, GTM heroes fast-follow, B2B on pilot**. **Goals = C (hide for launch)** (B = make-real is a future spec). **Coach tooling = HARD pre-build blocker** — NO more staging/prod EAS builds until coach tooling (Programs unified tab + coach exercise creation + client-visible exercises) is done + device-verified. Website comes in (Brad has the full Claude-design prototype; **strip the founding-waitlist/discount** from what ships).
- **Key findings (verified, so fresh sessions don't re-investigate):** "**AnyGym**" is the marketing NAME for M19 equipment-AI (scan + equipment-aware generation), not a separate feature. **Coach→client exercise visibility ALREADY works server-side** (`exerciseRepository.buildVisibilityCondition` grants read via active `pt_client_relationships`; no share table unless SELECTIVE per-client sharing wanted). **`trainer_client_limit` is now ENFORCED** (`trainerSeats.ts`) — the old "unenforced leak" note is STALE. **Website:** `packages/web` (Vite/React) IS the public site; `/privacy`+`/terms` real + App-Store-wired; `/` is a placeholder; **Support URL is a missing App-Store-REQUIRED gap**; no waitlist code exists (only in `marketing/` docs). **Coach IA:** Programs tab = programmes only; `CoachWorkoutLibraryContainer` exists (reusable, buried under You tab); exercise-create is ownership-generic but unreachable in coach mode; no `hasCoach` signal in mobile (needed for the Training-segment gate).
- **Briefs handed to Brad in chat** (also committed at `specs/milestones/GO-LIVE-FINAL/`): PRE-LAUNCH-PLAN + BRIEF-4-website + BRIEF-5-coach-tooling; plus chat-only briefs for M19 (`specs/21-adaptive-workout-ai`), M20 (`specs/22-growth-instrumentation`), B2B (`specs/23-organizations`). ⚠ spec-number clash: GTM brief calls program-import "spec-20" but 20 = sleep → reassign (e.g. spec-24).
- **Still pending (Brad's separate sessions / ops):** coach tooling (BLOCKER) → then ONE fresh staging build verifies #256/#259 + a11y + coach tooling together; website; Train-hub tidy (goals-C + Training-gate); Track C (IAP products in ASC+RC → prod build → IAP sandbox sign-off — runbook given in chat) — Track C is **gated behind coach tooling** per Brad; **prod `workouts` seed** (Actions → Seed Database → Production → `workouts`); a11y device walkthrough (BRIEF-1). Track A/B otherwise done; 12.13 on prod effectively proven (green prod deploy = unique index built = no dupes).
- **Lessons:** (1) **`gh pr merge --auto` merges IMMEDIATELY on this repo** — there's NO required-check branch protection, so `--auto` does NOT gate on CI. To honour "merge on green," poll `gh pr checks` to all-pass, THEN `gh pr merge`. (2) **gorhom `BottomSheetView` is `position:absolute`** (base style, no height) → overrides `flex:1` → a nested `BottomSheetScrollView` gets no bounded viewport and never scrolls (tall bodies clipped). Fix = plain `<View flex={1}>` as the sheet's direct content child (#259). (3) **`eas build --local`** needs fastlane installed locally AND can't receive Secret EAS env vars (`SENTRY_AUTH_TOKEN`) → use `SENTRY_DISABLE_AUTO_UPLOAD=true` to prove a full archive. (4) zsh doesn't word-split unquoted `$VAR` — list pathspecs explicitly.
- ntfy/Slack progress pings still unavailable (sandbox/connector) → none sent.

**2026-07-16 (cont. 4) — housekeeping + independent sense-check of #251. `origin/main` HEAD = `3d6a881`. This session ran in PARALLEL with the one that shipped 12.13/#251 + the CI-CD audit (cont. 3 below); reconciled, no clobber.**
- **#251 (IAP uniqueness index) INDEPENDENTLY SENSE-CHECKED — verdict: correct, NO fix PR needed.** Reviewed the merged diff (not just the message): migration partial-unique index + `schema.ts` mirror correct; `upsertByExternalId` handles the ON CONFLICT **partial-index predicate** correctly (`targetWhere: external_subscription_id IS NOT NULL` — a plain `ON CONFLICT (col)` would have errored), guards null id, updates mutable fields only (never user_id/starts_at); `syncCustomer` keeps `cancelLiveSubscriptions` so the one-live-row-per-user invariant holds; **no `cancelledAt` regression** (the old `updateById(values)` never reset it either — `values` never carried it). Stripe path correctly left as insert-or-skip. Ran the full **core suite locally (2518 pass / 255 files)**; #251's own staging deploy was green (migration applied cleanly to staging). Left it alone.
- **Docs/cleanup shipped this session:** **#250** merged spec-12.1 ledger+tracker to main. Deleted **6 stale untracked briefs** whose work had shipped (M8-coach COACH_HOME_V1 + PHASE_8_INVITE_QR #197/#198/#202; M16 #184/#185; M18 #187/#188; WORKOUT-AUTHORING-V2 #204/#205; COMPLIANCE-SPRINT #139–#142+Sentry) + 2 emptied dirs — kept M8-coach's tracked specs + WA-v2's tracked triplet/SMOKE_TEST. **#252** committed the dir-form skills (resolves the long-standing Open-failures action, see above) + prettier-formatted `BRIEF-3` (which had been committed unformatted in `0bd9da8`).
- **Deploy-failure caught + fixed:** the `e01997c` staging deploy had **FAILED on the Prettier step** — unformatted `BRIEF-3-build-bringup-runbook.md`. **#252's format fix resolved it; #252's staging deploy = green.** Lesson re-confirmed: committed `.md` must be prettier-clean or the tree-wide `prettier --check .` in deploy-staging fails (untracked files are invisible to CI, so they don't — only committed ones bite).
- **GO-LIVE-FINAL briefs written + committed this entry:** BRIEF-1 (a11y device walkthrough — Brad's remaining manual gate; Part B/IAP marked SHIPPED via #251) and BRIEF-2 (launch runbook: 12.10 assets / 12.11 pre-launch incl. IAP-sandbox gate / 12.12 submission + repo privatization). This ledger update ALSO committed the remaining untracked planning keepers (M13/M14 DRAFT, M15 PARKED, marketing pricing, web design brief) so the repo holds everything.
- **Repo privatization (Brad's, gated on his Actions limit):** only `persistence-backend-sst` is public (mobile + old backend already private; 0 forks). Going private makes GitHub Actions minutes **metered** (public = unlimited) — this repo's per-PR CI + per-merge staging deploy + crons is heavy; time the flip for after submission or confirm the org allowance. Brad said he'll flip it himself after the final CI job; #252's deploy was that job (green).
- ntfy/Slack pings still unavailable (sandbox/connector).

**2026-07-16 (cont. 3) — spec-12.13 IAP DB uniqueness index SHIPPED (GO-LIVE-FINAL Brief 1 Part B). `origin/main` HEAD = `64c0870`. PR #251 raised + self-merged (Brad's standing "merge green if IB happy"), CI-green + Inspector-Brad-local clean.**
- **#251 = full 1+2+3 scope** (Brad chose via AskUserQuestion over 1+2-only): (1) migration `20260717120000_user_subscriptions_external_id_unique.sql` — replaces the non-unique `idx_user_subscriptions_external_id` with a PARTIAL UNIQUE index on `external_subscription_id WHERE NOT NULL`, mirroring the `20260605120000_widen_active_subscription_unique` precedent; (2) `schema.ts` Drizzle mirror; (3) `SubscriptionRepository.upsertByExternalId` (INSERT … ON CONFLICT (external_subscription_id) WHERE … DO UPDATE, mutable-fields-only, non-null guard) + RC `syncCustomer` active branch rewritten to `cancelLiveSubscriptions` + upsert. Closes the concurrent duplicate-grant race the old non-atomic find→insert left (previously caught only incidentally by the per-user `active_unique` index).
- **Two judgment calls:** (a) **Stripe `subscriptionCreated` left UNCHANGED** — its insert-or-SKIP semantics (existing row canonical, PR #69 finding) are deliberate; a shared DO UPDATE would regress it, and its generic `isUniqueViolation` (23505) already absorbs the new index. So the upsert is RC-only. (b) `cancelLiveSubscriptions` STILL runs before the upsert to preserve the one-live-row-per-user invariant across rails.
- **New test pattern introduced:** first **PgDialect render test** in the repo (`drizzle.mock()` → `.toSQL()`) — proves the `ON CONFLICT` partial predicate matches the index, guarding the mocked-`getDb` blind spot (the Drizzle-GROUP-BY lesson). `targetWhere` explicitly asserted after an IB 🟢 coverage note.
- ⚠ **ROLLOUT: staging auto-applies on merge (deploy-staging.yml `supabase db push`); PROD is release/manual-gated.** Run the pre-flight dedup query (in the migration header) against BOTH staging + prod before trusting the index; resolve any dupes as a reviewed data op (migration does NOT auto-mutate billing rows). **12.13 must be on prod before the 12.11 IAP sandbox sign-off.**
- **Housekeeping this sub-session:** `app-store-tracker.html` 12.13→done + HEAD stamp→`64c0870` + **artifact republished** (same URL). STATE.md this entry. Doc edits committed to main (docs-to-main pattern, per Brad). GO-LIVE-FINAL BRIEF-1 Part A (a11y device walkthrough) STILL Brad's manual gate — 12.7 stays `partial`; two brief-wording nits flagged (Step 2 "change the existing index"→it's an ADD; "1+2 alone" framing) left in the untracked BRIEF-1, now superseded by the shipped code. **NEXT: Brad wants staging + production BUILDS set up** — infra groundwork already advanced (SUPABASE-PROD-SETUP staging cut-over done/prod pending, app variants #228, EAS profiles 12.8, fingerprint cache #226). ntfy/Slack still sandbox-blocked → no ping.
- **CI/CD AUDIT + build-bring-up brief (main `0bd9da8`, committed direct-to-main):** All 4 workflows audited. **Backend deploy-staging + production-deploy = production-grade, NO code changes needed** (full gates → dry-run migrate → migrate → fail-fast SST secrets → sst deploy; staging auto-runs on every push to main). **FIXED a real bug in BOTH mobile-build workflows:** `eas build --no-wait` + `eas submit --latest` submits the PREVIOUS build (or errors on first-ever build, i.e. the bring-up case) → changed build to `--wait`. Mobile workflows are still manual-dispatch (auto-triggers commented to save EAS minutes). Wrote `specs/milestones/GO-LIVE-FINAL/BRIEF-3-build-bringup-runbook.md` — a **step-by-step runbook for a FUTURE session to walk through WITH Brad** (Track A prod backend cutover + 12.13-on-prod + seed → Track B staging TestFlight build + device-verify → Track C prod App Store build + IAP sandbox sign-off). Per Brad: don't trigger the runbook now; the next agent brief drives it live. ⚠ Critical prod-cutover value = the `Production` GH-env `DATABASE_URL` must point at the PROD pooler (`opcvjypsoivaxerahbal`), not staging — the production-deploy.yml comment claiming they're equal is now stale.

**2026-07-16 (cont. 2) — spec-12.1 LegacyTheme deletion COMPLETE. All 4 `*LegacyTheme` shims retired. `origin/main` HEAD = `57ff3e7`. 3 PRs raised + self-merged this session (Brad authorized self-merge via AskUserQuestion), all CI-green + Inspector-Brad-local clean.**
- **PR4 slices 2–4 (the finish) all MERGED:** **#247** subscriptionLegacyTheme (17 consumers: components/subscription/* + IOSPurchaseFlow/SubscriptionSelection/SubscriptionSuccess/RestoreAccount/SyncBlocked/SyncFailed presenters + ClientsContainer). **#248** workoutsLegacyTheme (21 consumers: session/* + workouts/* + Popover + ActiveSession/SessionSummary/WorkoutDetail/WorkoutRating/coach CoachWorkoutLibrary presenters; ALSO deleted the dead `__tests__/workoutsLegacyTheme.test.ts` re-export-identity test). **#249** homeLegacyTheme (11 components/home/* consumers, LAST because the other 3 re-exported it; ALSO tidied 3 now-stale comments: eslint.config.js block comment, ui/components/index.ts:17, ui/theme/tokens.ts colorPalette JSDoc). Slice 1/4 (profileLegacyTheme #245) was the prior sub-session.
- **`git grep LegacyTheme packages/mobile/src` = ZERO.** All four shims gone.
- **Method = pure VALUE-PRESERVING refactor, byte-identical UI by construction** (no device needed). Per-ref mechanical mapping delegated to `implementer` (Sonnet) with an exhaustive value map; value-equality review + gates + IB kept in the Opus main loop (re-verified every subagent gate claim — subagents CAN report false green). Rules: Colors.*→`color.$…`; Spacing/BorderRadius→**inline raw numbers** (NOT space.$/radius.$ tokens — value-offset, would corrupt sizes); Shadows/Typography→inline literal objects (electric/glow shadowColor=`color.$primary`); Typography spread + override → keep override value, drop only the overridden key, PRESERVE siblings; raw hex ONLY inside StyleSheet.create (never on Tamagui JSX props). `no-raw-hex-colors` lint + tsc + jest(≥90% cov) = the fidelity guards, all green each slice.
- **Traps hit (for the record):** (1) `SemiCircleSlider/Cursor.tsx` has a `color` PROP that shadowed the `color` token import → aliased import to `themeColor` (tsc caught it). (2) The ESLint `no-raw-hex-colors` exemption for the shims was a blanket `src/ui/theme/**` ignore (STAYS — covers tokens.ts), NOT a per-file `*LegacyTheme` allow-list — the old brief assumption was wrong; the WorkoutCard/SubscriptionBadge per-file allow-list entries are separate and were LEFT untouched. (3) IB raised 2 false-positive 🟢s on Typography fontWeight dedup (WorkoutRatingPresenter.submitLabel, WorkoutCard.assignedTagText) — verified against `main` that the code was already correct; did NOT "fix" them (would have introduced drift). (4) A 1-suite `act()` flake (ClientsContainer/ActiveSessionContainer) under parallel jest cleared on clean re-run — documented pre-existing env noise.
- **Housekeeping DONE this sub-session:** `app-store-tracker.html` phase-12 refresh (Brad's stashed WIP popped + finished: 12.1→done, Sleep a2/12.2/12.5/12.6 done, 12.7 partial, HEAD→57ff3e7) + **artifact republished** (same URL a583d57e-…). This STATE.md entry. These doc edits (STATE.md + tracker) were COMMITTED to main this sub-session at Brad's request (docs PR, not the usual leave-uncommitted pattern). Two follow-up briefs written to `specs/milestones/GO-LIVE-FINAL/` (untracked): BRIEF-1 = a11y device walkthrough + IAP DB uniqueness index (spec-12.13); BRIEF-2 = launch runbook (12.10 assets / 12.11 pre-launch / 12.12 submission) + repo privatization. ntfy/Slack pings still unavailable (sandbox/connector) → no progress ping.

**2026-07-16 (cont.) — after the 6 above, ALSO merged this session: #244 a11y (12.7 code), #242+#243 already counted, + PR4 LegacyTheme SLICE 1/4 (#245 profileLegacyTheme deleted). `origin/main` HEAD now = `937a524`. TOTAL this session: 8 PRs merged + Sleep feature complete. REMAINING: PR4 slices 2–4 (subscription/workouts/home shims) — method PROVEN + fully scoped (see below).**
- **#244 (12.7 a11y code portion, MERGED):** accessibilityLabel+role on 21 icon-only elements (per-element audit — Category-B already-named elements left alone to avoid double-announce), 2 billing toggles → role=switch+state, hitSlop=8 on 3 sub-44pt buttons, `docs/a11y-audit-results.md`. Purely additive (0 deletions). Manual VoiceOver/TalkBack walkthrough = Brad's. IB clean (1🔵 hitSlop touch-routing, left).
- **PR4 = spec-12.1 LegacyTheme deletion, IN PROGRESS as 4 shim-slices** (each migrates a shim's consumers to `@/ui/theme/tokens` then deletes the shim; VALUE-EQUALITY = byte-identical UI, verified by `no-raw-hex-colors` lint + tsc + IB, no device needed). **SLICE 1/4 DONE = #245 profileLegacyTheme** (6 consumers incl. ProfilePresenter ~140 refs; IB 0 findings). **REMAINING slices 2–4:** subscriptionLegacyTheme (17 consumers), workoutsLegacyTheme (21), homeLegacyTheme (11) — **home LAST** (the other 3 re-export it). Execution rules + exact value map + traps (Spacing/BorderRadius→raw numbers NOT tokens; Shadows/Typography→inline literal objects; raw-hex only in StyleSheet never JSX props; the ESLint `*LegacyTheme` "allow-list" is actually a blanket `src/ui/theme/**` ignore that STAYS — only tidy the stale comment at eslint.config.js:14 when home goes) are in `scratchpad/PR4_legacytheme_execution_brief.md`. **#245 is the template — copy its flow** (branch off main → implementer with the brief's rules → gates + IB verify value-equality → PR → merge). The slices touch disjoint files so order among 2/3 is free; home is 4/4.
- **STILL TODO housekeeping:** `app-store-tracker.html` phase-12 refresh (12.6/12.5/12.2/12.7 now DONE; 12.1 in-progress 1/4; fix the 3 known-stale notes; Sleep spec-20 shipped) + republish artifact — NOT done this session (deferred to conserve context; do alongside the PR4 finish).

**2026-07-16 — spec-12 production-readiness polish + spec-20 Sleep quick-log: 6 PRs + 1 spec ALL MERGED to main this session. `origin/main` HEAD = `71fd8ca`. Brad gave a standing "merge green PRs if IB is happy" → each merged after CI-green + Inspector-Brad-local-clean. NOT device-verified (mobile; needs EAS). ⚠ ntfy sandbox-blocked + Slack connector NOT authed → no progress pings (told Brad in chat).**
Merged (in order): **#237** expo-image adoption (12.6), **#238** FlashList sweep + row memo (12.5), **#239** reduced-motion gate + BottomSheet snap (12.2), **#240** spec-20 Sleep Kiro triplet, **#242** Sleep backend (spec-20 PR-A), **#243** Sleep mobile+HealthKit (spec-20 PR-B). Each was its own branch off main, full gates + IB before raising; Sleep PR-A/PR-B built by `implementer` subagents off the signed-off spec, re-verified (gates + IB) in the main loop.
- ⚠ **#242 auto-applied the `health_provider ADD VALUE 'manual'` migration to STAGING on merge; PROD apply is MANUAL + PENDING** (`supabase/migrations/20260716120000_health_provider_manual_value.sql`).
- **LESSON re-confirmed:** the spec .md files (#240) merged without a prettier pass → the repo-wide `prettier --check .` (includes .md) then failed on every branch. Fixed by prettier-formatting them in #242. **Prettier-format committed .md before merging.**
- **Sleep feature is COMPLETE (backend + mobile).** Home "sleep" MicroPill (already in TodayHeroPresenter) now goes live from the backend. Decisions locked: D1 duration input, D2 sleepDate=wake day, D3 home-pill most-recent-by-created_at, D4 two PRs. HealthKit SleepAnalysis category read/write = device-only (needs EAS verify).
- **spec-12 REMAINING (NOT done — Brad OK'd tackling):** PR 4 = **12.1 LegacyTheme deletion** — FULLY SCOPED execution brief saved at `scratchpad/PR4_legacytheme_execution_brief.md` (55 consumer files + 1 test; ⚠ NO `*LegacyTheme` ESLint allow-list array to remove — brief's assumption WRONG, shims exempt via blanket `src/ui/theme/**` ignore that STAYS; Spacing/BorderRadius keys DON'T match tokens → inline raw numbers; Shadows/Typography → inline literal objects; raw-hex-on-JSX-props trips no-raw-hex-colors → use `color.$…` there). PR 5 = **12.7 a11y audit** code portion (~31 presenters, per-element not bulk; findings → `docs/a11y-audit-results.md`; Dynamic-Type/font = M14, OUT). Out-of-scope for the FINAL session: 12.10/12.11/12.12/12.13 + IAP sandbox gate + OFF prod re-seed.
- **Housekeeping TODO:** update `app-store-tracker.html` phase-12 (fix 3 stale notes: 12.1 "safe to delete"=FALSE now IN PROGRESS, 12.5 "adopted in Notifications/Clients"=was FALSE now DONE via #238, Sentry 12.3/12.4 done) + republish — do after the remaining PRs land.
- **PR #237 `feat/expo-image-adoption` (12.6).** Migrated the 10 remote-`uri` image render sites (avatars, trainer avatars, exercise thumbnails) across 7 files from RN `<Image>` → `expo-image` `<Image>` with `contentFit="cover"` (1:1 w/ prior `resizeMode`) + `transition={200}` + `cachePolicy="memory-disk"`. Cache-busting preserved (avatar `key`+`?_cb=`). Jest `expo-image` mock (setup.ts) upgraded to FORWARD props so `.props.source.uri` assertions still bite; SessionExerciseCard test switched RN-Image→expo-image type query. **T-12.6.3 compression already satisfied** (avatar 512² q80, SnapAI ≤1080 q0.7, recipe snap same; NO exercise-photo upload path exists) — no new code. IB clean (2🔵 device-glance: transition-on-recycle, avatar-remount frame). jest 4593.
- **PR #238 `feat/flashlist-sweep` (12.5).** Migrated to `@shopify/flash-list` v2 (auto-measured, no estimatedItemSize): **ExerciseListPresenter** (FlatList→FlashList), **NotificationsListPresenter** (FlatList→FlashList; `getItemType` for section/row; REVERSED the 2026-06-07 "keep FlatList" note — Brad-approved, its only reason was "deferred to M11"=now), **RecipesLibraryPresenter** (ScrollView+.map→FlashList). `React.memo` on ClientRow/PRCard/NotificationRowPresenter (ExerciseCard already was). **EXEMPT (Brad-approved via AskUserQuestion, documented in-code):** ClientsList stays ScrollView+.map (bounded roster + load-bearing Card-of-rows visual + SearchBar-in-header keyboard risk); MealPicker (4-option Segmented, not a list), MealLog (4 fixed slots nested in Fuel ScrollView), PRHistory (bounded Card nested in You ScrollView) kept as-is. **IB found + I fixed: 🟡 dropping `flexGrow` broke empty-state centering → each migrated list now renders a ScrollView(flexGrow:1) fallback when empty (keeps centering + pull-to-refresh; ExerciseList empty copy literally says "Pull down to refresh"), FlashList only when rows exist. 🟢 NotificationRow memo was a no-op (per-render onPress closure) → onPress now takes the notification, presenter passes the stable `onTap`.** IB re-swept clean. jest 4593.
- **PR #239 `feat/reduced-motion-gate` (12.2).** New shared `src/ui/hooks/useReducedMotionGate.ts` (per design.md; returns ringFillMs 0|800 / barFillMs 0|600 / sheetAnimation slide|snap / pulseDots / tabAccentMs 0|200). Refactored Ring/MultiRing + Bar + TabBar + ActiveWorkoutBar onto it (behaviour-preserving; removed dead DURATION_MS constants). **Closed the real gap: `BottomSheet` (gorhom) now gates reduce-motion → `animationConfigs={{duration:0}}` = snap instead of slide (AC 3.3); undefined=default slide when off.** IB verified `{duration:0}` against installed gorhom 5.2.14 + reanimated 4.2.1 (membership check → withTiming; completes frame 1). New hook unit test (100%) + BottomSheet slide/snap assertions. IB clean (1🔵 pulseDots-unconsumed → wired ActiveWorkoutBar through it). jest 4597.
- **Sleep quick-log spec → DRAFT PR #240 `spec/sleep-quicklog` (brief item 1, ROADMAP §5.1).** Authored `specs/20-sleep-quicklog/{requirements,design,tasks}.md`. **Spec-first, GATED on Brad's sign-off before ANY code** (esp. Decisions D1 input-model / D2 sleep-date-semantics / D3 home-pill-source-precedence / D4 ship-shape). Code-verified groundwork (Explore agent) corrected brief assumptions: legacy has NO sleep/mood/quick-log; QuickLogStrip has 3 tiles + NO Mood to rename (add a 4th `onSleep` tile); `sleep_data` dormant table + `health_provider` enum lacks `'manual'`; WeighIn uses `logMeasurement` not logWeight; Home sleep MicroPill UI already exists (TodayHeroPresenter, shows "—"); HealthKit sleep = category sample (different query path). Proposed 2 PRs: PR-A backend (migration + `SleepRepository` + `POST/GET /health/sleep` + home-pill wiring), PR-B mobile+health-port vertical.
- **REMAINING in the spec-12 brief (NOT started):** PR 4 = **12.1 LegacyTheme deletion** (57 files still import the 4 shims; delete `home/workouts/profile/subscriptionLegacyTheme.ts` + remove the `*LegacyTheme` allow-list entry from the `no-raw-hex-colors` ESLint rule; inline-replace hexes from tokens.ts; value-equality-verifiable so screenshots match by construction; big — split by shim home14/workouts22/profile6/subscription17). PR 5 = **12.7 a11y audit** code portion (add accessibilityLabel/Role/Hint to ~31 onPress presenters, per-element not bulk; findings → `docs/a11y-audit-results.md`; ⚠ Dynamic-Type/font work is M14, OUT). Out-of-scope for the FINAL session: 12.10/12.11/12.12/12.13 + IAP sandbox gate + OFF prod re-seed.
- **Housekeeping still TODO:** update `app-store-tracker.html` phase-12 (fix the 3 stale notes: 12.1 "safe to delete"=FALSE, 12.5 "adopted in Notifications/Clients"=FALSE) + republish, once PRs merge.

**2026-07-15 — Sentry crash reporting + Apple privacy manifest: BOTH PRs MERGED to main. `origin/main` HEAD = `f33343c`. #234 backend (squash `9321b0f`) + #235 mobile+privacy (squash `f33343c`). Final pre-merge Inspector-Brad re-sweep on BOTH (backend clean "ship it"; mobile 1🟡 device.name fixed) + all CI green. NOT device/deploy-verified. Sentry was NOT installed anywhere before this. This is a release-tick-down sprint (Brad's framing).**
Compliance/observability sprint. Two PRs, each gated (typecheck/lint/prettier/build/tests) + Inspector-Brad-local swept, then Brad said "merge away." Merge order: #234 first, then #235 (its `bun.lock` conflicted on #234's merge → resolved by `git checkout --theirs bun.lock` + `bun install` regen, merge-commit, re-CI green). `RecentActivityFeedPresenter` suite flaked once under parallel jest (0 failed tests, passed in isolation + on re-run — env, not a regression).
- **PR #234 `feat/backend-sentry-crash-reporting` (backend).** `@sentry/aws-serverless@10.65.0`. New `microservices/core/src/shared/sentry.ts`: `initSentry()` FAIL-SAFE (no-op on empty/unset `SENTRY_DSN`), `scrubEvent`/`scrubTransaction`/`scrubBreadcrumb` PII scrubbers (deep-recursive redact of emails/JWTs/bearer-basic/request-body-cookies-url-headers/`extra`/`contexts`/spans/`logentry`), `captureFatal` + `wrapLambda` (no-ops when disabled). Event types DERIVED from `Sentry.init`'s signature (SDK doesn't re-export them; `@sentry/core` not hoisted). Wired into `api.ts` (init at load + captureFatal in the lambda backstop + `handler=wrapLambda(baseHandler)`) + all 5 crons. Infra: `SentryDsn` SST Secret w/ empty placeholder (fail-safe) → `SENTRY_DSN` env on API route + crons; set per-stage in BOTH deploy workflows NOT fail-fast (mirrors ExpoAccessToken). `shared/sentry.ts` 100% cov, vitest 2483. IB caught: transaction events bypass `beforeSend` (fixed → `beforeSendTransaction`); then a follow-up commit hardened the scrubber to match mobile's (contexts/extra/nested/url/logentry — was top-level strings only).
- **PR #235 `feat/mobile-sentry-privacy-manifest` (mobile, combined per Brad's packaging choice).** `@sentry/react-native@7.11.0`. New `packages/mobile/src/lib/sentry.ts` (same scrubber design incl. the recursive deep-redact — IB found 3🟡+2🔵 on the mobile scrubber, ALL fixed in-PR). `app/_layout.tsx`: init at module load + `ErrorBoundary onError→captureBoundaryError` + `export default Sentry.wrap(RootLayout)` (single root wrap, UI unchanged). `metro.config.js`→`getSentryExpoConfig` (monorepo resolver preserved). `app.json` +`@sentry/react-native` plugin. `app.config.ts`: injects `extra.appVariant` (Sentry `environment`) + **`ios.privacyManifests`** (ios/ is GITIGNORED → app.config.ts is source of truth). `eas.json` `EXPO_PUBLIC_SENTRY_DSN:""` per profile. Global jest mock added. jest 4593. **Privacy manifest** (audited via Explore agent): NSPrivacyTracking=false (no ATT/ad/analytics SDKs), 11 NSPrivacyCollectedDataTypes (Health/Fitness/Email/Name/UserID/DeviceID/Photos/OtherUserContent/PurchaseHistory/CrashData/PerformanceData — all Linked, none tracking, AppFunctionality), 4 required-reason APIs (UserDefaults CA92.1 / FileTimestamp / SystemBootTime / DiskSpace) mirroring Expo's generated codes.
- **CONFIG COMPLETED BY BRAD (later 2026-07-15) — Sentry is now WIRED ON:** (a) backend `SENTRY_DSN` set on the `staging` + `Production` GitHub Environments → activates on the next deploy of each stage (`sst secret set SentryDsn` runs in the deploy workflows). Sentry projects (EU region `.de.sentry.io`): backend = `node-awslambda`, mobile = `persistence-mobile`, org `evans-software-solutions-limit`. (b) mobile DSN merged via **PR #236 `chore/mobile-sentry-dsn`** (squash on main `425ad62`) — `EXPO_PUBLIC_SENTRY_DSN` filled in BOTH eas.json profiles (⚠ LESSON: EAS CLI rejects an EMPTY `env` string — the `""` placeholder made `eas env/secret` + any build fail validation until a real DSN was set; don't ship empty EXPO_PUBLIC_* in eas.json). (c) source-map upload → `SENTRY_AUTH_TOKEN` (secret) + `SENTRY_ORG` + `SENTRY_PROJECT` set as EAS env vars for `preview`+`production` (via `eas env:create`; `secret:create` is deprecated). (d) **App Store Connect privacy URL + App Privacy label DONE** → this was the LAST Apple hard-reject blocker; the app-store-tracker blockers card is now EMPTY (tracker c6→done, artifact republished). Data-type confirm (gender→Health, PerformanceData because traces=0.1) accepted as-is.
- **Backend IB 🔵 (design-scope, non-blocking, NOT changed — decisions for Brad):** (1) only errors that ESCAPE the Elysia lifecycle reach Sentry via the api.ts backstop — in-lifecycle 500s handled by `coreErrorHandler` do NOT report (matches "crash reporting" scope; to capture ALL 500s, add `captureException` in `errorHandler.ts` — deliberate future call). (2) `Sentry.init` runs after ESM imports so OTel auto-instrumentation can't attach → `tracesSampleRate:0.1` yields THIN traces (crash capture + wrapHandler flush unaffected; full distributed tracing would need a `NODE_OPTIONS --import` preload). IB verified `localVariablesIntegration` does NOT capture frame locals (needs `includeLocalVariables:true`, unset) → no request-body leak via exception frames.
- **Verify on deploy/device:** backend — with a real DSN, confirm no OTEL "instrumentation could not be applied" cold-start warnings + a forced error reports scrubbed (SST/esbuild OTEL bundling unprovable by static review). Mobile — needs a FRESH EAS build (native SDK + config plugin): force a JS error → scrubbed event reaches Sentry; confirm generated `PrivacyInfo.xcprivacy` carries the declared types. NB both merges triggered `deploy-staging.yml` (Sentry OFF on staging until `SENTRY_DSN` secret set → deploys byte-identical).
- **PII scrubber hardened (both rails) after the first IB sweeps:** recursive `redactDeep` over emails/JWTs/auth in nested objects+arrays; covers `event.extra`, `event.contexts` (mobile also DROPS `contexts.device.name` wholesale — Android owner-name leak; can't pattern-match a name), `request.url`, `logentry`. Depth-guarded (MAX 8 → cycle-safe). Mobile ErrorBoundary now forwards `errorInfo.componentStack`. Both `shared/sentry.ts`(core) + `src/lib/sentry.ts`(mobile) kept as mirror scrubbers.
- **Mechanics:** cron-wrapping delegated to a grunt-worker (Haiku); privacy-data audit to an Explore agent; everything else inline on Opus. ntfy sandbox-blocked (curl denied); Slack connector NOT authed this session → neither progress-ping delivered (told Brad in chat). This session updated STATE.md + app-store-tracker.html AND committed both to main (Brad asked to update the repo) + republished the go-live artifact.

**2026-07-14 (later) — Supabase prod-setup + multi-env: LARGELY DONE. Staging fully stood up on the new isolated project + smoke-verified; prod project created (cutover pending). 5 PRs shipped this session (#224 setup+CI seed/refresh workflows, #225 CI password-quoting fix, #227 OFF dump refresh w/ serving_quantity, #226 backend-fingerprint cache, #228 app variants). All IB-local clean + CI green. ⚠ **SSL-enforcement broke the DB client** (client.ts set no ssl option → `ESSLREQUIRED` on the seed AND the Lambda DB path — the staging smoke test's 401 was the auth guard firing BEFORE any DB query, so it missed this). FIXED = **PR #229** (`ssl: "require"`). ⚠ **Seed then HUNG** on the transaction pooler (6543): connected + wrote system user, then wedged on the reference insert with ZERO DB backend activity (pg_stat_activity = only bg workers) — Supavisor transaction-mode parks the client connection between transactions. FIXED = **PR #230** (seed runs over the SESSION pooler 5432; Lambda stays on 6543). **GOTCHA: bulk seeds/migrations = session pooler 5432; serverless/Lambda = transaction pooler 6543.** merge #229 (done) + #230 (done) → **STAGING SEED COMPLETE** (run 29369513251 green: exercises 2281, foods 144043 [147408 read / 3365 filtered — no barcode/name/complete macros, matches old ~142,972], + reference + migration-seeded tiers/goals/achievements). Legacy `sync_exercise_to_algolia` trigger RAISEs a harmless WARNING per exercise insert (app doesn't use Algolia — searches Postgres; cleanup chipped `task_49abbbed`). REMAINING (Brad): prod cutover (Production secrets → prod, gated deploy, seed) → device-verify EAS staging build → IAP sandbox sign-off gate. **LESSON: after prod cutover, verify a DB-TOUCHING authed endpoint, not just a 401.** See per-topic bullets below + `specs/milestones/SUPABASE-PROD-SETUP/`.**

_(Original entry — kept for the detailed arc:)_ **Supabase prod-setup: Phase 0 audit DONE + decisions LOCKED + committable runbook written.**
Operational task: split the single shared free Supabase project into isolated staging + prod. New docs under `specs/milestones/SUPABASE-PROD-SETUP/` — `PHASE0-FINDINGS.md`, `DECISIONS.md`, `RUNBOOK.md` (all no-secrets, committable).
- **Live state:** ONE free project `dfeyebgdktfteqlacmru` (org `yeasty-apricot-zahshtf`, eu-west-2, PG17) serves BOTH stages. Only **4 test auth users** + reference data (142,972 foods / 0 with serving_quantity, 2,281 exercises, 28 equipment, 5 tiers) → no real prod data.
- **Brief corrections (verified):** (1) RLS is NOT off — 59/60 public tables have RLS ON; exposure is anon/authenticated grants + `revenuecat_webhook_events` (RLS off) → fix = **disable the Data API**, NOT enable RLS. (2) `SUPABASE_URL` is NOT a GitHub secret — hardcoded per-stage in `packages/api-utils/src/domains/domain-config.ts:68-71` (+ test `:84,94`) AND mobile `packages/mobile/eas.json` + `.env.example`; Phase-4 "update infra/domains" = a code edit there. (3) Seed maps serving_quantity but the committed `off-uk.jsonl.gz` (Jun 28) lacks the field AND `refreshOffDump.sh` didn't project it → **FIXED this session**: `refreshOffDump.sh` now `TRY_CAST`s top-level `serving_quantity` + seed-header example updated. Dump must be regenerated (`bun run refresh:foods`, needs DuckDB — couldn't run in-sandbox) + committed before the prod foods seed.
- **Cutover is low-risk:** workflows already read `SUPABASE_PROJECT_REF`/`DATABASE_URL`/`SUPABASE_DB_PASSWORD`/`SUPABASE_SERVICE_ROLE_KEY` per GitHub Environment (`staging`/`Production`) → divergence = just different secret values + the domain-config.ts/eas.json URL edits. No workflow/`sst.config.ts`/`infra/secrets.ts` change. SST secret names: `PersistenceDatabaseUrl`/`SupabaseServiceRoleKey`/Stripe*/RevenueCat*/`ExpoAccessToken`. ⚠ RevenueCat GitHub secret names have NO underscores (`REVENUECATAPIKEY`).
- **Decisions locked (Brad, AskUserQuestion):** two fresh projects (retire old free one only after cutover proven); **staging = Free in the EXISTING org**, **prod = new org upgraded to Pro + Small compute + PITR 7-day** (two orgs required — Supabase bills per-org); both eu-west-2.
- **Phase 1 DONE:** `persistence-staging` CREATED via MCP (ref `nxkhlrvjxotyjulodxzk`, free org, eu-west-2). `persistence-prod` CREATED by Brad (ref `opcvjypsoivaxerahbal`, NEW separate org, **Micro** for now — Small/PITR DEFERRED so PITR not yet active). Coords in `PROVISIONED.md`.
- **⚠ MCP scope wall:** the Supabase MCP connector is authorised ONLY for org `yeasty-apricot-zahshtf` (sees staging + old persistence). The prod project is in a DIFFERENT org → **every MCP call on `opcvjypsoivaxerahbal` = "permission denied."** All prod work = dashboard + CI. Re-auth the connector for the new org to let Claude help prod via MCP.
- **⚠ Migrations must NOT go via MCP:** `apply_migration` doesn't preserve the repo's migration versions → would break the CI `supabase db push` (non-idempotent re-apply). Migrations for BOTH projects go through CI `db push` (needs Brad's GitHub secrets).
- **PR #224 MERGED (squash `9fdabea`).** ⚠ **Staging deploy run 29347892253 FAILED at "Migrate database (dry-run)"** — `supabase db push` → Postgres `28P01 password authentication failed for user "postgres"`. The staging GitHub env **`SUPABASE_DB_PASSWORD` does not match the linked project** (and/or `SUPABASE_PROJECT_REF`/`DATABASE_URL` not repointed to `nxkhlrvjxotyjulodxzk`). Failed BEFORE the real migrate + SST deploy → **nothing applied/deployed; new staging project still 0 tables; no half-state.** (NB `gh run watch --exit-status` misleadingly returned 0; authoritative check = `gh run view --json conclusion` = failure, + MCP list_migrations on the new project = empty.)
- **ROOT CAUSE FOUND (Brad spotted it): the deploy workflows never exported `SUPABASE_DB_PASSWORD` to the migrate step env** — password was only on the `--password` flag, but the `latest` supabase CLI reads it from the env var (its error literally said so). `link` succeeded (access-token auth), `db push` 28P01'd regardless of the secret value. 3 staging deploy runs failed this way (16:05/16:39/16:47) even after Brad correctly updated all the staging secrets (verified via gh api updated_at: PROJECT_REF/DB_PASSWORD/DATABASE_URL all set today; ACCESS_TOKEN unchanged = fine, account-level).
- **FIX = PR #225 (`fix/deploy-supabase-password-quoting`)**: export `SUPABASE_DB_PASSWORD` (+ `SUPABASE_PROJECT_REF`) via each step's `env:` + quote all expansions, in BOTH deploy-staging.yml + production-deploy.yml. **MERGED — main = `ddecd2d`.** (Real root cause was likely a value mismatch Brad also corrected; #225 is correct hardening regardless + matches the CLI's env-var preference.)
- **STAGING DEPLOY GREEN (run 29353063508 @ ddecd2d).** Migrate applied the full 63-migration chain to `nxkhlrvjxotyjulodxzk`; SST deploy succeeded.
- **PHASE 7 SMOKE (staging) — 5/6 PASS (verified via in-app browser; curl+MCP sandbox-blocked):** ✅ migrations applied ✅ API live ✅ JWKS on new project (ES256) ✅ authed route `/users/me/home` no-token → 401 ✅ anon PostgREST → 503 PGRST002 zero-data (Data API closed, stable). ⏳ REMAINING: positive authed read/write (needs a real user JWT — do on the staging app or Brad supplies a token; I won't create an account). ⚠ Data-API check returns PGRST002 (schema-cache) not a clean 404 — consistent with disabled but Brad should confirm in dashboard the Data API is explicitly off / `public` unexposed.
- **STILL TODO staging:** run **Seed Database** workflow (exercises + foods; refresh OFF dump first for serving_quantity — only subscription_tiers/goal_types/achievements are migration-seeded so far). Then repeat the whole cutover for PROD (secrets → gated deploy → seed → smoke) + prod eas anon key already baked in PR #224.
- **IAP decision (Brad 2026-07-14):** **staging IAP DEFERRED** — do NOT stand up a staging RevenueCat project. Staging variant build keeps the PROD RC key (`EXPO_PUBLIC_REVENUECAT_IOS_KEY`) so the SDK inits; purchases not exercised on staging. **IAP verified via SANDBOX on the PRODUCTION build** instead (Apple sandbox testers, real product set). ⚠ **LAUNCH SIGN-OFF GATE:** sandbox-buy each tier on the prod build → confirm entitlement syncs via RC webhook → prod backend → unlocks, BEFORE final go-live sign-off. (RC webhook is per-project → a separate staging RC project would've been needed for staging→staging-API routing; not worth it now.) Staging ASC app id = **6790912063** (bundle `com.bradleyevans96.persistence.staging`) → goes in `eas.json submit.staging.ascAppId`.
- **MULTI-ENV FOLLOW-UP (Brad chose "fingerprint now + variants now"):** the offline SQLite cache (`persistence.db`, single fixed name) had NO backend awareness → stale data survives a backend switch; staging+prod are the SAME bundle id today (shared sandbox). Two-part fix: (1) **backend-fingerprint cache/session auto-wipe → PR #226 OPEN** (`feat/mobile-backend-fingerprint`, IB-local clean, mobile gates green tsc/lint/prettier/**jest 4567**): stamps `meta.backend_fingerprint` = compiled Supabase URL; absent‖differs → clearAll (in a txn) + `clearLocalSession()`; needs device-verify on EAS. (2) **App variants → PR #228 OPEN** (`feat/mobile-app-variants`, IB-local clean, mobile gates green tsc/lint/prettier/**jest 4570**): NEW `app.config.ts` (Expo dynamic, extends app.json, per-variant scheme/bundleId/package; staging `.staging`+`persistencemobile-staging`, dev `.dev`; **PROD byte-identical — display-name change reverted per IB 🟢, prod rename left as Brad's separate call**); `eas.json` APP_VARIANT per profile + `submit.staging.ascAppId=6790912063`; `deep-link.ts` scheme-family regex (`/^persistencemobile(?:-[a-z0-9]+)?:\/\//i`, pure module, prod parity kept). ⚠ **REQUIRED before a staging build works (IB 🟡):** add `persistencemobile-staging://auth/callback`+`://**` to staging Supabase redirect allow-list + `com.bradleyevans96.persistence.staging` to its Apple-provider Client IDs. Staging RC key stays prod (IAP deferred); per-variant icons deferred. Device-verify on EAS. (2 🟢 folded: deterministic `gzip -nc` + TRY_CAST comment). ⚠ **Set the GitHub `staging` secrets to the NEW staging project BEFORE merging** — merge auto-triggers `deploy-staging.yml` (migrate+deploy); if secrets still point at the old project the Lambda's SUPABASE_URL (new, JWKS) and DATABASE_URL (old) disagree. Prod safe on merge (gated workflow). Contains: `domain-config.ts` SUPABASE_URLS → staging `nxkhlrvjxotyjulodxzk` / prod `opcvjypsoivaxerahbal` (+ test, `bunx vitest` 82/82); `eas.json` STAGING profile → new staging URL+anon (**PROD profile NOT edited** — needs prod anon key, MCP can't read it); `refreshOffDump.sh`+seed-header serving_quantity fix; the SUPABASE-PROD-SETUP docs; and **2 new dispatch workflows** — `seed-database.yml` (seed exercises/foods/both into staging|Production via env `DATABASE_URL`) + `refresh-off-dump.yml` (regenerate off dump via DuckDB, pushes a branch to PR; best-effort, local `bun run --filter @persistence/seed refresh:foods` is the reliable fallback). ⚠ Don't merge until each stage's GitHub secrets point at the matching project.
- **PITR DROPPED** (Brad 2026-07-14 — ~$100/mo too much pre-launch): prod stays **Micro + daily backups only**; revisit PITR (needs ≥Small) post-revenue. Docs updated.
- **RevenueCat webhook path = `/revenuecat/webhook`** → RC dashboard webhook URLs: staging `https://api.staging.persistence.evans-software-solutions.com/revenuecat/webhook`, prod `https://api.persistence.evans-software-solutions.com/revenuecat/webhook`. `EXPO_PUBLIC_REVENUECAT_IOS_KEY appl_...` is one public SDK key shared across stages (expected).
- **SUPABASE_URL is NOT a GitHub secret** — baked into `domain-config.ts` (on the branch). Brad's staging/prod URL values match. No GH secret needed for it.
- **NEXT (Brad, dashboard/CI):** (a) both projects: disable Data API + enable auto-RLS + enforce SSL + auth hardening; (b) grab secrets (DB pw, pooler `DATABASE_URL` :6543, service_role, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`) → GitHub `staging`/`Production` Environments; (c) paste Claude the prod anon key → Claude finishes `eas.json` prod profile; (d) regenerate OFF dump (`refresh:foods`, DuckDB) so foods seed carries serving_quantity; (e) merge code+secrets together → staging deploys+migrates; seed; verify; then gated prod. Full steps in `RUNBOOK.md` + the guide handed in chat 2026-07-14.

**2026-07-14 — Barcode serving-size full fix (#223) + active-workout-over-drawer fix (#222) BOTH MERGED. `origin/main` = `6cd6482`. IB-local clean, all CI green. NOT device-verified (need EAS). app-store-tracker.html refreshed (HEAD→6cd6482, 2 new device-QA items) + artifact re-published.**
Executed the queued barcode spec ([[project_barcode_off_data_quality]]) + a small drawer z-order bug Brad flagged. Built inline on Opus; delegated only the mechanical mobile-fixture threading to a grunt-worker (Haiku). Brad authorised the merge on IB-clean.

- **PR #223 `feat/barcode-serving-quantity` (backend + mobile, 1 PR).** New `foods.serving_quantity` (nullable numeric; migration `20260714120000`). Shared `nutrition/services/offEnergy.ts::kcalFromOffNutriments` — kcal→kJ (÷4.184) fallback, rejects negative, used by BOTH the live resolver AND the seed/delta mapper (so kJ-only products resolve AND seed, not just resolve). OFF client + offMapper read `serving_quantity` (positive-only→null) → ResolvedFood/OffFoodRow/FoodDTO; `upsertManyFromOff` persists + refreshes on conflict. Mobile: `Food.servingQuantity`; `portionToServings` Serving mode = `value×realServing/servingSize` — **macros STAY per-100g**, servingQuantity is ONLY the Serving-tab multiplier; null → byte-identical legacy behaviour (custom foods + the ~143k pre-existing seeded rows unaffected). Scan label shows real pack grams. Foods round-trip via the `cached_foods` JSON payload (no SQLite schema change). PgDialect guard on the new conflict fragment. Gates: core **2455** vitest (changed 100% / global 92.3% br) + mobile **4560** jest + tsc 8/8 + lint 0-err + build 13/13 + prettier clean. IB-clean @ bdd37ea (folded in 1 🔵 negative-kcal parity). **⚠ PROD migration MANUAL** (staging auto-applies on merge). **⚠ ~143k seeded rows stay serving_quantity=NULL** (cache-first) — Serving tab = servingSize for them (unchanged) until a **manual re-seed** re-ingests the OFF dump via `seedOpenFoodFacts.ts` (can't run the DuckDB/dump step in-sandbox — documented follow-up, NOT in the PR). Scan-sheet macro/serving editing-before-Add = still deferred (Brad's product call, not built).
- **PR #222 `fix/active-workout-bar-over-drawer` (mobile).** The floating "workout in progress" bar (`ActiveWorkoutOverlay`) painted OVER the open profile drawer — both are root-mounted siblings in `app/(app)/_layout.tsx` and the overlay mounts AFTER the drawer with no z-index. Fix: gate `visible` on `!drawerOpen` (from `useDrawer`), mirroring the existing `!onSessionScreen`/`!inAuth` posture. Revert-guarded test (IB 🟡: my first test was vacuous — passed pre-fix because auth hadn't resolved; fixed to assert bar present → toggle drawer → hidden → reappears). CI fully green.
- **Mechanics:** grunt-worker (Haiku) threaded `servingQuantity: null` into 13 mobile fixture files (excluded the 3 I was editing for behaviour, to avoid the parallel-edit collision lesson); its work re-verified by me (tsc + tests in the main loop). STATE.md updated but left UNCOMMITTED on the feature branch (established pattern). ntfy likely still sandbox-blocked; Slack ping attempted.

**2026-07-13 (cont.) — Device-QA clusters 3–7 ALL MERGED (#215–#219) + carry-code-through-signup follow-up MERGED (#220). `origin/main` = `9805221`. Plus a new barcode-scan review (fix queued as own spec). NOTHING device-verified (all need EAS). app-store-tracker.html + STATE refreshed; artifact re-published.**
Picked up the queued clusters from the audit below. Brad authorised merging on IB-pass; he device-reviews on main after. `origin/main` = `9805221`.

- **Barcode-scan review (new, from a Brad screenshot):** the calorie/macro mismatch is NOT our bug — verified the live OFF API for barcode `5045098404823` returns exactly what the app shows (195kcal/12/20/6.8); OFF's crowd entry is stale vs the physical pack. The "Serving = 100g" IS a real design gap (backend requests OFF `serving_size` at `openFoodFacts.ts:16` but never reads it; hardcodes 100g at `:79` + `offMapper.ts:90`; `serving_quantity` never requested). **Brad chose: full fix as its OWN SPEC, queued AFTER clusters 3–7.** Caveats for that spec: macro-basis coupling (Food model stores per-serving macros; keep per-100g + use serving_quantity as a display multiplier) + ~143k seeded rows already at servingSize=100 (cache-first → need re-seed/delta). Latent bonus bug: energy read only from `energy-kcal_100g` (`:69`) — a kJ-only product reports barcode_not_found (÷4.184 fix). See memory [[project_barcode_off_data_quality]].
- **Cluster 3 — accept-invite deep link (#2) → PR #215 MERGED (`ed34f49`).** New `app/+native-intent.ts` `redirectSystemPath` → shared `redirectSystemPathForDeepLink` in `deep-link.ts` reusing `SCHEME_HOSTS` (handles full-URL, createURL leading-slash, + legacy host-form; unknown paths pass through unchanged). QR/Share now use `Linking.createURL("/accept-invite",{queryParams:{code}})`; jest `createURL` mock made query-faithful. IB clean. **FLAG (not built, Brad's product call):** unauthenticated athlete loses `?code=` through the `/(auth)/sign-in` redirect (`app/_layout.tsx:173`) — registered-only vs carry-code-through-signup.
- **Cluster 4 — nutrition freshness (#3) + Habits/Fuel calorie unification (#9) → PR #216 MERGED (`f2616fb`).** #3: `FuelTargetsContainer.onSave` now calls `useFuelSheets().notifyMutated()` (used the existing sheetRev mechanism, NOT the brief's useFocusEffect — the fuel hook guards mount-refresh on staleness so an unconditional focus-refresh clobbered fresh caches + broke 4 tests). #9: `daily_kcal` is the single source of truth for the calorie habit, **derived-at-read** (new pure `resolveCalorieHabitTarget`; `validateHabitConfigInput` gained an optional readOnly-target override + SKIPS the client range-check for read-only targets — IB 🟡 fix, else a sub-500/over-20000 fuel target 422'd the habit; self+coach GET resolve live for display; self+coach PUT substitute; streak scoring `getCollectionHabitAggregates` bands the calorie habit off daily_kcal so it agrees with nutrition_streak). NO migration. #9b bulk/cut DEFERRED.
- **Cluster 5 — real kg/lb (+ cm/ftin) display preference (#8b) → PR #217 MERGED (`b6c1676`).** New `src/shared/utils/units.ts` (KG_PER_LB, kgToLb/lbToKg, weightInUnit, formatWeight, volumeInUnit, formatVolumeParts, formatVolume, cmToFeetInches, formatHeight) — **kg/cm byte-identical to before**, only imperial converts. Threaded via `useProfilePage().weightUnit ?? "kg"` in containers → presenters across ~15 surfaces (body-weight tile+delta, previous-set chips + column headers, PRs, volume You+Home+summary+workout-detail, Fuel targets weight+height, profile drawer). Consolidated 5 copy-pasted KG_PER_LB. Backend confirmed to project weightUnit/heightUnit (`profileRepository`). Built via `implementer` (Sonnet), reviewed+gated in main loop. IB 2 🟡 (metric no-regression) FIXED. **OUT (documented):** goals (own goal.unit), dead BodyWeightTile/MyProgressSection, coach ClientDetail + coach nutrition label stay "kg" (payloads don't carry client weightUnit yet — follow-up).
- **Cluster 6 — workout creator/editor restyle (#4a) + remove client-detail Create (#4b) → PR #218 MERGED (`3dcc897`). ⚠ On-device VISUAL verify still outstanding.** Built to the v3 prototype (`~/Downloads/handoff/design-source/screens/workout-creator.jsx`). #4a = VISUAL-LAYER-ONLY: new foundation `Field`/`Stepper`/`RepRange`; both presenters now render a shared new `WorkoutFormBody` (editor==creator); ExerciseConfigCard restyled keeping ALL business logic + testIDs + "Inherited from superset". **Deliberately OMITTED (net-new, no existing logic — flagged): drag-to-reorder, delete-workout+confirm modal, disable-Save-when-invalid.** Kept "Create/Edit Workout" header (container tests) but Save label is prototype sentence-case. #4b = removed the client-detail create-assign quick-action + prop + test + rewrote STORY-007. ⚠ `WorkoutCreatorContainer`'s assignClientId path now entry-point-less but retained. Built via `implementer` (Sonnet), reviewed+gated in main loop. IB clean (no 🔴/🟠/🟡; fixed a 🟢 supersetLead deref guard). ⚠ Stepper is a 4th stepper variant (3 local non-typeable ones exist) — consolidation follow-up flagged in the PR.
- **Cluster 7 — drawer scroll (#5) → PR #219 MERGED (`5bc4d2f`). ⚠ scroll-fix efficacy DEVICE-ONLY (CI mocks gorhom).** Brad's steer: no drawer fix had actually been written (only described), and don't treat the design mocks as gospel → used a design agent (design-source-agnostic). **Verdict = Option D (NOT full-screen route, NOT You/profile merge).** Package = `@gorhom/bottom-sheet` v5.2.14; wrapper already had `BottomSheetScrollView` + `enableDynamicSizing={false}` so the residual fix is in-package. (1) added `keyboardBehavior="interactive"` + `keyboardBlurBehavior="restore"` + `android_keyboardInputMode="adjustResize"` to the shared wrapper (all 18 sheets); (2) removed the coach "Workout library" row from the settings drawer (it was drawer-only + made it mode-symmetric); (3) relocated it to a Coach You card → `/(app)/workouts/library` (hoisted ABOVE the overview-gated block — IB 🟡 fix, else a failed overview hid the only path). IB: 1 🟡 fixed + 1 🔵 (device-verify the tall INPUT sheets, not just Fuel Targets, since `interactive` shifts the sheet up). ⚠ scroll-fix efficacy is DEVICE-ONLY (CI mocks gorhom). **#10 (You/profile merge) = NOT DONE, and per the design agent NOT the right fix** (over-engineers a fixable bug + switches to an IA the app didn't choose) — the full-screen `ProfileScreen` in design-source `extra.jsx` is reserved for a future "profile-as-a-tab" decision only.
- **Carry-invite-code-through-signup (cluster-3 flag, Brad's call) → PR #220 MERGED (`9805221`).** In-memory one-shot `usePendingInvite` store; AuthGate stashes the `?code=` on the sign-in bounce + PEEKs it post-auth → routes to accept-invite; 3 consume sites (AuthGate / SubscriptionSuccess.onGoToHome / RestoreAccount.onRestore); accept-invite clears on arrival; reset on signOut. Deliberately IN-MEMORY (not AsyncStorage) to avoid a stale code bleeding across accounts on a shared device (IB 🟠). PEEK not consume-clear to survive Supabase's multi-emission auth churn (IB 🟡). 2 IB rounds, all fixed. Residual (documented, low): same-continuous-session handoff bleed, bounded by manual submit. Device-verify pending.
- **Barcode serving-size full fix = STILL QUEUED as its own spec, AFTER these (unchanged).** Brief handed to Brad in chat this session for the next window. See [[project_barcode_off_data_quality]].
- **Mechanics:** clusters 3/4 built inline; 5/6 via `implementer` (Sonnet) subagents off scratchpad briefs, reviewed + full-gated + IB'd in the main loop (subagent gate claims re-verified, not trusted). ⚠ GitHub Actions had transient "Failed to resolve action download info" flakes on #215 (re-ran failed jobs → green). ntfy sandbox-blocked; Slack pinged once (then MCP disconnected on a mid-session process restart). A process restart mid-session lost a background recon agent (re-ran synchronously).

**2026-07-13 — Device-QA audit (11 items) → 2 CRITICAL PRs shipped (#213, #214) + API-split milestone decided. Clusters 3–7 QUEUED (task list #3–#7 + #8/#9 follow-ups). NOT device-verified (all need EAS).**
Brad ran a device pass and gave an 11-item bug/gap list. Validated + root-caused each via 7 parallel read-only agents, then fixed forward. Decisions taken via AskUserQuestion.

- **Consolidation insight:** items #1 (coach can't see completed workout), #6 ("not done" despite sets), #8-volume (blank You-page volume) were ONE defect — completed sessions stranded in the mobile sync queue (`getPendingMutations` drops `status='failed' AND retry_count>=max_retries` forever; `clientSessionId` never sent so #191 idempotency was dead-on-arrival + duplicates over-counted adherence). Every server-derived view read empty while the LOCAL recent-sets cache still showed the work.
- **PR #213 (`feat/m13-durable-session-sync`, raised + merged to main this session on green CI)** — M13 PR2 + correctness. Mobile: send `clientSessionId`; NetInfo reconnect resurrects exhausted SESSION-RECORD entries once (scoped to `/sessions/record` — non-idempotent creates left for manual retry) then flush; `flush()` coalescing re-pass; failed-sync review UI (`/sync-failed`, mirrors M10.6 SyncBlocked); versioned SQLite migration mechanism (empty history). Backend: replay reconstructs `personalRecords` from immutable exercise_sets (was `[]`); `getVolumeStatsHandler` guards the recompute (500→200 degrade). IB-clean after fixes (reverted Task-3 occurrence-selection — see task #8; fixed 2 🟢). Gates: core 2382 + mobile 4462. **NO migration** (uses #191's column). Occurrence-selection catch-up semantics = task #8, needs a product call.
- **PR #214 (`feat/account-deletion-soft-delete`, raised + merged to main this session on green CI)** — #11. Fixes the Coach-Mode deletion crash (3 NOT NULL/NO-ACTION FKs unhandled: trainer_actions_audit + client_ai_summaries deleted on BOTH cols; `program_assignments.assigned_by` → nullable + ON DELETE SET NULL) + orphaned avatar + adds **30-day soft-delete** (deleted_at/purge_after cols; DELETE=stamp, POST /account/restore=clear, `accountPurgeCron` SST daily Cron does the real purge+auth-delete+avatar). **Restore-during-sweep race fixed** (purgeUserData gated on `deleted_at IS NOT NULL` under FOR UPDATE — serializes with restore; postgres.js/TCP driver supports it — NB the CLAUDE.md "Neon HTTP" note is STALE, real DB is Supabase via postgres.js pooler). "Hide soft-deleted users from coaches immediately" (Brad's call): `deleted_at IS NULL` filters across roster/relationship-guard/list/profile/workout-visibility/trainer handlers + a soft-deleted COACH is blocked from on-behalf actions. Mobile restore screen + AuthGate redirect + confirm copy; web Privacy.tsx. IB-clean after fixes (1 🔴 race fixed+tested, 1 🔵 coach-guard hardened; 2 🟢 documented). Gates: core 248 files + mobile 4427 + web 1. ⚠️ **PROD MIGRATION MANUAL: `20260713120000_account_soft_delete.sql`** (staging auto-applies on merge).
- **Decisions locked (Brad):** #11 = 30-day soft-delete (not immediate); #8b units = build a REAL kg/lb display preference (currently `weightUnit`/`heightUnit` exist but NO display surface consumes them — volume hardcoded kg→tonnes); #4b = REMOVE create-from-Client-Detail (it's spec'd STORY-007 but Brad wants it gone; update the spec); #10 You/profile merge = attempt drawer fix first, merge only if that fails; #9b bulk/cut = DEFERRED. Billing during soft-delete = non-issue (Stripe dormant, RC/IAP is the rail, server can't cancel IAP).
- **API SERVICE SPLIT decided (task #9):** adding ONE route tipped `treaty<CoreApi>` into TS2589 — the monolith is at Eden's type ceiling. Brad chose "unblock now (documented `@ts-expect-error` in web/src/lib/eden.ts), split as its own milestone." KEY: mobile does NOT use Eden today (no elysia/eden dep; raw fetch + hand-mirrored types → that's why cluster-1's clientSessionId drifted). The split's goal includes adopting `treaty<Service>` in web AND mobile for real end-to-end types. web has 0 `api.core` call-sites today.
- **Non-issues found:** #7 Apple "still logged me in" = expected (persisted session + biometric re-auth + AuthGate). #4b reachability = spec'd feature (but Brad chose to remove it).
- **REMAINING (queued, severity order):** #3 accept-invite deep link (task #3: add `app/+native-intent.ts` redirectSystemPath reusing SCHEME_HOSTS + `Linking.createURL` QR encoding; flag unauth-athlete code-carry-through-signup). #4 nutrition freshness + Habits/Fuel calorie unification (task #4: FuelContainer useFocusEffect + notifyMutated; Habits reads nutrition_targets.daily_kcal not its own goals.target_value — also corrupts streak scoring; only days/week+leniency settable). #5 units kg/lb feature (task #5). #6 create-workout prototype styling rewrite + remove client-detail entry (task #6). #7 drawer scroll systemic fix (task #7: gorhom unreliable on-device for tall/form sheets — wrapper IS correct BottomSheetScrollView but fixed-height + no keyboard config; CreateExercise precedent = full-screen escape; CI can't catch, gorhom mocked → needs device verify) → then #10 merge call.
- **Mechanics:** built via parallel `implementer` (Sonnet) subagents off scratchpad briefs, reviewed inline + gated + IB'd in main loop. ⚠️ LESSON: a mobile implementer ran `git stash` in the SHARED working tree and collided with the parallel backend agent (recovered, verified byte-for-byte); the backend agent then STALLED ~48min at its final test run (I stopped it + took over verification). For parallel implementers on ONE branch: forbid `git stash`, or use worktrees. Both PRs' full gates re-run by me in the main loop (subagents' gate claims verified, not trusted). ntfy still sandbox-blocked; Slack not pinged (Brad live in-session).

**2026-07-12 — Fuel → Recipes AI (PR2+PR3 combined) → PR #210 MERGED (squash `9464675`). `origin/main` = `9464675`. IB-local clean @ 8fc316b (2 findings fixed), all CI green. NO migration. NOT device-verified (needs EAS build). THE FULL FUEL→RECIPES FEATURE IS NOW SHIPPED (PR1 #209 + PR2/PR3 #210). Readiness item a9 = DONE.**
Brad steer: "merge PR1, put the remaining PR work all in the same branch, churn through it" → built backend + mobile AI in ONE branch/PR, merged on green CI per that durable auth.

- **Backend (microservices/core, reuses the M9.5 Bedrock infra):** `aiBedrockClient.ts` (shared harness extracted from `aiEstimation.ts` — client seam/retry/forced-tool-use/errors/`findToolUse`; aiEstimation refactored to reuse it, public API + its 16 tests unchanged); `recipeExtraction.ts` (`extractRecipeFromPhoto` opus-4-6 `report_recipe` DOCUMENT-transcription + `estimateFoodMacros` per-100g); `resolveIngredientFood.ts` (DB-miss→AI-estimate→`FoodRepository.create source='ai_recognized'`); `imageValidation.ts` (shared). Endpoints `POST /nutrition/ai/extract-recipe` + `/nutrition/ai/resolve-ingredient` — both `assertEntitlement('ai_access')` → daily ceiling (`AiUsageLogRepository.countForUserToday`, usage-log gated on reachedModel) → model. infra env `AI_RECIPE_MODEL_ID`/`AI_RECIPE_DAILY_LIMIT`(12)/`AI_RESOLVE_DAILY_LIMIT`(60); no IAM change. **NO migration** (foods.source accepts 'ai_recognized', recipes.source accepts 'ai_extracted').
- **Mobile (packages/mobile):** ApiPort+SST/InMemory adapters+hooks for both endpoints (online-only, never queued); `recipe-draft` + `add-recipe-menu` zustand stores; the **create-recipe form (hub)** with food-linked ingredient picker (`useSearchFoods` DB → AI-create-on-miss `useResolveIngredient`, gated `useNutritionAiGate`) + live client-side macro total; URL-import (deterministic) + AI snap-photo flows both prefill the form; library "+" now opens the 4-path Add menu.
- **IB fixes (2):** 🟡 DATA ISOLATION — `ai_recognized` foods were shareable via `getById/getByIds/getByBarcode` (`source != 'user'`); fixed to share ONLY curated `'openfoodfacts'` (aligned with `search()`), every createdBy-owned custom (user + ai_recognized) private-to-creator; **locked with a PgDialect predicate-render guard** (mocked-DB blind spot — see [[reference_drizzle_groupby_param_bug]]). 🟢 create-form `timeMinutes` was captured but never persisted (no column) → field removed.
- **Gates:** core 2372 vitest (92.1% br), mobile 4400 jest (90.35% br), typecheck 8/8, lint 6/6, build 13/13, prettier clean. **Deferred/flagged:** recipe photo-upload + tags (no model fields), prep-time (no column); prototype "auto-estimate macros" toggle replaced by the live linked-ingredient total.
- **Build mechanics:** two `implementer`s (Sonnet) in PARALLEL off `scratchpad/PR2_BACKEND_AI_BRIEF.md` + `PR3_MOBILE_AI_BRIEF.md` (disjoint trees), reviewed inline + gated + IB'd in main loop; coverage-tightened both via warm SendMessage. ⚠ mobile agent hit the ACCOUNT session limit mid-follow-up once (resumed after reset — Brad flagged it). 
- **NEXT:** device-verify on an EAS build: snap a cookbook page → extract → link ingredients (DB + AI-create) → save → log; URL import; at-cap 402/429; **run a real recipe-photo accuracy sanity-check on staging/EAS (a live Bedrock eval was NOT runnable in-sandbox — no AWS creds).** No prod migration to apply.

**2026-07-12 — Fuel → Recipes PR1 (no-AI slice) → PR #209 MERGED (squash `55cd382`). IB-local clean @ 1e3fe73, all gates green. Library + recipe/meal detail + Log-to-today + Save-a-meal; pure mobile UI + routes + tests, no backend changes. NOT device-verified.**
New Fuel → Recipes screen built to the `~/Downloads/handoff/design-source/screens/recipes.jsx` prototype (Recipes is a NEW prototype-driven screen, NOT a legacy port — Brad corrected this early). This is a MULTI-PR feature; PR1 = the no-AI browse/log/save core with ZERO backend changes.

- **Scope decisions locked (Brad, via AskUserQuestion):** (1) recipe-photo AI extraction = BUILD IT (reuse the M9.5 Bedrock harness `nutrition/services/aiEstimation.ts` with a NEW `report_recipe` tool schema + prompt — it's DOCUMENT extraction, a different task than plate-macro estimation, so the M9.5 eval doesn't cover it → Phase-0 eval first). (2) ingredient macros = food-linked → search the ~143k-row `foods` DB → **AI-estimate per-100g on a miss** → save `source='ai_recognized'`, user-editable. NO OFF name-search (OFF resolve is BARCODE-ONLY today). Honours the locked "AI never owns the numbers" rule as a last-resort editable layer.
- **PHASING (Brad chose "build PR1 now"):** PR1 = library + detail + log-to-today + save-a-meal (SHIPPED, this PR). PR2 = AI backend (`extractRecipeFromPhoto` + `estimateFoodMacros` + DB→AI food resolution, gated `ai_access` + ceilings, eval-gated). PR3 = mobile AI UI (food-linked create-recipe form + URL import + Snap-a-recipe-photo + the full 4-path Add menu).
- **PR1 shipped (`packages/mobile`, all UI + routes + tests, no port/adapter/hook changes):** `RecipesLibrary`/`RecipeDetail`/`MealDetail`/`SaveMeal` container+presenter pairs; routes `fuel/recipe/[id]`, `fuel/meal/[id]`, `fuel/save-meal` + `fuel/recipes` now owns HeaderBar (`headerShown:false`); `defaultMealSlot()` helper. Log-to-today reuses `useLogEntry({recipeId|mealId})` (backend re-derives macros) + noon-UTC anchor + `notifyMutated()`. **Save-a-meal excludes ref-less entries** (a `MealItemInput` needs a food/recipe ref, else backend persists a junk 0-macro row — my correctness fix on top of the implementer's build).
- **Deliberate flagged deviations:** library "+" opens Save-a-meal directly (4-path Add menu = PR3); recipe secondary line = `servings · source` (model has no prep-time field).
- **Build mechanics:** delegated file authoring to an `implementer` (Sonnet) off a precise brief (`scratchpad/PR1_RECIPES_BRIEF.md`), reviewed inline + ran all gates in the main loop (subagents can't run gates in this sandbox), fixed the save-meal ref-guard + IB's meal-detail loading-gate finding myself + tightened changed-file branch coverage via the warm implementer. Gates: tsc/eslint/prettier clean, **4268 jest / 90.18% global branches**, changed files 91–100% branches. IB local clean @ 1e3fe73.
- **NEXT:** await Brad merge (needs go-ahead). Then PR2 = the AI backend — START WITH the Phase-0 recipe-photo eval (mirror M9.5 `snap-eval/`; ~8-10 cookbook pages/screenshots through candidate Bedrock models with the `report_recipe` schema; the M9.5 photo model = opus-4-6). Reuse: `aiEstimation.ts` harness (client seam/IAM/forced-tool-use/retry-under-30s/errors), `assertEntitlement` ai_access, `ai_usage_log`+ceilings (#156), `FoodRepository.search`/`create` (source='ai_recognized'). Slack pinged (#brad-claude-agents); ntfy sandbox-blocked (curl denied).

**2026-07-12 — Coach Mode Phase 8 (invite code + QR + coach-accept) → BOTH MERGED: #198 backend (squash `e1df44d`) + #202 mobile (squash `7492f9b`). `main` = `7492f9b`. Both Inspector-Brad-local clean, all CI green. Off `specs/milestones/M8-coach/PHASE_8_INVITE_QR_BRIEF.md`. COACH MODE COMPLETE (all phases).**
Grew from "frontend-only" per the brief's recon note — the coach-accept half of decision #2 (COACH accepts) did not exist. Built backend inline; mobile plumbing + UI via a warm `implementer` subagent (10-80-10), reviewed inline + IB-swept.

- **Crux — the reconciliation.** Two pending-creation paths have OPPOSITE acceptance directions: email invite (trainer-initiated → CLIENT accepts, existing M10) vs invite-code redeem (client-initiated → COACH accepts, decision #2). Solved with a NEW `pt_client_relationships.initiated_by` column ('trainer' default). It lets the shared `create_pt_relationship_notifications` trigger SELF-CORRECT direction (stays silent for client-initiated INSERT + pending→active so app code emits those WITH push; trainer-initiated + AI branches preserved byte-for-byte), gates each respond endpoint to its correct pending type, and drives which side shows the accept affordance.
- **Backend #198 (`feat/coach-invite-qr-backend`, IB clean @ `ad83aba` + follow-up `aa6b1fb`):** NEW `POST /trainers/me/relationships/:id/respond` (coach accept/decline; at-cap accept → **402 upsell** — coach is the actor, consistent with #195/#196 invite-CREATION, NOT the redeem's client-facing 409; athlete notified `coach_request_accepted` + audited). Invite-code redeem stamps `initiated_by='client'` (insert + revive); client-side respond guarded to `'trainer'` so an athlete can't self-accept + bypass decision #2; **email-invite revive re-stamps `'trainer'` (IB 🟠 fix — else a revived ex-code row is stranded/consent-flipped)**. `initiated_by` + `relationshipId` surfaced on the roster (`getClients`) + client relationships list. Core **2256** tests. ⚠ **4 PROD-MANUAL migrations** (staging auto-applies on merge): `20260711140000` initiated_by column, `140100` coach_request_accepted notif type, `140200` client_request_{accepted,declined} audit values, `140300` trigger rewrite.
- **Mobile #202 (`feat/coach-invite-qr-mobile`, off main, IB clean @ `53bde39`):** Flow 1 coach share (AddClientSheet email/code `Segmented`; generate code + QR encoding `persistencemobile://accept-invite?code=<code>` + tap-to-copy (`expo-clipboard`) + RN `Share` + expiry; 402/offline handled). Flow 2 athlete redeem (`app/(app)/accept-invite.tsx` prefilled from `?code=`; each error→inline copy, `coach_client_limit_reached` inline NOT paywall; You "Have a coach's code?" entry + own client-initiated pending shows "awaiting acceptance"; Requests filters to trainer-initiated). Flow 3 coach accept (client-initiated pending roster rows get "Awaiting your OK" pill + Accept/Decline, RequestsPresenter shape, optimistic + roster refresh, 402 alert; ClientsContainer reads `?clientId=` → All segment). Plumbing: `initiatedBy` on ClientTrainerRelationship, `trainerInviteCode` models, port + SST/InMemory adapters + hooks, `coach_request_accepted` registered, `accept-invite` deep-link. Deps: `react-native-qrcode-svg` + `expo-clipboard`. Mobile jest **4110**. IB found 2🟡+1🟢+1🔵 (deep-link segment re-sync, You focus refresh, Share `.catch`, deploy-ordering `!== "client"` default) — all fixed + re-swept clean.
- **Brad steer this session:** tap-to-copy IN (accepts the `expo-clipboard` native dep).
- **NEXT:** ⚠ apply the 4 PROD migrations manually on merge. **Device verify (needs FRESH EAS build — QR + expo-clipboard are native):** coach mints code → QR/Share/copy → 2nd device redeems (typed + deep link) → coach "Awaiting your OK" → Accept → athlete active + push; each redeem error; at-cap accept 402; decline. STORY-015 ACs updated to spell out the trainer-accept endpoint + coach-accept UI. **DONE post-merge: flipped Coach Mode → COMPLETE in `app-store-tracker.html` (co3 refined to "email invite"; new co8 "Invite code + QR + coach-accept (Phase 8)") + header synced to `7492f9b`/12 Jul; go-live artifact republished in place (same URL `a583d57e-9e07-464b-9a12-079395941f18`).** Slack pinged (twice — PRs-up + merged). ntfy sandbox-blocked.

**2026-07-11 — Coach Home v1 (Coach Mode Phase 10) → PR #197 MERGED (squash `0dbe02c`). `main` = `0dbe02c`. IB-local clean @ `7744e61`, all 5 CI checks green, 4021-jest. Off `specs/milestones/M8-coach/COACH_HOME_V1_BRIEF.md`. Frontend-only, NO migration, NO backend. Device verify outstanding.**
Replaced the `ComingSoon` stub in `CoachHomeContainer` with the real coach-mode Home triage screen, ported 1:1 from `~/Downloads/handoff/design-source/screens/coach-home.jsx`. Built INLINE (1 Explore agent for recon only). **Brad confirmed decision #1 this session: schedule hero DEFERRED** (no appointments backend).

- **Recon correction (crux):** the brief's §Data claimed the roster carries `programLabel`+`programEndDate`. The MOBILE `TrainerClient` type was STALE (comment "programLabel always null", no `programEndDate`) but the BACKEND roster (`trainerRepository.getClients`) HAS emitted both since spec-19 (`getLiveProgramInfoByClient` → `programLabel`/`programEndDate`). The SST adapter is a pure passthrough (`requestEnvelope<TrainerClient[]>`), so the fields already arrive at runtime — the fix was purely to ADD `programEndDate: string|null` to the mobile type + correct the `programLabel` comment. So block 4 (programme alerts) is feasible with NO backend, exactly per the brief's intent.
- **Shipped (all `packages/mobile`):** `CoachHomeContainer.tsx` (hooks + exported pure builders `buildDateLabel`/`buildFlaggedClients`/`buildProgrammeAlerts`/`buildTrainYourselfSubtitle`) → new pure `CoachHomePresenter.tsx` + sub-presenters `coach/{FlaggedClients,ProgrammeAlerts,TrainYourselfCard,ScheduleHero}Presenter.tsx`. Flagged = band atRisk/crisis OR any flag (cap 4, worst-first); alerts = `programEndDate` within 14d (ember ≤7d else trainer, cap 4); train-yourself = `useGetStreaks` streak + `useGetHome` queued workout, tap → `useModeSwitch().switchMode("athlete","index")`. Empty states: 0-flagged calm card, 0-alerts hidden, 0-clients "Invite your first client" nudge → AddClient sheet. Top safe-area owned by the tab route (mirrors HomePresenter, NOT CoachYouPresenter).
- **ScheduleHero DEFERRED but BUILT + gated off** (`ScheduleHeroPresenter`/`ScheduleRow` real, proto-faithful; `CoachHomePresenter` renders it only when a non-empty `schedule` prop is passed, which the container never does in v1 → re-enables unchanged when the appointments spec lands).
- **Also:** rewrote `specs/10-trainer-features` STORY-001 AC 1.2–1.7 (title too) from the stale business-dashboard layout (that's Coach You) to the shipped triage layout (per design.md reconciliation). Deleted the now-obsolete `PlaceholderContainers.test.tsx` (only tested the CoachHome stub).
- **IB (`inspector-brad` local) clean @ `7744e61`:** no blocking; 2 low notes FOLDED IN (dropped churning `now`-dependent `useMemo`s → `dateLabel`/`programmeAlerts` now plain per-render consts; hardened `onRefresh` with `.catch`), 2 dormant date-precision notes DOCUMENTED in `daysUntil` (timestamp-vs-date-only assumption — only bites once the Programs backend wires `programEndDate` into this path). Gates: tsc 8/8-equiv (mobile tsconfig 0), expo lint 0 err, repo prettier clean on changed files, mobile jest **4021** pass / global cov 96.3|90.1|96.6|97.8 (≥90 gate green; changed-file branch dips are cosmetic `pressed`-state style callbacks, same as existing ClientRow).
- **NEXT:** Device-verify (needs EAS build): coach lands on Home → flagged clients + programme alerts + train-yourself → Train-yourself flips to athlete Home; empty states for a new coach. **Remaining coach phase: Phase 8 (invite-QR, decision #2)** — Coach Mode otherwise COMPLETE (Phases 0–7, 9, 10, 11, 12 + 5/6 all shipped). Post-merge: refreshed `app-store-tracker.html` coach section (co4 Coach Home + co5 Programs + co6 Client Detail + co7 assignment all `todo`→`done`, since spec-19/M8 shipped them) + republished the go-live-tracker artifact. Slack pinged; ntfy still sandbox-blocked (curl denied). STATE.md/skills/briefs left untracked by choice (not committed — matches established pattern).

**2026-07-11 — Trainer-client-caps (revenue-leak fix) → BOTH PRs MERGED: #195 backend (squash `fdce22f`) + #196 mobile (squash `39f6c63`). `main` = `39f6c63`. Both Inspector-Brad-local clean, all CI green. Off `TRAINER-CLIENT-CAPS-BRIEF.md`.**
Enforced `subscription_tiers.trainer_client_limit` (individual_trainer 2 / small_business 30 / medium_enterprise 500) — the catalog advertised it but NOTHING enforced it (any trainer could build an unlimited roster on the £14.99 tier). Built INLINE (recon via 3 Explore agents first; the brief's state-machine assumptions were partly wrong — recon corrected them).

- **Recon-corrected state machine:** a seat is consumed only at `pt_client_relationships.status='active'` (non-AI). FOUR write paths: invite-code redeem (`trainersAcceptInviteCodeHandler`, creates `pending`), email invite (`trainerRepository.inviteClientByEmail`, had an active-only `no_slots` check), the CLIENT-side accept `pending→active` (`trainersRespondToRequestHandler` — the TRUE seat-consumption point, was bare non-tx), and the SQL signup trigger (`process_pending_invitations`, inserts `pending` → funnels through the accept gate, out of TS scope). Unique index (trainer_id, client_id) → re-accept reuses the row.
- **PR #195 backend (`fix/trainer-client-caps-backend`):** (1) `assertEntitlement` `trainer_clients` stub → real active-count-vs-cap verdict (`evaluateTrainerClientsActiveSeat` + `nextTrainerTierUp` ladder; cancelled/expired→free rules; NULL-limit trainer=unlimited; non-trainer=`tier` deny). (2) NEW `trainers/seats/trainerSeats.ts`: committed-seat accounting = active+pending rels + pending email invitations (invite CODES excluded — bounded 1/trainer/24h + counting the code being redeemed is a paradox; the accept-time active backstop is the guarantee). Invite CREATION (code create + email send) → **402 EntitlementError upsell** (trainer=actor); join/accept → **409 `coach_client_limit_reached`** (client=actor, NOT a 402) + best-effort trainer notification, all under a per-trainer `SELECT … FOR UPDATE` lock. (3) NEW notification type `trainer_client_limit_reached` (schema enum + repo union/array + migration). IB fixed 1 🟢 (at-cap trainer can still re-fetch an already-issued code — only NEW generation gated). Gates: tsc 8/8, lint 0, build 13/13, core **2245** tests, changed files 97–100% cov. **⚠ PROD MIGRATION MANUAL:** `20260711120000_trainer_client_limit_reached_notification_type.sql` (standalone idempotent ADD VALUE; staging auto-applies on merge).
- **PR #196 mobile (`fix/trainer-client-caps-mobile`, off main):** `computeClientSeatVerdict` + `nextTrainerTierUp` in `useFeatureGate.ts` (mirrors backend; kept SEPARATE from `useFeatureGate('trainer_clients')` which stays the boolean isTrainerTier SCREEN gate — count-based would lock at-cap trainers OUT of their roster). Clients screen: "N of M slots used" line + disabled invite at cap + "No client seats available — remove a client or change your subscription" warning (CTA → subscription-selection, next trainer tier pre-selected). AddClientSheet handles the 402 backstop. Notification type registered across all 5 mobile sites. IB fixed 1 🟢 (lapsed sub returned limit:null so no contradictory "0 of N used" line) + locked past_due consistency. Gates: tsc ✓, lint 0, mobile **3989** tests, changed files clear 90% floor. NOTE (brief-specified): mobile "slots used" counts ACTIVE only (not committed) — a trainer with outstanding invites can see an enabled invite that the backend 402s; cleanly backstopped by the sheet's 402 handler.
- **NEXT (post-merge):** **⚠ APPLY THE PROD MIGRATION MANUALLY** — `20260711120000_trainer_client_limit_reached_notification_type.sql` (staging auto-applied on the #195 merge; prod is separate/gated). Device-verify the coach Clients cap UI (needs EAS build): at-cap trainer sees the slots line + disabled invite + no-seats warning; a client join at cap → 409 + the trainer gets a `trainer_client_limit_reached` push. Slack pinged; ntfy still sandbox-blocked (curl denied in this sandbox).
- **NEXT AGENT QUEUED (Brad's steer 2026-07-11):** **Coach Home v1 (Coach Mode Phase 10)** — the last unbuilt coach surface (Home tab still a `ComingSoon` stub in `CoachHomeContainer.tsx`; the tab already branches coach→CoachHome). Grounded brief authored → `specs/milestones/M8-coach/COACH_HOME_V1_BRIEF.md`. **Recon verdict: NO new backend** — all data derives client-side from the existing `GET /trainers/me/clients` roster (flags/band/adherence/programEndDate); `getOverview` is Coach You's, not Coach Home's. Build to the `~/Downloads/handoff/design-source/screens/coach-home.jsx` prototype 1:1 (prototype = source of truth). v1 = 4 blocks (header / needs-you-today flagged clients / programme alerts / train-yourself→switch mode); **schedule hero DEFERRED** (no appointments backend — Brad decision #1, default confirm). Also fix STORY-001's stale ACs to the triage layout. Frontend-only, 1 mobile PR. ⚠ still-open coach phase after this: Phase 8 (invite-QR, decision #2).

**2026-07-10 (Fable planning) — GTM Expansion plan AUTHORED: `specs/milestones/GTM-EXPANSION/{BRIEF,DESIGN-TASKS}.md` (untracked, Brad commits when he chooses). NO code built.**
Planning session off Brad's colleague's B2B/acquisition-loop document + Brad's AI-workout ideas.
Codebase grounded via 3 Explore sweeps. **Key grounding findings:** (1) freeform Quick Start
sessions + mid-session add/remove/SUBSTITUTE exercise ALREADY SHIPPED (`substitute-exercise.command`,
`isSubstituted`/`originalExerciseId`) — Brad's "less blockers" idea mostly exists; only the
intelligent/equipment-aware suggestion layer is missing (V2 dropped legacy `similar_to`). (2) Equipment
data model ALREADY EXISTS (`equipment_types`, `exercises.equipmentRequired uuid[]`,
`profiles.availableEquipment uuid[]`, repo overlap-filtering). (3) NO org/seat model exists —
small_business/medium_enterprise are price points only; subs strictly per-user (one-LIVE partial
unique). (4) NO analytics events/share/referral code anywhere. (5) 30s APIGW ceiling → single-workout
generation can be synchronous, multi-week programme import CANNOT (async job model → spec-20's
problem). (6) ⚠ `trainer_client_limit` (2/30/500) UNENFORCED at app layer (`trainer_clients`
entitlement stub + invite-accept never checks) — revenue leak, flagged as its own task chip.
**Brad's 4 locked decisions (AskUserQuestion 2026-07-10):** (1) consumer AI + growth loop FIRST
(pre-launch), B2B specced-now/built-on-pilot-signal; (2) paywall = premium + free taster (3 lifetime)
PLUS a NEW higher consumer tier (working name `premium_plus`, ~£19.99 — name/price = open checkpoint)
for heavy AI; B2B seats priced separately; (3) B2B MVP = full pilot kit, manual/invoice billing (orgs +
seats-via-invite-code + org-aware assertEntitlement + aggregate-ONLY web admin dashboard + default
programmes; NO SSO/billing code); (4) equipment capture v1 = photo-scan + picklist (Snap-AI clone).
**Plan shape:** M19 Adaptive Workout AI (P0 tier restructure/taster, P1 equipment scan, P2 candidate-
constrained generation — model selects exerciseIds from a server-filtered candidate list, NO fuzzy
matching, both Train-tab + Quick-Start entry points, P3 deterministic swap ranking) → M20 Growth loop
(P1 tracking plan + first-party emitter LAUNCH-CRITICAL, P2 share cards, P3 referral codes via RC
promotional entitlements) → M21 B2B orgs (post-launch, pilot-triggered) → spec-20 import unchanged
(gets the async-job + presigned-S3 + PDF constraints). Spec triplets to author at pickup:
`specs/21-adaptive-workout-ai/`, `specs/22-growth-instrumentation/`, `specs/23-organizations/`.
6 open Brad checkpoints consolidated at BRIEF §9. Design prompts (D1–D6) ready in DESIGN-TASKS.md —
run before the corresponding mobile PRs. Slack pinged (needs-input + completion); ntfy still
sandbox-blocked.
**2026-07-11 follow-up (Brad's notes, all folded into BRIEF.md):** (a) **DATED SCHEDULE LOCKED — BRIEF
§2b is now the schedule of record** (M13/M14 close w/c Jul 13 → M19 core Jul 20–Aug 2 → mobile complete
Aug 3–9 → **ASC submission ~Aug 12** → **LAUNCH w/c Aug 17**); >3-day slip = Slack ping with proposed
re-cut; cut order M20-P3 → P2 → M19-P3; scan+generate+day-0-events+submission protected. (b) **M20-P1
day-0 tracking PULLED FORWARD** — starts immediately as a parallel lane, no M19 dependency. (c) **M21
gains a FOUNDER OPS CONSOLE** (§5 item 1b): platform-admin (profiles.role=admin) section in
packages/web — org CRUD/seat count/seat_tier/join codes/member+revoke; that's how Brad onboards
businesses in practice; RC role boundary documented (RC = IAP rail + INDIVIDUAL promotional
entitlements ONLY — never model orgs in RC; invoicing stays outside the product). (d) **Seats
future-proofed**: organizations.seat_tier grants a real catalog tier (premium OR premium_plus per
contract); rule = individual/time-boxed → RC promo entitlement, bulk/contract → org+seat_tier, never a
third mechanism. Also authored `specs/milestones/TRAINER-CLIENT-CAPS-BRIEF.md` (standalone agent brief
for the caps leak — recon steps, concurrency-safe in-tx gate, client-facing 409 NOT a 402 upsell,
optional trainer notification = Brad checkpoint) + published the delivery/B2B GTM artifact
(claude.ai/code/artifact/3e6fa157-0c72-431d-b97c-c79909b2c646 — dated timeline, revenue architecture,
founder-console answer, showcase kit, cold-calling plan, day-to-day lanes incl. the Cowork ops lane).
**2026-07-11 (later):** Brad locked the caps-fix v1 decisions → TRAINER-CLIENT-CAPS-BRIEF.md updated
(now backend+mobile, 2 PRs): invite CREATION blocked at cap (402+upsell — trainer is the actor there),
accept-time gate stays as hard backstop (409 client-facing, NO upsell), trainer notification IN
(notification_type migration + mobile registration), trainer-side no-seats UI warning IN ("remove a
client or change your subscription", disabled invite, N-of-M slots line, useFeatureGate('trainer_clients')).
Second artifact published: go-live tracker (app-store-tracker.html → claude.ai/code/artifact/
a583d57e-9e07-464b-9a12-079395941f18). **PR #194 MERGED (squash `4b48b5a`)** — GTM-EXPANSION/, caps
brief, LAUNCH_PLAYBOOK, app-store-tracker.html + THIS FILE are now tracked on main (IB local clean @
4a2f056; docs-only, CI change-detection skipped build/test as expected). Still untracked by choice:
the pre-existing M13–M18/COMPLIANCE/WEB-DESIGN briefs + .claude/skills/ (predate this scope — Brad's
call). Brad has the NEXT agent brief queued; the caps-fix agent starts from the committed
TRAINER-CLIENT-CAPS-BRIEF.md.

**2026-07-10 — Three-slice dispatch (Compliance Sprint → M13 Sync Hardening → M14 Responsive). SLICE 1 SHIPPED (#190 merged); SLICE 2 backend up (#191); Slice 2 frontend + Slice 3 PLANNED for a fresh session (recon captured below).**

- **SLICE 1 — Compliance Sprint PR1 → PR #190 MERGED (squash `1a2ed19`).** Recon confirmed the dispatch: PR2 (account deletion #140) + PR3 (push #142) already shipped; only PR1 left. Shipped: (1a) added `NSCameraUsageDescription` to `packages/mobile/app.json` `ios.infoPlist` (expo-camera + expo-image-picker plugins already inject a camera string; this makes the explicit key authoritative); (1b) new public `packages/web/src/pages/{Privacy,Terms}.tsx` + `/privacy` `/terms` routes in `App.tsx` (react-router **v7**, not v6). Theme-aware (semantic CSS vars flip via `.dark`). Verified in-browser (light+dark, no console errors). IB local clean (fixed a 🟡 — privacy policy now discloses meal-photo→AWS-Bedrock AI + lists AWS as a third party). Gates green. **Deliberately did NOT touch mobile privacy/terms linking** — the app already has native `PrivacyPolicyContainer`/`TermsOfServiceContainer` screens (`app/(app)/profile/{privacy,terms}.tsx`); the brief's "rewire mobile to a web URL" sub-step was stale and would regress them. ASC just needs a public URL.
  - **⚠ 2 FLAGS FOR BRAD before ASC submission:** (1) support email is placeholder `hello@persistence.app` (a real `apps@persistence.app` exists in `infra/api.ts` OFF_CONTACT_EMAIL — pick one); (2) the web `StaticSite` (`infra/web.ts`) has **NO custom domain** → auto CloudFront URL; ASC needs a stable URL → configure a custom domain OR paste the CloudFront URL. Governing law placeholder = England & Wales.

- **SLICE 2 — M13 Sync Hardening (brief `specs/milestones/M13-sync-hardening/`).** Recon-first (2 Explore agents). **Key path corrections vs the stale 2026-07-01 brief:** repo is `microservices/core/src/application/repositories/sessionRepository.ts` (NOT `.../sessions/repositories/`); migrations are hand-written `supabase/migrations/*.sql` (NOT `packages/db/migrations`); the table is `workout_sessions` (Drizzle `workoutSessions`); the mobile finish command is `finalizeSessionCommand` in `src/application/commands/session/complete-session.command.ts`.
  - **PR1 (backend idempotency) → PR #191 MERGED (squash `4bda7d1`).** (branch `feat/m13-session-record-idempotency`, commit `55b8370`). Makes `POST /sessions/record` replay-safe: nullable `client_session_id` column + named unique index `workout_sessions_user_client_session_idx` on `(user_id, client_session_id)` (NULLs distinct → existing rows unaffected); `recordSession` step-0 SELECT short-circuit for sequential retry + `onConflictDoNothing` concurrent-race backstop; extracted `buildRecordedSession`; new `RecordedSession.wasReplay` flag so `recordClientSessionOnBehalf` + self handler skip non-idempotent post-commit effects (the coach→client push would otherwise re-fire on every retry — IB 🟠, fixed). Both `/sessions/record` validators accept optional `clientSessionId`. IB local clean @ 55b8370. Gates: core 2217 tests / 98.33% cov, tsc 8/8, lint 0, build 13/13. **⚠ MIGRATION `20260710120000_workout_sessions_client_session_id.sql` — PROD apply MANUAL (staging auto-applies on merge).** Merging on green CI per durable auth.
    - **🟡 KNOWN, deferred to PR2:** a replay returns `personalRecords: []` (re-running PR detection on replay is self-referential/unsafe; per-set `isPersonalRecord` flags ARE preserved). PR2 must verify the mobile Summary's PR source (top-level list vs per-set flags; whether it computes PRs locally at Finish) before deciding if a mobile fix is needed. Also: `wasReplay` is on the wire response — add to the shared mobile response type if strict.
  - **PR2 (mobile sync hardening) — NOT STARTED, FULLY RECONNED. Branch off main. 4 commits, all `packages/mobile`:**
    1. **Send `clientSessionId`** — one line in `finalizeSessionCommand` (`complete-session.command.ts:139` payload): add `clientSessionId: finalized.id` (the local `active_sessions` id). Add `clientSessionId?: string|null` to mobile's `RecordSessionInput` type (find its def — likely `domain/ports` or the command file). Pairs with #191.
    2. **NetInfo + debounced flush in `useSyncWorker.tsx`** — today only mount + AppState→active. Wire `netInfo` (from `useAdapters()`) `.subscribe((connected)=>…)` and flush on a false→true transition (track prev state in a ref). Add a short debounce (~500ms–2s) after enqueue — but enqueue is a StoragePort call, not React; simplest is to expose a flush trigger. Re-use the existing `flush()`/`flushingRef` guard + `processSyncQueue`. NetInfoPort: `src/domain/ports/netInfo.port.ts` (`isConnected()`, `subscribe(cb)→unsub`). Tests: offline→online triggers processSyncQueue without an AppState event; debounce doesn't double-fire.
    3. **Failed-sync review UI** (mirror the M10.6 blocked pattern EXACTLY). NEW storage methods on StoragePort + sqlite.adapter + InMemory adapter: `getFailedExhaustedEntries()` = `SELECT * FROM sync_queue WHERE status='failed' AND retry_count >= max_retries ORDER BY created_at ASC` (mapRow); `resetFailedEntries(ids)` = `UPDATE …SET status='pending', retry_count=0, error_message=NULL… WHERE id IN(…) AND status='failed'` (in `withTransactionSync`); reuse `discardEntries` (already deletes any id). Files to MIRROR: hook `src/ui/hooks/useBlockedSyncEntries.ts`, banner `src/ui/components/subscription/SyncBlockedBanner.tsx` + mount `src/ui/containers/SyncBlockedBannerMount.tsx`, review `src/ui/containers/SyncBlockedContainer.tsx` + `src/ui/presenters/SyncBlockedPresenter.tsx`, route `app/(app)/sync-blocked.tsx`. Build siblings: `useFailedSyncEntries` (poll getFailedExhaustedEntries, 30s + AppState), `SyncFailedBanner` + `SyncFailedBannerMount`, `SyncFailedContainer` + `SyncFailedPresenter`, route `app/(app)/sync-failed.tsx` + register `Stack.Screen name="sync-failed"` in `app/(app)/_layout.tsx`. Mount `<SyncFailedBannerMount/>` on the **Home tab** next to `<SyncBlockedBannerMount/>` at `app/(app)/(tabs)/index.tsx:35` (that's how SyncBlocked is mounted — Home-tab, NOT root). Actions: Retry (resetFailedEntries → then trigger a flush) + Discard (discardEntries, with a warning that a completed-session mutation loses that session locally). Copy: "N items failed to sync". Tests mirror the blocked-UI test suite.
    4. **Versioned SQLite migrations** — no `schema_version`/`PRAGMA user_version` exists today; `initialize()` (`sqlite.adapter.ts:96-617`) does CREATE IF NOT EXISTS + 2 hand-rolled ad-hoc migrations at the end (M18 active_sessions ALTER `:503-516`; M10.6 sync_queue rebuild `:518-616`). Add an EXPORTED, TESTABLE `runSqliteMigrations(db, migrations)` + a `SQLITE_MIGRATIONS: {id,run}[]` const (EMPTY now — mechanism forward-only, do NOT fold in history per the brief). Runner: create `schema_version(id=1, version int)`; if no row → baseline at `latest` (fresh install / existing install already at final shape via CREATE-IF-NOT-EXISTS) and run nothing; else run `migrations.id > current` in order, bumping version. Call it at the END of `initialize()`. Test proves a synthetic step runs once + is idempotent on re-init without a version bump. NOTE the dual-write rule for future changes: update the base CREATE (fresh installs) AND add a guarded migration (existing installs).
  - **SMOKE_TEST.md** has the e2e gate: dup-submit proven idempotent (done in #191 tests); exhausted-retry surfaces in a user-visible UI (PR2 #3); offline→online-while-foregrounded flush (PR2 #2); schema_version mechanism (PR2 #4).

- **SLICE 3 — M14 Responsive Hardening (brief `specs/milestones/M14-responsive-hardening/`) — NOT STARTED.** Frontend-only, `packages/mobile`. P0 (per memory `project_responsive_layout_audit`): `app.json` `supportsTablet: true` with no tablet layout; a carousel with a fixed 170px height clips. Read BRIEF + FRONTEND_BRIEF + SMOKE_TEST before building. **⚠ Verification wants a simulator/tablet — jest/tsc can't prove layout; FLAG on-device/simulator verify as outstanding (Brad runs EAS).** M15 tablet scope is DEFERRED — do not pull it in.

- **Session mechanics:** built INLINE (no implementer subagents). IB local sweeps before each PR (2 real fixes found+fixed across the two PRs). Merges on durable auth (squash + --delete-branch). Slack pings worked (#brad-claude-agents / C0ATYL6T11V); **ntfy still sandbox-blocked** (curl denied).

---

**2026-07-10 (latest) — Apple IAP mobile flow "brief" → recon found it ALREADY SHIPPED; hardened it → PR #189 MERGED (squash `86e9dc9`). `main` = `86e9dc9`. IB local clean, all CI green.**
Took the "Apple IAP mobile purchase flow = the App Store launch blocker" brief. **RECON VERDICT: the brief was STALE — the iOS RevenueCat purchase flow is already code-complete and on main** (M12, commit `e4d894c` mobile IAP flow + `a5f79b9` SDK key + `5b1faff` identity guard + `7f06002`/`b587120` backend). `configure`+`logIn`/`logOut` (App User ID = Supabase id, `providers.tsx` + `usePurchasesIdentity.ts` root-mounted), adapter fully implements getOfferings/purchase/restore/logIn/logOut (jest-mocked, CI never hits the real SDK), `SubscriptionSelectionContainer`→`IOSPurchaseFlowContainer` dispatch on iOS, purchase→success→`invalidateQueries(["user-subscription"])`→`useFeatureGate`/`useUserModeEligibility` recompute, restore + "Manage in App Store" present, public `appl_` SDK key in BOTH `eas.json` profiles. **No greenfield build existed.** Posted the gap analysis to Slack + asked Brad (AskUserQuestion).

- **Brad's calls:** (1) products stay **catalog-driven, catalog = SSOT** — NO hardcoded 2-product filter; he'll reconcile catalog vs App Store Connect (some IAPs may be stopped). NB the brief said "only premium + individual_trainer purchasable" but memory `project_subscription_architecture_revenuecat` (2026-06-27) + code support 4 tiers / 6 packages; purchasability is DERIVED from the RC `default` offering, not code. (2) **Harden + verify** the existing flow.
- **PR #189 (`86e9dc9`, mobile-only, 7 files) — two REAL correctness fixes found auditing the shipped flow:**
  (1) **🟠 Success screen showed the stale (free) tier after an IAP purchase.** Entitlement lands via an ASYNC RC webhook, but `SubscriptionSuccessContainer` refetches `/subscriptions/me` immediately and wins the race → a just-bought `individual_trainer` saw generic copy + NO "Manage Clients" CTA. FIX: `IOSPurchaseFlowContainer` threads the purchased tier to `/(auth)/success?tier=<tier>`; success container prefers a VALIDATED param over the racy query. **Stripe path untouched** (writes the row synchronously → no param → query fallback). (2) **🟡 Deferred (Ask to Buy / SCA) purchases showed "Purchase Error".** RC throws `PAYMENT_PENDING_ERROR` → classifier keyword-matched it as `store_problem`. FIX: new `pending` `PurchasesErrorKind` matched AHEAD of the payment→store rule; container shows an info "Purchase Pending" notice, no nav. Also DRY'd trainer-tier checks behind `isTrainerTierName`; tier-param parse exhaustiveness-guarded via `Record<SubscriptionTierName,true>` + own-property check (rejects `toString`/`constructor`).
- **Gates:** prettier clean, tsc 8/8, lint 0 err, mobile jest 3976 (cov ≥90%), build 13/13. **IB local clean @ `500ba70`** (no blocking; 3 🔵 info — applied the one actionable exhaustiveness suggestion at `d829dd2` + locking test; the other two pre-existing/by-design). @inspector-brad CI NOT fired. Merged on durable auth. Slack pinged (recon, PR-up, merge); ntfy still sandbox-blocked.
- **⚠ NO MIGRATION.** **NEXT (Brad-side, not code):** (a) reconcile subscription catalog vs App Store Connect (stopped IAPs) — keep catalog = SSOT; (b) **on-device SANDBOX verify** (needs a fresh EAS dev build) — every purchase path, restore, deferred/Ask-to-Buy, entitlement propagation, coach-mode unlock; NOTHING IAP is device-verified yet; (c) ops/dashboard: clear "Missing Metadata" on ASC products, sandbox tester Apple ID, App Store Server Notifications V2 → RC, prod webhook once DNS resolves (per `project_subscription_architecture_revenuecat` remaining list).

**2026-07-10 (later) — M18 Start-live PR2 → PR #188 MERGED (squash `535673a`). `main` = `535673a`. IB clean @ `4ab1b60`, all CI green.**
This COMPLETES the reshaped coach roadmap: Attribution ✅ → Athlete Training page ✅ → Send brief ✅ →
**Live-session: Swap #187 ✅ + Start-live #188 ✅**. Built INLINE (no implementer subagents). Branch
`feat/coach-start-live`, 2 commits (`8b8ae5e` feature + `4ab1b60` IB fixes), 28 files.

- **What shipped:** Start-live = a coach runs an IN-PERSON session on the COACH's own device, reusing the
  whole athlete active-session UI in `withClient` mode, and Finish records it as the CLIENT's session
  (`logged_by_user_id = coach`). Async, on-behalf, NO realtime. Closes the Phase-5 deferred on-behalf
  session-logging UI.
- **Backend (new on-behalf RECORD endpoint — the existing `POST .../sessions` writes a HEADER only):**
  `SessionRepository.recordSession` gained optional `{ loggedByUserId, afterRecord }` (additive; self path
  unchanged — passes nothing → loggedByUserId null, afterRecord undefined). New
  `recordClientSessionOnBehalf` (`trainers/sessions/recordClientSession.ts`): `assertTrainerCanActForClient`
  gate (NO entitlement gate, mirrors the header endpoint), client-scoped `recordSession` with PR detection +
  completed-only `linkCompletedSession` occurrence-link (adherence), **in-tx `workout_logged_on_behalf` audit
  for BOTH completed AND cancelled** (§1.4.2 invariant — DELIBERATE strengthening over the brief, which
  folded audit into the completed-only hook and would have left a cancelled on-behalf write un-audited), then
  completed-only post-tx streaks + volume + client notify. Handler
  `POST /trainers/me/clients/:clientId/sessions/record` reuses the self `RecordSessionInput` validator
  verbatim; mounted in `trainersOnBehalfRoutes` (static `sessions/record` segment). **NO migration** (enum
  value exists).
- **Mobile (routes ENTIRELY through the offline sync queue — no new port method):** `finalizeSessionCommand`
  computes the endpoint (on-behalf when a client id present, else self `/sessions/record`); complete + all
  discard paths (session screen, bar long-press, stale-resume) route correctly. The sync worker's
  athlete-summary capture is gated on the self endpoint string → coach case naturally skips it (that cache is
  keyed by the coach's userId). Coach completion returns to Client Detail (not the athlete PR-summary).
  Client Detail "Upcoming sessions" rows gained a **Start** action.
- **⚠ IB FOUND 2 🟠 High data-isolation leaks (first sweep), both FIXED in `4ab1b60`, root cause = coach
  context living only on the zustand/AsyncStorage pointer (violated "SQLite is the existence authority"):**
  (1) rehydrate rebuilt the pointer from SQLite via `adopt(pointerFromSession(live))` with NO trainer context
  → after a force-quit the client's session flushed to the COACH's own history/PRs/streaks. FIX: persist the
  coach context IN SQLite — new `active_sessions.client_id/client_name/client_initials` columns + idempotent
  PRAGMA-checked ALTER migration; threaded `WorkoutSession.withClient` ← `SessionContext`/`createSessionFromWorkout`
  ← `startSessionCommand`; `pointerFromSession` recovers `withClient` from the session. (2)
  `finalizeSessionCommand` ran under the coach's userId → the client's lifts polluted the COACH's `recent_sets`
  ("Previous" chips). FIX: gate the recent-sets upsert on `!onBehalfClientId`. Both locked with behavioral
  regression tests. Re-sweep CLEAN.
- **Gates:** core 2211 tests / 98.35% cov; mobile 3969 / 96.28|90.23|96.59|97.77; tsc 8/8, lint 0 err,
  build 13/13, repo prettier clean on tracked files. Merged on durable auth. @inspector-brad CI NOT fired.
- **NEXT:** NOTHING device-verified yet on the whole Live-session milestone (Swap #187 + Start-live #188) —
  needs a fresh EAS dev build. ⚠ #187's two migrations (`20260709130000` + `20260709130100`) STILL need
  manual PROD apply (staging auto-applied on merge); #188 adds none. Coach Mode remaining (non-roadmap):
  Phase 8 (invite QR, decision #2), Phase 10 (Coach Home, decision #1). ntfy still sandbox-blocked (curl
  denied); Slack pings worked (PR-up + merge).

**2026-07-10 — M18 Live-session milestone: Swap PR #187 MERGED (`626f4ea`). Start-live (PR2) building. Brief at specs/milestones/M18-live-session/BRIEF.md.**
Reshaped-roadmap final piece (Attribution ✅ → Training page ✅ → Send brief ✅ → **Live-session**).
Recon-first (3 Explore agents: active-session lifecycle, workout_assignments model, legacy parity).
**Brad's 2 locked decisions (2026-07-09, via AskUserQuestion):**
(1) **Start-live = coach-run IN-PERSON session, on-behalf, async** — coach opens the client's session on
their OWN device (reuse the athlete active-session UI in the existing `withClient` pointer mode), logs sets
live, Finish records via the SHIPPED `POST /trainers/me/clients/:id/sessions` (`workout_logged_on_behalf`).
NO realtime (there is none anywhere; legacy has realtime only for notifications). Resolves Phase-5 deferred
decision ①. REJECTED: real-time remote co-presence (multi-week new-infra bet, breaks local-first).
(2) **Swap = any OPEN assignment** (ad-hoc + programme occurrence) — PATCH replaces workoutId, keeps
programme link, records original in `swapped_from_workout_id`.

- **Split:** PR1 = coach "today's session" read surface + Swap; PR2 = Start-live layered on it.
- **#187 (Swap, PR1) OPEN** — branch `feat/coach-swap-workout` @ `3b81050`. Backend: `GET`/`PATCH
/trainers/me/clients/:id/workout-assignments[/:id]` (list open assignments + swap-in-place). swapAssignment:
  readability check + ownership/status folded into query + original-preserving swapped_from + **lost-race guard**
  (zero-row UPDATE → not_swappable, mirrors linkCompletedSession). Audit `workout_swapped` in-tx; reuses
  `workout_assigned` notification. Migrations: `action_type_enum += workout_swapped` + `workout_assignments
ADD COLUMN swapped_from_workout_id`. Mobile: getClientWorkoutAssignments + swapClientWorkoutAssignment
  ports + SwapWorkoutSheet + Client Detail "Upcoming sessions" card. Gates: core 2195/98.34%, mobile 3957/≥90%.
  IB local clean @ 3b81050 (1 🟡 lost-race 500→409 found + fixed + regression-tested; re-sweep clean).
  ⚠ PROD migrations manual.
- **Swap PR #187 MERGED (`626f4ea`)** — IB clean @ 3b81050, all CI green, squash-merged on durable auth.
  ⚠ PROD migrations manual: `20260709130000_workout_swapped_audit_value` + `20260709130100_workout_
assignments_swapped_from` (staging auto-applied on merge).
- **NEXT: Start-live (PR2) — SCOPE CORRECTED by recon 2026-07-10 (was mis-scoped in the original brief).**
  The existing `POST /trainers/me/clients/:id/sessions` (`logClientSessionOnBehalf`) writes a session
  HEADER ONLY (`SessionRepository.create`, no sets/PRs/adherence). A coach-run LIVE session logs full sets,
  so PR2 NEEDS **a new on-behalf RECORD endpoint** `POST /trainers/me/clients/:id/sessions/record` that
  reuses `SessionRepository.recordSession`. Seam is clean + fully mapped in the brief PR2 section:
  `recordSession` += optional `loggedByUserId` (threaded into the insert; currently only sets `userId`);
  new `recordClientSessionOnBehalf` core (gate, NO entitlement gate per the header endpoint's precedent,
  `afterCompletedRecord` hook does `linkCompletedSession` + `workout_logged_on_behalf` audit in-tx, post-tx
  streaks+volume scoped to the CLIENT, best-effort notify); handler reuses the self `RecordSessionInput`
  validator; mount in `trainersOnBehalfRoutes`; NO migration (enum value exists). Mobile: Start button on
  the PR-1 Upcoming-sessions row → `startSessionCommand` in `withClient` mode (pointer + Active-Session
  UI + `<TrainerBannerPresenter>` ALREADY partly reference `withClient` — audit what's wired first) →
  `finalizeSessionCommand` routes the enqueue to the on-behalf endpoint when `withClient` set (sync worker
  POSTs `entry.endpoint` generically; the athlete-summary capture is gated on `/sessions/record` so it
  NATURALLY skips the coach case — correct, that cache is keyed by the coach's userId). Submit → back to
  Client Detail (NOT the athlete PR-summary). **RECOMMEND a fresh focused session** — PR2 writes into a
  CLIENT's workout history/PRs/streaks/adherence on-behalf in a shared tx (user-data-isolation dangerous
  area); the M17+M18-Swap marathon was a natural stop-point. This session shipped M17 (#186) + M18-Swap
  (#187) + the M18 brief with both Live-session decisions locked.

**2026-07-09 (latest) — M17 Send-brief → PR #186 MERGED (squash `faa9e67`). `main` = `faa9e67`. IB clean @ 012e8a8, all CI green.**
Brad answered the 3 recon questions in-session: free-text composer (500-char cap, title "Brief from
Coach {name}" / physio "Brief from {name}" / fallback "Brief from your coach"), persists as a normal
`coach_brief` notification row, NO spec needed — build direct. Built INLINE, one PR (backend+mobile,
34 files), branch `feat/coach-send-brief` @ 012e8a8.

- **Backend:** `POST /trainers/me/clients/:clientId/brief` (`trainers/briefs/` — handler + shared
  `sendClientBriefOnBehalf` core, mounted in trainersOnBehalfRoutes). Gate → **notification row +
  `brief_sent` audit in ONE tx** (the notification IS the deliverable — differs from other on-behalf
  writes where the emit is post-commit best-effort) → push post-commit via NEW
  `NotificationDispatcher.dispatchExisting` (never throws; createAndDispatch refactored through it).
  `NotificationRepository.create` gained optional `tx`. Handler trims + 422s whitespace-only;
  t.String 1..500. deepLink = `persistencemobile://train`.
- **Migrations (⚠ PROD MANUAL, staging auto-applies on merge):** `20260709120000` notification_type
  += coach_brief; `20260709120100` action_type_enum += brief_sent.
- **Mobile:** coach_brief in union/labels/CATEGORIES(Trainer & Physio)/notificationVisual
  (IconMessage, trainer). Deep-link: `train` scheme host → `/(app)/(tabs)/train` + NEW shared
  `ui/navigation/notificationRoute.ts` `resolveAndPrimeNotificationRoute` used by BOTH dispatch
  sites (useNotificationDeepLink + NotificationsListContainer) — train-bound tap primes
  setPendingSegment("Training")+setSegment (HomeContainer pattern). Root-mounted `SendBriefSheet`
  (+`state/send-brief-sheet.ts`); 4th "Brief" quick-action on Client Detail (hidden-Schedule slot);
  `sendClientBrief` port method (online-direct) + SST/InMemory adapters.
- **Gates:** backend 2173 tests / 98.32% cov; mobile 3945 / 96.29|90.34|96.56|97.79; tsc 8/8, lint 0
  err, build 13/13, repo prettier clean on tracked files. **IB local clean @ 012e8a8** — 2 🔵
  info-only left as-is (raw-vs-trimmed maxLength; segment priming exact-route-equality would skip a
  future train link WITH a query string — backend emits bare host).
- **NEXT:** ⚠ PROD migrations manual (staging auto-applied on merge): `20260709120000` +
  `20260709120100`. EAS build → device-verify (coach sends brief → athlete push tap → lands
  Train/Training; also the outstanding M16 + earlier device verifies). Reshaped roadmap remaining:
  **Live-session milestone (Start-live + Swap-workout)** — needs a spec first (active session is
  local-first; swap needs `PATCH .../workout-assignments/:id` + `workout_swapped` audit enum).

**2026-07-09 (earlier) — M17 recon findings (all confirmed in the build):**
Recon-first per the M17 brief (3 Explore agents; built nothing at this stage). Findings:

- **Push delivery EXISTS — the golive memory was STALE** (fixed in memory/MEMORY.md). PR #142
  shipped it: `notifications/push/expoPushClient.ts` (real POSTs to exp.host, batch 100, dead-token
  handling) + `notificationDispatcher.ts` — **`NotificationDispatcher.createAndDispatch(userId, {...})`
  is the single choke point**: persists in-app row FIRST, then best-effort preference-gated push
  fan-out to `user_devices` active tokens (`DeviceNotRegistered` → deactivate). Tokens registered via
  `POST /devices/register` (mobile `usePushNotifications` → `getExpoPushTokenAsync`). Optional
  `ExpoAccessToken` SST secret. Real usage example: `trainersAcceptInviteCodeHandler.ts:220–241`.
  **So: full push v1, no in-app-only scope cut needed.**
- **Deep-link path fully EXISTS.** Notification `data.deepLink` (adapter tolerates `deeplink` too) →
  `application/notifications/deep-link.ts` `resolveNotificationRoute()` → routed on BOTH push tap
  (`useNotificationDeepLink`, foreground + cold-start, de-duped) AND in-app row tap
  (`NotificationsListContainer.tsx:207–229`, marks read then push). Absolute paths pass through:
  emit `deepLink: "/(app)/(tabs)/train"`. **Segment one-shot**: `useTrainSegment` default is already
  "Training", but a returning user may have "Workouts" persisted — mirror `HomeContainer.tsx:183–188`
  (`setPendingSegment("Training")` + `setSegment` + push); the dispatch site needs a small hook to set
  the segment for the train route (resolver is a pure route-string fn — design detail for the brief).
- **Patterns mapped** (from #182 notes CRUD): handler → shared core → `assertTrainerCanActForClient`
  → row + `auditTrainerAction` in ONE tx → post-commit `createAndDispatch`. New `action_type_enum`
  value (e.g. `brief_sent`) + new `notification_type` value (e.g. `coach_brief`) = separate idempotent
  ADD VALUE migrations (pattern: `20260706170000` / `20260705150000`) + schema.ts + backend union +
  mobile registration (notification.ts union/array/labels + notificationVisual switch + CATEGORIES
  under "Trainer & Physio"). Mobile affordance: Client Detail QuickActionsRow button → zustand
  sheet store (`state/coach-note-sheet.ts` pattern) → root-mounted sheet in `(app)/_layout.tsx` →
  port method → online-direct SST adapter.
- **⏸ BLOCKED on Brad (Slack pinged #brad-claude-agents; ntfy still sandbox-blocked):**
  (1) brief content — REC: free-text composer, ~500 char cap, title "Brief from Coach {name}";
  (2) confirm persists as a normal re-openable notification row (dispatcher default — no new table);
  (3) spec form — REC: committed `specs/milestones/M17-send-brief/BRIEF.md`, not a full Kiro triplet
  (composes already-specced patterns, no new architecture).
- **NEXT:** on Brad's answers → write the M17 brief → build INLINE (backend PR then mobile PR, or one
  if small): migrations + `sendClientBrief` core + `POST /trainers/me/clients/:clientId/brief` +
  mobile type registration + Send-brief sheet on Client Detail + Train-segment one-shot on the
  deep-link dispatch. IB local sweep before each PR; merge on IB-clean + green CI (durable auth).

**2026-07-09 — M16 Athlete Training page → PR #184 + #185 BOTH MERGED. `main` = `0e6a0d7`.**
Built the reshaped-roadmap "Athlete Training page" per Brad's 3 locked decisions (brief at
`specs/milestones/M16-athlete-training-page/BRIEF.md`, untracked). Built INLINE (no implementer
subagents, per the #182 lesson); Explore agents for recon only. Two-PR split, both IB-local-clean

- green CI, merged on durable authorization.

* **#184 backend (`8f9ceae`)** — enriched `GET /goals` (+`/:id`): `GoalRepository.list`/`getById`
  now LEFT JOIN `goal_types` (name/icon/category) + `profiles` (`assignedByName`, null for self-set),
  returning a `UserGoalDTO` (numeric→number, ts→ISO). Mirrors `nutritionTargetRepository.get()`.
  **NO migration.** The coach parity read `GET /trainers/me/clients/:id/goals` inherits the enriched
  shape (uses the same `list`). create/update/delete unchanged (cheap path — canonical list read is
  the render surface). IB 🟡 (mocked-getDb SQL blind spot) fixed with **PgDialect render-guard tests**
  asserting the join predicates + `user_id` filter (per `reference_drizzle_groupby_param_bug`).
* **#185 mobile (`0e6a0d7`)** — Train tab restructured: `useTrainSegment` widened to
  `Training | Workouts | Exercises`, **"Training" the new default** (fresh install lands on the
  overview; returning users keep persisted). `TrainHubContainer` renders new `TrainOverviewContainer`
  for the Training segment (programme → today's-training → goals). Extracted the Home today's-training
  row into a shared `<TodaysTrainingSection>` (Home consumes it, testIDs preserved). Goals net-new:
  `ApiGoal` enriched + domain `Goal`+mapper; cache-first `useGetGoals` (new `cached_goals` blob table +
  StoragePort methods, `CREATE TABLE IF NOT EXISTS`, no destructive migration); **optimistic online-direct**
  `create/update/delete` commands (write cache + reconcile/revert; reconcile PRESERVES the goal-type name
  because self POST/PATCH is un-enriched); `<GoalCard>` (NO progress bar, decision #2); coach-assigned
  goals **view-only, double-gated** (presenter passes undefined handlers + card hard-gates on
  `!isCoachAssigned`, decision #3); root-mounted `<GoalSheet>` (picker excludes already-owned types per
  `user_goals` UNIQUE). Phase-11 attribution rides through (ProgrammeCard coachName + rows + coach goals).
* **Gates:** backend tsc 8/8 + core test:unit 2159 (cov ≥90%); mobile jest **3932** (cov ≥90%), lint 0 err,
  repo prettier clean. Mobile IB clean @ `bbaae6c` (3 🔵 info-only, left as-is: optimistic-create flicker
  vs concurrent refresh self-heals; sheet reflects post-network on a spinner; update raw-fallback unreachable).
* **Deep-link ready** for the later Send-brief milestone (route: Train tab → Training segment). NO new
  backend endpoints beyond #184; consumes `/users/me/home` + existing goal CRUD.
* **NEXT:** EAS dev build → device-verify (nothing on-device yet). Copy ("Set by Coach {name}" etc.) is
  reversible — Brad may tune. Reshaped-roadmap remaining: **Send-brief** (push → deep-link the Training
  page) → **Live-session milestone** (Start-live + Swap-workout).
* ntfy push STILL sandbox-blocked (curl denied); Slack log pings worked (PR-up + merge for both).

**2026-07-09 (later) — Coach Mode Phase 11 (attribution layer) → PR #183 MERGED. `main` = `d38a17e`.**
Off Brad's reshaped-roadmap ask: surface "Set by Coach {name}" (the coach's REAL name,
`profiles.full_name`) consistently across every athlete-side coach-originated item. Built
INLINE (no implementer subagents, per the #182 misfire lesson). Branch
`feat/coach-attribution-layer`, single commit `bb0a17e`.

- **NO DB migration** — every coach FK already exists (`assigned_by_user_id`, `trainer_id`,
  `assigned_by`, `set_by_user_id`). Change only RESOLVES the name on athlete READ paths
  (mirroring the shipped `nutritionTargetRepository.get()` LEFT JOIN) + renders a shared badge.
- **Backend:** `homeReadRepository.getTodaysTraining` → `assignedByName` (profiles join was
  already there for role); `programAssignmentRepository.getActiveProgrammeForClient` →
  `assignedByName`; `habitConfigRepository.listForUser` → `assignedByName` (write-path
  `toView` stays null, canonical GET carries it); habit config handler + coach habit GET
  handler → `CategoryEntry.assignedByName`.
- **Mobile:** NEW shared `<CoachAttribution>` composite (text + banner variants) — FuelTargets
  now reuses it (dropped its local `TrainerAttributionBanner`). HomePresenter: named today's-
  training line + programme `coachName`; **both attribution paths gate on `assignedByType`**
  (IB fix — a former coach whose role reverted to `user` attributes on neither). ProgrammeCard:
  `coachName` prop → "Assigned by Coach X". HabitCard: named badge shown for ANY
  `assignedByCoach` habit (persists as history after relationship ends, §1.5); controls still
  gated on `locked`. Models: `assignedByName` on progress.ts / habit-config.ts / api.port.
- **Copy** (flagged to Brad, reversible): "Set by Coach {name}" (targets/habits/training),
  "Assigned by Coach {name}" (programme), "Set by {name}" for a physio. Matches spec STORY-013.
- **Gates:** repo prettier (changed files) clean, typecheck 8/8, lint 0 err, build 13/13,
  core cov 98.31%, mobile jest 3889. **Inspector Brad LOCAL clean** (6,041 tests; 2 low/info
  leads both addressed: the assignedByType gating + a coach-assigned-but-unlocked test). CI
  all green; **@inspector-brad CI NOT fired**. Merged on the durable authorization.
- **SCOPE:** athlete GOALS have no surface yet → goal attribution lands with the **Athlete
  Training page** (next), per the agreed build order. This PR = the 4 already-rendering surfaces.
- **NEXT (Brad's roadmap): Athlete Training page — SCOPED + decisions LOCKED, build not started.**
  Brief written to `specs/milestones/M16-athlete-training-page/BRIEF.md` (UNTRACKED, like the
  M13/M14/M15 briefs — Brad commits when he chooses). **Brad's 3 locked decisions (2026-07-09):**
  (1) **restructure the existing `Train` tab** (a `TrainHubContainer` hub: Workouts+Exercises
  segments) to LEAD with a Training overview: active programme → schedule → goals, keeping the
  workout hub intact; (2) **NO goal progress bar in v1** (currentValue is manual + no athlete
  update path → would read empty; show type+target+date+attribution only); (3) **full
  self-service goals** (view all; create/edit/delete OWN; coach-assigned view-only + attribution
  per cross-cuts §2.2, no request-unassign control). Backend = enrich `GET /goals`(+`/:id`) with
  goal_type name/icon + `assignedByName` (LEFT JOIN goal_types + profiles, mirror Phase 11 / the
  `nutritionTargetRepository.get()` pattern) — no migration; CRUD endpoints already exist. Mobile
  = ApiGoal enrich + Train-hub overview (reuse `<ProgrammeCard coachName>`, the today's-training
  row + `<CoachAttribution>`, `home/GoalsSection` visual MINUS the bar) + add/edit-goal sheets
  (goal-type picker) + optimistic CRUD. Suggested 2-PR split (backend, then mobile). Recommend a
  FRESH session re-grounded from the brief for the build (milestone boundary).
- ntfy push STILL sandbox-blocked (curl denied); Slack log ping worked.

**2026-07-09 — Coach client-management: #180 (Phase 6), #181 (goal picker), #182 (notes CRUD) ALL MERGED. `main` = `be843a2`.**
Long autonomous session off Brad's "manage clients" ask. Landed THREE PRs to main.

- **#180 Phase 6 (AI Client Summary)** — merged earlier (was open at session start). `main` picked it up.
- **#181 goal-type picker** (`GET /goal-types` + `goalsRoutes` sub-app + AssignGoalSheet
  catalog picker). Fixed a TS2589 Eden-Treaty depth error in web by grouping goals into a
  sub-app. NO migration. IB local clean; CI green; merged `b8469b6`.
- **#182 coach notes CRUD (Phase 12)** — POST/PUT/DELETE `/trainers/me/clients/:id/notes`,
  audit-in-tx, ownership-scoped (WHERE id+trainer+client), `trainersClientNotesRoutes`
  sub-app; mobile CoachNoteSheet (add/edit/delete) + CoachNotesCard wiring. KEY FINDING:
  the "1 note/client" UNIQUE was a PHANTOM in the Drizzle mirror — real DB (migration 20260117234613) never had it, so multiple notes always worked; corrected schema.ts, NO
  migration. IB local clean @ 76ca779 (added PgDialect WHERE-guard tests). Merged `be843a2`.
- **NEITHER #181 nor #182 added a DB migration** — nothing to deploy beyond #180 (whose
  `20260708130000_client_ai_summaries.sql` staging-applied on its own merge; PROD still manual).
- **Merge mechanics were gnarly** (both branches were off pre-#180 main; #180 landing forced
  merge-conflict resolution across ~7 shared Client-Detail files — all additive "keep both").
  Stacked #182 on #181; merged #181→main, retargeted #182→main, merged. Two CI hiccups: a
  hung Typecheck runner (transient — re-ran clean) and a stale failing run on a pre-amend commit.
- **⚠ LESSONS (reinforced):** (1) `git add -A` on the #182 merge swept the 15 untracked WIP
  files (STATE.md, marketing/, specs/milestones/\*, .claude/skills/) into the commit — caught
  - stripped via `git rm --cached` + amend + force-push BEFORE it reached main. ALWAYS stage
    explicit pathspecs. (2) Change-scoped prettier missed 2 note files (untracked-dir glob skip)
    → CI prettier failed → run repo-level `bun run prettier:check` before pushing. (3) Delegated
    `implementer` subagents MISFIRED badly — a runaway re-delegation chain (~5 nested agents did
    nothing but spawn); one eventually wrote the notes tests correctly. BUILD INLINE for this
    kind of work; don't delegate.

**⚠ ROADMAP RESHAPED BY BRAD (2026-07-09) — the coach "manage clients" sequence:**
Brad reviewed a scoping analysis (solo-athlete vs coached-athlete) + gave direction:

- **One view + a "coaching layer"** (NOT two apps) — a coached athlete = solo athlete +
  additive attribution/coach-originated surfaces keyed on the active relationship. AGREED.
- **Athlete "Training page"** to build — athletes currently have NO goals surface at all, and
  the Programmes tab is coach-only; the page consolidates programme + schedule + goals (+ coach
  attribution). Brad said build it (decision #2 yes).
- **Attribution layer (Phase 11)** — coach name + "set/changed by Coach X" consistently; today
  it's patchy (only Fuel Targets shows the coach NAME; "Set by coach" generic elsewhere; goals invisible).
- **Send brief** = push notification to the client (confirmed). Deep-link SHOULD land on the new
  Training page.
- **Start-live (coach drives a live workout)** = "the crux", but it's its OWN MILESTONE (needs a
  spec — active session is local-first, no coach live surface today). **"Swap workout" FOLDS INTO
  this milestone** (both need "today's session" surfaced + occurrence replacement; swap needs a
  NEW `PATCH .../workout-assignments/:id` + `workout_swapped` audit enum — the existing assign
  path only STACKS rows). **"Log past session" DROPPED** (Brad: not needed).
- Agreed build order: **Attribution (Phase 11) → Athlete Training page (incl. Goals) → Send brief
  → Live-session milestone (Start + Swap)**. Adherence-completeness slots in anywhere.
- Brad DURABLY AUTHORIZED me to MERGE Inspector-Brad-clean PRs (used it for #181/#182).
- **NEXT:** start the Attribution layer (Phase 11), then the Athlete Training page. Prefer a
  FRESH session re-grounded from this ledger. Full scoping detail is in this session's chat
  (not committed) — offer to formalize into `specs/` when picking it up.
- ntfy push STILL sandbox-blocked; Slack log pings work.

**2026-07-08 (later) — Coach Mode Phase 6 (AI Client Summary) → PR #180 OPEN, awaiting Brad.**
Branch `feat/coach-phase6-ai-client-summary` (single commit `4144638`), off `main` @ e508ee8.
Backend + mobile in ONE PR. Inspector Brad LOCAL clean @ 4144638 (2 sweeps).

- **Backend:** migration `20260708130000_client_ai_summaries.sql` (backend-only, RLS-on-no-
  policies; NAMED unique index `…_trainer_client_date_key` matching the Drizzle schema +
  backing onConflictDoNothing) + Drizzle table. `POST /trainers/me/clients/:clientId/ai-summary`
  (`trainersMeGenerateClientAiSummaryHandler`, mounted in trainersOnBehalfRoutes): gate →
  assertEntitlement(ai_access) → per-coach ceiling → row-state (auto-gen / 1 manual refresh /
  cached-no-infer) → Bedrock → upsert → ai_usage_log. 429 ai_daily_limit / 402 / 403 / 503
  graceful fallback. `clientSummaryAi.ts` reuses the M9.5 Bedrock seam (injectable client, forced
  tool use, no live AWS in CI). Aggregate stub FILLED (`clientDetailRepository.getAiSummaryModule`
  - `coachCanSpendOnSummary`) — reads NEVER infer. Consts in `clientAiSummaryRepository.ts`
    (`AI_COACH_SUMMARY_ENDPOINT`, fail-safe `AI_COACH_SUMMARY_DAILY_LIMIT`=40). infra: 2 env vars.
- **Mobile:** real `AISummaryCard` (empty/generating/loaded/refresh-disabled + "Updated … ago");
  `ClientDetailContainer` lazy auto-fire on open (null summary + online, netInfo-confirmed, once
  per visit) + Regenerate; ONLINE-ONLY (no sync queue). `generateClientAiSummary` on api.port +
  SST/InMemory adapters.
- **Inspector Brad first sweep found + FIXED:** 🟡 concurrent-open race (two opens → double-spend
  - UNIQUE-violation 500) → `insertInitial` now `onConflictDoNothing` returning bool; handler
    returns the winner's cached row on a lost race. 🟢 migration UNIQUE-name drift (→ named CREATE
    UNIQUE INDEX). 🟢 usage-log doc-consistency (reached-model failures ARE counted). Re-sweep clean.
- **Gates:** typecheck 8/8, build 13/13, lint 0 err, core coverage 98.32%, mobile jest 3869, prettier clean.
- **4 FLAGS for Brad in the PR (none block review):** (1) lazy auto-fire-on-open (spec default,
  built) vs explicit Generate tap — his UX call; (2) the prompt (pasted, to tune); (3)
  `AI_COACH_SUMMARY_MODEL_ID`=eu Haiku 4.5, limit 40/coach; (4) confirm NO trainer_actions_audit
  row for the cache write (not a client-data mutation — built that way).
- **⚠ NEXT:** Brad reviews #180 → decides the 4 flags → merge → **prod migration is MANUAL**
  (staging auto-applies). Then EAS build → device-verify the coach AI card. Coach Mode remaining:
  Phase 8 (invite QR, decision #2), 10 (Coach Home, decision #1), 11 (attribution badges), 12 (notes UI).
- ntfy push STILL blocked by the session sandbox (curl denied) — Slack log ping worked; no Mac ding.

**2026-07-08 — Fuel delete + food names + macros → PR #179 MERGED. `main` = `e508ee8`.**
Branch `feat/fuel-delete-entry-ui` (commit `87386c1`), merged e508ee8; ALL CI green
incl. Inspector Brad CI "No issues found". Four asks off Brad's device feedback,
all shipped in ONE PR:

- **Swipe-to-delete** on Fuel logged rows (ReanimatedSwipeable → red Delete;
  replaced an initial long-press per Brad's call). Optimistic + offline
  COALESCING in `deleteEntryCommand`: an un-drained create (and any queued edit)
  for the same local id is cancelled — no doomed `DELETE /nutrition/entries/
local-…` (would 404-loop + orphan). Added a jest subpath mock for
  `react-native-gesture-handler/ReanimatedSwipeable` in `__tests__/setup.ts`.
- **`custom_name` column** (backend: migration `20260708120000` + POST/PUT +
  repo + today/list DTOs, no-clobber PUT; mobile: model + logEntryCommand +
  useAiDraftItems passes `item.name` + `entryDisplayLabel` prefers it). Fixes
  AI/one-off entries showing "Quick entry" instead of the food name. (Brad asked
  "isn't there an existing field?" — NO; verified schema had only ids/macros/
  ai\_\*; custom_name is the minimal durable fix, foods-row routing rejected as
  library pollution.)
- **P/C/F macros** on logged Fuel rows + food search-results list (were kcal-only).
- **`swapLocalNutritionEntryId`** id-swap (mirrors exercise/session/habit) —
  closes the in-flight-create delete-orphan window IB flagged.
- **Method:** backend custom_name ran as a parallel `implementer` agent (disjoint
  dirs: microservices/core + packages/db vs my mobile work — no race). 2 IB local
  sweeps (full-branch + focused re-sweep on the id-swap): clean after fixing its
  one 🟡 (the id-swap itself). Gates: repo tsc 8/8, backend unit 19/19 (98%+),
  mobile 3860/3860, lint 0, prettier clean.
- **Brad fired `@inspector-brad` CI on #179 himself** (via me, explicit request)
  as a local-vs-CI quality A/B — the ONE sanctioned exception to the don't-fire
  rule; billed intentionally. CI result pending.
- **⚠ NEXT:** #179 MERGED → prod migration (manual, still pending) → EAS build →
  device-verify swipe-delete + food names + macros (none on-device yet). Still also
  pending: the #174–#178 habit fixes need the same EAS build + device re-verify.
- **NEXT FEATURE = Coach Mode Phase 6 (AI Client Summary).** Brad chose it; full
  execution brief HANDED OVER IN CHAT 2026-07-08 (not committed — chat copy per
  feedback_setup_briefs_as_chat_copy). Architecture already fully specced in
  `specs/10-trainer-features/design.md` §"Module g" (lines 676–745): POST
  `/trainers/me/clients/:clientId/ai-summary`, `client_ai_summaries` table (DDL at
  :694–707, does NOT exist yet), lazy-gen + 1 manual refresh, hard cap 2/client/day,
  `AI_COACH_SUMMARY_DAILY_LIMIT` ceiling, privacy = totals+adherence NOT food log.
  Reuse M9.5 Bedrock seam (`nutrition/services/aiEstimation.ts`) +
  `aiUsageLogRepository.countForUserToday`. Fills the Phase-5 aggregate stub
  (`clientDetailRepository.ts:177–184`) + the mobile AISummaryCard stub
  (`ClientDetailPresenter.tsx:512–565`). OPEN UX DECISION for the Phase-6 agent to
  get from Brad: auto-fire-on-open vs explicit "Generate" tap for the first summary.
- **Inspector Brad local-vs-CI A/B (Brad's experiment):** CI @inspector-brad on #179
  returned "No issues found" — matched the local sweep (which had already driven the
  1 🟡 fix pre-push). Caveat noted to Brad: not a clean head-to-head (local saw the
  pre-fix diff + drove the fix; CI saw the post-fix diff). Brad separately chasing
  why his KIRO-project hook inspector-brad underperforms its CI action — gave him a
  paste-ready diagnostic brief (model tier / diff-scope / repo-read tools / prompt
  depth / verify-pass are the usual gap axes).

**2026-07-07 (cont.) — #178 corrects #177's Home-drop; Supabase habit data cleared. `main` = `19deadf`.**

- **#178** reverts #177's Home-grid change (KEEPS #177's setup banner). Brad
  caught the collision: a deferred disable STILL counts this week, so dropping it
  from Home stranded a habit the user couldn't tick (guaranteed miss). Home now
  filters on LIVE `enabled` (= "counts this week"): pending-disable STAYS this
  week + leaves Monday; pending-enable hidden until Monday. Setup shows off-switch
  - "starts Monday" banner (intent); Home shows what's live/countable. IB clean @
    99fa126. **LESSON: with deferred-disable, "still counts this week" ⇒ must stay
    hittable on Home; the setup screen carries the intent, the grid carries what's
    scoreable.**
- **Supabase habit data CLEARED for bradley.evans26@outlook.com** (user
  7def4fca-9dab-471f-8375-ee95e10c8864, project dfeyebgdktfteqlacmru "persistence")
  at Brad's explicit request — deleted habit_completions(1)/habit_configs(3)/
  habit user_goals(3)/habit_streak(1) in one tx; verified all-zero. Clean slate
  for re-testing habit setup (needs the fresh EAS build).
- **NEW go-live gap logged** (see "Go-live gaps" section): no UI to remove a
  logged calorie/nutrition entry — `deleteEntryCommand` exists, no delete
  affordance surfaces it. Brad-flagged before go-live.

**2026-07-07 — habit disable-visibility fix MERGED. `main` HEAD = `a300409`.**
On-device: Brad disabled habits but they lingered + no "starts next week" cue.
Root cause: disable defers to Monday (live stays enabled + pending
{enabled:false}); (1) Home grid filtered on LIVE enabled → lingered; (2) #175's
draft+Save baseline nulls `pending` for the presenter → the per-control "Starts
Monday" tags went invisible. **Brad's call: keep the deferral, make it visible +
consistent** (#177, IB clean @ a0ad517):

- `buildHabitGrid` (useGetHabits) now filters on INTENDED enabled
  (`pending.config.enabled ?? enabled`) → disabled habit drops from Home
  immediately (pending-enable appears immediately); target-only pending edit
  keeps the habit; streak still scores live until Monday (anti-gaming intact).
- Setup screen: new screen-level **deferral banner** ("Changes take effect next
  Monday…"), driven by `configsList.some(c => c.pending != null)`. Supersedes the
  now-dead per-control Starts-Monday tags under the draft model.
- **Leftover test-habit data: Brad clears it manually on Supabase** (his call —
  no reset tooling built). ⚠ ALL of 2026-07-06/07's mobile fixes (#174–#177) need
  a **fresh EAS dev build** to appear on device — nothing's been device-verified.

**2026-07-06 (latest) — habit-setup UX + water fixes MERGED. `main` HEAD = `90f25d5`.**
Brad on-device testing surfaced three habit bugs; all fixed + merged (merge-on-IB-clean):

- **#174** (`fix/latent-optimistic-rerender`): weigh-in → You body-trend chart
  didn't reflect (retained tab); useFocusEffect→body.reload() on YouContainer.
  The "~10 latent callsites" collapsed to this ONE real case (see prior entry).
- **#175** (`fix/habit-setup-draft-save`): **can't-toggle-off on the habit SETUP
  screen.** Root cause: setup wrote to the backend on every toggle, and a
  disable defers to Monday (pending {enabled:false}, live stays enabled), while
  the Switch was driven by live `enabled` → snap-back. Brad's call: **draft +
  explicit Save button.** HabitSetupContainer now holds local draft (toggles
  instant, off shows off), commits on Save (diff vs baseline; enable-then-disable
  = no write), Back discards; **pending-aware baseline** (`enabled =
pending?.enabled ?? live`) fixes the re-open snap-back too. Sticky footer Save
  btn. IB clean @ a72ea31.
- **#176** (`fix/water-litres-habit-bridge`): water UI mixed cups (log) vs litres
  (habit) AND logging water never ticked the habit. Brad's call: **litres
  everywhere, 1 cup = 250 ml = 0.25 L.** WaterTrackerPresenter (shared Fuel +
  Home water sheet) shows litres; **storage/wire stay integer cups** (0.25 L =
  1 cup exact, no migration). Mobile **binary-threshold bridge**: day's water ≥
  target → ensure water-habit completion (value=target, same as grid tile),
  below → remove; idempotent; invalidateHome on flip. Extracted shared
  `setHabitCompletion()` (toggle-habit + bridge share it). IB clean @ d5eb809.
- **DESIGN NOTE (recurring):** all habit/optimistic surfaces reflect via
  cache-first + focus/invalidate (reload() from #173) — there is NO live push to
  an already-mounted BACKGROUND tab; the tick shows on focus/re-read. This is the
  established design, not a bug. Container tests must assert the presenter/probe
  re-renders, not just that storage was written.
- **Still deferred:** Phase 18.6 HealthKit two-way sync (the water-log→habit
  bridge here is the in-app path; HK path still unbuilt). No device re-verify yet
  (needs an EAS dev build) — worth confirming toggle-off + water-tick on device.

**2026-07-06 (later) — #173 optimistic-rerender fix MERGED. `main` HEAD = `d428421`.**
Brad hit a device bug: tapping a habit tile did nothing until navigate-away/back
(value persisted, grid didn't re-render). ROOT CAUSE: `useCachedResource`
(the shared cache-first hook behind ~17 screens) held cache data in a useState
that only updated on mount or a successful network `refresh()`; optimistic
mutation commands write the SQLite cache + return void, so the mounted
component's snapshot stayed frozen. FIX (#173, mobile-only): added a synchronous
`reload()` to useCachedResource (re-reads cache→setData, no network, offline-safe
— mirrors the pattern useGetFuelToday already had), wired HomeContainer habit-grid
toggle (reloadHabits) + HabitSetupContainer (reflectAfter: self→reload, coach→
refresh CHAINED onto the mutate drain so the GET can't race the on-behalf PUT).
Tests now assert the mounted RE-RENDER (the gap that let it ship — old tests only
asserted the cache write). IB clean @ c736b54 after 2 rounds (caught the coach
race). **KEY LESSON: the whole app's optimistic-write pattern depended on
screens unmounting-on-save to re-read cache; container tests that only assert
`storage.getCached*()` do NOT prove the UI updates — assert the presenter/probe
re-renders.** FOLLOW-UP CHIP — DONE (PR #174, merged, main @ bb256c9). The "~10 latent
callsites" collapsed to ONE genuine fix after precise per-callsite audit:
weigh-in → You body-trend chart (the weigh-in sheet is rendered by HOME, but
YOU owns the chart; tabs are RETAINED — no unmountOnBlur — so returning to You
showed a stale chart until pull-to-refresh). Fix: useFocusEffect → body.reload()
on YouContainer (mirrors ProfileContainer focus-refresh, but sync cache read).
All the OTHERS were already correct or not-built (verified, NOT wrongly
dismissed): FuelContainer logEntry = sheetRev→fuel.reload(); setWater reloads;
setTarget/EditProfile = router.back unmount; ProfileContainer = existing
useFocusEffect(refresh); editEntry/deleteEntry/createRecipe/createMeal have no
containers yet (post-M9). LESSON: the audit's first-pass suggested fix (reload
inside the weigh-in sheet) was a RED HERRING — the sheet's body hook instance ≠
You's instance; confirm the actual consumer before wiring. Did NOT pad the PR
with no-op reloads on already-correct screens.

**2026-07-06 (end of session) — ALL MERGED: #170 (Phase 7) + #171 (Phase 5) +
#172 (workout_unassigned audit). `main` HEAD = `4ed259c`.** Brad authorized
merge-on-IB-sign-off. Merge order was #170 → retarget #171 to main → #171 →
#172. All stack branches deleted (local + remote); this worktree
(suspicious-mendeleev) is synced to main.

- **Coach Mode status now:** Phases 0–5, 7, 9 SHIPPED. Remaining: 6 (AI
  Client Summary — NOW UNBLOCKED, next natural pickup), 8 (invite QR,
  decision #2), 10 (Coach Home, decision #1), 11 (attribution badges,
  unblocked), 12 (notes endpoints+UI, unblocked). Habits 18.6 HealthKit
  two-way sync deferred (own PR, needs device bridge).
- **⚠ MIGRATIONS FOR PROD (Brad, manual):** #172 shipped
  `20260706170000_workout_unassigned_audit_value.sql` (enum ADD VALUE) —
  staging auto-applied on merge; prod still pending alongside the earlier
  `20260705140000` + `20260705150000` if not yet applied. #170/#171 had NO
  migrations.
- **Follow-ups on record:** goal-types list endpoint (AssignGoalSheet
  create-mode is a raw goalTypeId field until then — flagged in #171 body);
  integration-level tx-rollback test for audit-in-tx (§1.4.2, noted in #172
  body); on-behalf session-logging UI (own slice, decision ① in the Phase-5
  brief); EAS dev build → device verification of the new habit-setup +
  Client Detail screens (no on-device check yet — jest/tsc only).
- Citations chip (task_bf71a505) was started by Brad separately but the work
  had already merged via #169 — that session can be closed with no action.

**2026-07-06 (cont.) — #168+#169 MERGED (main e8d2337); Phase 7 → PR #170 OPEN; Phase 5 building.**
Same Fable session, orchestrating (Opus implementer subagents execute).

- **PR #170 (Phase 7, spec-18)** branch `claude/habits-phase7` @ 1e26515, IB clean
  after 2 fix rounds. Backend: holidays routes, completion value validation,
  coach habit routes (gate-first + goal_assigned audit-in-tx), collection
  streak engine (weekMet/effective_from gating/pending promotion in cron/
  mode:"skip" freeze). Mobile: habit-setup screen 1:1 port (athlete
  `/(app)/habits-setup`, coach `/(app)/clients/[id]/habits`), configure/disable
  commands, deriveCollectionStreak, cached_habit_configs, Home CTA wired.
  **IB catches worth remembering:** (1) grid binary tap 422'd once value habits
  got configs → tap now sends value=target for value_gte; Calories tile made
  read-only → Fuel deep-link (engine scores calories from nutrition_entries);
  (2) offline configure-then-tap lost the completion on drain (local- goalId
  never swapped into queued completion payloads) → new
  StoragePort.swapLocalHabitGoalId. 4 product flags in the PR body for Brad
  (tap semantics, calories tile, real within_tolerance, mid-week advance).
  18.6 HealthKit deferred (own PR). No migration.
- **PR #171 (Phase 5, Client Detail full build)** branch
  `claude/client-detail-phase5` @ 5f103d1, **STACKED on claude/habits-phase7
  (#170)** — merge #170 first, do NOT --delete-branch habits-phase7 until
  #171 lands (stacked-close footgun). IB clean @ 5f103d1 (1 🟡 fixed: goal
  edit sheet couldn't seed targetDate → threaded through the aggregate
  contract). Backend: GET /trainers/me/clients/:clientId aggregate (modules
  a–g, aiSummary null stub for Phase 6, calorie totals-only privacy tested,
  route-shadow test). Mobile: full single-scroll rebuild + NEW
  EditNutritionTargetsSheet + AssignGoalSheet (root-mounted). Flags in PR:
  no goal-types list endpoint (create-mode = raw goalTypeId field — needs
  an endpoint before real coach use); aggregate returns unrendered
  habits/prs/recentSessions deliberately (Phase-6 AI inputs); LiveSessionCTA
  shows programme+week (no per-day workout name on ActiveProgramme).
  Follow-up chips queued: workout-assignment DELETE audit row; (earlier)
  cross-cuts fix landed via #169. Phase 6 (AI summary) is now unblocked
  once #170+#171 merge; Phase 12-UI unblocked too.

**2026-07-06 (follow-up, same session) — spec citation fixes → PR #169 OPEN.**
Chip task off the inspector observations. Branch `fix/coach-spec-stale-citations`,
commit `bf0939c`; inspector-brad local clean @ bf0939c. Docs-only, 5 files:
the phantom `profiles.display_name` (column doesn't exist; real = `full_name`
@ schema.ts:283) fixed in cross-cuts § 1.5, 10-trainer design (corrections
block, also :273→:283) + requirements locked-decision #8, 13-nutrition
design + M9 BACKEND_BRIEF (`setByName`). The re-sweep found 3 of those 5
itself (only 2 were originally reported). **No code change needed** — shipped
`nutritionTargetRepository.ts:45` already reads `fullName`; specs were stale,
query always correct. Cross-PR note posted on #168 (its "§1.5 is STALE"
warning becomes moot once #169 merges — harmless either way). No merge
conflicts between #168 and #169 (disjoint files).

**2026-07-06 — Phase 5 execution brief authored → PR #168 OPEN, awaiting Brad.**
Fable planning session (no code). Branch `claude/suspicious-mendeleev-2a035b`,
commit `fba5b59`; inspector-brad local clean @ fba5b59 (caught 2 🟡 wrong repo
method-name citations — fixed: module b = `HomeReadRepository.getRecentPRs`,
module d = `NutritionTargetRepository.get`).

- **New `specs/milestones/M8-coach/PHASE5_CLIENT_DETAIL_BUILD_BRIEF.md`** —
  aggregate `GET /trainers/me/clients/:clientId` + full single-scroll mobile
  build (modules a–f), grounded on 2 Explore-agent inventories of main @
  143f2df vs the Phase-4 contract. Net-new backend work is only: the
  aggregate itself, module-d nutrition week-rollup (totals only — privacy
  line), module-f habit weekly-satisfaction compute (cross-cuts § 3.7),
  aiSummary shape-stub (table is Phase 6). Mobile: port client-detail.jsx
  1:1, wire QuickActions (new EditNutritionTargetsSheet + AssignGoalSheet),
  keep the shipped #146/#166 blocks.
- Old `CLIENT_DETAIL_BRIEF.md` marked SUPERSEDED; phase index refreshed
  (3/4/9 ✅, Phase 5 UNBLOCKED + repointed, fan-out updated).
- **3 open decisions flagged in the brief + PR** (proposals, don't block
  merge): ① on-behalf session-logging UI OUT of Phase 5; ② keep Body-trend
  section + Log-weight CTA (not in prototype); ③ light Calorie adherence
  category in v1.
- Housekeeping: pruned merged `cranky-borg-8a030b` worktree + local branch
  (remote already gone). **Found: STATE.md + CLIENT_DETAIL brief drift risk —
  STATE.md is UNTRACKED so worktree sessions can't see it; CLAUDE.md calls it
  in-repo. Flagged to Brad (commit it or fix CLAUDE.md wording).**
- Known stale-spec debt (inspector observations, not this PR):
  cross-cuts.md §1.5 still says `profiles.display_name` (column is
  `full_name`); design.md corrections block cites schema.ts:273 (now :283).
- **Next:** Phase 5 build off the new brief (Opus session, backend agent →
  frontend agent, one PR) once #168 merges. Phase 7 / Phase 12-endpoints /
  Phase 11 remain parallel-safe.

**2026-07-06 (late) — Phase 9 Programs + habits hotfix MERGED to main.**
`main` HEAD now `143f2df`. Landed both PRs, all gates green, in order:

1. **#167** (`fix/habits-monday-week-boundary`) → main (`91a05ec`). Test-only
   habits Monday-flake fix; branch auto-deleted.
2. Merged `origin/main` INTO the Programs branch `claude/cranky-borg-8a030b`
   (merge commit `ce43221`) to link up Phase 3/4 (#164/#165) + the #167 fix.
   Auto-resolved (no conflicts, incl. the `progress-hooks.test.tsx` overlap +
   `api.ts` program-vs-on-behalf route mounts). Re-ran FULL gates on the merged
   tree — backend typecheck 8/8 + build + test:unit 19/19; mobile tsc + expo
   lint 0 + repo prettier clean. Pushed; CI green.
3. **#166** (Programs mobile F1+F2 + T-19.3.5) → main (`143f2df`). Merge commit.

- spec-19 Programs is now FULLY SHIPPED end-to-end (see Verified facts).
- Remaining spec-19 non-goals (unchanged, deferred): drag-drop editor reorder,
  recommended-workouts engine, athlete programme library/sharing, bulk-assign,
  per-day-of-week scheduling, photo/PDF programme import (ROADMAP § 5.3), Coach
  Home (Phase 10). Client Detail FULL build is still Phase 5 — this only added
  the programme card + assign CTAs onto the interim screen.
- Worktree `cranky-borg-8a030b` is left on branch `claude/cranky-borg-8a030b`
  (now merged); the remote branch still exists (not deleted — it was the active
  worktree branch). Safe to prune the worktree + branch next session.

**2026-07-06 — Phase 3 (trainer on-behalf endpoints, 10.3) → PR #165 MERGED**
(merge commit `4b2ac07`, remote branch auto-deleted; primary-worktree main
fast-forwarded). Backend-only critical-path slice. All gates green; inspector-brad
local clean @ 3599580; `application/trainers` 100% coverage, core global 98.25%.

- **Endpoints** (all `/trainers/me/clients/:clientId/...`): POST+GET `/sessions`
  (`workout_logged_on_behalf`), GET `/measurements` (parity; POST shipped Phase 2,
  notification backfilled), POST+GET `/goals` (`goal_assigned`) + PUT `/goals/:id`
  (edit-own only, **403 `not_assigner`** if caller ≠ assigner, cross-cuts § 2.2),
  PUT `/nutrition/target` (`nutrition_target_set`, writes `set_by_user_id`),
  POST `/workout-assignments` (`workout_assigned`).
- **Pattern:** every write = `assertTrainerCanActForClient` gate → row +
  `trainer_actions_audit` in ONE `getDb().transaction` → best-effort client
  notification post-commit (never fails the write). GETs = gate then read, no audit.
- **RESOLVES the Phase-4 flag:** `POST /workout-assignments` previously wrote NO
  audit row — re-homed onto the shared `assignClientWorkoutOnBehalf` core
  (assert + audit-in-tx + notify), matching how Phase 2 re-homed measurements.
  Repos gained an optional `tx?` (DbOrTx) on the on-behalf write paths. Handlers
  grouped into `trainersOnBehalfRoutes` sub-app (a flat `.use()` chain of that
  length trips TS2589 — mirrors `nutritionRoutes`).
- **Enum:** migration `20260705150000` adds 4 `notification_type` values
  (standalone ADD VALUE, sequenced before emits) + `notificationTypeEnum`
  (schema.ts) + backend `NotificationType` union + default-prefs map. **Staging
  deploy auto-applies it on merge; PROD is manual (Brad).**
- **Mobile follow-up (Brad go-ahead, commit `1bcb85e`, same PR):** registered the
  4 types in the mobile `NotificationType` union + `NOTIFICATION_TYPES` + labels +
  `CATEGORIES` (all under "Trainer & Physio") + `notificationVisual` icon map.
  Additive; backend+mobile enums extended together so `POST /notifications/preferences`
  validates the new keys. Mobile jest 163 notification tests green.
- **Judgment call (initially deferred, then done):** I first deferred the mobile
  union because specs 06/streak + 13/nutrition both shipped backend producers
  WITHOUT it (forward-compat via `WireNotificationType`), and adding it surfaces
  new preference-screen rows (a mobile UI change → CLAUDE.md wants go-ahead).
  Flagged in the PR + Slack; Brad approved → landed in the same PR.
- **Method:** 1 Explore agent mapped all self-routes/repos; 1 implementer agent
  wrote the 7 templated handler tests; core tests written in main loop. The
  implementer guard ("do it yourself, don't spawn") from the Phase-9 lesson held.

**2026-07-05 — Phase 9 (Programs mobile) → PR #166 open, awaiting Brad.**
Coach Mode Completion mandate, specs/19-programs F1 (coach) + F2 (athlete Home);
backend #148/#149/#152 already merged. Branch `claude/cranky-borg-8a030b`, commit
`10d71e3`; inspector-brad local clean @ 10d71e3; all gates green (backend
test:unit + repo prettier; mobile tsc + jest 3618 + expo lint).

- **F1 coach:** Programmes tab (`(tabs)/programs.tsx` → `ProgramsListContainer`/
  `Presenter`, ProgramsScreenV2 port), editor (`programs/create.tsx` + `[id].tsx`
  → `ProgramEditorContainer`/`Presenter`), root-mounted `AssignProgramSheet`
  (+ `state/assign-program-sheet.ts`).
- **F2 athlete:** shared `ProgrammeCard` composite + Home "Your programme" card +
  due-ordered "Today's training" section.
- **Backend (Brad-approved):** extended `GET /users/me/home` (`homeReadRepository`
  - `getHomeHandler`) with `activeProgramme` + `todaysTraining`. The merged
    backend wired these onto the DEPRECATED `/dashboard`, but V2 Home reads
    `/users/me/home` — chose to extend that (over resurrecting /dashboard) per Brad.
- **Decisions:** coach writes are DIRECT online adapter calls (NOT the sync queue
  — create→assign local-id dependency + existing coach writes are online);
  dropped the prototype's tag/Archive chrome (no backend model — D6).
- **T-19.3.5 Client Detail programme surfaces — DONE 2026-07-06 (extends #166,
  commit `eed4ec6`; Brad go-ahead to build now + extend rather than defer).**
  New backend `GET /trainers/me/clients/:clientId/active-programme` (inline
  active-relationship guard mirroring body-trend; reuses
  `getActiveProgrammeForClient`) + `getClientActiveProgramme` port method.
  `AssignProgramSheet` is now DUAL-MODE (program-anchored `openSheet` from the
  editor / client-anchored `openForClient` from Client Detail → pick a
  programme). New ad-hoc `AssignWorkoutSheet` + `assign-workout-sheet` store
  (STORY-006). Client Detail shows the shared `ProgrammeCard` (tap → editor) or
  Assign-programme/Assign-workout CTAs. Inspector Brad (local): clean @ eed4ec6.
- **Lesson:** a delegated coach-UI implementer MISFIRED (re-delegated instead of
  executing) → built it in the main loop; a spawned child + a 2nd test agent
  RACED on the same test files (resolved cleanly; re-ran gates to confirm). Give
  delegated implementers an explicit "do it yourself, do NOT spawn subagents" guard.

**2026-07-05 — Phase 4 (Client Detail functional spec) → PR #164 MERGED** (merge
commit `decfc12`, branch auto-deleted). See "Next up" item 3 for detail. Method:
3 parallel Explore agents mapped the real backend surface before writing a line
(the brief overclaimed "already live"); inspector-brad local sweep caught 2
citation errors (fixed). No code, no migrations — design PR only. Brad signed off

- two AI-summary refinements landed in the same PR: (1) module-d privacy line =
  totals+adherence, no food log; (2) AI summary = ONE update per client per
  concluded day, lazy + 1 manual refresh, hard cap 2/client/day via
  `UNIQUE(trainer,client,covers_date)` + `refresh_count`, no cron.

---

**2026-07-05 (PM) — COACH MODE COMPLETION mandate, Phases 0–2 MERGED to main.**

> #159, #160, #161 all MERGED (merge-commits c7bcf6e / ec71359 / 13702d1;
> #161 was retargeted main before merging #160 to dodge the stacked-close
> footgun). Branches auto-deleted. Worktree cleanup: removed 4 safe stale
> worktrees; LEFT `optimistic-proskuriakova` (uncommitted changes — likely
> active parallel agent on claude/coach-clients-list) and `determined-perlman`
> (detached HEAD b011406 on no branch/remote — removal would orphan it).

Multi-phase build to take the 10-trainer coach surface from ~40% to launch-
ready. Phase-by-phase, each its own PR, inspector-brad LOCAL sweep before every
PR, Brad ping at each phase boundary. Task ledger tracks all 13 phases.

- **PR #159 — Phase 0 (docs)**: coach-mode spec/design reconciliation. Extracted
  the prototype's inline `CoachHome` (triage screen) verbatim to
  `~/Downloads/handoff/design-source/screens/coach-home.jsx` (NOT in-repo);
  fixed T-10.9.1 (old `coach.jsx:12–48` ref was CoachYouScreen); rewrote
  design.md § Coach Home to the triage layout; **appointments/scheduling domain
  DEFERRED to its own future spec** (Coach Home v1 + Client Detail v1 ship
  without the schedule hero / add-to-calendar); added STORY-015 (invite-code+QR,
  two-sided) over #136 endpoints. IB clean @ dedc5a1.
- **PR #160 — Phase 1 (audit foundation)**: migration `20260705140000` —
  `action_type_enum` + `trainer_actions_audit` (RLS-on, zero policies,
  backend-only via RLS-bypassing pooler — mirrors trainer_invite_codes);
  Drizzle schema; `assertTrainerCanActForClient` (role-first-then-relationship,
  cross-cuts §1.3, discriminated verdict) + `auditTrainerAction` (writes on
  caller's tx, rolls back the action on failure, §1.4.2), both in
  `application/relationships/`. 100% coverage. IB clean @ 03391ae.
- **Phase 2 (R-1) — PR pending this session**: reconciled #136 coach weight-log
  onto canonical `POST /trainers/me/clients/:clientId/measurements` via a shared
  `logClientMeasurementOnBehalf` core (assert gate + measurement+audit in ONE
  tx + streak post-commit); old `/clients/:clientId/measurements` kept as thin
  alias; `MeasurementRepository.create` gained optional `tx`; mobile
  `logClientWeight` repointed. Branch `feat/coach-reconcile-136-measurement`
  (stacked on #160's branch), commit cdd8527. Audit-rollback test included.

**Open Brad decisions (pinged #brad-claude-agents; neither blocks in-flight work):**

- (a) Confirm Coach Home v1 ships with NO schedule hero (appointments deferred).
- (b) Confirm invite-QR approach (pure-JS QR of `persistencemobile://accept-invite?code=`,
  athlete redeem = a PENDING request the coach still accepts — NOT auto-connect).

**Gotchas this session:**

- This checkout needed `bun install` — `@anthropic-ai/bedrock-sdk` (M9.5) was
  declared but not installed → red typecheck until installed.
- ntfy push is BLOCKED by this session's network sandbox (curl denied) — Slack
  log pings still work; no Mac ding. Flagged to Brad in-channel.
- Branches are STACKED (#160 → Phase 2 → …). Do NOT --delete-branch a base that
  a stacked PR still targets. Merge bottom-up or retarget.

**Next up (coach-mode phases, in order):**

1. Finish Phase 2: IB sweep clean → PR (stacked on #160).
2. ~~Phase 3 — on-behalf endpoints (10.3)~~ **MERGED — PR #165 (2026-07-06,
   merge `4b2ac07`).** All endpoints + audit-in-tx + notifications + enum
   migration `20260705150000` + mobile-union registration shipped. See the top
   "Last session" entry. The Phase-4-flagged workout-assignments audit gap is
   RESOLVED. Notifications default opt-in "on" per cross-cuts § 5.
3. ~~Phase 4 — Client Detail FUNCTIONAL spec~~ **MERGED — PR #164 (2026-07-05).**
   Revised `specs/10-trainer-features/{design,requirements}.md`: new "Client Detail
   — functional contract" section, modules a–g grounded on code-verified endpoints;
   fixed the "5-tab" wording → single-scroll; AI Client Summary = LAUNCH scope
   (module g, new `client_ai_summaries` cache table + `AI_COACH_SUMMARY_DAILY_LIMIT`
   ceiling, built Phase 6); scheduling explicitly OUT. **Privacy line ANSWERED by
   Brad: coach sees totals + ±10% adherence, NOT the food log.** IB local clean.
   **Audit surfaced the brief overclaimed** — the aggregate `GET /trainers/me/clients/:clientId`
   - all Phase-3 on-behalf GETs + goals/nutrition-target writes + notes + habit
     coach routes are NOT built (documented as such). ~~**Also flagged: `workout-assignments`
     create/delete handlers write NO audit row**~~ — **RESOLVED in Phase 3 (#165):** the
     create handler was re-homed onto `assignClientWorkoutOnBehalf` (audit-in-tx). The
     Phase-3 on-behalf GETs + goals/nutrition-target writes are now BUILT too; the
     aggregate `GET /trainers/me/clients/:clientId` + notes + habit coach routes remain
     unbuilt. ✅ PR #164 MERGED — Phase 5 unblocked.
4. Phases 5–12: Client Detail build, AI summary build, habit setup + coach
   authorship, invite-QR UI, programs mobile, Coach Home v1, attribution badges,
   notes. See task ledger.

**Non-coach backlog (unchanged, deprioritised under this mandate):** Apple IAP
mobile flow (App Store blocker); EAS dev build → Snap device e2e + M9.5 audit;
debt P0s (/sessions/record idempotency, stuck-failed sync, tablet layout).
