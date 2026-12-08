# DPIA addendum, coaches reading athletes' health data per area (PER-212)

**Signed off by Brad, 8 Dec 2026.** Every point marked for confirmation was signed off as
written; each is marked below with the option chosen. Not legal advice.
Released under PER-239.
**Controller:** Evans Software Solutions Limited
**App:** Persistence (iOS app, coach web)
**Prepared by:** Claude (build agent) for Brad Evans · **Date:** 6 Dec 2026 · **Version:** 2, signed off 8 Dec 2026 (addendum to `../DPIA.md`, draft 1)
**Covers:** PER-212 PR A (#636, merged 6 Dec 2026) and PR B (the coach read of Sleep and heart data).

> This addendum updates the coach-sharing parts of `../DPIA.md`. Where the two
> disagree, this addendum describes the system as built after PER-212. Points
> that were marked for Brad's decision are now marked confirmed (Brad, 8 Dec
> 2026). Fold it into `../DPIA.md`
> and keep a signed copy in the business records.

## 1. What changed and why this needs a fresh DPIA

DPIA draft 1 says a coach sees one fixed set of data, and that "raw Apple
Health data (sleep, heart rate, steps) is never shared". Two changes make that
no longer accurate:

1. **Per-area consent (PR A, live on staging).** The athlete now picks what
   each coach can see, one area at a time. There are six areas:
   - Workouts and records
   - Food and calories
   - Weight and body
   - Habits and steps (goals, habits and steps)
   - Progress photos
   - Sleep and heart data
2. **A new coach read of sleep and heart data (PR B, built but switched off).**
   With the Sleep and heart data area on, a coach can read the athlete's sleep
   nights and resting heart rate.

Sleep and heart rate are data concerning health, so they are special-category
data under UK GDPR Art. 9. Sharing them with a third party (the coach) is a new
purpose for that data. It also widens the combination of health data a coach
holds about one person. Under Art. 35 and the ICO's screening criteria, that
change needs this DPIA to be reviewed before the processing starts.

## 2. Description of the processing

### 2.1 Data in the Sleep and heart data area

| Data                                                                                              | Where it comes from today                                                                                                                                | Server table                             |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Sleep nights: date, total minutes, deep, light, REM and awake minutes, start and end time, source | Today only the athlete's **manual** sleep quick-log reaches the server (`POST /health/sleep`). Apple Health and Health Connect sleep stays on the phone. | `sleep_data`                             |
| Resting heart rate per day (bpm)                                                                  | **Nothing writes this today.** The column exists for a future health sync.                                                                               | `daily_activity_data.resting_heart_rate` |

_(confirmed by Brad, 8 Dec 2026)_ If a later release syncs Apple Health or Health Connect sleep or
heart data to the server, that is a further change in scope, and this DPIA must
be reviewed again before it ships.

Not in this area:

- The **sleep habit** (for example "Sleep 7 h") is a habit. It follows Habits
  and steps (Brad, 5 Dec 2026).
- **Check-in answers** about sleep (for example "sleep 6.5 h") are what the
  athlete types into the coach's form. They are not health-app data.

### 2.2 Who receives it

Only a coach (personal trainer or physiotherapist) the athlete has an **active**
coaching relationship with, and only when the athlete has turned Sleep and heart
data on **for that coach**. With several coaches, each coach has a separate
choice. AI coaches have no access to this route.

### 2.3 How it flows

1. The athlete ticks "Sleep and heart data" on the invite or on their Coach
   tab, next to the separate "I agree" tick (never pre-ticked).
2. The server stores the choice per relationship (`coach_data_sharing_areas`)
   and appends a consent row with the areas and the consent version
   (`data_sharing_consents`).
3. The coach's app calls `GET /trainers/me/clients/:clientId/sleep` (last 7, 14
   or 28 days).
4. The server checks, in order:
   - the coach's role;
   - an active relationship with this athlete, with neither account deleted;
   - that the athlete shares Sleep and heart data with this coach.
5. Every query also filters by that relationship and by the athlete's choice in
   SQL (`sharesArea`), as a second lock.
6. Each read is written to the read-audit log (`client_data_access_log`,
   category `sleep_heart`, de-duplicated over 15 minutes).

### 2.4 Release gate (as built)

The processing does not reach real users until Brad signs off. Two switches
hold it off, and both are off by default:

- **Server:** `COACH_SLEEP_SHARING_ENABLED`. Unless this is set to `true` on the
  core API, every relationship reads Sleep as not shared, the coach route
  answers "Not shared", and any choice an app sends is stored as off.
  - The switch does **not** clear what is already stored. Rows saved while
    PR A showed a live Sleep row (from 5 Dec 2026 until PR B) can still hold
    `sleep = true`, ticked under the v1 copy. Section 7, step 2 resets them
    before the switch is turned on.
  - Turning the switch on also stops forcing new writes off. App builds from
    #636 still show Sleep under the v1 copy, so section 7, step 3 makes the
    server accept Sleep only with consent version v2 or later.
- **App:** `SLEEP_AREA_ENABLED`. The Sleep and heart data row is hidden on the
  invite and the Coach tab.

