# Consent copy for the Sleep and heart data area (PER-212)

**Signed off by Brad, 8 Dec 2026.** Every point marked for confirmation was signed off as
written; each is marked below with the option chosen. Not legal advice.
PER-239 PR 1 ships the email-invite sheet line, the `v2-2026-12` version, the
Sleep reset and the server version gate. The app still hides the Sleep row
(`SLEEP_AREA_ENABLED = false`) and the server still reads Sleep as not shared
(`COACH_SLEEP_SHARING_ENABLED` unset) until PER-239 PR 2. The row help line
and the line under the rows are not in the app yet.
**Date:** 6 Dec 2026, signed off 8 Dec 2026 · **Consent version:**
`v2-2026-12`

**22 Dec 2026 (PER-242):** the athlete Coach tab is now Train › Plan, so the app says
"in Train › Plan" and "from Train › Plan" where this copy says "your Coach tab". Approved
by Brad. Only the place name changed, not what is shared, with whom, or how to stop, so
the version stays `v2-2026-12` (LEGAL_GUIDANCE.md, Decision 3) and nobody is asked again.
The wording below is kept as it was signed off.

## Where the athlete sees it

1. **Invite (canvas C11j):** the "{coach} can see" rows, then the separate
   "I agree to share this with {coach}." tick. That tick is never pre-ticked
   and gates "Accept and start".
2. **Coach tab:** "{coach} can see", the same rows, then Save.

The row label stays as the canvas has it: **"Sleep and heart data"**. The row
starts unticked, as every row does.

## Proposed copy

**Row label (unchanged):**

> Sleep and heart data

**Help line under the row, shown when the row is ticked** (one line, the same
style as the rows' secondary text):

> {Coach} sees how long you slept each night, and your resting heart rate, for
> the last four weeks.

**Line under the rows, on both screens** (replaces the old "never shared"
line; matches the Coach tab's existing "{Coach} sees only what's ticked."):

> {Coach} sees only what's ticked. Sleep, heart and body data is health data:
> we share it only with your consent, and you can change this any time on your
> Coach tab.

**Consent tick (invite, unchanged wording, never pre-ticked):**

> I agree to share this with {Coach}.

**Privacy link (unchanged):**

> Read our Privacy Policy

**Email-invite consent sheet (`DataSharingConsentSheet`):** today it says "Your
raw Apple Health or Health Connect data — sleep, heart rate, steps — is never
shared." That sheet sends no areas and gets the legacy set (Sleep off). At
release, replace that line with:

> Sleep and heart data is not shared unless you turn it on later from your
> Coach tab.

_(confirmed by Brad, 8 Dec 2026)_ Also fix the steps wording there, because steps are under
Habits and steps (see the DPIA addendum, section 8). Worded as the
privacy-notice draft words it: "your goals, your habits and your daily steps".

## Why this wording

- **Specific:** names the coach, the area and the actual data (nightly sleep,
  resting heart rate, four weeks).
- **Informed:** says that it is health data, and how to change it.
- **Affirmative:** an unticked row plus the never-pre-ticked "I agree" tick.
- **Withdrawable:** says where to change it. It takes effect on the next read.

## Consent version

- Bump `CONSENT_VERSION` from `v1-2026-07` to `v2-2026-12` on the server
  (`microservices/core/src/application/relationships/consent.ts`) and in the
  app (`packages/mobile/src/domain/models/consent.ts`) together, at release.
  The bump rule in `../LEGAL_GUIDANCE.md` § 2 Decision 3 is: "you add a new
  data category a coach can see".
- **Sleep ticked under the PR A copy is not valid consent for this release.**
  PR A (#636) showed a live Sleep row from 5 Dec 2026 until PR B (#644) hid
  it. Athletes who ticked it then agreed under the `v1-2026-07` copy, which
  still said sleep and heart rate are "never shared". Their stored choice
  (`coach_data_sharing_areas.sleep = true`) therefore does not meet the Art.
  9(2)(a) test for this processing: it was not informed by the v2 copy, and
  no `v2-2026-12` consent row exists for it. The release flag only changes
  how Sleep is **read** while it is off. It does not change what is stored,
  so flipping the flag alone would turn those stored ticks into live sharing.
  The DPIA addendum's release checklist (section 7, step 2) therefore requires
  a one-time data step that clears every stored Sleep tick **before** the flag
  is turned on.
- **Who is asked again** _(confirmed by Brad, 8 Dec 2026)_: **nobody is asked again for the
  areas they already have**, as proposed, on these conditions:
  - Only after the reset step above has run is Sleep off on every
    relationship: backfill, legacy, every invite while the flag is off, and
    every row ticked under the PR A copy.
  - The server also accepts a Sleep tick only from an app that sends
    `consentVersion` `v2-2026-12` or later, on every write path, including
    the Coach-tab PUT, which starts carrying the version (DPIA section 7,
    step 3, _(confirmed by Brad, 8 Dec 2026)_). Without that, app builds still showing the v1
    copy could store new Sleep ticks after release.
  - With both in place, Sleep turns on only through a new tick under the v2
    copy, on the invite or the Coach tab. Each such tick writes a new consent
    row with `v2-2026-12` and the areas.
  - Existing consent rows keep `v1-2026-07` for the other areas they cover.
  - Athletes whose Sleep tick was cleared are not told it was on. Telling
    them, for example in the release notes, is optional _(confirmed by Brad, 8 Dec 2026)_;
    they are not told in this release.

## Not changed by this draft

- The other five rows and their labels (PR A, canvas C11j and C7g).
- The "I agree" tick stays as it is (UK GDPR Art. 9(2)(a), Brad 23 Nov and 3 Dec).
