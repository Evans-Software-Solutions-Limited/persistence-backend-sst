# DRAFT: consent copy for the Sleep and heart data area (PER-212)

**Status: DRAFT. Needs Brad's sign-off. Not legal advice. Not wired into the
app.** The app hides the Sleep row (`SLEEP_AREA_ENABLED = false`) and the
server stores Sleep as off (`COACH_SLEEP_SHARING_ENABLED` unset) until this is
signed off.
**Date:** 6 Dec 2026 · **Proposed consent version:** `v2-2026-12`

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

_[confirm]_ Also fix the steps wording there, because steps are under Habits
and steps (see the DPIA addendum, section 8).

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
- **Who is asked again** _[confirm]_: proposed **nobody is asked again for the
  areas they already have**. Sleep is off for every existing relationship
  (backfill, legacy and every invite while the flag is off). It turns on only
  through a new tick on the Coach tab, which writes a new consent row with
  `v2-2026-12` and the areas. Existing rows keep `v1-2026-07` for the areas
  they cover.

## Not changed by this draft

- The other five rows and their labels (PR A, canvas C11j and C7g).
- The "I agree" tick stays as it is (UK GDPR Art. 9(2)(a), Brad 23 Nov and 3 Dec).