## 3. Necessity and proportionality

- **Lawful basis (Art. 6):** Art. 6(1)(b), performance of the contract. The
  athlete chose a coaching service. _(confirmed by Brad, 8 Dec 2026)_
- **Art. 9 condition:** Art. 9(2)(a), **explicit consent**:
  - **specific:** a separate row for this area, for this named coach;
  - **informed:** the consent copy says what is shared and with whom (see
    `CONSENT-COPY-sleep-area-DRAFT.md`);
  - **affirmative:** the row starts unticked, and the separate "I agree" tick
    is never pre-ticked;
  - **recorded:** consent log row with the areas and a version;
  - **withdrawable as easily as given:** untick the row on the Coach tab, or
    end coaching.
- **Necessity:** sleep and recovery affect training load and progress, and a
  coach adjusts the programme for them. The area is optional, starts off, and is
  never needed to use coaching. _(reasoning confirmed by Brad, 8 Dec 2026)_
- **Data minimisation:**
  - The read covers at most 28 days, not the full history.
  - It returns one night per date, plus a daily resting heart rate.
  - No raw sample streams, no heart rate variability, no other Health data.
  - Steps follow Habits and steps, not this area.
- **Accuracy:** the athlete owns the data and can edit or delete manual entries.
- **Retention:** `sleep_data` and `daily_activity_data` rows are pruned after 12
  months by the nightly retention sweep. The coach keeps no copy on our servers.
  The read-audit log is kept for 12 months.
- **Rights:**
  - **access:** the read-audit log answers "who viewed my sleep data";
  - **erasure:** account deletion removes the data;
  - **withdrawal:** untick the area, or end coaching. Ending coaching deletes
    the area choice, so a new coaching cycle asks again.

## 4. Consultation

- Athletes are told through the consent copy and the privacy notice (drafts in
  this folder).
- _(confirmed by Brad, 8 Dec 2026)_ Ask a fixed-fee privacy professional to review this addendum, the
  privacy-notice wording and the Sleep consent copy before release. This is the
  same one-hour review recommended in `../LEGAL_GUIDANCE.md`.

## 5. Risks and mitigations

| #   | Risk                                                                                            | Likelihood | Severity | Mitigation                                                                                                                                                                                                                                                                                                                                                                         | Residual                  |
| --- | ----------------------------------------------------------------------------------------------- | ---------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| S1  | A coach reads sleep or heart data without valid consent                                         | Low        | High     | Area off by default; separate unticked row plus the "I agree" tick; server check plus SQL mask; release flag off until sign-off; Sleep ticks stored under the v1 copy reset by a reviewed migration before the flag flips (section 7, step 2); Sleep stored only from requests carrying consent version v2 or later, on every write path (step 3); tests for shared and not shared | Low                       |
| S2  | One coach of several sees data the athlete gave only another coach                              | Low        | High     | The choice is per relationship; every query joins the caller's own active relationship; two-coach test                                                                                                                                                                                                                                                                             | Low                       |
| S3  | Consent copy or privacy notice still says sleep and heart rate are "never shared" after release | Medium     | Medium   | Release checklist (section 7): new copy, new consent version and privacy notice ship together with the flag                                                                                                                                                                                                                                                                        | Low once done (confirmed) |
| S4  | Withdrawal is not immediate                                                                     | Low        | Medium   | Unticking takes effect on the next read (no cache); ending coaching deletes the choice                                                                                                                                                                                                                                                                                             | Low                       |
| S5  | Sensitive inference (for example a sleep disorder or illness) by the coach                      | Low        | Medium   | Only summary nights and resting heart rate; 28-day window; coaches bound by our coach terms (confirmed by Brad, 8 Dec 2026: the coach terms must cover onward use and confidentiality)                                                                                                                                                                                             | Low                       |
| S6  | The scope grows quietly (for example a HealthKit sync starts writing to these tables)           | Medium     | High     | This DPIA records that only manual sleep reaches the server today; any sync requires a DPIA review first (confirmed as a release rule, Brad, 8 Dec 2026)                                                                                                                                                                                                                           | Low with the rule         |
| S7  | Apple HealthKit rules (App Review 5.1.3) on sharing Health data with third parties              | Low        | High     | Today no HealthKit data reaches the server. If it later does, it is shared only with a coach the user chose, for a health or fitness purpose, with consent. (Confirmed, Brad, 8 Dec 2026: check against the current guideline before any HealthKit sync.)                                                                                                                          | Low                       |
| S8  | Accountability: we cannot show who saw what                                                     | Low        | Medium   | Read-audit row on every sleep read (`sleep_heart`)                                                                                                                                                                                                                                                                                                                                 | Low                       |

## 6. Outcome

- Residual risk after mitigations: **Low** _(confirmed by Brad, 8 Dec 2026)_.
- Prior consultation with the ICO: not needed if every risk is Low (Art. 36).
- Approved to proceed: **Brad Evans**, 8 Dec 2026.

## 7. Release checklist (all at once, after sign-off)

1. Brad signs this addendum, the privacy-notice wording and the Sleep consent copy.
   **Done, 8 Dec 2026.**
2. **Required, before the flag is turned on: reset every stored Sleep tick**
   _(confirmed by Brad, 8 Dec 2026)_.
   - Why: PR A showed a live Sleep row, so some relationships hold
     `coach_data_sharing_areas.sleep = true`, ticked under the `v1-2026-07`
     copy. That copy said sleep and heart rate are "never shared", so these
     ticks are not valid consent for this processing. The release flag only
     gates reads, so turning it on alone would start sharing their data with
     no v2 copy, no v2 consent row and no new tick. That would be an Art. 9
     gap (see the consent-copy draft, "Consent version").
   - What it does, once, in one transaction:
     - sets `sleep = false` (and `updated_at = now()`) on every
       `coach_data_sharing_areas` row where `sleep = true`;
     - for each relationship it changed, appends one `data_sharing_consents`
       row: `action = 'grant'`, `consent_version = 'v1-2026-07'` (the version
       the remaining areas were agreed under), the new
       `source = 'sleep_area_reset'`, and `areas` set to the row's areas after
       the change (Sleep off). It records that Sleep was cleared, while the
       other areas stay granted as before.
   - Idempotent: a second run finds no `sleep = true` rows, so it changes
     nothing and writes no consent rows.
   - After it runs, no stored Sleep tick predates the v2 copy. On its own, it
     does **not** stop new v1 ticks: step 3 is also needed.
   - It **must ship as a reviewed migration in the release PR**, written
     idempotently like the repo's other migrations, with a rollback note. It
     must apply before the flag is turned on, and must never be run by hand
     against any database. The release PR also adds `sleep_area_reset` to the
     server's `ConsentSource` type.
3. **Required, in the release PR: refuse Sleep from apps that showed the v1
   copy** _(confirmed by Brad, 8 Dec 2026)_: the consent-version gate below, not the
   minimum-app-version alternative.
   - Why: app builds from #636 still show a live Sleep row under the v1 copy.
     Once the flag is on, the server would accept their Sleep ticks:
     - invite accept, code redeem and personal code
       (`trainersRespondToRequestHandler.ts`, `trainersAcceptInviteCodeHandler.ts`,
       `acceptPersonalCode.ts`) only check that `consentVersion` is not empty.
       They would store `sleep = true` and log `v1-2026-07`;
     - the Coach-tab PUT (`clientSharingHandlers.ts`) carries no version, and
       the server stamps its own `CONSENT_VERSION`. After the bump in step 4, a
       tick made under the v1 copy would be logged as `v2-2026-12`.
   - Server change, on **every** write path that stores areas:
     - store `sleep` as off unless the request's `consentVersion` is
       `v2-2026-12` or later (compare the version, not just its presence);
     - the Coach-tab PUT starts carrying the client's `consentVersion`, which
       the server logs instead of its own constant. A PUT without one, or with
       an older one, keeps Sleep off. The other areas are saved as sent;
     - tests for each path: a v1 or missing version with Sleep ticked stores
       and logs Sleep off; v2 stores and logs it on.
   - Not chosen (Brad, 8 Dec 2026): a minimum-app-version gate. The server
     refuses area writes, or forces Sleep off, from builds older than the
     first build with the v2 copy. This is simpler to explain but depends on a
     reliable app-version header on these calls. It also blocks old builds from
     changing their other areas, unless it only forces Sleep off.
   - Today's code is safe without this: the release flag forces Sleep off on
     every write while it is off. The gap opens only when the flag flips.
4. Bump `CONSENT_VERSION` on the server and in the app together. The value
   is `v2-2026-12` _(confirmed by Brad, 8 Dec 2026)_. See the consent-copy draft for which athletes are
   asked again.
5. Update the privacy page (`packages/web/src/pages/Privacy.tsx`) and the
   in-app privacy policy with the approved wording.
6. Replace the "is never shared" line in the email-invite consent sheet
   (`DataSharingConsentSheet`) with the approved copy.
7. Only after steps 2 and 3 have shipped and step 2 has applied: set `COACH_SLEEP_SHARING_ENABLED=true` on
   the core API (this needs an infra change to pass it through) and set
   `SLEEP_AREA_ENABLED = true` in the app.
8. Ship the coach screens that show sleep, or "Not shared", in PER-225 (coach
   web) and PER-193 (coach iPhone).

## 8. Points found while drafting (for Brad)

- **Steps.** PR A put steps under "Habits and steps", which is on by default in
  the legacy and backfill set. The live privacy page and the email-invite
  consent sheet still say steps are "never shared". Today a coach sees the
  steps habit and its daily completions. This is outside PR B's scope, but the
  privacy-notice draft in this folder words steps under Habits and steps, so
  that the steps wording can be corrected at the same release. _(confirmed by Brad, 8 Dec 2026)_:
  steps are worded under Habits and steps, as the privacy-notice draft words them.
- **Manual sleep.** The athlete's manual sleep quick-log is covered by the Sleep
  and heart data area, not only Health app data. This draft treats all sleep
  nights as health data, which is the more protective reading. _(confirmed by Brad, 8 Dec 2026)_:
  manual sleep counts as health data.
