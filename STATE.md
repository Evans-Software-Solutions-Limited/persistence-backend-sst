# Project memory · persistence-backend-sst

### 2026-12-31 — One-off thank-you email from Brad (no ticket)

**Branch `chore/thank-you-email-sender`; the photo is separate, PR [#839](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/839).** Nothing sent yet: Brad approves the count first.

- **How it runs.** Workflow "Thank-you email (one-off)" (by hand, `main` only): `dry-run`, `test`, `send`, `results`. The production keys stay in GitHub; logs show counts only. `send` needs the approved count and "send it", and gives Resend each email to hold until 18:00 on 1 Jan 2027 (`sendEmail` gained `scheduledAt`).
- **No repeats.** One idempotency key per inbox (Resend keeps them 24 hours), and `send` only works in the 24 hours before the send time; it refuses from 17:55 that day for good.
- **Who.** Confirmed, not deleted, not declined or unsubscribed, not a company address, one per mailbox (`mailboxKey`). It uses `sendEmail`, not `sendMarketingEmail`, at Brad's request, and changes no contact or marketing choice.
- **Fixed on the day.** The first dry run got a 503 (`PGRST002`): it read `profiles` and the email choices through Supabase's Data API, which is off on purpose. It now reads them over `DATABASE_URL`. Accounts still come from the Auth API.
- **Apple relay.** Brad confirmed on 31 Dec that the sender is registered with Apple, so everyone stays in. About a third of recipients are Apple private addresses. `leave_out_apple` skips them.
- **Moved to New Year's Day.** The 31 Dec slot passed without approval, so nobody but Brad (test) was emailed. The dated wording changed to suit. Brad's test landed in Outlook's junk; the likely cause is the sending subdomain, verified only on 29 Dec (not confirmed from headers). Brad chose to keep that sender.
- **Afterwards.** Delete the workflow, `scripts/thank-you-email` and its test.

### 2026-12-30 — UK subscription rules: draft wording, and coaches can cancel a card plan on the website (no ticket yet)

**Branch `feat/uk-subscription-rights`, not merged.** Prompted by the UK subscription rules in force from 1 January 2027 (SI 2026/1275): new consumer contracts only, not business customers. **All wording is a draft for Brad's solicitor.**

- **Cancel plan.** `GET /subscriptions/me/management` now returns `webPlan` (`id`, `periodEndsAt`, `cancelled`, `pastDue`) beside `data` for a live plan whose external id starts `sub_`. It is a sibling, not inside `data`, because older pages treat any `data` as a store link. The You page shows when the plan renews and a Cancel plan button; it calls the existing `POST /subscriptions/:id/cancel` (ends at the period end).
- **`/coach/cancel`** does the same outside `CoachLayout`. A coach whose card failed (`past_due`) loses coach access and is sent to Pricing, so they can't open You while Stripe may still take the payment. Terms, Support and that Pricing note link to it; signed-out visitors go through `/coach/login?next=cancel`. An emailed sign-in link comes back to plain `/coach/callback`, as for the sign-up, so `rememberSignInReturn` keeps the cancel page in the same browser note. It uses the shared `AuthPage` frame, like sign-in and checkout. A failed plan read is now a 500, not `null`, so that page never tells a paying coach there is nothing to cancel.
- **Idempotency key.** The page sends its own: the server's fallback key never changes, so Stripe would answer a second cancel from its cache. A new key is made after `subscription_cancel_failed`, because Stripe also replays failures.
- **Wording.** UK 14-day rights on the app's plans screen (store plans only) and the web coach checkout; both Terms pages (30 December 2026, now with a UK consumers section; keep `Terms.tsx` and `TermsOfServicePresenter.tsx` in step); the Support cancel answer. Trials are off and a test keeps "trial" off the plans screen, so trials are only in the Terms.
- **Not built.** Reminder, cooling-off and cancellation-confirmation emails; refunds in the product (people email us). The app's Manage button still opens the app store for a card-billed coach.
- **Access ends when Stripe ends the plan.** `subscriptionDeleted.ts` now writes `expires_at` from Stripe's `ended_at`; before, it wrote the end of the paid period even when Stripe ended the plan at once. This also covers a plan Stripe ends after failed payments. A period-end cancel still runs to the period end. The shared status mapping, `resolveExpiresAt` and `scripts/reconcile-stripe.ts` follow the same rule, so the drift check doesn't flag such a plan and the repair script can't give its access back. When a failed plan change can't be rolled back because Stripe or the database didn't answer, `subscriptionUpdated.ts` now throws so Stripe retries, instead of saving half a rollback. A retry can't help when the original is gone from Stripe or the user already has another live plan, so those still point the row back at the original. **A refund alone does not end access:** `chargeRefunded.ts` only alerts for a subscription, so for a UK refund cancel the plan immediately in Stripe as well as refunding it. Rows ended before this change are not corrected.
- **No card trial.** `POST /subscriptions` still gave any coach plan a 14-day Stripe trial for `use_trial: true`, once per account, so new accounts on email aliases could repeat it. No screen offered it. Removed; `use_trial` is accepted and ignored. **Before any trial returns** it needs a limit an alias can't get round: one per payment card (Stripe's card fingerprint) for web, Apple's and Google's own per-store-account limit in the app. Email matching (dropping `+tags`) is at most an extra signal. `has_used_trainer_trial` and the `isEligibleFor…Trial` fields in `GET /subscriptions/me` are left in place but nothing sets the flag now.
- **Not fixed: `POST /subscriptions` and paid plans.** It creates the plan as `default_incomplete` but only returns a `client_secret` for `requires_action`, so an unpaid plan would probably come back as a success with status `pending` and no way to pay. Not checked against Stripe. No screen uses this route (web coaches use Stripe Checkout, the app uses the stores); fix it before one does.
- **Voucher aliases.** One business voucher per person per batch now counts email aliases: `mailboxKey` in `voucherRules.ts` drops `+tags`, and for Gmail also dots and googlemail.com. It is only for comparing; mail and eligibility use the address as typed. Checked at preflight, prepare and redeem, and in the redeem lock. Two codes an admin assigned by name to different aliases both still work. Aliases an email provider keeps to itself (a second name for one inbox) can't be detected. Production had no plus-addresses on 30 Dec 2026, so no data needed changing.
- **Checks.** Mobile (17,260), i18n and the touched core and web suites, lint, prettier and `i18n:check-english` pass; the local Inspector Brad findings are fixed. The web typecheck, production build and 36 web tests (coach library and meal plans) fail on this Mac before and after, from file-name case clashes on disk; CI is the check for those. Nothing was run against real Stripe.

### 2026-12-30 — Coach website: the confirm-email link opened a blank tab (found testing [PER-266](https://linear.app/evans-software-solutions/issue/PER-266); no ticket of its own)

**Branch `fix/coach-confirm-return`.** Website only.

- **What happened.** Brad made a coach account on production at 18:19 UTC. The join form asked Supabase to return to `https://persistence.evans-software-solutions.com/coach/callback?next=join`; the emailed link carried `redirect_to=persistencemobile://auth/callback` (production Supabase logs). Supabase uses its Site URL when the address asked for is not on its allowed list, and the listed `/coach/callback` has no query. The account was confirmed, but a computer shows a blank tab and the new coach is neither signed in nor taken on to pay.
- **Fix.** The join form and the sign-in page's magic link now ask for plain `/coach/callback`. "This is a sign-up" is kept in `localStorage` (`persistence.coach.joinReturn`, a time, good for 24 hours; `rememberJoinReturn` / `forgetJoinReturn` / `afterCallback` in `packages/web/src/lib/coachPlans.ts`). `localStorage`, not `sessionStorage`, because the link opens in a new tab. A link asked for outside the sign-up, or a password sign-in, clears it. A link already sent with `?next=join` is still honoured.
- **Confirm links need no note.** `parseCallbackHash` now reports `signup` from the link's own `type=signup`, and the callback sends that to the sign-up on any device. The note only matters for the sign-up's magic link, and is written or cleared only after the request succeeds (local Inspector Brad, 🟡 and 🟢 on `9ce74276`).
- **Limits.** A sign-up magic link opened in a different browser signs in and opens Today, not the sign-up. `type=signup` on a real production link is documented in the repo but not yet seen on one. Brad says he has also changed the production Supabase settings himself on 30 Dec 2026; I have not seen them (dashboard not signed in here), and staging's project is not visible to me.
- **Also found, not changed.** (1) Production's "Confirm signup" email is an old plain template, not `supabase/templates/confirmation.html`; templates are pasted by hand. (2) Outlook's link scanner opened the same single-use link 14 seconds after Brad; had it been first, he would have seen "expired".
- **Checks.** Ten coach test files for the join form, sign-in, callback, password reset, email choice and auth API (162 tests), lint, prettier, `i18n:check-english` and `colours:check` pass; local Inspector Brad clean @ `028b863a`. On this Mac the web typecheck and 36 tests in six coach library and meal-plan files fail as they do on `main` (file names that differ only by letter case); CI is the check for those. Not tried against a real sign-up: that needs a new address after release.

### 2026-12-30 — Website: readable sign-up success message; `/updates` in the site layout ([PER-266](https://linear.app/evans-software-solutions/issue/PER-266))

**Branch `fix/lead-success-contrast`.** Website only.

- **Success message.** `.mkt .lead-success` was `--m-paper` text on `--m-success-t`: 1.6:1 in dark mode. It is now `--m-success-dim` behind a 1px `--m-success` border with text in a new token, `--m-success-on-dim` (`#0e6243` light, `#5fd9a6` dark): 5.8:1 light and 9.3:1 dark on the page background all three forms sit on. `--m-success-t` on the tint only reaches 3.9:1 in light, hence the token. Words unchanged.
- **`/updates`.** Now inside `MarketingLayout` (site header, footer, cookie and app banners) with the shared `.ph` hero, at Brad's request on 30 Dec 2026; canvas frame 8d drew it bare. The page's own wordmark and "Get the app" link went, since the header has both.
- **Not double opt-in.** A website sign-up is subscribed as soon as the box is ticked and the form sent (`recordWebsiteSignUp`); no confirmation email exists. Brad has not asked for one.
- **Checks.** Web page and marketing tests (1,161), lint, prettier, `i18n:check-english`, `colours:check` pass. Seen in a browser in light and dark, phone and desktop, with the success state injected into the page (not by a real submit).

### 2026-12-30 — App: email opt-in, one pop-up design, quick actions that show what you logged; paid web forms ([PER-266](https://linear.app/evans-software-solutions/issue/PER-266), everything left on the ticket in one PR)

**PR [#832](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/832), branch `feat/per-266-shared-pop-up`.** Mobile, plus the paid web forms (website and one core endpoint), added after Brad confirmed the opt-out wording on 30 Dec. Brad asked for the ticket's remaining PRs to land as one. Nothing here was run on a phone or simulator (no Xcode on this Mac): the device check is a staging OTA.

- **Shared pop-up.** `showPopUp(title, body?, buttons?, options?)` in `src/ui/components/foundation/popUpQueue.ts` takes the same arguments as `Alert.alert`; `<PopUpHost>` at the root (`app/_layout.tsx`, outside `AppProviders`) draws one at a time from a queue. iPhone uses `FullWindowOverlay`, Android a `Modal`. With no host mounted it falls back to the system alert, which is why older tests that spy on `Alert.alert` still pass. Tapping outside or Android back presses the safe answer (a `style: "cancel"` button, or a lone plain button) or does nothing; `dismissible: false` turns that off. Buttons that return a promise keep the pop-up open and locked (`busyText`).
- **Every pop-up moved.** All 117 `Alert.alert` calls (52 files) and the hand-built End workout, Discard workout and Sign out dialogs now use it. Words unchanged. Lint rule `pop-ups/no-system-alert` (`eslint-rules/no-system-alert.js`) blocks importing `Alert` in `src/**` and `app/**` outside tests. `CancelSubscriptionModal` is **not** moved: it has a warning icon and a tinted box the shared design has no frame for.
- **Forced update.** `AppUpdateGate` renders the pop-up directly on the plain page colour, one button, no outside tap or back. Every rule is kept (never during a workout, let people in when the server doesn't answer, ask again on return, store fails to open).
- **Email updates in the app.** Optional, unticked box on the email sign-up form; a one-time question on athlete Home (canvas 3a for accounts made before 29 Dec 2026, 3b after); a switch in Privacy Settings. Answers go to `PUT /me/email-updates` with surface and wording. An answer given before there is a session is held on the phone per address and sent once that address is signed in; it is never sent while a different account is signed in (`setSignedInEmail`), and one held under wording the app no longer shows is dropped. `profiles.marketing_consent` is not read or written.
- **Quick actions and Resume.** After a successful save started from quick actions the app goes to where the entry shows (`src/ui/navigation/showLogged.ts`); logs started elsewhere, cancels and failed saves don't move the user. "Resume workout?" opens the workout.
- **Paid web forms.** Coach plan sign-up, founding access and Blue Light Card show "We'll email you product updates, tips and offers…" with an unticked "Don't email me these" (canvas 4a–5b); voucher redemption shows the ordinary unticked opt-in box. The choice is kept in `sessionStorage` (`packages/web/src/lib/emailChoice.ts`), stamped with the account once signed in, and sent to `PUT /me/email-updates` only when the checkout reports `completed` (or the voucher is redeemed), with retries. Anyone who reaches the pay step without having been shown the box sees it there. Server: the endpoint now takes `coach_sign_up`, `founding_checkout`, `blc_checkout` and `voucher_redeem`; a soft opt-in only ever starts a subscription for an address with no answer at all (`onlyIfUnanswered` in `recordEmailAnswer`), so it never overturns a no or an unsubscribe. The server does not check that a purchase happened: a hand-made request can record a soft opt-in for the caller's own confirmed address only. The Blue Light Card offer page is parked (`App.tsx` redirects it to `/pricing`), so its box is built but unreachable. Founding and Blue Light Card text is English only, like the rest of those pages. Known limit: a tick made before an emailed link that opens in a new tab is lost; the box is shown again, unticked, before paying.
- **Open decisions for Brad.** (1) An existing account with no answer on record that buys a plan and leaves the box unticked gets the soft opt-in. (2) `CancelSubscriptionModal` as above. (3) Email choices made without a frame: an unticked sign-up box records "no" only when nothing is on record; closing the question without answering is remembered per phone, not per account; coach Today doesn't show it; if iOS hasn't been asked about tracking at app start, the question waits for another session. (4) A lone "OK" that goes back ("Request sent", "Subscription cancelled") now also does so on an outside tap.
- **Known gaps.** iPhone: a system `Modal` opened after a pop-up can still cover it; VoiceOver focus only returns to the opener where `returnFocusTo` is passed. German for the new strings needs a native read.
- **Checks.** Mobile and core suites, lint, prettier, `i18n:check-english`, `colours:check` pass; local Inspector Brad sweeps in the PR. On this Mac the web typecheck and 36 web tests (coach library and meal plans) fail before and after this change, from file-name case clashes on disk; CI is the check for those. Nothing was run against real Resend or Stripe.

### 2026-12-29 — Marketing email: website form, `/updates` page and unsubscribe ([PER-266](https://linear.app/evans-software-solutions/issue/PER-266), PR 2 of 8)

**PR [#831](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/831), merged 29 Dec 2026 as `592225d9`.** Website plus core API. Still no email is sent by this change, and nothing calls `sendMarketingEmail` yet.

- **Form.** Home's Android notify list is now "Get Persistence updates" (canvas 8a–8c), shown under the store buttons whatever the stores are doing. `/updates` (8d) is the same form on a page of its own for posts and bios; `/updates?c=ig` saves the campaign when `c` is one of the site's slugs. `WaitlistForm` uses react-hook-form; the box starts unticked and must be ticked.
- **A website yes is a consent record.** `POST /leads/waitlist` now writes through `recordWebsiteSignUp` (surface `website_form` or `website_updates_page`, campaign, wording `box-1`), then pushes to Resend. The page must send the wording it showed or nothing is saved (409 `consent_wording_changed`): change `UPDATES_WORDING` in `LeadForms.tsx` and `surfaces.ts` together. The form never re-subscribes an address that unsubscribed: it answers the same and changes nothing; that person uses their link or the app. No double opt-in, as before.
- **Unsubscribe.** Migration `20261230090000_email_marketing_unsubscribe_token` (with rollback) gives every row a random `unsubscribe_token`. `POST /email-updates/unsubscribe` and `/resubscribe` take it (no sign-in, 20 a minute per IP); `/unsubscribe?token=…` on the website calls them (canvas 6a–6c) and is mounted outside the marketing tree, so no pixel sees the token. Resubscribe is refused for a deleted account. Unsubscribing allows 600 a minute per IP (a mail provider's one-click requests share addresses); resubscribing 20.
- **`sendMarketingEmail`** now builds the footer itself (canvas frame 7: why you get this + Unsubscribe, en and de), adds `List-Unsubscribe` one-click headers, sends from `updates@noreply.…` with Reply-To `admin@…`, and refuses to send when it cannot build an unsubscribe link (`WEB_ORIGIN` / `CORE_API_ORIGIN` missing). `CORE_API_ORIGIN` is new on the API function only, not the scheduler cron.
- **Resend webhook.** `POST /resend/webhook` (Svix signature, `RESEND_WEBHOOK_SECRET`, SST secret `ResendWebhookSecret`). It only ever turns email off: `email.complained` withdraws the recipient unless they answered after the complaint; `contact.updated` with `unsubscribed: true` (Resend's own unsubscribe link in a Broadcast) is applied only when our row is subscribed and Resend still says unsubscribed when asked; while a change of ours is waiting to sync only an event made after the person's answer counts, and while a push is in flight it answers 503 so Resend sends it again. `resend_off_sent_at` (same migration) lets it recognise the echo of our own "off" push when someone turns updates off and straight back on. **Until Brad creates the webhook in Resend and sets the secret on both GitHub environments the route answers 503**, and an unsubscribe made through a Broadcast's own link reaches Resend but not our record.
- **The public form never overwrites someone's own unsubscribe at Resend.** Resend's `unsubscribed` flag is global and is also where a Broadcast's own unsubscribe link is kept, including for people we hold no row for (coach enquirers). `setMarketingContact` now reads the contact before writing anything, and clears that flag only for a yes whose giver proved the address is theirs (`provesOwnership` in `surfaces.ts`: the app, or their own resubscribe link). For any other yes it changes nothing and `pushToResend` withdraws the yes in our record (`withdrawn`, surface `resend_webhook`). This holds with or without the webhook. **A paid sign-up (PRs to come) is not on that list yet:** decide there whether a checkout proves the address. A proved yes over a form yes that is still waiting to sync takes the row over (`recordEmailAnswer`), and the app's PUT asks for a confirmed address for any yes that doesn't already rest on proof. The website form also refuses a deleted account's address.
- **Privacy policy**, both copies (website and in-app), dated 29 December 2026: marketing email for app users, the record we keep, and the suppression record after unsubscribing; Resend added to the in-app list of processors.
- **Not done / not checked.** Nothing was run against real Resend (webhook payload shapes are from Resend's docs; the duplicate-contact reply is still untested). The waitlist import planned for this PR was dropped: the Athletes segment had 0 contacts. Staging and Production share one Resend account; staging is meant to point at the empty General segment through its own `RESEND_ATHLETES_AUDIENCE_ID`.

### 2026-12-29 — Marketing email: the consent record, its API and the Resend list ([PER-266](https://linear.app/evans-software-solutions/issue/PER-266), PR 1 of 8)

**PR [#829](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/829), branch `feat/per-266-email-consent-record`, merged 29 Dec 2026 as `37bfb0b8`.** Backend plus one admin panel. No email is sent by this change, and nothing calls `sendMarketingEmail` yet.

- **Record.** Migration `20261229180000_email_marketing_consent` (with rollback): `email_marketing_consent_events` is the append-only history (email, account if any, grant / decline / withdraw, basis, wording version, surface, campaign, time); `email_marketing_subscriptions` is the current state, one row per email, with `sync_needed_at` for Resend. Keyed by email so a website sign-up needs no account and an unsubscribe outlives a purged account. Server-only, RLS on.
- **One way in, one way out.** Every answer goes through `recordEmailAnswer` (`emailUpdates/emailConsent.ts`); every send decision asks `emailRefusal`. `emailUpdates/surfaces.ts` says which surface is opt-in and which is opt-out (only `coach_sign_up`, `founding_checkout`, `blc_checkout`) and names the wording version. Change the approach for a surface there and nowhere else.
- **API.** `GET` / `PUT /me/email-updates`, account and email from the token only. A yes must name the wording the app showed, and any yes that starts a subscription needs an account whose address Supabase has confirmed. A website row is linked to an account only on the same proof (`claimForAccount`). `GET /admin/marketing/email-list` gives counts, never addresses, and the admin Marketing page shows them.
- **Resend.** `setMarketingContact` copies one address's state to the list. One push per address at a time (`sync_lease_until`), and the mark is cleared only for the `sync_version` that was sent, so a slow "subscribed" can never land after a later "unsubscribed" and stay. `pushToResend` never throws. The list is the existing Athletes audience (`getResendUpdatesSegmentId`), so the old waitlist stays on it. A request pushes its own change; the coach scheduler's `email_list_sync` job retries the rest every 15 minutes, 60 s at most. The cron now has `RESEND_ATHLETES_AUDIENCE_ID`.
- **Deleting an account** withdraws its yes and unsubscribes it, three times over: at deletion (best effort), from the scheduler every 15 minutes (`withdrawDeletedAccounts`), and inside the purge's transaction before the profile goes. Restoring the account does not bring it back. A linked row answers for its own account only; `profiles.email` is the user's to edit and is never proof.
- **No address in logs.** A Drizzle error's message is the query with its parameters. Every route and job here goes through `withoutAddressInErrors`.
- `profiles.marketing_consent` is never read or written here; a test holds that.

**Rule learned:** in a CHECK, `basis IN (...)` is NULL for a NULL basis and Postgres lets NULL through. Write `basis IS NOT NULL AND basis IN (...)`. The first version of this migration accepted a yes with no basis; the test caught it.

**Checks (Mac):** prettier, lint, `i18n:check-english` pass. Core: typecheck clean, 10,663 of 10,663 tests pass, new files at 92% branches or better. Web: the admin tests pass (40 of 40); web typecheck/build and the same 36 coach tests fail on this Mac from the case-only filename clashes, with or without this change.

**Not done / not verified:**
- Nothing run against real Resend. Two things rest on Resend's docs being read correctly and must be checked on staging: what Resend answers when a contact already exists, and `POST /contacts/{email}/segments/{id}`.
- Checked in Resend's dashboard on 29 Dec: the Athletes segment has 0 contacts and the whole account has 1 (Brad, in Coaches), so there is no waitlist to import.
- The Resend account has one Athletes segment, so staging and production almost certainly share its id (secret values not read). If so, staging tests add contacts to the real list; a staging segment is needed first.
- Update emails send from `updates@noreply.evans-software-solutions.com`, the subdomain verified in Resend (Brad, 29 Dec). Resend's docs confirm adding a contact to a segment by email; its answer for a contact that already exists is still untested.
- An account that changes its email keeps its row under the old address.
- A website sign-up no account has claimed can be suppressed by someone who puts that address on their own profile and deletes their account. It only ever stops email. Closing it means revoking client `UPDATE (email)` on `profiles`.
- `emailRefusal` matches unlinked rows with `lower(btrim(profiles.email))`, which scans `profiles`. Add an index on that expression before a per-recipient campaign calls it.
- German wording arrives with the screens (PR 4); the versions in `surfaces.ts` name the canvas text.
- PR 2 still to do: website form, `/leads/waitlist` saving source and wording, unsubscribe page and footer, Resend webhook, privacy policy.

### 2026-12-29 — Partner invites are a web link, pages opened by a link clear the status bar, Compare photos follows light mode ([PER-265](https://linear.app/evans-software-solutions/issue/PER-265))

**Same branch as the entry below (`fix/partner-link-opens-and-honest-errors`), nothing committed.** Four things Brad reported from his phone on 29 Dec.

- **Partner link.** Share and Copy link now give `https://persistence.evans-software-solutions.com/partner?code=…` (staging app: the staging site; a dev build keeps its own-scheme link). `partnerWebLink` in `domain/services/partnerLink.ts` picks the site by the build's scheme; `adapters/together/partnerInviteLink.ts` is what containers call. Share sends "Become my training partner on Persistence: <link>" (en + de). The site has a new page, `packages/web/src/pages/PartnerInvite.tsx` at `/partner`: a button that opens `<scheme>://together/partners?code=…` (Android: an intent link with the store as fallback), a store link, and no automatic redirect. The QR still holds the bare code. `partnerCodeFrom` reads the site's link and a whole pasted message.
- **Own link.** Brad's screenshot was most likely his own link opened on his own phone: the server answers 403 for a person's own code and the app showed "unavailable or expired". The app now compares with the code it kept and says "This is your own link…" without asking the server. An opened link waits for the kept code to be read first.
- **Safe area.** `together/sent-workouts/sent/[id]` is an ordinary push but draws pages written for the `history-workout` modal, which switched the top inset off on iPhone. `ScreenShell` now measures instead of assuming: `topInset="card"`, and `template="sheet" card`, pad the top on iPhone only when the page is too tall to sit below the status bar. That also covers any modal route opened with nothing under it. `TogetherStart`/`TogetherJoin` gate pages had `paddingTop` overridden by a later `padding`; reordered.
- **Compare photos** (athlete and coach) no longer sits in `<StayDark>`; `PhotoComparePresenter` takes its colours from the palette. Side by side stays dark (two photos on black). `bun run screens --only=gap-photo-compare`: dark pixels identical, 0 still dark in light.

- **Inspector Brad (local), four sweeps, last one clean.** What it changed: a lookup's message is its own state (`lookupError`), so a list reload can't wipe it; the list reload a lookup turned away during its retry wait runs when the lookup lets go (`reloadWanted`, `load(false, true)` keeps the line on screen); the code leaves the address once an opened link is answered, through the screen's own `useNavigation().setParams`, so the same link can be opened again; "unavailable or expired" only for `not_found`/404 (`partnerCodeGone`, also in `useAddPartner`); `/partner` renders outside the marketing tree with a `no-referrer` tag, so no pixel or affiliate tag sees the code; an iPad (Macintosh user agent with a touch screen) gets the open and App Store links; Side by side sets the light status bar.

**Rule learned:** don't clear a route param in an effect on mount. Every screen mounts signed out first (`useAuth` starts at `null`) and mounts again when the session is read, so the second mount finds nothing. Clear it after the work it carried is done.

**Rule learned:** never decide a top inset from `Platform.OS` and the route's `presentation`; a modal route with nothing under it is drawn full screen.

**Checks (Mac):** prettier, lint, `i18n:check-english`, `colours:check` pass. Mobile jest: all pass after rebasing onto #827. Web typecheck/build and 36 web tests fail on this Mac with or without these changes: `MealPlansLibrary.tsx`/`mealPlansLibrary.ts` and `WorkoutBuilder.tsx`/`workoutBuilder.ts` differ only in case.

**Not done / not verified:** nothing run on a phone. The web page must be deployed before an app that shares the new link reaches anyone. A signed-out person who opens the link still lands on Home after signing in. Still dark in light mode by design: photo viewer, Side by side, cameras/scanner; still dark because never converted (PER-261): Recipes library, coach Workout library. `AIFailsafePresenter` uses the native `SafeAreaView` in a full-screen modal, which measured zero elsewhere; not checked on a phone.

### 2026-12-28 — Three coach suites keep passing after 1 January 2027

**Tests written as a 2026 scene now run on a 2026 clock.** The app adds the year to a date from another year (`coachingSince`, the check-in date lines), so 15 tests in `CoachTabContainer`, `ClientCheckInsContainer` and `CoachFormContainer` expecting "Coaching you since August" or "Last done Sun 25 Oct" were due to fail from 1 January 2027. Each of those files now imports `packages/mobile/__tests__/clockIn2026.ts` first: it starts that file's clock at midday on Monday 28 Dec 2026 and lets it run on. Test only. Import it first in any new suite with dated 2026 fixtures.
- Checked with the clock shifted to 1 Jan 2027, 3 Aug 2027 and 30 Dec 2026: 114 of 114 pass. Other suites were not checked on a 2027 clock; a reviewer's shifted run showed 4 more failures (`QuickAddSheetContainer`, `SnapAISheetContainer`, `useRunningWorkout`) that may come from the shift itself and are not traced.

### 2026-12-28 — The coach-tab order test no longer fails early in the week

**`CoachTabContainer.test.tsx` "the coach's message leads…" depended on the weekday.** Its answered check-in was dated three days back, and `isThisWeek` (`athleteForms.service.ts`) moves anything before Monday into Past check-ins, so the row left Plan on Mondays to Wednesdays and the test failed (it turned PR #826's unit check red on Monday 28 Dec). The fixture is now dated today. Test only; no app code changed.

### 2026-12-28 — A failed Together finish no longer fails without a word

**Together finish failures are shown and reported (28 Dec 2026).** In production a host pressed Finish for all on Online session `015126ff`; no close request reached the server and the app showed nothing. `WorkoutRatingContainer` gated its error alert and its submit lock on `isCurrent()`, which is false exactly when the command throws `workout-changed`, so that failure was swallowed and Submit stayed locked. Now only an unmounted screen or a changed account stays quiet; anything else shows the existing "Workout kept on this device" alert, releases the lock, reports through `captureTogetherFinishFailure` (tags `subsystem:together_finish`, mode, reason code) and goes back when the workout it was rating is gone. No new wording.
- Reporting added at every place a finish, end or discard could stop quietly, all tagged `subsystem:together_finish` with `together_finish_reason`. Errors go through `captureTogetherFinishFailure` (rating Submit, End, discard, and the close/cancel calls whose errors were dropped: modes `end`, `end-cancel`, `discard`, `discard-close`, `discard-cancel`). Stops with no error go through `captureTogetherFinishStop` as warnings: `choice-not-current` and `finish-all-not-allowed` (`ActiveSessionContainer.chooseFinish`), `rating-without-workout` and `finish-not-settled` after `TOGETHER_FINISH_REPORT_MS` = 30 s (`WorkoutRatingContainer`), `discard-not-current` (`useDiscardWorkout`). Context is modes, flags and the Together session id only.
- Open: which failure the host's phone actually hit is not proven (no device logs). `chooseFinish` and a finish that never settles are now reported but still show the athlete nothing; a message there needs new wording in every language. The two reports in `ActiveSessionContainer.onConfirmEnd` have no test.
- Inspector Brad (local) found that releasing the submit lock after a successful empty finish re-rendered the screen with no workout, which sent a second "go back" after `dismissAll` and a false report. The lock now stays on once the screen has navigated away (`leaving`). A failure after the athlete leaves a hung finish is now reported; the reason tag is a code or "other", never a sentence.
- The session was ended in production by setting `together_sessions.expires_at` to now (the server's own expiry path).
- Checks: mobile typecheck and lint clean; full mobile suite passes except `CoachTabContainer.test.tsx` "the coach's message leads…", which this change does not touch. Not tried on a phone.
### 2026-12-28 — A partner's link opens on an open screen, and a failed lookup isn't called expired ([PER-265](https://linear.app/evans-software-solutions/issue/PER-265))

**PER-265: partner links (mobile only, no screen or wording changes).** `TogetherPartnersContainer` read `?code=` once at mount, so a link opened with Training partners already on screen did nothing; it now follows the param. A lookup that never reached the server (no signal, timeout, session still starting, 5xx at the API edge) showed "unavailable or expired"; it now shows the existing search line, and a link the app was opened with is retried once after `TRANSIENT_RETRY_MS`. Failed lookups report to Sentry as `Together partner-code failed: <code>`. Production on 28 Dec: the friend's account never made a code lookup (no `search` row in `together_rate_limits`) and Brad's code was valid, so the server expired nothing. Still open, waiting on Brad's choice in PER-265: the link is a custom-scheme link (not tappable in most messengers), it is dropped at sign-in, and codes last 7 days. Not run on a phone.

### 2026-12-24 — A reworded text has to change in every language ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#783](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/783))

**Text changes cover every language (PER-242).** `i18n:check-english` fails when English is reworded and another supported language keeps its old text, including text that moved to another key. A translation that is still right needs a reason in `packages/i18n/agreed-translations/<area>.json`, good for one PR. The logic is in `packages/i18n/tools/staleTranslations.ts`, and the how-to is "Changing text" in `packages/i18n/README.md`.

### 2026-12-24 — Start a saved workout from quick actions, and empty Home's rings ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#782](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/782))

**PER-242, quick actions and Home rings (24 Dec 2026).** P's "From a saved workout" opens the workouts inside the panel (`useQuickWorkouts`, `QuickWorkoutsPresenter`) and starts one from there. Library and the panel share `useLibraryWorkouts` and `useStartWorkout`. `useWorkoutLastUsed` orders by last done from what the phone already has, with no request. The middle of Home's rings is empty. Learned: `useWorkouts` starts empty and has the cache a render or two later, so a component mounted on a tap must wait for it or it flashes a loader; `useQuickWorkouts` returns `ready` for this. App only: no migration and no server change. Not yet tried on a phone.

### 2026-12-24 — Language, country and health data in onboarding ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#784](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/784))

**PER-242: language, country and health data in onboarding.** `ONBOARDING_PAGES` gains `language` (first) and `health` (after `profile`). `onboardingPagesFor(path, offers)` decides who sees them, and `pageAfter`/`pageBefore` step over pages a journey leaves out. The app sends `?pages=language,health`, so the server PR (#779) must be deployed first. `useLanguageChoice` and `useFoodMarketChoice` are shared by Settings and onboarding. The setting is shown as "Country"; the code still says food market. Not yet checked on a phone.

### 2026-12-24 — One word for coaches, "coach" instead of "trainer" ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#780](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/780))

**One word for coaches (PER-242).** "Trainer" became "coach" in the app, server messages and German. "Personal Trainer" became "Coach" too, and coaches on You show only "Since …". A test in `packages/i18n/src/checks.test.ts` stops "trainer" returning to the text files. The privacy policy and the database function for relationship notifications still say "trainer"; nothing triggers that function's "personal trainer" text any more.

### 2026-12-24 — One-list profile menu, and mode switches that land on Home ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#781](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/781))

**PER-242: one-list profile menu, and mode switches land on Home.** The menu is one `DrawerSection` of `DrawerRow`s; `tone` colours a row's icon, because `iconDefaults()` alone draws black on a phone. `useModeSwitch().switchMode(next)` always goes to `/(app)/(tabs)` with `dismissTo`, in the same tick as the mode change; `equivalentTab` is gone (spec 14 AC 3.7 updated). The subscription page says FREE TRIAL from `isInTrial` (`trialEndsAt` still to come). Open: `revenueCatSync.ts` never saves `trialEndsAt`, so App Store and Google Play trials don't show it. Not yet checked on a phone.

### 2026-12-24 — Onboarding pages for language and health data ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#779](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/779))

**PER-242: server support for two onboarding pages, language and health.** Migration `20261224193000` widens the page checks on `onboarding_states`. `forApp` (`onboarding/pagesForApp.ts`) gives apps that don't send `?pages=` the next page they have, because versions up to 1.4.0 can't open an unknown `current_page`. Add any later page to `ADDED_PAGES` too. No app sends these pages yet.

### 2026-12-24 — Set the app version to 1.4.1 ([PER-164](https://linear.app/evans-software-solutions/issue/PER-164)) ([#778](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/778))

**24 Dec 2026, PER-164: app version 1.4.1.** `packages/mobile/app.json` moves from 1.4.0 to 1.4.1 for the second round of phone feedback. The 1.4.0 staging build from `b9371797` is the one to test the update alert with.

### 2026-12-24 — Remove notifications from the coach's page ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#776](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/776))

**2026-12-24 · Remove notifications, coach's page (PER-242)**
- `coach_events.dismissed_at` (migration `20261224182000`) hides an event from the coach's Notifications page and its unread count only. Today and the other coach screens must not filter on it. Never hard-delete: `dedupe_key` stops a second event.
- `POST /trainers/me/notifications/dismiss` `{ ids, older? }`. `older` covers matching events below the last one the phone loaded. It also cancels a waiting push or email. Coach emails and pushes ask `stillWanted()` (not removed, area still shared) just before each send; emails ask again before a retry.
- Mobile: queue type `coach_event_removed`, re-applied by `reconcileCoachFeed`.
- Open: no remove button on the web; gestures not yet checked on a device.

### 2026-12-24 — This week's check-ins on Plan, and swipe to dismiss overdue ones ([PER-247](https://linear.app/evans-software-solutions/issue/PER-247)) ([#777](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/777))

**PER-247: this week's check-ins, and dismissing overdue ones.** Train › Plan lists done and missed check-ins from this week only (Monday, local time); older answered ones are on "Past check-ins" (`/forms/past`), from the cached history (newest 50 forms). Athletes can swipe away an overdue form: `coach_form_requests.athlete_dismissed_at` (migration `20261224181000`) and `POST /users/me/form-requests/:id/dismiss`. It hides the form from the athlete only; status, adherence and all coach reads are unchanged. On the phone it is `LocalFormState.dismissed`, keyed to the request's `sentAt` so a form sent again shows again, and queued as `form_dismissal` with that `sentAt`; the server refuses it for any other send (409 `request_sent_again`). A dismissal that ran out of retries still hides the form, because a reconnect revives it; saving any new answer discards a leftover dismissal row. Not tested on a phone yet.

### 2026-12-24 — Ask for a required update with a native alert, never during a workout ([PER-164](https://linear.app/evans-software-solutions/issue/PER-164)) ([#774](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/774))

**24 Dec 2026, PER-164: required updates in the app.** `AppUpdateGate` asks `/app-policy` on every fresh open and every return, sending `X-App-Platform` and `X-OS-Version`. A fresh open always asks for a required update; an app already open is never swapped during a workout (`src/state/workout-in-progress.ts`, answered by `useWorkoutInProgress` from the active-session storage). With no answer from the server the person is let in, so no policy is cached. The bundled minimum and missing native modules always block. It asks with React Native's `Alert` over the launch screen; `RequiredUpdatePresenter` is gone. React Native loses an alert asked for in the background, so the gate only asks while the app is in front. Not yet tried on a device.

### 2026-12-24 — Require each new App Store version on iPhones that can install it ([PER-164](https://linear.app/evans-software-solutions/issue/PER-164)) ([#775](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/775))

**24 Dec 2026, PER-164: iPhone minimum from the App Store.** In production `/app-policy` requires the live App Store version once it is over 24 hours old, if the phone's iOS can install it; `APP_MIN_IOS_VERSION` applies when higher or when Apple can't answer. Phones on iOS below 16.4, or of unknown iOS, are never asked for more than 1.3.0 (`appPolicy/iosMinimum.ts`; update it before a release that raises the minimum iOS). `APP_MIN_IOS_FROM_APP_STORE=false` plus a deploy turns it off. Android is still by hand. Still to do: check Apple's live answer and a real 1.3.0 User-Agent after the production deploy.

### 2026-12-24 — Remove notifications from your list ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#772](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/772))

**2026-12-24 · Remove notifications, athlete list (PER-242)**
- `notifications.dismissed_at` (migration `20261224180000`) hides a row from the list and unread count. Never hard-delete these rows: form requests, coach invites and coach messages look for them before sending again.
- `POST /notifications/:id/dismiss` and `POST /notifications/dismiss` take `seenAt`, so a bumped or later row is kept.
- Mobile keeps removals in SQLite `removed_notifications`. Every page goes through `settlePage` in `pending-reads.ts`.
- Shared `SwipeToRemove` with `useSwipeRowAccessibility()`. Gesture not yet checked on a device.
- Next: the same for the coach's Notifications page.

### 2026-12-24 — Profile menu rows without tiles ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#773](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/773))

**PER-242: profile menu without tiles.** `DrawerRow`, the subscription row and the mode-switch row are flat; `DrawerSection` draws the hairlines between its children, so rows must be its direct children. The mode row stacks its button from a text size of 1.4. Not yet checked on a phone.

### 2026-12-24 — Motion for changing tabs and opening quick actions ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#771](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/771))

**PER-242: motion for tabs and quick actions.** Tabs use Expo Router's `shift` (`src/ui/navigation/tabMotion.tsx`). Keep every tab animated and use `STILL_TABS` for no motion: `animation: "none"` on all of them swaps the native container on iOS and remounts every tab. Page direction follows the order of `<Tabs.Screen>`. The stranded-tab guard waits for `unstable_useIsNavigating`, because SDK 58 queues `router.navigate`. Not yet checked on a phone.

### 2026-12-24 — Ask the client before translating what they and their coach write ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#770](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/770))

**2026-12-24 · PER-246 · Consent before translating what a coach and client write to each other.** Migration `20261224120000_translation_consents.sql` (tables `translation_consents`, append-only, and `chat_translations`, ids only). `mayTranslate` in `core/src/application/translation/translationConsent.ts` is the only check, before every send and again before saving. The client agrees per coach, in the chat, on a form or in Settings → Language; turning off or ending coaching deletes saved translations and removes chat ones from Stream with retries (scheduler job `chatTranslationRemovals`). App and coach website show translations only when the server says the client agreed. New wording means changing `TRANSLATION_CONSENT_VERSION` in `packages/i18n`, which asks everyone again. Translation is still off everywhere. Before switching on: legal check, native German check, Privacy Policy (#697) and DPIA changes, Anthropic's approval.

### 2026-12-24 — Block unlabelled sausages for halal and kosher, and read every spelling of bolognese ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#769](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/769))

**Unlabelled sausages and hot dogs blocked for halal and kosher (PER-246).** Untagged foods named as plain sausages, sausage rolls or hot dogs are blocked for both diets unless the name says what they are made of or makes a claim that rules out pork. The rule is `PORK_UNLESS_SAID` and `isMadeOf` in `untaggedNames.ts`. It newly blocks 584 UK names for halal and 588 for kosher. A meat counts only when it names the sausage's meat, so "goats cheese sausages" is blocked. Eight more spellings of "bolognese", and "spag bol", also follow the bolognese rules, which hides 22 more names for vegetarian, vegan and pescatarian, and 3 for gluten-free. Other forms of "pigs in blankets" hide 15 more for the same three diets. Tagged foods and allergies are unchanged. Follows #766.

### 2026-12-24 — Judge foods with no tags more strictly by name ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#766](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/766))

**PER-246: stricter diet checks for untagged foods.** `assessAvoidance` runs `matchUntaggedName` (`safety/untaggedNames.ts`) last, for foods with no allergen, category or analysis tags, so it only adds blocks. A claim excuses only the food directly after it (or before it, when the claim ends that part of the name), with only `LOOKS` and `FLAVOURS` between, plus the `fillings` of a dish such as a sandwich, and only if it rules out the whole group. `UNTAGGED_AXES` adds words the older rules miss, such as sandwich, pizza, cake, marshmallow and bone broth. Tagged foods and allergens are unchanged. Saved plans are not re-checked, but accepting an old draft or swapping in a newly blocked food returns `avoidance_violation`.

### 2026-12-24 — Coaches read what clients write in their own language ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#767](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/767))

**PER-246: client answers and workout notes in the coach's language.** Typed form answers and the workout-finished note use #761's tables, queue and worker with the coach as reader (`coach_form_response`, `coach_event`; migration `20261224110000`). `GET /trainers/me/clients/:clientId/form-responses`, its review POST and `GET /trainers/me/notifications` gain an optional `translations` field, absent when off. Triggers delete translations when coaching ends, Workouts sharing stops, the text changes or goes, or an account is set for deletion; the worker locks the relationship while saving. Report is app only. Choices, ticks, numbers, alerts and answers over 3,000 characters stay as written. Not yet seen on a device or run against live Claude.

### 2026-12-24 — German text for the exercise library ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#736](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/736))

PER-246, German exercise text: all 2,281 exercises are translated, second-passed (399 rows corrected, 23 exceptions in 19 rows) and merged into `packages/seed/data/exercises.de.json`. 119 agreed groups share one German name each, and `check-library` passes. Every row has the status `machine` and waits for a native speaker's review before release. Spelling is "Ellbogen" throughout. The batch result files were removed after the merge; corrections go straight into `exercises.de.json`. No database or code changes.

https://claude.ai/code/session_01Sta9HFdnBvaTfYiJ11qzVW

---
_Generated by [Claude Code](https://claude.ai/code)_

### 2026-12-24 — German fits phones, larger text and the websites ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#768](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/768))

**PER-246: German fits phones, larger text and the websites.** 172 German lines are shorter, and three texts that were still English are translated. `fitWord` shrinks one long word instead of breaking it, `buttonHeight` lets fixed-height buttons grow and `wrapRow` lets links wrap; all three do nothing in English, and the coach website's new rules sit under `:root:not(:lang(en))`. Measured by laying out the test screens in a browser: at normal text on 360 and 393 px phones only sample data and rows English also cuts remain, and 265 texts are left at double size. Not yet seen on a device.

### 2026-12-24 — Show coaching notes in the client's language ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#764](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/764))

**PER-246: coaching text translation on the client's screens.** Plan notes, workout and programme descriptions, form questions, past answers and the meal plan note show #761's translation with chat's line, menu and report (`POST /translations/report`). Names, titles, notifications and Home's workout card keep the original. Answers and edits always use the coach's original. The app reads meal plans in full, not with `?since=`, while translated ones are saved or when `translatedInto` changes, and once a day while the server says `translationsPending`, so translations appear and disappear when they should. Snapshots prove the screens are unchanged with translation off. Not yet seen on a device or run against live Claude.

### 2026-12-24 — Translated coach messages on screen, and Report translation ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#763](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/763))

**PER-246: chat translation in the app and on the coach website.** Both clients show a translation only if its signature passes the check from #756, with "Show original", "Try again" and, in the app, Copy and Report. `POST /chat/token` returns `translationKey: null` while translation is off; clients then drop their key and the app deletes saved translations (up to about 24 hours for one left open). New table `chat_translation_reports` (migration `20261224100000`, rollback included) and `POST /chat/channels/:channelId/messages/:messageId/translation/report`; no message text is stored. Not yet seen on a device or run against live Claude or Stream.

### 2026-12-24 — Coach client screens in German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#751](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/751))

- The Clients tab, a client's pages, adding and inviting a client, client settings, photos, and the athlete's invite, sharing and leave-coach screens read their text from `coach.json`. `unconverted/coach.json` keeps two Together files, which PR 6 converts. The German isn't reviewed yet.
- The coach declaration's hash is of the text on screen, so its German must be final before German is released.
- Learned: keep the reason for an error in state, not its text, so it can change language while it's showing.
- Open: the declaration, consent and sharing German needs checking first, and German labels need checking on a phone.

### 2026-12-24 — Account, subscription and Loadout text in the translation files, with German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#745](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/745))

**PER-246 PR 3: account text (mobile), 2026-12-23.** Sign-in, onboarding, account, settings, subscription, notifications and gym/Loadout text is in `packages/i18n/catalogues/{en,de}/account.json`, with German not yet reviewed. `unconverted/account.json` is empty. Privacy policy and terms stay English (`never.json`). Styled text inside a translated sentence goes through `fillSlots` (`ui/presenters/loadout/textSlots.tsx`). Open: Brad to have the consent, health, payment, subscription and delete-account German checked first; plan taglines and features wait for PR 11.

### 2026-12-24 — Meal plans, shopping and Mealprint in German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#757](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/757))

**PER-246, Fuel in German, part 2 (plans, shopping, Mealprint).** All Fuel screens now read from `fuel.json`. Plan item names are stored in English and shown through `shownItemName`; `planMealTitle` returns text already in the language on screen. Allergy, diet and medical wording lives under `fuel:diet`, `fuel:allergen` and `fuel:safety`, and should be reviewed as one set. The German is not reviewed yet.

### 2026-12-24 — Exercise names follow the language across the app ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#760](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/760))

**PER-246: exercise names follow the language in the app.** Mobile sends `?lang=` on every route that returns exercise names (`langParam`; nothing in English). Saved names are resolved by exercise ID as storage is read (`withExerciseNames`, outermost wrapper in `providers.tsx`); sessions are written back in English, and `exerciseNameEn` on a session exercise is for sharing only and never saved. New code that caches exercise names should keep the exercise ID beside the name and add its read to `NAMED_READS`. A language change triggers one bootstrap request (Home, workouts, records); resources whose names have no ID set `exerciseNames: "server"` in `useCachedResource`. Built-in workout text is saved in English (`savedWorkoutText`), in logged sessions and Loadout copies. Not checked on a device.

### 2026-12-24 — Together, one-phone and chat text in the translation files, with German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#752](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/752))

**PER-246 PR 6: Together, one-phone and chat text (mobile), 2026-12-23.** The text is in `packages/i18n/catalogues/{en,de}/together.json`, with German not yet reviewed. `unconverted/together.json` is empty. Data sent between phones or saved on the device stays in English and is translated when shown. Open: Brad to have the sharing, blocking, reporting and Nearby permission German checked first; chat message translation is PR 17.

### 2026-12-23 — Repair two core tests after today's merges ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#765](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/765))

- PER-246: the translation report route's 429 uses the agreed `rate_limited` text, fixing `main` after #755 and #761; the translator is listed among the files that call a model (#758 and #761).

### 2026-12-23 — Translate coaching text for clients, off by default ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#761](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/761))

**PER-246 PR 18: coaching text translation, server.** `content_translations` holds machine translations of coach-written text, keyed by parent row, language and a hash of the exact text. Deferred triggers remove them at commit, once nothing under the parent still has that text. Client reads carry an optional `translations` sibling, made by `ContentTranslationQueue` and its worker after the first read. Shares `TRANSLATION_ENABLED` with chat (#756): off by default, off in production, no Bedrock. Client-written text, form answers and replies are not covered, pending a privacy decision. Migration `20261224090000`. No live calls made.

### 2026-12-23 — Server errors in the reader's language ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#755](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/755))

**PER-246 PR 13a: server errors in the reader's language.** Every person-visible server error has a stable `code` beside its unchanged English message. `serverErrorText` in `@persistence/i18n` maps the code to `errors.json`; mobile's `mapHttpErrorToApiError` and the web's `CoachApiError` call it. English output is unchanged. `errorTexts.test.ts` in core fails when a new error has no code or text. Admin, webhooks, public checkouts and developer-only messages stay English. German is not reviewed. Next: the language of AI answers.

### 2026-12-23 — Choose which country's foods come first ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#754](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/754))

**PER-246: Food market setting in the app.** Side menu row and page under Language (`FoodMarketContainer`, shared `ChoicePagePresenter`), saving `profiles.nutrition_market` through `PATCH /profile`; `GET /profile/page` now returns it. An account with no market gets `de-DE` from a phone whose region is Germany, saved directly after `GET /profile` confirms `null`, never through the queue. Hidden in production by `germanFoodsInProduction` in `packages/i18n/src/release.json`: load the German foods first, then switch it on in an app update. Queued `language`, `nutritionMarket` and `showTemplateWorkouts` changes go oldest first (`profile-preference-queue.ts`). Barcode scans ignore the market. Known gap: a pick on a second phone between the app's check and its save can be replaced; closing it needs a conditional save on the server.

### 2026-12-23 — AI answers in the reader's language ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#758](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/758))

**PER-246 PR 13b: AI answers in the reader's language.** `answerLanguageFor(readerId)` and `answerIn(...)` in `ai/answerLanguage.ts` ask the model for the reader's language on every surface with prose. A food created by AI keeps the name it was searched by. English requests are byte-identical to before (`ai/__tests__/fixtures/englishRequests.json`), and nothing changes while German is hidden. The weekly summary's evidence key includes the language when it isn't English. No live call was made: the German prompts need checking once AI credits are back (about $1–3). Merge after #759 (German diet words in the UK market).

### 2026-12-23 — German diet words on people's own foods in the UK market ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#759](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/759))

**PER-246: German diet words in the UK market.** Where German is switched on, `assessAvoidance` also runs `matchGermanAxisNames` on a person's own foods, recipes and meals in the UK market, after the English rules, so it only adds blocks. An English free-from claim excuses only a word both languages use, directly after it (`SHARED_WORDS`). `ENGLISH_LOOKALIKES` exempts English words that only look German, such as nut butters, "lemon rind" and "broth". Allergens, the UK catalogue, the German market and everything with German off are unchanged. Must merge before the AI answers PR (#758). The words left blocked on purpose are listed in the PR.

### 2026-12-23 — The food diary, saved meals and recipes in German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#753](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/753))

**PER-246, Fuel in German, part 1 (food diary).** The diary, targets, water, food view, quick log, scan, saved meals, recipes and Snap read from `fuel.json`. Default meal names are stored in English and shown through `displayDefaultName`; logged entries are saved with `entryDisplayLabel` (always English) and shown with `shownEntryName`. The manual calorie target is stored as English text. The German is not reviewed yet. Plans, shopping and Mealprint are part 2.

### 2026-12-23 — Coach calendar, notifications and meal plans in German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#749](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/749))

- The coach's calendar, notifications, Today, meal plans, targets and You screens, and the athlete's coach sections on Home and Plan, read their text from `coach.json`. The German isn't reviewed yet.
- `unconverted/coach.json` still lists 65 files: clients, setting up a client, invites, photos and sharing. They follow in a second PR.
- Learned: a list of labels built when the file loads keeps its first language. Use getters, so each label is read when it's shown.
- Open: booking messages in `scheduleSessionForms.ts` belong to the training PR, and German labels need checking on a phone.

### 2026-12-23 — Read the coach tools text from the translation files ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#742](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/742))

- The coach's forms, programme, brief, goal, library and resources screens read their text from `coachTools.json`. `unconverted/coachTools.json` is empty, and the German isn't reviewed yet.
- Notices and errors keep the reason in state, not the finished text, so they switch language while on screen.
- Learned: a `useMemo` around translated text keeps the old language. Work the text out while rendering, or re-render with `useLanguage()`.
- Open: set counts turn German with #747, the `ClientCheckInsContainer` card belongs to PR 7, and German labels need checking on a phone.

### 2026-12-23 — Settle grip, pulldown and spelling rules for the German exercises ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#737](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/737))

**PER-246, German exercise glossary.** Reverse grip is "Obergriff" on curls and "Untergriff" elsewhere, straight-arm pulldowns are "Latziehen mit gestreckten Armen", and "Ellenbogen" is rejected in favour of "Ellbogen". Glossary terms can depend on other words in the name (`onlyWith`, `notWith`). `shared-names.json` lists all 119 agreed groups, and the merge refuses a group whose names differ. The library is translated, but still in review. Corrections go straight into `exercises.de.json`, which `check-library` and a seed test check.

### 2026-12-23 — Exercise names in the coach website follow the language ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#762](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/762))

**PER-246: exercise names on the coach website (web).** `withLang` (`packages/web/src/coach/lib/nameLanguage.ts`) adds `lang` to reads that carry exercise names, and adds nothing in English. `refreshNamesOnLanguageChange` cancels and re-reads the keys in `NAMED_READS` when the language changes; a new read that shows exercise names needs both. The open workout builder renames its draft with `withNames`; saves still send exercise IDs only.

### 2026-12-23 — Translate chat messages between languages, off by default ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#756](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/756))

**PER-246, chat translation (server).** Stream's webhook queues message IDs when a coach and client read different languages; `ChatTranslationQueue`'s worker translates with Haiku 5.5 on the Claude API and saves a signed `translation` field on the Stream message. No chat text in our database, queue or logs. Switch: `TRANSLATION_ENABLED` (`infra/translationFlag.ts`), off by default, forced off in production, never Bedrock. 500 a day per person through `ai_usage_log` (`chat-translation`), outside the AI budget. Try again: `POST /chat/channels/:channelId/messages/:messageId/translation`. Not done: app and website UI, the quality check (`scripts/translation-eval`, about $2.70, not run) and the staging checks against real Stream.

### 2026-12-23 — The public website in German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#750](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/750))

**PER-246 PR 11: the public website's text in German.** The `marketing` unconverted list is empty; founding, Blue Light Card and legal pages are in `never.json`. `SUBSCRIPTION_CATALOG` stays the English source for plans. The website shows `planText(tier, t)`, and `planText.test.ts` fails if a plan changes there without its text changing in `marketing.json`. Titles and descriptions follow the visitor's language at the same address; there are no German addresses, `hreflang` or sitemap entries yet.

### 2026-12-23 — The rest of the coach website's text in German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#746](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/746))

**PER-246 PR 10: the rest of the coach website's text in German.** The `webCoachTools` unconverted list is empty. Shared `coach/lib` helpers return text in the language in use; ids and saved values stay English. Messages and server-field maps are now functions (`whoServerFields()`, `planServerErrors()`, `editedElsewhere()`), because a module constant would keep the language it was loaded in. Display-only fields (`EditorItem.measure`, `PickedFood.counts`, `BuilderExercise.unnamed`) let a picked item be reworded when the language changes; they are never sent. `logSlotForName` recognises English meal names only, so a meal called "Frühstück" keeps its existing slot.

### 2026-12-23 — Exercise names follow the language in every read ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#748](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/748))

**PER-246: exercise names in every server read.** Workouts, records, training, dashboard, coach (feed included), swap, Loadout and Together reads take `?lang=`; no `lang` is unchanged. Shared helpers `exerciseName`, `withTranslations` and `translatedNames` are in `exerciseRepository.ts`. Ranking and the Loadout prompt stay English; the swap search matches both languages. German for the built-in workouts is in `packages/seed/data/workouts.de.json` (not reviewed) and is matched on exact English, so edit it with `workouts.json`. No migration. A `record_hit` event is still saved in English; `listFeed` translates its names when read.

### 2026-12-23 — Coach website client, training and nutrition text in German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#744](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/744))

**PER-246 PR 9: coach website client, training and nutrition text in German.** The `webCoach` unconverted list is empty. Ids stay English and only labels are translated (`TAB_KEYS`, `AREA_KEYS`, `labelKey`). The declaration's text is in the catalogue and its hash is made from the text on screen; changing the English, or the German once German is released, means bumping `DECLARATION_VERSION` and the API's copy. Still English on these screens: the shared `lib/` files PR 10 converts.

### 2026-12-23 — German for Home, Train, sessions, history, habits and forms ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#747](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/747))

**PER-246 PR 4: German for Home, Train, sessions, history, habits, forms and progress photos.** `train.json` holds about 1,390 texts in English and German, with the German not reviewed. The Train list is empty. Coach form drafts store `language` with their answers; a draft without one counts as English. A number field needs `plainNumber` for its text and `useRewriteNumbers` if a form keeps that text, because German reads "1.125" as 1125.

### 2026-12-23 — Exercises and offline search in the app's language ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#739](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/739))

**PER-246 PR 15: exercises in the app's language.** The app sends `lang` on exercise reads (nothing for English), refreshes the library in pages of 1,250, and refreshes once after a change of language, keeping the old rows until the new ones arrive. `sync_metadata` holds the last full refresh per language: `exercises` for English, `exercises:<language>` for others. Offline search also matches `nameEn`. Rule learned: record freshness for the language the rows are in, and mark the other language out of date before writing the first new row, or a half-finished switch looks complete. Still English: exercise names inside workouts, sessions, records and swap suggestions.

### 2026-12-23 — Notifications and emails in the recipient's language ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#743](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/743))

**PER-246 PR 12: server text in the recipient's language.** Notifications, pushes, coach and invite emails are rendered from `notifications` catalogue templates (`notifications/text/notificationText.ts`) in the recipient's `profiles.language`, through `languageToUse()`. `notifications.template_key` and `params` record the template (migration `20261223200000`, which also replaces `create_pt_relationship_notifications`; its rows are put into German on read). `infra/languageFlag.ts` is the one source of `SHOW_UNRELEASED_LANGUAGES`; production is empty, so English only. Stream users get `reads_german` only for German readers. Founding, Blue Light Card, voucher and team emails stay English. Open: check the Stream and Supabase Auth templates on staging, save `language` to Auth user metadata, review the German.

### 2026-12-23 — Shared German labels and number formats ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#740](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/740))

**PER-246: shared German labels and number helpers for mobile.** Use `referenceName` for fixed labels, `fixedNumber` for numbers that are only shown, and `plainNumber` for the text of any number field: German reads "1.125" as 1125, so `String(value)` there saves the wrong number. If a form keeps that text in state, use `useRewriteNumbers` so it is rewritten when the language changes, and compare it with `sameTypedNumber`. English changed on purpose goes in `packages/i18n/agreed-english/<area>.json`.

### 2026-12-23 — Number fields and weekday labels follow the language ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#741](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/741))

**PER-246: web number fields and weekday labels follow the language.** Web number fields are read in the language on screen and filled with `plainNumber` (`packages/web/src/lib/locale.ts`), never `String(value)`. Forms that keep typed numbers as text call `useRewriteNumbers`. Weekday labels come from `weekdayName`; the stored weekday stays 1 to 7. Also fixed: a habit target typed as "10,000" was sent as `NaN`.

### 2026-12-23 — A late save only closes its own sheet or page ([PER-255](https://linear.app/evans-software-solutions/issue/PER-255)) ([#731](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/731))

**PER-255 follow-up, sheets close only themselves:** a sheet that saves and then closes itself now does so through `useCloseAfterSave`, which drops the close if the person has closed the sheet, opened another or signed out. Used by Snap, Quick add, Quick log, Scan, Sleep, Weigh in and Add to plan. Mealprint One meal and the coach's log client weight page no longer go back a second page. The 900 ms message is unchanged. Pages that save and then leave use `useLeaveAfterSave`, which does nothing once the page has gone and waits if another page covers it; about 25 pages use it, and the coach sheets use `useCloseAfterSave`. Sheets mounted only while open close themselves, so a parent must not close them in `onSaved` or `onDone`. In mobile tests, `waitFor` and `findBy*` now finish the work already under way before they return (`__tests__/settledWaitFor.ts`), so a load started by what a test waited for can't land outside `act`. Food search drops a result that arrives after the search is cleared, and client detail sends no request without a client id, on load or refresh. Known gap: on a badly stalled run, `ActiveSessionContainer` tests can still fail on the app's own one-second clock and profile retry.

### 2026-12-23 — Load only the language in use ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#734](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/734))

**PER-246 PR 2b: load only the language in use.** `@persistence/i18n` holds no text itself. Each app imports its own entry once (`/web`, `/web-coach`, `/mobile`, `/server`), and `APP_AREAS` says which areas each carries. The web fetches another language as one file per part and falls back to English; mobile keeps every language in the app and reads it on first use. The web build fails if a page brings text it doesn't need. Rule learned: text shared by the app and the web belongs in `common` or in each one's own area, never in the other's. To add a language, follow `packages/i18n/README.md`.

### 2026-12-23 — Let form error messages follow the language ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#738](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/738))

**PER-246: form error messages follow the language.** `errorMessage` in a TypeBox form schema, on mobile and web, can be a function or a function per failure kind, called at each check. Translated forms must use `errorMessage: () => t("…")`: a plain `t("…")` or a getter is read when the file loads and keeps that language. A server-field map kept in a constant has the same problem, so build it when the error arrives. No form is converted yet.

### 2026-12-23 — Exercises and exercise search in German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#735](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/735))

**PER-246 PR 14: exercises in other languages, server side.** `exercise_translations` holds one row per exercise and language, filled by the exercise seed from `data/exercises.<language>.json`; missing or outdated text reads as English. `GET /exercises`, `/exercises/search` and `/exercises/:id` take `?lang=` and add `nameEn`. Without it they answer in English. German is only sent where `SHOW_UNRELEASED_LANGUAGES` is `1` (every stage but production) or once `germanInProduction` is on. Timed at 5 and 10 languages: an index on `language` beat putting `language` first in the key. A new language needs the CHECK, its own `search_vector` branch and its own two search indexes. The full German library is 4.43 MB as Lambda returns it, so the app must page.

### 2026-12-23 — Choose the app's language, with German hidden in production ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#733](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/733))

**PER-246 PR 2 (language setting and wiring):** mobile and coach web read text through `useT()` / `t()` from `packages/i18n`. The language is stored on the device and in `profiles.language`; an account with none takes the device's on first open. `packages/i18n/src/release.json` `germanInProduction` (off) hides German in production, including the setting, saving the device's language and the iOS permission prompts. Anything the server sends must use `languageToUse()` with the same switch. `GET /profile/page` returns `language`. Adds the native module `expo-localization`, so it must be in the first 1.4.0 build. Turning German on by OTA leaves iOS permission prompts in English until the next build.

### 2026-12-23 — Kit for translating the exercise library into German ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#732](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/732))

New files in `packages/seed` only: `src/translate/` (tool and tests) and `data/translation/de/` (instructions, glossary, batches). No migration, deploy or runtime change, and no translations yet.

- **Use:** a session on Brad's other subscription follows `data/translation/de/INSTRUCTIONS.md` on `claude/per-246-exercises-de`: a 50-exercise pilot, a stop for Brad, then the rest with a second pass.
- **Output:** `data/exercises.de.json`, an array of `{key, name, description, instructions, accessibility_modifications, source_hash, status}`. `key` is the exact English name.
- **Hash:** `sourceHash` in `src/translate/source.ts` is the only definition. The seed should import it to detect changed English.
- **Open:** Brad to agree the 19 shared names; a native speaker to confirm the 51 marked terms.

### 2026-12-23 — Localisation foundations and typed decimal commas ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#730](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/730))

**PER-246 PR 1 (localisation foundations):** `packages/i18n` holds the languages, number parsing, formatting, and the English and German catalogues. `profiles.language` is nullable (`en`/`de`); null means not known yet and reads as English, and nothing reads it yet. Every typed number goes through `parseTypedNumber`, so "82,5" is 82.5. Lint rule `copy/no-hard-coded-copy` rejects new hard-coded copy; files not yet converted are listed in `packages/i18n/unconverted`, and CI fails if converting one changes the English. Known: `packages/web/src/coach/__tests__/isolation.test.tsx` can fail on a Mac with a cold cache, on `main` too, because of its 1-second wait.

### 2026-12-23 — Coach mode in P, clearer one-phone wording and P loaders ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#729](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/729))

**PER-242 / PER-247 / PER-254: small 1.4.0 wording and loaders (mobile only).** P's panel offers "Coach mode" to athletes who are trainer-eligible, through the same `modeSwitch` prop as the coach's "Athlete mode". An unsent one-phone half says it will keep trying while online, with no reason given. The partner picker says "Continue with …" when a one-phone workout is live. Plan's resources and Together's workout picker use `LoadingSpinner` (the P) with a spoken label. Full mobile suite: 13,351 passed. Not run on a device.

### 2026-12-23 — Start no search delay when the text hasn't changed ([PER-255](https://linear.app/evans-software-solutions/issue/PER-255)) ([#728](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/728))

**PER-255 follow-up, search delay:** `useDebouncedValue` starts no timer when the value already equals the debounced one, so tests no longer fail occasionally on an update that changes nothing. With every mobile test held open for 600 ms, the only failures left come from the 900 ms close timer in `SnapAISheetContainer`, which is waiting for a decision.

### 2026-12-23 — Settle updates that arrive after a test ends ([PER-255](https://linear.app/evans-software-solutions/issue/PER-255)) ([#727](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/727))

**PER-255 follow-up, late updates in mobile tests:** Tests that end while a component's own delay is pending (search box, draft save, closing sheet) could fail occasionally under the `act()` rule. Put the test on fake timers from the start and finish with `settleDelay(ms)` from `__tests__/settle`. About 120 tests can still hit it, because `useDebouncedValue` re-sets an unchanged value after its delay; the fix is a one-line app change that needs approval.

### 2026-12-23 — Fix act() warnings and fail on new ones ([PER-255](https://linear.app/evans-software-solutions/issue/PER-255)) ([#722](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/722))

**PER-255 (`act()` warnings), PR 2:** Mobile tests fail on any unexpected `console.error`, including React `act()` warnings (`packages/mobile/__tests__/setupAfterEnv.ts`, with `lateUpdates.ts` making late updates warn every time). About 2,370 existing warnings in 79 files were fixed in the tests, with no app changes. Use `settle()` from `__tests__/settle` when a test has nothing visible to wait for. A test that expects an error must spy on `console.error` and assert on it.

### 2026-12-23 — Let R8 ignore the Firebase class messaging leaves out ([#717](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/717))

Mobile only, build config. No app code change.

- **Symptom:** `:app:minifyReleaseWithR8` failed on EAS (`play-testing`) with `Missing class com.google.firebase.ktx.Firebase`.
- **Cause:** `firebase-messaging` 25.0.1 (from `expo-notifications`) excludes `firebase-common-ktx`, but `firebase-installations` 18.0.0 still has a Kotlin helper that names its `Firebase` class. Our Firebase keep rule keeps that helper.
- **Fix:** `-dontwarn` for that one class in `packages/mobile/proguard-rules.pro`. Don't widen it: a missing Firebase class that push needs should still fail the build. `releaseBuild.config.test.ts` checks this.
- **Open:** a full R8 release build, and push arriving on an Android release build.

### 2026-12-23 — Mealprint suggests breakfast dishes at breakfast ([PER-259](https://linear.app/evans-software-solutions/issue/PER-259)) ([#719](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/719))

Core only. No migration, API, mobile or web change.

- `mealprint/ai/mealTiming.ts` adds rule 9 to every day plan, and to `plan-meal-swap` when `logSlot` is `breakfast`: a dish commonly eaten in the morning in the person's market (UK or Germany), no lunch or dinner proteins. Requests win; diet, allergen and exclusion handling is unchanged.
- `matchBreakfast` decides which named meal is breakfast. A renamed meal keeps its slot and an added one is always `snack`, so an unclear name is left to the model, which skips the rule if unsure.
- **Open:** swaps get only the slot, not the meal's name; the One meal screen (`meal-suggest`) sends no slot, so it has no breakfast rule; not checked on a live model.

### 2026-12-23 — Say which coach set each of today's workouts ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#714](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/714))

**2026-12-22 · PER-242 follow-up: today's workouts carry who set them.** `getTodaysTraining` returns `assignedById` (`workout_assignments.trainer_id`; the athlete's own id for "Me"). `homeWorkFromCoach` uses it before the programme's Next and the coach's name, which remain the fallback for rows cached by, or sent from, an older version. This removes #709's offline limit for nameless and same-named coaches. Not run on a device.

### 2026-12-23 — Show your own initials or photo on your Together seat ([PER-256](https://linear.app/evans-software-solutions/issue/PER-256)) ([#721](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/721))

Mobile only. The own seat took its letter from the placeholder "Me" or "You".

- `useOwnPerson` / `ownPerson` give the account's name and photo; `name` is `""` when unknown, never a placeholder.
- `TogetherAthleteAvatar` draws photo, then initials, then a person icon. Where the text says "You", callers pass the real name separately as `avatarName` (or `own` in the lobby).
- Online partner photos already in the API responses are now drawn. Nearby carries names only.
- One phone: `OnePhoneRatingContainer` says "You" in words when there is no name, and passes the real name as `avatarName`.
- Partners stay as initials on the summary, whose copy says only names are shared.
- Not run on a device.

### 2026-12-23 — Say Train › Plan for the Coach tab, and count due forms on Train ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#716](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/716))

**PER-242: Train › Plan wording and forms on Train's badge.** "Coach tab" now reads "Train › Plan" in the app, coach web app and both privacy policy copies; consent stays `v2-2026-12` (place name only, LEGAL_GUIDANCE Decision 3). `useTrainCounts` adds forms to fill in from current coaches (cached, server count until first read) to Plan and Train, with spoken labels. Open: the invite's "You can leave any time from the Coach tab" is untrue, because `ProfileContainer`, which has the only Leave coach button, isn't mounted.

**Settled later:** #723 added "Leave coach" to Train › Plan and corrected the invite line.

### 2026-12-23 — Log for your partners on one phone ([PER-254](https://linear.app/evans-software-solutions/issue/PER-254)) ([#708](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/708))

Mobile only; no backend change, migration, native code or new dependency.

- **`useOnePhoneSessionStore`** (`together.one-phone.v1:<userId>`) holds the open one-phone workout, the outbox and the partners last seen. A record that can't be read stays closed and is never written over.
- **`sendOnePhoneWorkouts`**: one run per account, oldest first, same key and body on every retry. `NOT_PARTNER`, `EMPTY_WORKOUT` and `IDEMPOTENCY_MISMATCH` are final. Every other coded refusal keeps the half and rests it (`retryAt`): 15 minutes for `PAID_REQUIRED` and `WAITING_LIMIT`, an hour for the rest.
- **Rule:** `NOT_FOUND` is not final. The server also answers it for every Together route while `TOGETHER_ENABLED` is off.
- **Partner code:** `useAddPartner` and Training partners share `keptPartnerCode`. Never issue a code without reading it first: issuing cancels the last one.
- **`finishingAt`** marks a workout as saving, so a launch after a kill either sends the halves or leaves them with the open workout.
- **Rule:** the sync gives a workout a new id, so its partners' statuses are found by start time.
- **Partner requests:** `OnePhoneHost` hides the sheet while `getActiveSession` returns a workout, or on any `session` route except `summary`. Hiding is never "Not now". It also hides while P's menu (`useQuickActions.panelOpen`) or a quick action, Home or Fuel sheet is open.
- **Rule:** on iOS a screen opened over a `fullScreenModal` route (such as `session`) covers sheets mounted at the app's root, and Jest can't show it. So with the athlete's own QR open during a workout, that screen draws the request itself (`OwnQrRequestSheet`).
- **Rule:** a link can start the app before the one-phone record has been read, so `TogetherJoinContainer` waits for `load` before it acts on one.
- Device and staging checks pending: see PER-254.

### 2026-12-23 — Your own training doesn't count in Need you ([PER-247](https://linear.app/evans-software-solutions/issue/PER-247)) ([#725](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/725))

**PER-247 (own training): a coach's own training isn't counted in "Need you".** `CoachTodayContainer` leaves `own_training` sessions out of the strip's "Need you" number. They stay in the list, and in the All and Sessions counts, which match the rows shown. Not yet checked on a phone.

### 2026-12-23 — P button and quick actions, with P carrying the running workout ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#715](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/715))

**2026-12-22 · PER-242 step 2, PR 3: P button and quick actions.** `QuickActionsBar` is the tab bar with P in its dip, drawn by the tab layout and `CoachStackTabBar`. Rows come from `useAthleteQuickActions` and `useCoachQuickActions`; the coach pickers are root-mounted in `QuickActionSheetsContainer`. `useRunningWorkout` is the one read of the workout in progress, and P replaces the floating bar (`ActiveWorkoutOverlay`, deleted). Keep anything pinned above the bar 40pt clear of it. Talk to log, group messages, water and sleep are left out. Expected to resolve PER-257, pending a device check. Not run on a device.

### 2026-12-23 — The gym habit counts sessions, not days ([PER-247](https://linear.app/evans-software-solutions/issue/PER-247)) ([#724](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/724))

**PER-247 (gym sessions PR): the gym habit counts sessions, not days.** Derived gym rows carry the day's completed sessions in `value` (sent as text, like every numeric column), using the same `gymSessionsIn` filter as the streak. Plan's bar sums them; Home shows the number for two or more in a day. With no counts (older server), Home shows ticks and Plan leaves the bar out. Deploy the server first. No migration. The coach's Habits tabs are unchanged. Not yet checked on a phone.

### 2026-12-23 — Leave your coach from Train › Plan, and singular habit wording ([PER-247](https://linear.app/evans-software-solutions/issue/PER-247)) ([#723](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/723))

**PER-247 (Leave coach PR): leave a coach from Train › Plan (spec 25, AC-4.2).** `useLeaveCoach` confirms and calls the existing leave endpoint, online only. `forgetCoachCommand` then drops the phone's copies of what the server removes, along with queued writes to that coach. Habits, goals and logged data stay. `isGoneCoachWrite` settles 404s for queued resource, meal plan and shopping list writes. The chat outbox no longer brings back a message whose thread has gone. Brad approved the confirmation wording. Habit bars use the singular for a target of one. Not yet checked on a phone.

### 2026-12-23 — Log water and sleep from This week on Home ([PER-247](https://linear.app/evans-software-solutions/issue/PER-247)) ([#713](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/713))

**PER-247: log water and sleep from Home.** Today's square in "This week" carries a plus for water (always) and sleep (until hit); the row opens the root-mounted sheets through `useHomeSheets`. `WaterLogSheetContainer` re-reads the cached day on open and when the date changes, since it stays mounted. `water_log` queue rows now hold the cups added (`waterLog.command.ts`): the drain reads the server's total, saves it on the row, then sends the new total, so a retry doesn't count twice (a 4xx refusal clears the saved total; a 5xx or no answer keeps it); one day's rows send in order. Two phones sending at the same moment can still lose one write (needs a backend change). New `ui/hooks/useToday.ts` gives the phone's local date and moves on at midnight and on return to the app. `useGetHabits` starts from the cached habit setup, so the grid works offline after a restart. Not yet checked on a phone.

### 2026-12-23 — Train's Plan without tiles ([PER-247](https://linear.app/evans-software-solutions/issue/PER-247)) ([#718](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/718))

**PER-247 (Plan PR): Train › Plan without tiles.** Canvas rows T1 to T3. `CoachTabPresenter` lays the page out, and its sections are in `ui/presenters/plan/` (`CoachPlanHeader`, `PlanHabits`, `PlanGoal`, `PlanMealPlan`, `PlanNotes`). `TrainOverviewContainer` renders the training sections with or without a coach, and takes the coach's meal plan as a slot. Habit bars use Home's grid through `useGetHabits`, whose new `derivedKnown` says whether the server's Gym and Calories days have been read. `CoachMessageCard` is deleted. "Leave coach" follows in its own PR. Not yet checked on a phone.

### 2026-12-23 — Run unit tests in parallel and reuse unchanged results ([PER-255](https://linear.app/evans-software-solutions/issue/PER-255)) ([#720](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/720))

**PER-255 (CI speed), PR 1:** Unit tests run as nine parallel jobs in `pr-checks.yml` on every PR: core in 3 shards with 3 files at a time, mobile in 4 shards, web, and others. `Unit Tests & Coverage` is the final job. It fails unless every part passed, and it checks core's and mobile's 90% thresholds on merged coverage. Results are cached under the exact turbo input hash plus runtime versions and UTC date. `.github/scripts/unit-test-inputs.mjs` removes undeclared files before tests run, so a test that reads outside its package must have that path in `turbo.json`. Pushes to `main` run the unit tests to save results for other PRs. If the shard count changes, update the matrix and the counts in the final job together.

### 2026-12-23 — Today's booked sessions lead the coach queue ([PER-247](https://linear.app/evans-software-solutions/issue/PER-247)) ([#707](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/707))

**PER-247 (second PR): today's booked sessions lead the Coach Today queue.** Canvas C4 and C5; replaces C1's Next row. `domain/services/coachTodaySessions.service.ts` picks today's sessions from the cached coach calendar (phone's time zone), falling back to `/trainers/me/today`'s `schedule`, and `ui/hooks/useMinuteTick.ts` drops each one as it ends. The cached calendar row holds one list of sessions and two date spans, the browsed weeks and `today`, so neither tab's read can remove the other's days (`reconcileCoachCalendar`, `reconcileAroundToday`). Queued edits and cancels are replayed over the server's copies (`originals`), so a refusal puts back every session it changed. Sessions count in Need you and have a Sessions chip; Open passes the session id to Calendar through `CoachTodayTabsContainer`. No backend change. Row T (Train › Plan and Library) is still to do, after PER-242's Train tabs merge. Not yet checked on a phone.

**Changed later:** #725 stops the coach's own training counting in "Need you".

### 2026-12-23 — Train's Library without tiles, assigned work first ([PER-247](https://linear.app/evans-software-solutions/issue/PER-247)) ([#712](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/712))

**PER-247 (Library PR): Train › Library without tiles, and Home's coach section offline.** Canvas rows T4 to T7. `domain/services/workoutLibrary.service.ts` splits the athlete's own workouts from assigned ones and orders assigned work by programme; `ui/hooks/useCoachPlans.ts` holds the coach and programme read that Home and Library share. Without the relationship read, Home now applies Train › Plan's rule to each workout, so another coach's workout is never shown as Next. `WorkoutRow` and `workoutSplit` are deleted. Train › Plan (T1 to T3) follows in its own PR. Not yet checked on a phone.

### 2026-12-22 — Wait for the library toast's timer before checking it ([#711](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/711))

- Fixed a flaky web test in `libraryWorkouts.test.tsx`: it now waits for the toast's timer to be set. Test only.

### 2026-12-22 — Start a session after a failed join ([PER-249](https://linear.app/evans-software-solutions/issue/PER-249)) ([#710](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/710))

Mobile only. A failed search or join left `TogetherLobbyController` in `unavailable`, and `TogetherStartContainer` accepted only `idle` or `disabled`, so Start failed for Nearby and Online.

- `TogetherJoinContainer` cancels a `browsing`, `unavailable` or `full` lobby when the screen loses focus.
- `TogetherStartContainer` cancels an `unavailable`, `full` or `selected` lobby when the athlete presses Start. `cancel()` publishes `idle` synchronously, which `TogetherLobbyContainer` needs before it hosts. Every other phase is still `connection-busy`.
- `togetherStartAfterJoin.test.tsx` covers 12 ways a Join can end, and a failed start followed by Join or Start, on the real lobby.
- Not run on a device.

### 2026-12-22 — Train as Plan, Library and Together, four tabs and Messages in the header ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#709](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/709))

**2026-12-22 · PER-242 step 2, PR 2: Train as Plan, Library and Together; Messages in the header.** Both modes have four tabs. `TrainHubContainer` owns header tabs over `useTrainSegment`; Plan embeds `CoachTabContainer` (`usePlanCoach` picks the coach) with `TrainOverviewContainer` inside it. The `(tabs)/coach` and `(tabs)/messages` routes only redirect; coach Messages is `/chat`. Link to Plan with `trainPlanRoute({ coachId?, sessionId? })`, which also opens Train on Plan. `useTrainCounts` feeds both the header tabs and Train's badge. My code and Together settings icons remain on Together only when access is locked or unavailable. Open: wording that still says "Coach tab". Not run on a device.

**Settled later:** the "Coach tab" wording was changed in #716.

### 2026-12-22 — Bring Nearby back with a reliable join ([PER-249](https://linear.app/evans-software-solutions/issue/PER-249)) ([#701](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/701))

Mobile only. `TOGETHER_NEARBY_ENABLED` is `true` (Brad, 22 Dec): this merges before the device runs, which use the staging build. Fallback: set it to `false`; the Online-only path keeps its tests.

- **Join:** `dualTransport` falls back to the other transport for the same lobby on a failed connect, or after `FALLBACK_AFTER_MS` (15 s). `lobbyController` keeps retrying until the 30 s deadline. `lobbyDiscovery.handOver` gives the search's discovery and connection to the join; hosts keep the socket open after a summary, and older hosts that close it are reconnected.
- **9 Dec `read_failed` (PERSISTENCE-MOBILE-G):** the host closed its socket and withdrew its advert together, consistent with a locked or backgrounded app (host side not observed). Host and guest now retry the rejoin every 5 s while in the foreground. A locked phone still drops the link; `expo-keep-awake` was not added.
- **After a pick:** `lobbyDiscovery.next()` drops queued probes for any other session (`wanted()`), so a retry or late partner step can't close the held connection.
- **Diagnostics:** `sdkErrors.ts` keeps an attempt's last six SDK errors for Sentry (`together.sdk_*`). Android modules emit `log` events.
- **iPhone hosts** advertise on Google Nearby (`IPHONE_HOST_ADVERTISES_GOOGLE_NEARBY = true`). Set it to `false` if device runs show it hurting iPhone to iPhone.
- **UI:** a Nearby host uses `TogetherOnlineSheetPresenter`; Join starts no radio until "Find an open lobby nearby", a scanned or linked Nearby invite is joined, or a typed code misses on the server (`not_found`, `network` or `timeout`) or gets no answer within `CODE_PREVIEW_WAIT_MS` (5 s). After that the server and Nearby race; the first to answer wins. `TogetherInvitePresenter` and `TogetherPreparingPresenter` are unused.
- **Older builds:** the native modules' methods are unchanged since they were added. A missing module stops at `AppUpdateGate` in release builds; otherwise a missing module or method ends as `unavailable`.
- **Defaults:** Start presets Nearby (`TOGETHER_DEFAULTS.connection = "local"`); no screen edits that default.
- **Android prompt:** the dialog pauses the activity and RN reports `background`. `promptLifecycle.ts` holds that event from the lobby binding and the Join and lobby screens until the request settles, then delivers it if the app is still away. `nearbyPermissionPrompt().before` wraps `dualTransport`, so no radio runs during the prompt; a timeout would not work, because Android stops JS timers while paused. `googleOnly` wraps the Google module, so a refusal fails only that transport and LAN still starts. Every start passes `TogetherRadioStart` (`person` or `automatic`); only `person` may prompt or take the `background` hold, and `automatic` re-checks what is granted each time. `abandonStart` ends a start still waiting on the prompt when the lobby is cancelled or suspended, because `stop` is queued behind it. A join that may prompt starts its 30 s deadline after the prompt. `nearbyPermissionLife.test.ts` runs whole host and guest sessions through each permission state. `ACCESS_COARSE_LOCATION` is declared and requested with FINE up to SDK 32; a test keeps the JS list, `TogetherNearbyModule.kt` and the manifest the same. Simulated in tests, not run on a device.
- **Open:** native compile and every radio path are unconfirmed; iPhone to Android with no network decides whether offline cross-platform ships; listing Nearby sessions through the server is written up on PER-249, not built.

### 2026-12-22 — German food data and nutrition market ([PER-246](https://linear.app/evans-software-solutions/issue/PER-246)) ([#699](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/699))

**2026-12-22 — PER-246 phase 0: German food data (backend).** Migration `20261222150000_food_markets.sql` adds `foods.ingredients_analysis_tags` and `profiles.nutrition_market` (`en-GB`/`de-DE`, NULL = unset; resolves to the preferences locale, then `en-GB`). `loadOffMarkets.sh` and the manual "Load Foods (Open Food Facts)" workflow load UK and German products straight into Supabase; `off-uk.jsonl.gz` is removed. Food search is market-scoped with own foods first and a whole-catalogue fallback. German Mealprint rows need Open Food Facts tag verdicts and fail closed on missing, unread or partly recognised ingredients; a vegan verdict alone never clears an allergen category. **Open:** the workflow has not been run on staging or Production; UK rows with falsely empty allergen lists are not addressed; no text index on `foods.name`; the mobile Market setting is a later phase.

### 2026-12-22 — New tab bar shape, mode pill and left-opening side menu ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#704](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/704))

**2026-12-22 · PER-242 step 2, PR 1: tab bar shape, mode pill, side menu.** `<TabBar>` draws a 66pt SVG outline with a dip when it has exactly four tabs (straight otherwise) and an ATHLETE/COACH pill (`tabbar-mode-pill`, replaces `tabbar-coach-dot`). New `<SideMenu>` foundation component; `ProfileDrawerPresenter` uses it in place of `<BottomSheet>`. Tab-bar measurements moved to `src/ui/navigation/tabBarGeometry.ts` and are no longer exported from the tabs layout or `coachTabs.ts`. Interim: the dip is empty until the P button (PR 3), and coaches and coached athletes keep five tabs on a straight bar until PR 2. Not run on a device.

### 2026-12-22 — Review and save workouts a partner logged for you ([PER-254](https://linear.app/evans-software-solutions/issue/PER-254)) ([#705](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/705))

Mobile only; no backend change, no migration, no new dependency. Brief: `specs/milestones/TRAIN-TOGETHER/ONE-PHONE-FRONTEND-BRIEF.md`. The athlete's side (A1–A14) is PR 2; nothing can be sent from the app until then.

- **API:** `OnePhoneApi` port and `adapters/onePhone`; every response is validated. A waiting workout must have content, a settled one must not.
- **`OnePhoneHost`** (signed-in root) refreshes the waiting list on launch, foreground and a `sent_workout` push, and owns the partner request sheet. `PARTNER_REQUEST_SCREENS` decides where that sheet may open: Together screens for now.
- **`useOnePhoneWaitingStore`** holds one account's list. A settled id is never brought back by a read already in flight. `useOnePhoneWaitingCount` is ready for the Together and Train tab counts (PER-242).
- **Review:** the server decides the state. `PAID_REQUIRED` keeps the workout and offers Subscribe; `WORKOUT_EXPIRED` and `NOT_FOUND` show it as removed; `NOT_WAITING` re-reads it.
- **Rule:** saved workouts end on a result page, not `history-workout`, which can render blank for an id only the server has.
- The notification listener now receives the push type.
- Device and staging checks pending: see PER-254.

**Changed later:** #708 lets partner requests appear on any screen, but not during a workout unless your own QR is open.

### 2026-12-22 — Home, Gyms, Together and coach content without tiles ([PER-247](https://linear.app/evans-software-solutions/issue/PER-247)) ([#706](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/706))

**PER-247 (first PR): Home, Recent PRs, Gyms, Together and coach content without tiles.** Canvas rows H, Y1, GY, G and C. Shared flat layout kit in `packages/mobile/src/ui/components/composite/Flat.tsx`. Gym create/edit moved from a sheet to `/gyms/new` and `/gyms/[id]` on `react-hook-form`. Partner invites can be shared as a link (`domain/services/partnerLink.ts`); the backend cancels the old code whenever a new one is issued, so the phone keeps and reuses its code until it expires (`state/partner-code.ts`, cleared on sign-out). Home's "Most used" counts come from `GET /sessions?status=completed` (`ui/hooks/useWorkoutUse.ts`), not a request per workout. Removed from Home: Log strip, weekly volume, active programme. Row T (Train › Plan and Library) is still to do, after PER-242's Train structure merges. Coach Today's sessions (C4, C5) follow in their own PR. Not yet checked on a phone.

### 2026-12-22 — Shared page layout and header on every screen ([PER-242](https://linear.app/evans-software-solutions/issue/PER-242)) ([#702](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/702))

Mobile only; no backend change, no migration, no new dependency. Tab set, tab bar, Train segments, side menu and floating bar unchanged (step 2).

- **`ScreenShell`** (`ui/components/ScreenShell.tsx`): `tab`, `pushed` and `sheet` templates; owns the top inset and the header. `card` marks a `modal` route (no top inset on iOS); leave it off for `fullScreenModal`. Insets come from `useSafeAreaInsets`, not `SafeAreaView`.
- **`HeaderBar`**: one 52pt row, `tab` and `pushed` variants; `large` stays for onboarding only. Hand-rolled headers, `TopBar`s and `TogetherBackButton` are deleted.
- **`TabChromeProvider`** (`ui/navigation/TabChrome.tsx`, in the tabs layout) owns the avatar, the menu it opens, the bell and the unread count. Coach Today refetches the feed into the cache; the bell re-reads it through the storage change bus.
- **`StackHeader`** draws the same header for routes that used the native one. The parent `exercises/filters` route has its header off; the nested stack draws it.
- **Rule:** `app/__tests__/tab-screen-shell.test.tsx` reads the `(tabs)` folder and fails if a tab doesn't open in `ScreenShell`, in either mode.
- **Set targets (FA10):** Save is at the bottom, shown after an edit on the screen (targets, details or a weigh-in logged there) or when the server confirms there is no target. A mismatch with the saved target never shows it: a coach or another device may have set it. `onSave` has the same guard.
- **Not built:** the canvas chart icon on Fuel (no "This week's nutrition" feature); chat icons (Messages is still a tab until step 2).
- Device checks pending: modal insets on iOS and Android, a single header on exercise filters, long titles and large text, the Save bar over the keyboard, the active session header.

### 2026-12-22 — Save workouts started empty for Free users at the workout limit ([PER-69](https://linear.app/evans-software-solutions/issue/PER-69)) ([#703](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/703))

Core only. No migration.

- **Problem:** `POST /sessions/record` ran the `create_workout` check for sessions with no `workoutId`, so a Free user at 3 of 3 could finish an empty or past workout but not save it (402, blocked sync).
- **Change:** no `workoutId` skips that check, because nothing is added to the user's workouts. The over-limit lock and the check on workouts the user doesn't own are unchanged. AC 9.4 updated.
- **Not verified:** whether sessions refused before this deploy clear without a manual retry.

### 2026-12-22 — Claude API provider switch, 5.5 models and real AI cost logging ([PER-104](https://linear.app/evans-software-solutions/issue/PER-104)) ([#695](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/695))

Core, db, infra, `@persistence/subscription-catalog` and scripts. One migration. No mobile or web change.

**Deploy order:** apply `supabase/migrations/20261222120000_ai_usage_log_model_cost.sql` (rollback in `supabase/rollbacks/`), then core. Set `ANTHROPIC_API_KEY` on the staging GitHub environment; without it staging stays on Bedrock.

- `AI_PROVIDER` picks the provider in `nutrition/services/aiBedrockClient.ts`; `ai/provider/aiProvider.ts` maps model ids and words requests per model. Staging `anthropic`, production `bedrock`. Rollback is that one value.
- Staging runs Haiku 5.5 for coach summaries, Loadout re-maps and meals. Photo, text, recipe and scan routes keep Haiku 4.5 and Opus 4.6 until `scripts/ai-eval` has been run.
- `ai_usage_log` records provider, model, tokens and cost for calls that reached a model. `spentInWindowUsd` sums the cost and falls back to the estimate.
- Prices live in `packages/subscription-catalog/src/aiModelPrices.ts`. A new model needs a row there, or its cost is recorded as null.
- **Open:** evals for four routes; the production switch (after the DPIA is signed and Anthropic answers on zero data retention); `aiJobWorker` needs the same provider env before its first job kind ships.

### 2026-12-22 — Sent workouts for one-phone partner logging ([PER-253](https://linear.app/evans-software-solutions/issue/PER-253)) ([#694](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/694))

Core, db, infra. Two migrations, applied before core: `20261222092000_sent_workout_notification_type.sql`, `20261222092100_together_sent_workouts.sql`. No mobile or web change; PER-254 builds the app.

- **Routes:** `/together/sent-workouts` (send, sender status, list, read, accept, decline) and `/together/one-phone` (settings, mute, previous-numbers permission and values), in `sentWorkoutRoutes.ts`. Shapes are in the PER-253 handoff comment.
- **Accept** calls `TogetherCompletionRepository.saveSentWorkout`, the same reviewed result as Together, with the sent workout's id as its identity. There is no second copy of the record or streak logic.
- **Refusals:** logging off or muted stores a `declined`, `delivered = false` row with no content. The sender reads `not_saved`; the recipient never sees it.
- **Content** is cleared once a workout stops waiting. Reads treat a workout past 48 hours as expired even before the sweep.
- **Sweep:** `SentWorkoutSweep`, every 15 minutes: reminder at 24 hours, last reminder within 4 hours of removal, then expiry.
- **Block and remove partner** both delete waiting workouts and clear previous-numbers permission; a mute stays. Behind a block, status reads return `null` for the person and the muted list leaves them out.
- **Notifications:** none to the sender on save (Brad, overriding the ticket). A block deletes both people's `sent_workout` notifications for every workout between them; removing a partner deletes only those of waiting workouts.
- **Partner requests:** the `friend_request` notification and push now carry `data.requestId`.
- **Decision (Brad):** no always-on connection for partner requests. PER-254 uses the push, and checks `GET /social/requests` while the person's QR code is showing and on foreground.
- **Open:** staging acceptance is not done. Brad is deciding whether the sender's decline and expiry notifications stay, and their wording.

**Settled later:** the sender is not told when a workout is declined or expires (Brad, 23 Dec).

### 2026-12-22 — `startEmptyWorkout` action, and untouched discards queue nothing ([PER-69](https://linear.app/evans-software-solutions/issue/PER-69)) ([#700](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/700))

Mobile only; no backend change, no migration, no new UI.

- **Start:** `useStartEmptyWorkout()` (`ui/hooks/useStartEmptyWorkout.ts`) returns `startEmptyWorkout`, for Library › Workouts (PER-242 step 2) and the P quick action (PER-247). It pushes `/(app)/session` with no `workoutId`, behind `useWorkoutTotalCapGate`. An open workout is reopened, never replaced. No caller until wave 3.
- **Discard:** `finalizeSessionCommand` skips the record when a cancelled session has no `workoutId`, isn't coach-run and has nothing entered in any set (`hasEnteredSetData`). Template and coach-run discards still record.
- **Already covered:** adding exercises, resume, offline finish and sync, and the "Add a set first" gate on Finish were in place; the first exercise, resume, offline sync, Finish and End paths now have tests for a workout started empty.
- **Open:** a Free user at exactly 3 of 3 workouts gets a 402 when a finished workout not from their own template syncs (`create_workout` gate in `sessionsRecordHandler`); affects "Log past workout" today. "Save as a reusable workout" not built: no shipped control exists.
- Device check pending.

**Settled later:** the limit problem was fixed in #703. "Save as a reusable workout" moved to after 1.4.0 (Brad, 23 Dec).

### 2026-12-22 — Upgrade to Expo SDK 58 ([#696](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/696))

Mobile only. No backend change, no migration. Not yet built natively or run on a device.

- **Versions:** Expo 55 → 58, React Native 0.88.2, React 19.3.0, TypeScript 6.0, Jest 30. Majors: Sentry 8, gesture-handler 3, view-shot 6, datetimepicker 9, netinfo 12. New direct dependency: `react-native-nitro-modules`.
- **iOS:** EAS image `macos-tahoe-26.6-xcode-27.1`; minimum iOS 16.4; UIKit scene life cycle from the template.
- **Android:** R8 and resource shrinking on in release builds. Keep rules live in `packages/mobile/proguard-rules.pro`; a new native library reached by name needs a rule there. compileSdk 37, targetSdk 36.
- **SDK defaults turned off:** `metro.config.js` sets `EXPO_PUBLIC_USE_RN_FETCH=1` (Expo's fetch rejects `{ uri }` uploads); `enableLegacyHeaderAppearance()` keeps opaque headers; the tab bar navigates itself because `navigateToTab` re-sends old params.
- **Tests:** don't add `@jest-environment node` to mobile suites; the default is already Node and the plain one breaks on Expo's globals. Router tests use React Native Testing Library 14 through the `testing-library-react-native-14` alias; the rest are on 12.
- **Open:** native builds and device regression; Sentry's Android mapping upload; `fingerprint` runtimeVersion; moving all suites to React Native Testing Library 14.

### 2026-12-18 — Set the app version to 1.4.0 before 1.4.0 work merges ([#693](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/693))

Mobile only. The app version is 1.4.0, so staging builds from here on are 1.4.0 builds.

### 2026-12-18 — Cancel toast timers when the page closes ([#692](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/692))

- **Coach web toast timers (fix PR):** five coach containers now clear their 2.5 s toast timer when the toast changes or the page closes. This fixes the `window is not defined` unhandled error that failed #688's unit run. Covered by a test in `libraryWorkouts.test.tsx`.

### 2026-12-17 — Online Together start never sent after a failed, cancelled or ended attempt ([PER-248](https://linear.app/evans-software-solutions/issue/PER-248), [PER-250](https://linear.app/evans-software-solutions/issue/PER-250)) ([#691](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/691))

**2026-12-17 — PER-248 / PER-250: Online Start after a dead attempt or an ended session.** Mobile, plus one server change: `POST /together/sessions` takes optional `replacesSessionId`; `free()` settles that own ended `active` leftover as `finished_empty` without recording, but only when every completed set it holds is in the new execution by set id (otherwise it records as before), so a same-workout restart records its sets once. Every other case keeps PER-248. The app must not ship to production before this server change. `TogetherCloudController.hasLiveAttempt()` decides retry vs host. Dead: discarded/detached/finished records, terminal joins, records with `sessionEnded` (set when a snapshot reports `sharingActive: false`) or a passed `endsAt`. `checkLiveAttempt()` reads the hosted session (2.5 s cap) before retrying; ended/404/not-an-active-member marks it dead, and a failure keeps retry. `TogetherCloudContainer.startHosting` and the detail-page intent use it; the lobby passes an Online intent for a cloud-marked workout to the Online sheet. `host()`/`hostWorkout()` replace a dead host attempt only with the same in-progress workout; a dead join is never hosted, and `cloud-join-unavailable` shows "This session is no longer available." with no Try again. Tests: `cloudSession.test.ts` (PER-248 and PER-250 describes), `TogetherCloudContainer.test.tsx`, `TogetherLobbyContainer.test.tsx`. Once a session is known ended, its queued actions are drained, and any it refuses with a definitive 4xx are dropped (own edits kept locally), so nothing queued can hold Start. Tests also in `production.integration.test.ts` (PER-250 describe). Open: PERSISTENCE-MOBILE-K device state was inferred (most likely discarded+retired); staging run End → Start again (one history entry) still to do.

### 2026-12-17 — Manual OTA update workflow for the staging channel ([#690](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/690))

**2026-12-17 · CI: staging OTA workflow.** Added `.github/workflows/mobile-update-staging.yml`, a manual OTA update to the `staging` channel with guards against production config. It was used to ship #689's app changes to staging installs.

### 2026-12-16 — Workout save 500: personal record overflow (Sentry PERSISTENCE-BACKEND-C; branch `fix/personal-record-overflow`)

Core only. No migration, no mobile change.

- **Symptom:** `POST /sessions/record` returned 500 in production (6 events, 16:02–16:04 UTC), `numeric field overflow` on the `personal_records` upsert. PR detection shares the workout's transaction, so the whole workout failed to save.
- **Cause:** `personal_records.value` is `numeric(10,2)`. Weight and distance were bounded (#510, #532) but reps and duration were not, so weight × reps (`max_volume`) or a duration (`best_time`) could reach 100,000,000. Sentry redacts params, so which one fired is not confirmed. Not a 1.28.0 regression: that code is the same in 1.27.0.
- **Fix:** `REPS_MAX` 10,000 (same as Train Together's `setSchema`) and `DURATION_SECONDS_MAX` 86,400 in `setValueSchemas.ts`. `recordSession` saves a count outside them (or fractional/negative) as blank via `storableSetCount`; set create/update answer 422. `candidatesForSets` drops any record value the column cannot hold, which covers rows stored before the bounds and the Together recovery path.
- **Tests:** `recordSessionOverflow.integration.test.ts` (PGlite, real column types) fails with the production error on the old code.
- **Follow-up, not done:** the mobile reps and duration inputs have no limit.

### 2026-12-15 — Centred first-launch loader; landscape photos move and zoom; no back swipe off the compare Overview (PER-245, after #684)

Mobile only. Brad's retest after #684:

- **First-launch loader:** `AppUpdateGate` showed `PLogoDrawLoader` bare while it checked the release policy (release builds only, so dev never showed it), so it sat top-left. It now sits in a full-screen centred `View` (`app-update-checking`). Every other page loader was checked: each already sits in a `flex: 1` centred box (or a centred in-body row under a header).
- **Side by side photos (`PanZoomPhoto`):** each landscape half covers its frame at the photo's real shape (from expo-image `onLoad`, 3:4 until then). Drag brings the cropped part into view, pinch zooms up to 4×, double tap resets; it never shows a gap at an edge. RNGH Pan + Pinch + Tap, reanimated shared values; the math is in `domain/services/photoPanZoom.ts` (worklets). After Inspector Brad: drag and pinch use `onChange` and add each step's change (`changeX/Y`, `scaleChange`) to the clamped position, so nothing builds up past an edge or the 4× cap; a pinch scales the move with the zoom so the frame's middle stays put; an effect re-clamps when the photo's shape or the frame changes. The halves move on their own; a new date or pose starts centred. Overlays over the photos are `pointerEvents="box-none"` so a drag starting near a date pill still moves the photo.
- **Back swipe:** `useNoBackSwipeWhile(mode !== "overview")` sets `gestureEnabled: false` on the compare screen in Wipe and Side by side (both containers), so a drag on the wipe or a photo never goes back a screen; the back button still works. Overview keeps the swipe.
- Device checks pending: pinch and drag feel in landscape, and that the wipe no longer swipes back on iOS.

### 2026-12-15 — Progress photo compare views, gallery routing, chart press-and-hold (PER-245, PR #684)

Mobile only. Brad's retest of the compare (with a reference landscape side-by-side screenshot):

- **Compare (`PhotoComparePresenter`, coach and athlete):** `CompareMode` is now `overview | side | wipe`, picked by a segmented switch. Overview is the two photos on the page; Side by side is full screen, landscape (`useLandscapeWhile`, both containers): dates over each photo, pose chips bottom left, ⇄ bottom right, ✕ back to Overview. The photos are not buttons. Each date opens a real list in a `BottomSheet`, and the date last opened is the side a thumbnail fills. The page is fixed when it fits (photos take the leftover height) and scrolls only when its rows cannot fit (small phone, offline, larger Text Size); the wipe keeps its drag either way. The weight / body fat / weeks strip stays.
- **Gallery:** "Add photos" (not "Add today's photos", also on You). With two or more dates a tile opens the compare (always on the Overview, Brad 15 Dec) on that date against the latest; each date's "Edit" opens the viewer (change date, delete). With one date a tile opens the viewer.
- **Viewer:** portrait now; landscape is only the compare's Side by side.
- **History charts (`HistoryChart`):** press and hold 250 ms (RNGH `activateAfterLongPress`) to scrub: guide line, highlighted dot/bar, a card with the value and unit and the date small in the corner (weekly steps: "w/c …", "Daily avg"); haptic on change; VoiceOver previous/next actions. Helpers in `domain/services/historyChart.ts`.
- Device checks pending: landscape lock and layout, the sheet over landscape, the fixed-height page on an SE, and whether a vertical drift while scrubbing scrolls the page.

### 2026-12-15 — Snap amount editor: sheet stays put for the keyboard; keyboard done only closes it (PER-245, after #683)

Mobile only. Brad's retest of #683: the keyboard lifted the whole Snap sheet although the amount editor sits well above it, and the keyboard's done key left the editor.

- `BottomSheet` gains `liftForKeyboard` (default true). False sets gorhom `keyboardBehavior="extend"`, which keeps a single snap point where it is. The Snap sheet passes false on the amount stage only, and only where Done clears a 300pt number pad with 16pt to spare (`amountEditorClearsKeyboard(height, fontScale)`: Done at 14% + 434pt × Text Size). iPhone SE, mini, 15/16 and larger Text Size still lift, so Done is never under the keyboard; 16 Pro, Plus and Pro Max at default text stay put. Search and fix still lift.
- `AiAmountEditorPresenter`: no `onSubmitEditing`; the done key just closes the keyboard, and the Done button leaves.
- #683 review leads (all fixed before merge): re-tick after a fix, fix-stage back undid a correction, a second fix read slices as grams, in-sheet capture sent after close, fix on rows added from search.
- Device check pending: gorhom is mocked in jest, so "stays put" is configuration-tested only.

### 2026-12-15 — Snap AI results: instant analysing state, tick foods, amount editor, fix a wrong food (PER-245)

Mobile only; no backend change, no migration, no new native dependency.

- **Delay before "analysing":** `captureSnapPhoto` downscaled (resize, compress, base64) before the sheet opened. It now calls `onPicked` as soon as the picker returns; `useSnapPhotoCapture` opens the sheet with a `{kind:"preparing", preview}` start (photo + Recognizing overlay) and hands over the photo when the downscale ends. A sheet closed meanwhile drops the result; a photo with no base64 shows "Couldn't read this photo".
- **Amount pill:** opens `AiAmountEditorPresenter` (number field, g or the AI/food serving, ½×–2× of the estimate, live `MacroRing`, Done/back). Quick Add's describe list keeps its type-in field without the chevron.
- **Tick foods:** each row has a tick (all on); unticked rows and their photo boxes dim and aren't logged; the Log button reads "Log N foods · X kcal" and is off with none ticked. The title counts every food the AI found.
- **Fix a wrong food:** tapping a name opens "Fix this food" (existing food search pre-filled with the AI's name); a pick replaces the row at the AI's grams and logs by `foodId` ("Changed from …"), "Keep as AI estimate"/"Back to the AI estimate", "Rename to …" when nothing matches. Names wrap to two lines.

### 2026-12-15 — Retest on build 40: Mealprint day, native keyboard key, one Train together sheet, coach plan page, safe areas, photo dates, history charts (PER-245)

Deploy order: core first (new `PATCH /users/me/progress-photos/:setId`), then an app build. No migration, no new native dependency.

- **Mealprint day:** swap on the open meal closes it at any time (`usePlanSwap.cancel()`; a cancelled request's answer is ignored, but it still counts toward the daily swap limit); each meal and option shows P/C/F (`mealMacroGrams`: server totals, else summed items); steer pills removed.
- **Keyboard:** iOS 26 shows its own Next key on number pads, so `KeyboardToolbar` renders only on iOS < 26 (`needsKeyboardToolbar()`, `keyboardToolbarBottomOffset()`); the active session's last field says Done.
- **Train together:** one sheet (`TogetherOnlineSheetPresenter` via `TogetherCloudContainer`): starting / start failed (Try again never hosts twice) / hosting (QR, code, Share, Copy, Who's in, join requests Let in/No, End) / guest / reconnecting. Partner visibility runs in the background with quiet retries (5/15/30/60 s) and no longer blocks the QR. The old Online panel, connection states, Retry connection, Join deliberately and Review my result are gone; Join screens lose the Online/internet labels and checklist. Brad kept join requests in the sheet, the Join this workout confirm and the End confirm.
- **Fuel:** logging from the Plan tab switches Fuel to Log on that day (`showFuelSection("log", date)`). The 9 Dec "order" note was the Quick log field order, done in #676.
- **Coach meal plans:** ⋯ menu on each plan row (Assign to a client, Edit plan, Add to my plans, Delete; long press still works; `useCoachPlanActions`); tapping a plan opens a read-only page `coach-meal-plans/view` (Edit in the header, Assign pinned at the bottom); editor and page respect insets.
- **Safe areas:** `clearHomeIndicator()` for pinned footers (active session Finish, workout detail Start, body history Log, session summary, exercise pickers); auth screens pad top and bottom. Audit table in the PR.
- **Progress photos:** Add photos has a date picker (EXIF default, no future days); the viewer has Change date (offline-safe `changeProgressPhotoSetDateCommand`, PATCH queued, 404 marked done); coach compare sides are tappable and stay put, swap button; athletes get `progress-photos-compare`.
- **History:** Steps tile opens `steps-history`. Steps, Weight and Body fat history share `HistoryChart` (unit y axis on round steps, date ticks, points on real dates, y domain from 12 months so it doesn't move between 1M/3M/12M) and `HistoryList` (hairline rows with month headers, no cards), with a summary (change over range, low/high; steps average vs previous period). You tiles show the 30-day change and a min–max mini chart. No weight goal exists yet, so no goal line for weight.

### 2026-12-13 — Train together Online only; sheet above the workout; shopping list entry points (PER-245)

Mobile only; no backend change, no migration, no new native dependency.

- **Train together start sheet drew under the active workout:** it was the first child of `TogetherLobbyContainer`'s fragment, before `children(...)` (the whole `ActiveSessionPresenter`), and gorhom's non-modal `BottomSheet` paints where it sits, so set rows and the Finish button painted over it. It now renders after the workout with the other Together sheets; a test pins the order.
- **Nearby off (Brad, 13 Dec: iPhone to iPhone never connected, search found nothing; Online worked):** `TOGETHER_NEARBY_ENABLED` (`src/domain/models/togetherNearby.ts`, false) hides Nearby everywhere. Start on the workout strip hosts Online for Training partners at once (QR/code/Share sheet); no How you connect / Who can join; Join lists partners' Online sessions or takes a code; Online invite links still join, a Nearby invite says it isn't available; the default Who can join setting is hidden. Nothing calls the lobby's host/browse/join, so no local network or Bluetooth prompt. Nearby tests run with the flag mocked on.
- **Shopping list:** an always-there "Shopping list" row on Fuel Log (under Your meals) and at the top of Meals (`ShoppingListEntryPresenter`, items left badge, empty copy); the Plan tab's "Shopping list" chip always shows; Clear list is a red pill (confirm) on every list with plans; header back falls back to Fuel when nothing is underneath.
- **Checks:** typecheck 11/11, lint 0 errors, prettier; Together/ActiveSession/Fuel/Plan/shopping jest: 124 suites, 2234 tests. Not run on a device.

### 2026-12-12 — Retest follow-ups from Brad's screenshots (after #679)

Core + mobile; no migration. Core before the app (the app still works against an older server: rows fall back as before).

- **"Logged food · 0.1 servings" on entries already logged:** #679 only fixed new plan logs. Day reads (`GET /nutrition/today`, `GET /nutrition/entries`) now go through `listByDateWithRefs`, which adds optional `refName` (food/recipe/meal) and, for foods, `refServingSize`/`refServingUnit`, one batched query per referenced kind, only for the caller's own entries. Mobile `entryDisplayLabel` order: cached name → `refName` → `customName` → fallback; `entryPortionLabel` uses the ref serving when the food isn't cached (0.4 × 100 g → "40 g"). The day cache is a JSON blob, so the fields persist. Coach client-nutrition views don't get them yet.
- **Coach Today "All clear" (and Calendar "Nothing booked") title was near-black on the dark card:** no colour set; now `$text`. A scan of Tamagui `<Text>` without a colour found no other real cases.
- **Home workout carousel cards had different heights:** the card fills its stretched carousel slot (`flexGrow`) and the chips row sits on the bottom edge (`marginTop="auto"`).

### 2026-12-11 — Staging retest fixes before the production TestFlight build (PER-245; branch `claude/kind-goodall-q79giu`, after #678)

Core + mobile + web; no migration. **Deploy order:** core first (new `DELETE /nutrition/shopping-list`, item amounts on Mealprint responses), then the app. The app still works against an older server (no amounts; Clear list stays queued until the route exists). No new native dependency.

- **Coach's own Plan showed client plans:** `GET /nutrition/meal-plans` returns every owned plan and coach-editor plans were `source: "manual"`. Coach-editor drafts now send `source: "coach"`; the server stores it only for an active trainer (`ownPlanSource`, else `manual`; PUT ignores it). Mobile `isClientPlan` (coach source, or with an active client) keeps those plans out of the Plan tab, switcher, Add-to-plan, New plan "start from", shopping-list rows and `defaultPlanId`; coach library unchanged. "Add to my plans" in the library long-press menu duplicates a plan into the coach's own plans. Unsent legacy library plans stay `manual` and still show until sent or deleted.
- **Plan-logged rows read "Logged food · 0.4 servings":** `servings` is a multiple of the food's base serving (usually 100 g); the row converts to grams only from the phone's food cache, and plan foods were never cached nor named. `logInputsForPlanMeal` now sends `customName`; `addPlanToDayCommand` caches the plan's foods (`foodsForPlanLog`, skips already-cached). Coach-plan quick logs still show "Quick log".
- **Mealprint whole day:** inline "Set calorie target" card and `no_target` button → `/(app)/fuel/targets`, back to Mealprint, re-read on save. `fitPlanToTarget` can now trade a step between two foods (calories held, macros closed): all macros within ±10% on 121 → 132 of 200 seeded days. Prompt carries per-meal P/C/F and a rule to reuse ingredients across meals (a request, not a guarantee). Day screen names any macro >10% off. Items carry `servingQuantity/Unit/Label` (`ai/itemAmount.ts`); meal cards list each ingredient with its amount.
- **Shopping list:** `DELETE /nutrition/shopping-list` (owner-scoped, idempotent, 204) + `clearShoppingListCommand` with sync ordering against other list writes; Clear list (confirm) on the list; entry points from the Mealprint header and the Plan tab (incl. empty Plan page). Same ingredient was already summed per food server-side; `deriveShoppingList` now also merges different food records with addable units (g, ml, same unit).
- **Invite a client:** mobile Who step chains Next across fields; contact is email only on mobile and web (label "Email", phone rules removed, existing phones untouched); last step says the invite was emailed to {email} and the code can be shared, with Done → Clients (web's Done also now goes to Clients). Invite email reworded: subject "{Coach} has set you up as their client on Persistence", body explains what the coach can do and how to accept; "Your coach" fallback.
- **Workouts:** PER-139 wrote set targets into new sessions as values; now targets only set the set count and show as the reps placeholder, and set n pre-fills only last completed reps for set n (never weight; none in a coach-run session). `KeyboardToolbar` (Prev/Next/Done) on the active workout and workout editor; Next chains reps → weight → next set; `selectTextOnFocus` on number fields. Sessions started before this build keep their written targets.
- **Checks (merged branch):** prettier, typecheck 11/11, lint 0 errors; web vitest 151 files / 2956 tests. Core full coverage run on the Mealprint branch alone: 7574 tests, 97.9% statements. Full mobile jest left to CI. Not run on a device.
- **Not in this change:** headers + tab bar consistency (PER-242 item 8), onboarding wording (TBC), Train Together (not retested).

### 2026-12-11 — iOS staging build: "Pods project is damaged" (EAS 37ec450c, build 37)

- **Symptom:** iOS staging build of 5ae882f7 failed in Run fastlane with a module map "not found" for every pod and `no such module 'Expo'`. Android built. Build 36 (8be51247, 9 Dec) passed on the same image (Xcode 26.2, CocoaPods 1.16.2).
- **Cause:** the first real error is `The project 'Pods' is damaged … -[XCSwiftPackageProductDependency _setSavedArchiveVersion:]`: Xcode read the root object as the Swift package product that RN's `spm.rb` adds for together-nearby's `NearbyConnections` in post_install. With `deterministic_uuids => false` (set by RN's `react_native_pods.rb`), CocoaPods' `TargetUUIDGenerator` keeps every object's sequential UUID but resets `@generated_uuids` to the leftover spare UUIDs, so once they run out the counter restarts near zero and a post_install object can take an existing UUID (here the root PBXProject's). Whether it hits depends on the object count: adding `react-native-keyboard-controller` (#676) changed it. Reproduced in Ruby against CocoaPods 1.16.2 + xcodeproj 1.27.0 sources: 20 of 2,001 object counts collide; 0 with the fix.
- **Fix:** `plugins/withPodsUuidCollisionFix.js` (app.json) prepends a `Pod::Project#generate_available_uuid_list` override to the Podfile that drops UUIDs already in use. Checked with `expo prebuild -p ios`: the patch sits at the top of the generated Podfile, before `react_native_post_install`. Not yet verified by an EAS build.
- **Note:** `plugins/__tests__/withExpoSQLiteHeader.test.js` never runs: jest only matches `.ts`/`.tsx` tests.

### 2026-12-10 — Staging review follow-ups (PER-243, PER-244; branch `claude/kind-goodall-q79giu`, after #676)

Core, infra, mobile, one migration. Brad reviewed staging after #676 merged.

**Deploy order:** apply `supabase/migrations/20261210160000_drop_invite_client_by_email.sql` (rollback in `supabase/rollbacks/`), then deploy infra + core together (new `ClientInviteQueue`/`ClientInviteDlq` + worker Lambda linked to the API route), then the app build (same build as #676; no new native dependency here).

- **Client invites (PER-243):** the Supabase RPC `invite_client_by_email` is dropped (SECURITY DEFINER, callable over PostgREST, revealed account existence; nothing called it after #676 retired `POST /trainers/me/invitations`). `POST /trainers/me/client-profiles/:id/invite` now only publishes `{ trainerId, profileId, code }` to `ClientInviteQueue` (`infra/invites.ts`, DLQ after 3, batch 1, max concurrency 2) and returns 201; the worker (`src/clientInviteWorker.ts` → `application/coaching/clientInviteWorker.ts`) sends the email and, for a live account, the `coach_invite` notice, throwing only for retryable failures (per-code Resend idempotency key, notice de-duped, cancelled/expired codes skipped). If publishing fails or no queue is configured (tests, local) the route sends the email inline with no account lookup or notice, so the response never depends on the address. DLQ and worker-error alarms in `infra/monitoring.ts`.
- **Mealprint whole day (PER-244):** the model's foods and amounts were never corrected: a 1,500 kcal / 5-meal day came back at 2,417 kcal, and four meals tripped the one-plate portion ceiling (`flaggedPortion`), which is what showed CHECK / "needs a swap" — not allergens. New `ai/fitPlanToTarget.ts` re-sizes servings on the server (0.25 grid, per-item band, hard per-meal ceiling) so a day lands within ±7% kcal and as near the macros as the chosen foods allow; plan-generate fits after alignment and before verification, the prompt carries each named meal's kcal share, and plan-meal-swap fits options to what's left of the day. Allergen/exclusion flags stay as the safety net.
- **Your meals:** each row has a remove (x, confirm) beside Rename; at least one meal stays; defaults can be removed; a meal added offline can't be removed until it syncs. Saved through the existing `PUT /nutrition/user-meals` queue; the server archives the meal and keeps entries logged into it.
- **Sync 404 `entry_not_found`:** a removed food reappeared after a Fuel refresh (the refresh read the day before the DELETE committed and a follow-up refresh was dropped), so it was removed again and the second DELETE 404'd and stuck. `useGetFuelToday` now re-runs a refresh asked for mid-flight, doesn't cache a read that raced a day write, and hides entries whose DELETE is queued; `deleteEntryCommand` queues one DELETE per entry and drops unsent edits/creates; the drain treats 404 `entry_not_found` on DELETE as done and on PUT as lost to a delete (dropped). Retry on an already-stuck item clears it.
- **Check-in form on one page (Brad's product call):** every question on one scrollable page, one Send; Send validates with the existing resolver, shows each error under its question and scrolls to the first; header reads "N of M answered". Drafts still save per answer; `step` is written as 0 and ignored, so older drafts open. 422s land on the right question.
- **Checks:** see the PR. Nothing run on a device.

### 2026-12-10 — Staging audit fixes (9 Dec test session; Linear PER-241, design brief PER-242; branch `claude/kind-goodall-q79giu`)

Core, web, mobile, db and `@persistence/subscription-catalog`. Three migrations. Design work Brad asked only to scope goes to Linear as a Claude Design brief, not the repo (Train tab structure, quick start in the tab bar, training partners, onboarding role step, session-today cues, workout share card).

**Deploy order:** apply `supabase/migrations/20261210120000_coach_invite_notification_type.sql`, `20261210120100_coach_message_notification_type.sql` and `20261210140500_workout_exercise_set_target_ranges.sql` (rollback in `supabase/rollbacks/`), then core, then web, then the app build. Until the enum migrations run, the invite notice and the athlete chat row fail and are caught; invites and messages still work.

- **Coaching (core/web/mobile):** reviewing a check-in marks its `coach_events` row actioned/read in the same transaction, so it leaves Today (web and mobile caches refresh). Issuing a client invite emails the profile's contact address through Resend (`coaching/clientInviteDelivery.ts`; failures logged and tolerated, idempotent per request) and, when the email matches a live account, sends a `coach_invite` notification deep-linking to accept-invite with the code; the coach's response never reveals whether the account exists. No QR on the coach side (web step 3 QR and `qrcode` dep removed; dead mobile `AddClientSheet` deleted); client copy no longer mentions scanning. Legacy `POST /trainers/me/invitations` is retired: any signed-in caller gets 410 `{code:"invite_route_retired"}` (401 without a login); the route stays because shipped 1.2.0/1.3.0 builds call it, and `inviteClientByEmail`, `InviteError`, mobile `ApiPort.inviteClient` and `useInviteClient` are gone. The Supabase function `invite_client_by_email` (migration 007) still exists and can reveal whether an account exists: drop it in a follow-up.
- **Chat/notifications (mobile + core):** Send uses `IconSend` and is disabled when empty; 18 screens use the shared `KeyboardAvoider` (padding on both platforms, needed under Android edge-to-edge); blank coach name reads "Message your coach"; Android 13+ notification prompt keys on `canAskAgain` + a stored flag (key `notification_permission_requested_v2`, so existing installs are asked once more) and creates the channel first, and a later grant registers the chat device; the Stream webhook writes one unread `coach_message` row per coaching thread for the athlete (never pushed, bumped while unread); chat pushes now carry a preview: `chat/chatPushTemplates.ts` sets the Stream `message.new` push templates (v3) on the first `POST /chat/devices` per container, on the stage's named configurations and each type's default one (phones registering with no name) (title = sender, body = text cut to 150 characters, "Sent a photo" for photos), and the athlete→coach coach-event push carries the text too, reversing PER-120's no-text rule (needs a core deploy); notification settings show coach/coached categories only to whom they apply; "Share everything" on data-sharing consent; athlete Home fetches its coaches so booked sessions show.
- **Train Together:** server accepts phone times up to 5 min ahead (`TOGETHER_CLOCK_SKEW_MS` in `together/shared.ts`; create, join, recover, offline completion), which fixes the Android online start and the nearby guest save; mobile sends ISO times; an online guest's save waits up to 15 s for `finalizing`; Nearby advertises and discovers on LAN and Google Nearby at once (`adapters/together/dualTransport.ts`; iOS prefers LAN per #507, Android prefers Nearby) and Android asks for Bluetooth/nearby permissions first; partner scanner opens in its own sheet after the camera grant; raw partner code removed; rating screen pads the top inset on Android; workout summary shares as an image (view-shot + expo-sharing, text fallback).
- **Nutrition / sheets:** `BottomSheet` handles Android back (topmost only; new `dismissible` prop) and unmounts content after a swipe close, which releases the barcode camera; quick log blocks with a spinner while reading a label and puts Meal, then Calories, first; the meal picker is a floating list. Coach meal plans are followed on receipt (default on the Plan tab; intro sheet's single "View plan" marks it added — gap: a swiped-away intro reopens next session), "+" asks which meal slot, coach-plan meals open a read-only detail, and the card title is the coach's meal name.
- **Web meal-plan builder:** food search ranked by match with an amount picker and live macros; coaches create recipes and saved meals on web (`POST /recipes`, `POST /meals`); web and mobile edit recipes and saved meals in full: `PUT /recipes/:id` takes optional `ingredients`/`providedTotals` and `PUT /meals/:id` optional `items`, with POST's validation and errors (400 `unresolvable_items`, 409 `nutrition_source_changed`, 404 for non-owners), one transaction with `FOR UPDATE`, stable ids and recomputed totals; `GET /recipes/:id` returns each ingredient's food; mobile adds `fuel/recipe-edit` and `fuel/meal-edit` through the offline queue; logged entries, Mealprint and coach-plan items keep their stored values; a plan meal's slot now follows its name, so "Breakfast — oats" in a later position lands under Breakfast (existing plans correct on their next real save).
- **Workouts / exercises:** per-set rep ranges (`repsMax` on set targets, `target_reps_max` column; server recomputes min/max; older builds sending only `reps` keep stored ranges) in mobile create/edit, coach web builder, detail and active session; exercise filter is a chip and the gap above it is gone; full-width Create Exercise; detail shows image/GIF media inline and a video panel that opens externally, cards show thumbnails. **No exercise has media**: the seed catalogue has none and spec 16 upload isn't built. Coach Quick edit still edits exact reps; Together template sharing drops `repsMax`.
- **Home carousel:** lists own workouts, then coach-assigned, then templates while "Show template workouts" is on (`application/queries/show-template-workouts.ts`, `domain/services/homeWorkoutCarousel.ts`); before, a new account saw nothing. Staging may also lack templates if `bun run seed:workouts` was never run there.
- **Copy:** Loadout/Mealprint/Train Together are explained in plain words before the brand name across onboarding, recommendation reasons, catalogue lines, iOS plan cards, paywall rows, web pricing and coach join (`ADAPTIVE_SUITE_PLAIN`). Store listings should mirror the catalogue lines. Premium shows on the onboarding nutrition page on main; the tester's build predated #672.
- **Keyboard (iOS and Android), follow-up after Brad's review:** adopts `react-native-keyboard-controller@1.20.7` (the SDK 55 pin) — **native dependency: needs a new build; do not ship an OTA from this branch to 1.3.0 binaries (`runtimeVersion` is `appVersion`, and `KeyboardProvider` would crash them) — bump the app version first.** `KeyboardProvider` at the root; `foundation/KeyboardAvoider` (library avoider, measures its window offset so page-sheet modals pad correctly), new `foundation/KeyboardAwareScroll` (scrolls to the focused field, `clearFooter`) and `foundation/TextInput` (renders gorhom's `BottomSheetTextInput` inside sheets, so sheets lift at all); `BottomSheet` uses `android_keyboardInputMode="adjustPan"`. Lint bans RN `TextInput`/`KeyboardAvoidingView` and direct library imports in `src/ui` outside the wrappers. Chat composer sits on the keyboard and the list scrolls to the newest message. Footer clearances are estimates; tall sheets shrink but don't scroll to a low field.
- **Android chat photos:** "We couldn't use that photo" came from RN's Android `fetch(file://)` failing in OkHttp. `readLocalFile` on Android now returns `{uri,size}` via `expo-file-system` (~55.0.22, already autolinked: no new build needed for this part) and presigned uploads stream the file (`UploadFile = Blob | LocalFileRef`); `UploadImageStepError` names the failing step.
- **Not fixed:** staging Supabase still uses the built-in mailer (2/hour); point Auth SMTP at the SES credentials `infra/email.ts` writes to SSM.
- **PR #676 review fixes:** web edits send the exact stored amount until the coach edits it (`stored`/`pickedAmount`; rounding had made a rename look like an ingredient change and replaced imported totals); `coach_message` write is one transaction under a per-thread advisory lock and remembers its last 50 message ids; the invite email and account notice run side by side (a small timing gap remains if the push is slower: a queue would close it); `FormFillContainer` closed-form fixture was date-bound (14-day prune) and failed everywhere from 2026-12-10. `isNewerThanRead` now counts a sync in the same millisecond as the read as not yet in it (`>=`; a fast CI runner made `TrainOverviewContainer`'s #598 race test fail intermittently).
- **Checks (merged branch):** prettier, typecheck (11/11) and lint (0 errors) pass, also after the keyboard merge. Core `vitest --coverage` 491 files / 7479 tests, 97.85% lines / 93.84% branches. Web `vitest --coverage` 151 files / 2953 tests, 98.13% / 94.41%. Mobile jest: 855 suites passed before the 55-min limit; the only failures are `FormFillContainer` and `SubscriptionSelectionContainer` (17 tests), which fail identically on main @ 6fd75b7, so not from this branch. Nothing run on a device.
- **Merge notes:** branches were combined by hand in `notificationRepository.ts`, `packages/db/src/schema.ts`, `NotificationRow.tsx` (both new notification types kept) and `WorkoutRatingPresenter.tsx` (top inset + `KeyboardAvoider`; `Platform` import restored). The chat migration was renumbered to `20261210120100` to avoid a version clash.

### 2026-12-09 — Together refused a valid credential on a phone whose clock lags the server (Sentry PERSISTENCE-MOBILE-B; branch `claude/wonderful-wright-f4odyu`)

Mobile only. No backend, migration or UI change.

- **Symptom:** on staging build 1.3.0 (13), an Android tester with an admin Premium+ grant saw "We couldn't verify your Together access". Sentry: `POST /together/offline/devices` → 200, then `together.lobby: failure {code: "expired"}` on every retry. The grant was fine (an earlier event, before the grant, was a 403 `paid-required`).
- **Cause:** `fresh()` in `adapters/together/security/identity.ts` required `issuedAt <= now` with no margin. `issuedAt` is the server's clock and `now` the phone's, so a phone running behind the server by more than the round trip refused a credential issued a moment ago (`CREDENTIAL_EXPIRED` → `expired`). `validateFriend` had the same comparison. Resyncing the phone's time doesn't reliably clear it.
- **Fix:** `CLOCK_SKEW_MS` (5 min, matching the server's ±5 min registration window in `offlineRepository.ts`) on the issue time only, in `fresh()` and `validateFriend`; `localLobby`'s verification cache uses the same margin for `validFrom`. Expiry checks are unchanged (exact on the phone's clock). The server's own `fresh()` compares only server-clock times and is unchanged.
- **Tests:** the three tests that pinned "issued 1 ms in the future is refused" now pin "beyond the margin is refused" and add "within the margin is accepted" (security, provisioning, hotPath).
- **Checks:** prettier, typecheck, lint (0 errors), mobile Together suites 32/897.
- **Workaround until the build ships:** set the phone's clock 1–2 minutes ahead (under ~4 min).

### 2026-12-09 — Coach web chat stuck on "You're offline" (no ticket; branch `claude/wonderful-wright-f4odyu`)

Web and infra only. No migration, no core or mobile change.

- **Symptom (Brad, release review):** `POST /chat/token` returns 200 but Messages shows "You're offline. Messages send when you're back online."
- **Cause:** the CloudFront CSP `connect-src` (`infra/web.ts` + `webConnectSrcOrigins`) never listed Stream, so the browser blocked `stream-chat`'s socket to `wss://chat.stream-io-api.com`. `connectUser` failed with no status and `ChatProvider` reads a status-less failure as offline.
- **Fixes:** `webConnectSrcOrigins` adds `https://chat.stream-io-api.com` and `wss://chat.stream-io-api.com` (host from `stream-chat@9.55.0`'s default baseURL; no `location` option is set). `infra/web.ts` also adds the private media bucket's regional origin (`https://<CoachPrivateMedia>.s3.<region>.amazonaws.com`), because the coach web PUTs resource files there with presigned links and the CSP blocked those the same way. `toFailure` now reads Stream's `StatusCode` (on the error or JSON in its message), so a refused socket (bad token, wrong key) shows as an error, not offline. Mobile `toChatError` (`adapters/chat/stream-chat.adapter.ts`) gets the same `StatusCode` reading; mobile has no CSP, so only the classification applied there.
- **Checks:** prettier, typecheck, lint, web build, web `test:unit` (150 files / 2935 tests, coverage on), mobile jest on chat adapter + commands (51 suites / 779 tests).
- **Not verified:** a deployed stage. Confirm on staging after deploy: Messages connects; a resource upload succeeds; DevTools console shows no CSP violations on `/coach`.

### 2026-12-09 — Coach sign-up and checkout on web (no Linear ticket; branch `claude/elegant-gauss-8vdber`)

Core, web and `@persistence/subscription-catalog`. No migration, no mobile change.

- **Decisions (Brad, 9 Dec):** web checkout, pay first, no trial, app prices. Flow: account → client band + "train with the app yourself?" → recommended coach plan first, monthly/yearly → Stripe Checkout → `/coach/you/setup`. A live store subscriber is refused.
- **Shared rule:** `recommendCoachTier(band, trainsSelf)` in `packages/subscription-catalog/src/coachRecommendation.ts` (16_30 → coach_pro, 6_15 → coach, 1_5 → individual_trainer only when they don't train themselves, else start_up_coach_plus). Web uses it. Mobile still has its own `coachTier`; PR #672 rewrites it and should call this instead.
- **Core:** `POST /coach-checkout` and `GET /coach-checkout/:sessionId/status` (`application/coachCheckout/`), mounted in `loadoutRoutes`. Authenticated, email-verified, rate-limited per IP (10/min) and per account (5/min). Tier and Price come from `subscription_tiers` (active `is_trainer_tier` row, `stripe_price_id_monthly|yearly`); the Price is retrieved from Stripe and must be active, in the tier's currency, at the cadence's interval and exactly `price_monthly|price_yearly`, else 503 `plan_unavailable`. Refusals: `store_subscription`, `already_coach`, `active_subscription` (409), `account_ineligible`, `email_not_verified` (403). Session metadata `channel: coach_web`.
- **Eligibility = the active-unique index (Inspector Brad, #673):** judged on `payment_status IN LIVE_SUBSCRIPTION_STATUSES` with no expiry or tier clause, because that index decides whether the webhook can write the coach row. Under `withUserSubscriptionLock`, lapsed prepaid grants (`metadata.source` `administrative_grant` / `business_voucher`, `expires_at <= now()`) are first set to `expired` (access-neutral, as `expireLapsedBusinessVouchers`). A lapsed Stripe or `rc_` row is refused, not touched: its renewal may only be late.
- **Second sweep (#673):** a coach row that still loses the slot (another live row lands while the Session is open) raises a critical `[stripe:alert]` `coach_checkout_row_dropped` in `handleSubscriptionCreated`'s collision branch, the one place that knows (`checkout.session.completed` can arrive first). The slow return state links to support. `pageshow` with `persisted` (Back from Stripe) frees the Pay button and drops the attempt id.
- **Access:** no new webhook code. `customer.subscription.created` already writes `user_subscriptions` for any catalogue tier from `subscription_data.metadata`, and `update_subscription_limits_trigger` sets `role = personal_trainer` for an `is_trainer_tier` row, the same path an in-app (RevenueCat) coach purchase takes. `checkout.session.completed` now returns early for `coach_web` (it fell through the founding path as a no-op before). Status `accessReady` = `hasActiveCoachSubscription`.
- **Web:** `/coach/join` (`coach/join/CoachJoin.tsx`, `joinLib.ts`) and `/coach/join/done` (`CoachJoinDone.tsx`, polls every 2 s, opens setup). Sign-up is `signUpWithPassword` in `coachAuth.ts` (GoTrue `/signup`, app rules: 6+ chars, confirm). Email confirmation and sign-in come back via `?next=join` (`afterSignIn` in `lib/coachPlans.ts`, only that value is honoured). Links from coach sign-in, the pricing Coaches tab, the `from=coach` note and the FAQ. Prices from `/subscription-tiers` (`lib/tierPricing.ts`, shared with Pricing).
- **Copy:** `COACH_SUBSCRIPTION_REQUIRED_MESSAGE` now says only what is missing (the app may show it and must not point at a web purchase). Setup checklist "Choose a coach plan" left as is; replacement proposed to Brad.
- **Tests:** core handler (refusals, rate limits, status), Price verification, PGlite integration with the production trigger functions (webhook grant → role → workspace access, replay idempotent, eligibility); web sign-up, questions → recommendation, payment, refusals, callback, return page.
- **Gates:** prettier, typecheck, lint, build pass; core `test:unit` 489 files / 7429 tests with coverage; web 149 files / 2927 tests (three unrelated web tests timed out once under the parallel turbo run and pass alone).
- **Not verified:** any call to real Stripe or GoTrue. Whether the four coach tiers have `stripe_price_id_*` set at app prices in staging/prod (no migration sets them; checkout answers `plan_unavailable` until they do). Not rendered in a browser.

### 2026-12-09 — Onboarding sells the plans; entry copy follows the PER-103 tiers (branch `fix/tier-copy-entry-onboarding`, no ticket yet)

**Review fixes (Inspector Brad, 3 leads on #672):** a page skipped then answered now counts as answered on the plan page (`fromAnswers` checks `completedPages`); the train page is "Step 5 of 5" again; a coach PUT that omits `coachTrainsSelf` (older app build) leaves the stored answer alone instead of clearing it. Tests added for each.

Decisions are Brad's, taken in session on 8 Dec 2026. Nothing committed yet.

- **Recommendation rules** (`onboardingRecommendation.ts`):
  - Athletes are never recommended Free. Premium is the floor; "Continue with Free" stays on the plan page.
  - New answer `nutrition_meal_plans` (build your own meal plans, PER-133) is the Premium rung on the nutrition page.
  - Coach plan = client band + new `coachTrainsSelf`. Only 1–5 forks: trains too (or unanswered) gives Start Up Coach +, clients only gives Start Up Coach. The athlete answers no longer affect a coach.
  - Reasons lead with the answers the plan is needed for, then what the plan adds; a Free-level answer is never a reason.
- **Coach path** skips `nutrition` and `train` (`onboardingPagesFor`). A coach restored onto either page is moved to the plan page. The role page asks "Will you train with the app yourself?".
- **Question pages:** each option carries three benefit bullets for its plan.
- **Plan page:** every plan shows, recommended one first and in full, the rest compact; the "Show other plans" toggle is gone. A journey with both question pages skipped is headed "Our most complete plan", not "Based on your answers".
- **Backend:** migration `20261208130000_onboarding_meal_plans_coach_trains_self.sql` adds `onboarding_states.coach_trains_self` and widens the answer check. The PUT body takes `coachTrainsSelf` as optional so older app builds still save. **Deploy the backend and migration before the app build that sends either value.**
- **Catalogue:** Premium gains "Build your own meal plans", so the in-app cards and web pricing show it. The store listings are one line behind until Brad updates them.
- **Copy fixes from the audit:** purchase success screen follows the catalogue (Free no longer reads "Subscription Activated!" with unlimited workouts); the gate label drops "monthly limit"; web pricing table gains Unlimited workouts, meal plans, Train Together and AI rows; Home labels Snap AI as Premium+; founding Premium+ blurb.
- **Checks:** core onboarding and analytics tests (98), catalogue tests, web page tests (144), mobile jest on 39 onboarding, subscription and paywall suites, typecheck on core, db, catalogue and mobile, prettier on changed files.
- **Known failures, not from this change:** `SubscriptionSelectionContainer.test.tsx` fails 16 tests with and without it; web typecheck fails locally on file-name casing clashes in `src/coach/`.
- **Not done:** full suites, build, and any run on a device or simulator. The welcome screen still says five steps for a coach, whose path is now shorter.

### 2026-12-08 — Client-profile retention sweep fails every night on postgres.js (Sentry PERSISTENCE-BACKEND-A; branch `fix/client-profile-purge-date-param`)

Core only. No migration, endpoint or mobile change.

- **Symptom:** the `coach-client-profiles-retention` sweep in
  `accountPurgeCron` failed every night at 05:00 UTC on staging since
  PER-108 (#540, 20 Nov): `The "string" argument must be of type string …
  Received an instance of Date`. Neither phase ran, so never-accepted
  profiles kept their contact details past the 90-day promise and
  tombstones were never hard-deleted. The cron isolates sweeps, so the
  others still ran.
- **Root cause:** `purgeUnaccepted` compared a raw ``sql`GREATEST(...)` ``
  with the `cutoff` Date. Against a raw `sql` expression Drizzle binds the
  value as-is (no column encoder), and postgres.js with `prepare: false`
  cannot send a Date for an untyped parameter. PGlite accepts one, so the
  integration tests passed.
- **Fix:** bind `cutoff.toISOString()`. New test in
  `coaching.integration.test.ts` logs the params Drizzle binds for the sweep
  and asserts none is a Date (red without the fix, green with it). A grep of
  core found no other Date bound against raw SQL (the rest are strings or
  numbers).
- **Not checked:** whether production runs this sweep; Sentry only showed
  the staging Lambda. Backend events have `environment: unknown`.
- **Gates:** prettier, lint, core `test:unit` (486 files, 7336 tests,
  coverage above thresholds) pass. Root `typecheck`/`build` fail locally only
  in `packages/web` on `main` too: macOS's case-insensitive filesystem
  clashes `WorkoutBuilder.tsx` with `workoutBuilder.ts` and
  `MealPlansLibrary.tsx` with `mealPlansLibrary.ts` (Linux CI is unaffected).
### 2026-12-08 — Coach tab icons and the tab bar on client screens match C2b/C3b (PER-185) ([#663](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/663))

- Coach tabs: Today `IconInbox` (new, end of `icons.ts`), Library `IconBook`, You `IconUser`. `COACH_TABS`/`coachTabsWithUnread` now live in `packages/mobile/src/ui/navigation/coachTabs.ts`; `(tabs)/_layout.tsx` re-exports them.
- `/clients/[id]` stays a stack route. It draws the coach tab bar itself: `CoachStackTabBar` → `ClientDetailContainer` `bottomBar` → `ClientDetailPresenter`. A tab tap calls `router.dismissTo` (pops to the tabs, or replaces when opened from a deep link). Sub-screens have no bar. `showsCoachTabBar(segments)` names the screen. `ActiveWorkoutOverlay` uses it to lift the workout bar there.
- The tab-bar geometry is mirrored in `coachTabs.ts`: `coachTabBarHeight` = 60 + inset + 8, the same contract as the tab layout. The Notes footer sits 24pt above the bar, clear of the COACH tag.
- Round 2: foundation `<BottomSheet>` reports open/closed to an optional `SheetPresence` host (`useSheetPresenceHost` / `SheetPresenceContext` / `useReportSheetPresence`). `ClientDetailPresenter` hosts it and hides the coach tab bar while any in-place tab sheet is open. Presence is `visible || !settled`, derived during render, so there's no frame without it. `settled` goes false on open and true on onChange(-1) or a 1 s fallback (`CLOSE_SETTLE_MAX_MS`). A pan-down close settles before `visible` drops, so it frees the bar at once. Use the same host for any other screen that pins chrome over in-place sheets.
- First test in the repo to use a real `expo-router/testing-library` tree: `app/__tests__/coach-client-tab-bar.routing.test.tsx`. It needs a mocked `getDevServer` and a `react-native-reanimated/mock` stub; the file says why.
- Verified: unit and routing tests, and web harness screenshots against C2b/C3b/C3.8b. Not verified on a device.

### 2026-12-08 — Give the Your meals sheet's async form waits a 5 s timeout ([#665](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/665))

test(mobile): `fuelDrawers.test.tsx` async form waits get a 5 s timeout (flaky under CI load since #662; failed #664 once). Test-only.

### 2026-12-07 — Retire the old Today's plan screen, planned rows and old shopping list (PER-178) ([#664](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/664))

- **Issue:** [PER-178](https://linear.app/evans-software-solutions/issue/PER-178) · PR #664 · branch `claude/per-178-retire-old-plan`.
- **Outcome:** Fuel Log no longer reads or draws the Mealprint day plan (PLANNED rows, "Mealprint plan · Edit / Clear" row and its confirm dialog removed). Deleted `PlanTodayContainer`/`PlanTodayPresenter`, old `ShoppingListContainer`/`mealprint/ShoppingListPresenter`, `useShoppingList`, `useMealprintEntry`, `useGetActiveMealPlan`, `useLogPlanMeal`, `useReplacePlanMeal`, `MealSwapFeedback`, `ClearPlanConfirmDialog`. `/fuel/plan-today` now redirects to Fuel › Plan; `/fuel/shopping` redirects to the N23 list `/fuel/plans-shopping`.
- **Kept for a cleanup ticket:** backend day-plan / shopping endpoints, mobile port/adapter methods, storage caches, `logPlanMealCommand` + sync replay (queued items must drain), unused domain helpers, already-dead `MealprintEntryCard`.
- **Verified:** mobile typecheck, lint, prettier, full jest with coverage (thresholds met); CI on the head.

### 2026-12-07 — Quick log drawer and Your meals sheet match N2e/N1b (PER-176) ([#662](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/662))

- **Issue:** [PER-176](https://linear.app/evans-software-solutions/issue/PER-176/quick-log-drawer-and-your-meals-sheet-match-n2en1b), branch `claude/per-176-quick-log-drawer`, on top of PER-174 (#655).
- **Outcome:**
  - Quick log (`QuickLogSheetPresenter` / `QuickLogSheetContainer`) now has the N2e header: camera and ✓ buttons, and the "Or tap the camera to read a label" line. It has canvas field rows, the shared Your meals picker in a "Meal" row (`useMealChoice`), and the 84px `MacroRing`, now exported from `FoodViewPresenter`.
  - The camera reads a nutrition label through the existing `estimateFromPhoto`, behind the same online and AI gates as Snap. `quickLogFromLabel` fills the form and an Amount row (N2d). The entry is logged as `aiEstimated` with the overall confidence.
  - Your meals (`YourMealsSheetPresenter`) has the N1b header with ✕, the canvas subtitle and a hairline Add a meal button. The offline line is gone, and Rename is switched off until the list is fetched.
- **Verified:** mobile typecheck, lint and the unit tests. Coverage on the changed files is at least 90%. Rendered with the react-native-web harness and compared with N2e, N2d and N1b.
- **Unverified:** the label read on a device, with a real label photo.
- **Next:** Brad to confirm the label approach and the new error copy.

### 2026-12-07 — Athlete "Filled for you" matches C4f (PER-181) ([#661](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/661))

`FormFillPresenter` `FilledForYou`: the tinted card is gone. It is now the eyebrow plus hairline key/value rows: the prompt in text3 on the left, and the value in Geist Mono 600 `$primaryBright` (#67E8F9) on the right. Each row is still a button that opens its question. New presenter test file. The C10q joining copy is unchanged because pronouns aren't stored and this is waiting on Brad. The C4f "4 of 4" (done of planned) value isn't built; the app shows "N sessions". Verified: mobile typecheck, lint, targeted jest, and the RN-web harness render compared with C4f.

### 2026-12-07 — Coach web add-client set-up and invited client match C11b/C11d (PER-209) ([#656](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/656))

([PER-209](https://linear.app/evans-software-solutions/issue/PER-209)). Web set-up gains the Resources section (seventh, "6 of 7") with a library picker over the existing PER-122 `resource` set-up section (no backend change); checklist "N resources", Overview names them, invite ready list ends "N resources". Invited client (C11d): section icons (violet set / grey empty) and chevrons on every row, "+ Add" beside the chevron, "Ready when they accept" (no pronoun data, so "they"), no Settings tab (`ClientTabs` `hidden` prop). Stale picks are never sent, and a failed background save shows on the next set-up or invited page. Verified: web prettier, lint, typecheck, build, test:unit. Unverified: not tried against a live API.

### 2026-12-07 — Meal-plan library table and one-Save plan editor match C5a (PER-210) ([#659](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/659))

- **Web, Library → Meal plans:**
  - search;
  - Plans / Recipes / Meals tables with a chevron and round hover actions;
  - a C5a side panel (meals, a "With N clients" pill, Edit, Send, Delete from Library);
  - the tab count.
- **Reads:** `coachApi.libraryPlanList` gets the plans plus PER-197 `clientCounts` in one call, under the `libraryPlans` key prefix. It also reads the saved-meal `itemCount`. No backend change.
- **Plan editor:** one Save in the header beside Cancel, and a discard prompt when there are edits.
- **Open:**
  - library-plan P/C/F bars need a target model (see #654);
  - Recipes as a top-level tab;
  - "Using it" avatars.
- **Checks:** web prettier, typecheck, lint, build and coach tests (1,067) pass.

### 2026-12-07 — Calendar is a Today tab and the schedule sheet matches C4b/C4c (PER-195) ([#653](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/653))

- Calendar is now a tab inside Today (`CoachTodayTabsContainer`, `TodayTabs`). `/coach-calendar` redirects to `/(app)/(tabs)?view=calendar`. Weeks are swiped on the strip (`swipeWeek`, `SWIPE_MIN = 40`) with a11y actions. No visible week arrows, per C4b.
- Schedule sheet follows C4c: pickers over the sheet (`SchedulePickers.tsx`), no Notes field, 15-minute time grid (`timeOptions`), and a 60% snap for single-client booking (`sheetHeight`).
- Workout defaults to the client's programme Next (`useClientProgrammeWorkouts`: active programme, then `getProgram`). It shows "X · from Programme" with no dates.
- Multi-weekday weekly repeats: form `repeatDays`; the API takes `repeat.weekdays` (ISO 1–7) and `repeat.timeZone` (the phone's IANA zone, validated, falling back to `profiles.timezone`). `weeklyDayStarts` expands the series in that zone. `count` is the total, max 26. Local offline expansion is `repeatStarts`, in the device zone, so it matches.
- The default workout follows the selected client (auto pick tracked separately from a hand pick). Today tabs clear `?view` on tap.
- Series edits: the new `coach_sessions.time_zone` column (migration `20261207130000_coach_sessions_time_zone`, guarded backfill of series from `profiles.timezone`) holds the booking zone. `patchSessions` → `shiftLikeLocal` uses the stored zone first, then the PATCH's `timeZone` (validated, 422 if unknown; the phone sends it only with a move), then the profile zone. An unknown stored zone is skipped.
- Ops: apply `20261207130000_coach_sessions_time_zone.sql` before deploying core.
- Open: on-device check of the swipe and of the picker modal over the gorhom sheet.

### 2026-12-07 — Athlete chat thread matches C6d (PER-182) ([#660](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/660))

- Issue: [PER-182](https://linear.app/evans-software-solutions/issue/PER-182/athlete-chat-thread-matches-c6d)
- Outcome: in the athlete thread, the coach's bubbles are surface2. The athlete composer uses the C6d layout (inset divider, round icon Send with a cyan glyph). The coach thread is unchanged. `ChatThreadPresenter` has no role branch left for bubble background or composer layout.
- Not built: voice notes, files, Groups (Brad, PER-192). Quick replies stay coach-side.
- Open: the athlete's own bubble colour (kept cyan) needs Brad's confirmation; the canvas has no athlete thread frame.
- Verified: mobile typecheck, lint, prettier, chat jest suites, react-native-web harness renders compared with C6d.

### 2026-12-07 — Coach iPhone client header and tab strip match C3b/C3.xb (PER-189) ([#658](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/658))

Mobile only (`packages/mobile`). No backend, endpoint, migration, native or new-package change. Canvas is the source of truth (Brad, 2 Dec).

- **Header (C3b):**
  - 44pt round Schedule, Message and chevron-down More (Remove client).
  - 60pt violet avatar.
  - Meta "27 · 181 cm · 82.4 kg · active 2h ago", from `coachClientHeader.service`.
  - Pills: "x of y" (Training this week only, green when met), WK w/t, In person / Online. Delivery is the roster's `delivery`, now an optional field on `TrainerClient`.
- **Compact header (C3.1b–C3.9b):** Message only, 40pt avatar, "programme · wk w/t · weight".
- **Strip:**
  - The Check-ins count is check-ins not yet reviewed. It reads the cached responses (`useCoachFormResponses`, `enabled: false`), so it adds no request.
  - Spacing: 12/6 under the full header, 10/2 under the compact one.
  - The open tab scrolls into view only when it is out of view.
- **Habits tab (C3.5d):**
  - `ClientHabitsContainer` / `ClientHabitsTabPresenter`.
  - New port method `getCoachClientHabits` (added at the end) reads PER-218's `habits-week?days=28`.
  - `coachClientHabits.service` ports the coach web's `habitStats`.
  - "Not shared" comes from the page's sharing or a 403 "Not shared". Any other 403 is a refusal.
  - Edit habits and Add habit open `/clients/[id]/habits`.
- **Not shared:** an area that isn't shared leaves its figure out of the header (weight for Body; "active" and the Training pill for Workouts).
- **Tests:**
  - Service, presenter, container, tab strip, hook and adapter tests.
  - Changed files have 100% lines, except ClientDetailContainer at 99.4% lines and 93.4% branches.
- **Checks:** mobile typecheck, mobile lint (0 errors), prettier on changed files, jest on 44 related suites (`--maxWorkers=2`). Full suite left to CI.
- **Unverified:** not checked on a device. Screens were rendered with the web harness.

### 2026-12-07 — Coach iPhone Assign sheet picks several people at once, with search (PER-196) ([#657](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/657))

The programme-anchored `AssignProgramSheet` is now a C2d tick list: Me first, then active clients, with search, All / No programme chips and a "Assign to you and Tom" button. Each person goes through the existing single-assign route (no backend change) via `useProgramAssignActions`, with an outcome per person (assigned, queued or failed); only the refused stay ticked. Offline or unanswered sends become one `coach_program_assign` sync row per person (own Idempotency-Key; `programAssign.command.ts`). `sync.command.ts` resolves a replay answered 409 `already_assigned` as done, because the live-unique index already prevents duplicates; the server doesn't store the key on this route. Left out: the "Starts" date row and the "Ending soon" chip (no dates on programme work). The form values changed from `target` to `targets[]`. Review fixes: clients held back as off-roster are unticked rather than kept ticked on a hidden row; a queued row that the immediate flush sends is reported as assigned (or as failed with its code), using `programAssignRowState`; and a run that returns after the sheet closed or reopened is dropped, though its own opener still refreshes.

### 2026-12-07 — Snap photo with labelled boxes, Your meals picker and N30 search drawer (PER-174) ([#655](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/655))

- **Meal picker:** `useMealChoice(visible)` gives Your meals plus the log target. `MealPickerPresenter` / `MealOptions` take `{key,label}` meals. `useAiDraftItems.confirm(target)` now takes `{mealSlot,userMealId}`.
- **Snap (N2b):** `SnapPhoto` carries `width`/`height` from the image manipulator. `SnapAISheetPresenter` takes `photo`, `meals`, `mealKey` and `onMealChange` (replacing `slot`/`onSlotChange`) and draws `snap-photo-box-${i}` boxes from `AiFoodItem.box`.
- **Core:** `AiFoodItem.box?` is `{x,y,width,height}`, as fractions. Only the photo tool schema asks for it. `validateBoxShape` clamps the box, or drops it.
- **Search drawer (N30):** `QuickAddSheetPresenter` menu props are `tab`, `rows`, `onToggleRow`, `addLabel`, `onAddPicked` and `onQuickLog`. The yesterday, saved and manual props were removed. The container builds History from the cached entries of the last 14 days (`HISTORY_DAYS`), plus meals and recipes.
- **Open:** boxes depend on the model returning them; no box means no outline. The one-tap choice sheet title "AI photo recognition" is owned by PER-165 and was not changed.

### 2026-12-07 — Nutrition tab plan cards, per-plan targets and What Sam ate match C3.2a (PER-205) ([#654](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/654))

- **Built:**
  - plan cards with each plan's own targets;
  - Edit targets and Set targets, as a react-hook-form dialog;
  - the "Days without a plan" card, editing the client's own target and keeping their water;
  - "Sent N days ago · not opened" on this tab only (it reads #649's `openedAt`);
  - What Sam ate · 7 days with the Followed column, coloured differences and a per-area strip (On target · Protein hit · Plan meals), never blended.
- **Backend:**
  - new table `nutrition_plan_assignment_targets` (migration `20261207120000`, not applied);
  - `PUT /trainers/me/clients/:clientId/meal-plans/:assignmentId/targets`, scoped to the coach's own live assignment;
  - the meal-plans GET adds `targets`, `waterCups` and `week`. `week` comes only when Food is shared and calories are tracked. The pure logic is in `nutritionWeek.ts`.
- **Not shared (#645):** kept. With Food not shared there is no week and plan meals logged reads 0/0.
- **Checks:**
  - prettier, core/db/web typecheck, lint and build all pass;
  - core meal-plan tests: 56 of 56 pass;
  - full web suite: 2,824 of 2,826 pass. The two misses were load timeouts in `chat.test.tsx` and `isolation.test.tsx`, and both pass when run alone.
- **Open:** apply the migration before deploy. Brad to confirm the per-assignment data model and the ≥90% protein rule.

### 2026-12-07 — Coach web Library matches C12, C10a and C5b (PER-211) ([#651](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/651))

- Web:
  - Programmes table: tab counts, chevrons, round actions.
  - Programme detail: Next pill, progress bar, round ×.
  - Workouts: Assign removed, sets under each exercise, eye-off icon.
  - Builder: cards, drag and keyboard reorder, superset groups, set grid.
  - Forms: per-trigger icons.
  - Resources: preview tile, Replace file/link through `updateResource` with `expectedRevision`, Opens "N of M", Opened / Not opened.
- Core: `listResourceShares` returns `openedClientIds` from `coach_resource_assignments.opened_at`, scoped to the coach. No migration.
- Removed: `library/AssignWorkoutContainer.tsx`. `api.assignWorkout` is kept.
- Open:
  - Per-open counts need a migration.
  - C5b Videos and Collections, and "Also in", are not built.
  - Tab order across C12 and C10a needs a decision.
- Checks: web prettier, typecheck, lint, build and coach tests (1,019) pass; core typecheck, lint and resources integration tests (41) pass.

### 2026-12-07 — Athlete Coach tab matches C2e/C10p (PER-180) ([#652](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/652))

- Order is now header → To fill in → latest message → Done → upcoming sessions → Your plan → Resources → "<coach> can see". Sessions have no canvas frame; placed after Done pending Brad's call.
- `CoachFormsSection` split into `CoachFormsToFill` + `CoachFormsDone` (`doneTitle`: "Done", or "Done and missed" when any row is missed). `CoachTabPresenter` gained a `formsDone` slot.
- `CoachMessageCard` is the C2e hairline row (`afterForms` / `beforeDone` control its rules). Message button is the neutral `.ibtn`. Resources count right-aligned.
- Header subtitle adds the programme (`withProgramme`, from `useCoachTabPlan`).
- Checks: mobile typecheck, lint, prettier, jest (changed-file coverage ≥ 93%).

### 2026-12-07 — Coach iPhone Messages inbox and thread match C6c/C6d (PER-192) ([#650](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/650))

Mobile only (`packages/mobile`, chat presenters, containers and `chat.service`). No backend, endpoint, migration, native or new-package change. Canvas is the source of truth (Brad, 2 Dec).

- **Inbox (C6c):**
  - A New message + (`chat-inbox-new`) opens `ChatNewMessagePresenter`, which lists `newMessageTargets(threads)` (active, by name). A pick routes with `chatThreadRoute`.
  - `ChatAvatar` takes `toneId`: a 40px avatar with an `avatarTone(id)` hash over `AVATAR_TONES`.
  - Row and chip metrics now follow the canvas.
  - `inboxRows` previews a captioned photo as "Photo · caption" (`previewOf` `photoCaption` option, coach inbox only).
- **Thread (C6d / C3.6b):**
  - `ChatThreadPresenter` takes `quickReplies?` (30px chips above the composer) and `composer.focusToken?`.
  - `ChatThreadContainer` builds the coach chips from `QUICK_TEXT_REPLIES` and `withQuickReply` (fill, or put in front of typed text, then focus), plus "Send a workout": the picker with `title` and workouts only.
  - The picker keeps its mode (`pickerMode`) apart from `pickerOpen`, so a closing sheet doesn't change title or sections.
  - Coach-only (role-gated): surface2 client bubbles, the icon-button Send (`chat-send-coach`) and the inset divider.
  - Shared by both roles: the chevron back and 78% bubbles.
- **Not built, needs Brad:**
  - Voice notes need a native audio package.
  - PDF files need `expo-document-picker`.
  - The Groups chip needs group channels.
  - PER-182 shares the voice and file gap.

### 2026-12-07 — Coach iPhone client tabs and Add client match the canvas (PER-191, PER-194) ([#649](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/649))

- Training: programme line has no dates; workouts read "N exercises · ~M min" with inline Done / Done · record / Next; programme read gains exerciseCount; training-week sessions carry workoutId; 6-wk stat cell (x/y) from adherence window 42d; coach changes show "Wk N".
- Nutrition: plans first as cards with status; "Sent N days ago · not opened" via new nutrition_plan_assignments.opened_at (athlete sends opened:true once); target in dashed card; per-day Plan column from assignment daysThisWeek. Coach assignment view now gates mealsThisWeek by sharing.food (was ungated).
- Resources: coach_resource_assignments.open_count; every athlete open is POSTed; pill "Opened N times"; Video type + glyph.
- Add client: C11h QR + Done removed (share completes → invited page); C11i notes row and add link removed (add link only when nothing set up); canvas icons.
- Migrations (not applied): 20261206120000_coach_resource_open_count, 20261206120100_meal_plan_assignment_opened_at.
- Not built (needs Brad): per-plan targets, voice replies, file/video uploads, pronoun copy.

### 2026-12-07 — Small design fixes for Plans, photo viewer, coach programme and coach web client tabs (PER-179, PER-184, PER-206) ([#648](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/648))

- **PER-206** (coach web, C3.3a/C3.4a/C3.7a):
  - Check-ins rows use violet calendar (repeating) or clipboard-check (one-off, history) icons, and the compare control is the shared `notifications/Dropdown` with "vs" inside (`.ck-dd`).
  - Photos has pose tabs only. Date pickers, the Side by side / Wipe select and `CompareMode` are removed. Picking sets compares any two: `PhotosContainer.pickSet` keeps the last pick and replaces the one before it.
  - Resources rows are chevron buttons that open a dialog with Remove (no ×). "Opened" is neutral (`.pl.res-opened`), "Not opened" is amber (`.pl.warn`), and the tick boxes are custom (`.pick-wrap` / `.pick-box` over a hidden checkbox).
  - No #645 files touched.
- **PER-184** (mobile, Y3c/C2f):
  - The photo viewer bar has no Delete. "Delete these photos" is at the foot of the dropdown, and the container closes the dropdown before the confirm. The portrait second-row fallback (#573) is kept.
  - `ProgrammeInOrderPresenter` shows the day line `nextLine()` ("Next · N exercises · about M min") instead of the Next pill. `TrainOverviewContainer` reads Next's exercise count with `api.getWorkout`. The C2f week strip (rule 2) and coach note (no data) are not built.
- **PER-179**: report only. Plan days ("Use on", "Days it runs", the N8 weekday line) need a `nutrition_plans` data change, so they are left to Brad. "Add all to today" stays until then. The Mealprint extras are states the canvas doesn't draw.
- Verified: web typecheck, lint, build and full vitest; mobile typecheck, lint and the touched jest suites; prettier. Unverified: the full mobile jest suite (left to CI), and devices.

### 2026-12-07 — Coach Library uses tabs only, with library-wide search (PER-198) ([#646](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/646))

Mobile only (`packages/mobile`). No backend, endpoint, migration, native or new-package change. Canvas is the source of truth (Brad, 2 Dec).

- **Tabs only (C5c):**
  - `CoachLibraryHubContainer` (and its test) is deleted. Library → Programmes renders `ProgramsListContainer` directly.
  - New `exercises` segment in `LIBRARY_SEGMENTS`, after `programmes`, which renders `ExerciseListContainer`.
  - `CoachLibraryPresenter` takes `onNewProgramme` / `onNewExercise` for the header +.
  - `useCoachLibrarySegment` (the hub's store) is still set by `CoachYouContainer` and reset by `useAuth`, but nothing reads it now. It can go in a later cleanup.
- **Search:**
  - `coachLibrarySearch.service.ts` holds `searchLibrary`, `normaliseLibraryQuery`, `programmeLine` and `formLine`.
  - `LibrarySearchPresenter` draws the sectioned results.
  - `CoachLibrarySearchContainer`, in `CoachLibraryContainer.tsx`, mounts only while there is a query and uses the existing cache-first hooks.
  - The query is local state in `CoachLibraryContainer`. A tab press clears it.
  - `CoachResourcesLibraryContainer` takes `initialQuery`, used when the coach taps a resource result.
- **Checks:** jest on the affected suites, mobile typecheck, oxlint, prettier. Full suite not run (memory). Coverage on changed files ≥ 94%.
- **Round 2:** the query and the Resources search seed (`resourcesQuery`) live in `useCoachLibraryTab`. `setSegment` clears both, so a deep link, the Programs redirect or Coach You's "Plan training" leaves an open search. A new search drops the seed.
- **Open:** the Recipes tab and the search fields inside tab bodies need Brad. Brad kept C10g's title and tab order.
- **Unverified:** device check. Screens were rendered with the web harness (it can't load Geist and centres text).

### 2026-12-07 — Meal-plan library rows, tap and client counts match C1 (PER-197) ([#647](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/647))

- Issue: [PER-197](https://linear.app/evans-software-solutions/issue/PER-197/coach-iphone-meal-plan-library-matches-c1).
- Outcome:
  - The meal library body has Plans / Recipes / Meals filter pills and C1 rows with "With N clients" / "Not sent yet".
  - A tap opens the editor; a long press (and the VoiceOver action) opens Send / Delete.
  - "Import a recipe from a link" reuses the PER-56 import.
- Backend:
  - `clientCounts` was added to `GET /nutrition/meal-plans` and `GET /trainers/me/meal-plans`, from `NutritionPlanRepository.clientCounts(trainerId)`.
  - It counts sent/added assignments from this coach, on active relationships with this coach, to clients who aren't deleted, on the coach's own live plans. It is always the full map, even on `?since=`.
  - No migration.
- Round 2: `GET /meals` returns `itemCount` per meal (grouped count over the caller's own meals; detail reads carry `items.length`). The phone shows "Saved meal · N foods" from it, or plain "Saved meal" when no count is known.
- Verified: backend PGlite integration tests (including cross-coach isolation), mobile jest, and typecheck and lint for mobile and core.
- Remaining:
  - No Training | Nutrition switch: Brad chose the C10g Library layout (PER-198).
  - "New plan" stays in the list.

### 2026-12-07 — Coach read of sleep and heart data, held off until sign-off (PER-212) ([#644](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/644))

- New `GET /trainers/me/clients/:clientId/sleep?days=7|14|28` (`coaching/sleep/`):
  - returns sleep nights and resting heart rate;
  - checks `resolveCoachScope`, then the Sleep area (403 `not_shared`);
  - masks every query with the coach's active relationship and `sharesArea(…, "sleep")`;
  - writes a read-audit row (`sleep_heart`).
- Release gate, off by default:
  - server env `COACH_SLEEP_SHARING_ENABLED` (`coachSleepSharingEnabled`/`gateSleep` in `sharingAreas.ts`). While off, Sleep reads as not shared everywhere and every write stores it as off;
  - mobile `SLEEP_AREA_ENABLED = false` hides the row.
  - The env var is not wired in infra yet.
- DRAFT DPIA addendum, privacy-notice wording and Sleep consent copy are in `specs/28-coach-data-sharing-consent/drafts/`. They are **awaiting Brad's sign-off**. `CONSENT_VERSION` is not bumped (proposed `v2-2026-12`).
- Facts:
  - only manual sleep reaches the server today;
  - nothing writes `resting_heart_rate`.
- Open items:
  - sign-off, then the release checklist (DPIA section 7);
  - PER-225 / PER-193 render the area;
  - the steps wording in the live privacy page and the email-invite sheet (flagged).

### 2026-12-07 — Today Client PRs and check-in facts follow their area (PER-200) ([#643](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/643))

Backend and web. No migration, native or mobile change. Brad's rule: facts follow their area.

- **Client PRs this week:** `clientPrsThisWeek(trainerId, now)` in `coaching/events/thisWeek.ts` counts `personal_records` rows with `achieved_at` in the last 7 days. It covers the caller's active, non-AI, live clients, with `sharesArea(rel.id, "workouts")`, since activation. `/trainers/me/today` returns it as `clientPrsThisWeek` through `safeClientPrsThisWeek`, which leaves the field out on failure. Superseded records can't count, because the table holds one row per user, exercise and type, upserted when beaten.
- **Check-in highlights:** `coaching/forms/checkInHighlights.ts`. `submitResponse` stores `payload.highlights` on `check_in_completed` events only: `weightKg`/`weightChangeKg` when body is shared, `sessions {done, target}` when workouts is shared, and a named `scale` answer. The weight is picked with the Body sync's `prefilled` filter, and the change is the latest stored weigh-in less the one before, never a value match (round 2). For a kept answer, the stored pair is used only while the latest weigh-in is within 0.06 kg of it; otherwise the answer is compared with the latest weigh-in (round 3). `gateHighlights` runs in `feedRepository.dto` for the feed and Today. It reads `sharingForRelationships` only for rows that carry highlights.
- **Web:** `stripCells(..., clientPrs)` adds a gold `prs` cell (`.nt-strip .nt-gold b`). `checkInFacts` builds K1a's facts line in `describeToday`.
- **Tests:** a PGlite PRs block (not shared, another coach's client, superseded), a forms block for the facts line (shared and not shared, answers still visible, switched off later), unit tests, and web lib and screen tests.
- **Unverified:** a real-browser check against staging. Screens were rendered with the coach-web Vite harness.
- **Open for Brad:** `personal_records` also stores a client's first-ever "best so far" baselines. A new client's first logged session can therefore add several records to the count (see the PR's notes).

### 2026-12-06 — Coach client settings show what the client shares (PER-225, PER-193) ([#645](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/645))

- Web C3.9a: `settings/SharesWithYou.tsx` reads `detail.sharing` (PER-212). `lib/sharing.ts` holds SHARE_ROWS, `isNotShared` (403 `not_shared`) and `areaOff`. The section/tab containers map `not_shared` to a `notShared` state ("Not shared. Only X can change this, from their Coach tab."). Muscles (`MusclesContainer`/`MusclesView`) gets a `notShared` kind. `bandCells` adds `notSharedCell`.
- iPhone C3.9b: `ClientSettingsPresenter` is rewritten. The coach rows and copy live in `domain/models/coachSharing.ts`, not `sharingAreas.ts`, which #644 owns. FEATURE_KEYS adds trainingPlan, workoutLogging, mealPlans and aiSummary (the later keys are optional in the `Features` type). The "What X shares with you" row lists COACH_SHARE_ROWS. `ClientDetailContainer` passes `sharing` and `notShared` to the settings, band, training, body, nutrition and muscles containers.
- Backend: test only (`trainers/clients/__tests__/clientDetailSharing.integration.test.ts`, PGlite, TABLES include coachDataSharingAreas).
- Open: PER-233 (enforce switches), PER-212 PR B (Sleep read), roster Not shared.

### 2026-12-06 — Messages composer and quick replies match C6a (PER-207) ([#640](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/640))

Web only (`packages/web/src/coach`). No backend, endpoint, migration, mobile or native change. Canvas is the source of truth (Brad, 2 Dec).

- **Composer (C6a, C3.6a):**
  - The row is now a 44px round + (Attach), the input (flex, `min-width: 0`) and a 44px round Send (`ibtn chat-send`, violet-soft), with no wrap.
  - The "Send a workout, plan or form" text button is gone.
  - + opens a menu (`.chat-attach`, `role="menu"`): Photo, or Workout, plan or form.
  - `composer.onPickLink(only?)` can limit the picker to one kind.
- **Quick replies (C6a only):**
  - `ThreadPane quickReplies` is set by `MessagesPage`, not the client tab.
  - `QUICK_TEXT_REPLIES` is in `chatModel.ts`. Those two replies fill the box.
  - "Send a workout" opens `LinkPicker only="workout"`.
  - "Send a resource" links to `/coach/clients/:id/resources`. Chat link kinds stay meal_plan, workout and form, because mobile reads only those.
  - The chips wrap when they don't fit; the canvas row overflows the pane.
- **Pinned composer:**
  - Over 1100px, `.coach-main:has(> .chat-page | > .chat-tab)` is `height: 100dvh`.
  - The grid row is `minmax(0, 1fr)`. The list scrolls with no 60vh cap, and the inbox and side panel scroll on their own.
  - The list's first child has `margin-top: auto` in place of `justify-content: flex-end`, so long threads scroll to the top.
  - At 1100px and under nothing changes.
- **Round 2 (Inspector Brad):**
  - A quick reply goes in front of typed text and never replaces it.
  - "Send a resource" asks for confirmation (`LEAVE_DRAFT`) before leaving a thread with an unsent text, photo or link. Round 3: no prompt on a modifier or non-left click, which opens a new tab.
  - The Attach menu closes on a `pointerdown` or `focusin` outside the composer row.
- **Tests:** `chat.test.tsx` covers the composer row, the attach menu, the quick replies (fill, workout-only picker, Resources link) and no quick replies on the client tab. Changed files: 100% lines, at least 91% branches.
- **Checks:** web typecheck, lint, prettier, build, and the full web `test:unit` (2,772 pass).
- **Unverified:** a browser check on staging. Screens were rendered from the tests' markup with coach.css at 1280×900 and compared with the C6a and C3.6a frames.

### 2026-12-06 — Rail Today icon, footer and sign-in casing match the canvas (PER-199) ([#642](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/642))

Web only (`packages/web/src/coach`). No backend, migration, mobile or native change.

- **Rail:** the Today icon is the canvas inbox tray (K1a, C10e). The footer is the avatar and name only. The "Sign out" link has gone from the rail, and `CoachShell` no longer takes `onSignOut`. Sign out lives only on the You place's Sign out row (PER-217), via the layout's outlet context (`layoutContext.ts`).
- **Sign in / reset:** sentence case ("Sign in", "Reset password", "Send reset link", "Back to sign in", "Set a new password", "Save password"). The layout is unchanged; there is no canvas frame. This overrides PER-162's Title Case.
- **Tests:** a layout-level test covers the footer having no Sign out, and You's Sign out going to `/coach/login` with the session and cache cleared. A rail test covers the inbox tray. Text queries now use sentence case.
- **Checks:** web typecheck, build, oxlint, prettier, full Vitest with coverage (2771 tests).
- **Open for Brad:** Sign out is on You only (no avatar menu).

### 2026-12-06 — Today and Calendar match K1a/C4a (PER-200) ([#641](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/641))

Web only (`packages/web/src/coach`). No backend, endpoint, migration, native or new-package change. The canvas is the source of truth (Brad, 2 Dec).

- **Today header (K1a):** the date over an 800 32px "Today" title, with no Queue | Calendar tabs. A "Calendar" link sits in the Schedule today heading. The calendar page keeps its tabs (C4a).
- **Strip:** 28px numbers. Active clients shows the plan's seat cap from the roster's `seatLimit` (`stripCells` takes an optional `seatLimit`); no cap when the roster sends none. "Avg adherence" stays per area as Training x/y and Calories x/y (Brad, 3 Dec).
- **Queue rows:** `.nt-qend` holds the time and the action in one grid cell. The action shows on the first, hovered or focus-within row and is always in the DOM; on `hover: none` screens every row shows its action.
- **Calendar week nav:** kept (Brad, 6 Dec, accepted deviation). The ‹ › arrows and "This week" (shown only away from the current week) sit on the week eyebrow's line in the header.
- **Tests:** new K1a block in `notificationsScreens.test.tsx`, a seat-cap case for `stripCells`, and calendar header assertions. Coverage on changed files is 100% lines and at least 94% branches.
- **Checks:** web typecheck, lint (0 errors), prettier on changed files, and vitest on the 8 suites that render Today, Calendar or the coach shell.
- **Remaining (PR 2, after #636):** "Client PRs this week", gated by `sharesArea` workouts, and the queue facts-line highlights, each following its area.
- **Unverified:** a real-browser check against staging. Screens were rendered with the coach-web Vite harness.

### 2026-12-06 — Per-area data sharing consent on invite and Coach tab (PER-212) ([#636](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/636))

- New `coach_data_sharing_areas` table, plus `data_sharing_consents.areas`. Migration `20261205160000_coach_data_sharing_areas.sql` is authored and **not applied**. Backfill: workouts, food, body and habits on; photos from the PER-121 grant; sleep off.
- Areas are chosen on invite accept and code redeem, with optional `areas` in the body; a missing value gives the legacy set. They can be changed with `GET`/`PUT /clients/me/relationships/:id/sharing`, which the Coach tab uses.
- Coach reads are gated per area:
  - single-area routes return 403 `not_shared`;
  - aggregates carry `sharing` and drop the area;
  - adherence is masked in `loadMany`;
  - events are gated in `recordCoachEvent` and filtered in the feed's `visible()`.
- Review fixes (6 Dec):
  - Switching an area off withdraws its held or pending pushes (`skipped`) and pending emails.
  - Sharing GET and PUT accept only active relationships or client-sent pending ones.
  - The AI summary insert checks the generation lease under a share lock, and the PUT deletes that lease.
  - Overview programme stats are unfiltered, and the roster is re-sorted after masking.
  - The sleep habit follows Habits.
  - Round 2: the summary re-reads sharing after the claim; `recordCoachEvent` locks the relationship row `FOR SHARE`; roster null-group ties go by client id.
  - Round 3: the event writer's lock, sharing read and insert share one transaction; the summary re-read takes the row lock first.
- Open items:
  - the coach web and iPhone "Not shared" rendering;
  - PR B (coach sleep and heart read, plus legal drafts);
  - PER-225 / PER-193 consume `sharing`;
  - the email-invite accept sheet gets the C11j rows (follow-up).

### 2026-12-06 — Coach iPhone You matches C2c (PER-216) ([#639](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/639))

Branch `claude/per-216-coach-you`. The coach You tab is rebuilt to C2c:
- header with plan and seats, and a Settings gear that opens the drawer;
- Your practice for the month: Active, Training and Calories adherence per area from Today's strip, Retention, Records, and the active-client change;
- Your training: today's own session with Start (cap gate), the programme line with "set by" decided by `assignedById`, the last 7 days from the training log or BE-H1, Plan my training / meals into Library, and the meal plan row (read-only for a coach-set plan);
- Settings → Notifications, where the back link reads "You" (C6e).

The Notifications screen's own gear is removed. New are `ApiPort.getCoachPractice` (`GET /trainers/me/practice`), the SQLite cache `cached_coach_practice`, `useCoachPractice`, `useOwnTrainingWeek` and `coachYou.service.ts`. The dead coach dashboard presenters are deleted.

There is no migration and no native change. #636 conflicts at the end of the three ApiPort files; resolve by keeping both blocks.

Training and Calories carry a "Last 7 days" sub-label, because the month heading doesn't cover them.

Checks: mobile typecheck, lint and targeted jest pass. The device check is still open.

### 2026-12-06 — Coach iPhone Library Workouts segment lists the coach's workouts (PER-215) ([#638](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/638))

Mobile only (`packages/mobile`). No backend, endpoint, migration, native or
new-package change. Canvas is the source of truth (Brad, 2 Dec).

- **Workouts segment:** `WorkoutsLibraryPresenter` (coachForms) replaces the
  "In development" placeholder. It uses C5c rows (kit `ListRow`, violet 18pt
  dumbbell) with the line from `workoutLibraryLine`
  (`coachWorkoutLibrary.service.ts`): "N exercises · M sets", plus
  "· Hidden from my workouts" when `showInOwnerLibrary` is false. Sets come
  from `setTargets.length`, else `targetSets`, else 0. Its states are a
  loader when nothing is cached, "Couldn't load your workouts." + Try again
  (only with no cache: `hasCache` from the hook), "No workouts yet" + Create
  workout (also an empty cache with a failed refresh), and `OfflineNote`.
- **Header +:** `CoachLibraryPresenter` takes `onNewWorkout`. The 44pt
  violet + is New form on Forms and New workout on Workouts.
- **Data:** `useCoachWorkoutLibrary` (new hook) holds the cache-first read
  of `cached_coach_workout_library`, the focus refresh (drain, then
  `GET /workouts?type=mine` unfiltered, `mergePreservingUnsynced`, write
  through), `hasCache` (`cached !== null`) and `onOpen`. `useCreateCoachWorkout` checks the workout cap,
  then opens `/(app)/workouts/create?ctx=coach`. `CoachWorkoutLibraryContainer`
  (standalone route and the embedded hub) now uses both hooks and keeps its
  coach-only bounce.
- **Removed:** the Library placeholder branch, `PLACEHOLDER_TICKETS` and the
  `InDevelopment` use in `CoachLibraryContainer` (every segment is live).
- **Still open:** PER-198 (remove the embedded hub under Programmes, add
  library-wide search).
- **Checks:** jest on six affected suites, mobile typecheck, oxlint,
  prettier. Full suite not run (memory). Coverage on changed files ≥ 90%.
- **Unverified:** device check. Screens were rendered with the web harness,
  which can't load Geist and centres text.

### 2026-12-06 — Expected this week on the client Overview (PER-221) ([#634](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/634))

Backend and coach web. No migration, native, mobile or new-package change. The canvas is the source of truth (Brad, 2 Dec). Programme work has no dates (Brad, 3 Dec).

- **Route:** `GET /trainers/me/clients/:clientId/expected-week` (`clientSections/expectedWeekModel.ts` + `expectedWeekRepository.ts`), appended to `clientSectionsRoutes`.
  - It runs `resolveCoachScope`, then the read-audit (`expected_week`). Every read filters by the caller's `trainer_id` and the client.
  - It returns `{ workout, forms, asOf }`.
- **Week:** the rolling 7 days of the This week band.
  - Training: `clientAdherenceReport(7d).training` against `sessionsPerWeek`, plus the Next workout from `getActiveProgrammeForRelationship`. The row reads "4th of 4 sessions", with no weekday.
  - Forms: built from `listClientForms`. An older pending request is skipped only when it is overdue and a later send has been answered. The states are:
    - outstanding;
    - overdue: past due while still answerable;
    - done, for a repeating rule: the latest send is in the current period (since the rule's latest scheduled time) and was answered;
    - notSent: nothing sent this period, or it has no answer and isn't open; worked out in the athlete's time zone, with the client override applied;
    - done, for a form with no repeating rule: answered in the last 7 days.
  - Forms are omitted when Check-ins is switched off.
- **Web:** a new Overview slot `expectedThisWeek`, under the AI summary (`clients/expected/`), using the canvas `.row`/`.pl` styling.
  - Status pills: idle (white .06) for Not yet and Not sent yet, warn for Outstanding and Overdue, ok with a check for Done.
  - Nothing is drawn while loading or when nothing is expected.
- **Tests:** model unit tests; a PGlite handler test (canvas case, dated programme, deleted workout, Check-ins off, two coaches, 403/401); web lib, view and container tests.
- **Unverified:** a real device or browser against a live API. The screens were rendered with the coach web Vite harness.

### 2026-12-06 — Add the four new switches to the Nutrition-off fixture ([#637](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/637))

test-only fix on main. The Nutrition-off fixture in `overviewNutrition.test.tsx` now includes the four switches from #633, because #632 and #633 together broke the web typecheck.

### 2026-12-06 — This week band adds weekly check-in, forms and messages (PER-222) ([#635](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/635))

- New `adherence/clientWeek.ts` (`loadClientWeek` / `safeClientWeek`) computes `nextWorkout`, `checkIn`, `forms`, `messages` and `caloriesOnTrack` once per request. All reads are scoped to `trainer_id` and the current relationship.
- Web reads it as `week` on the 7-day adherence route (omitted for 28d). iPhone reads it inside `last7Days` (fields null on failure).
- `loadHabitSubjects` takes an optional `clientIds` filter.
- Migration `20261205143000_chat_channels_coach_replied_at` (idempotent, not applied anywhere). It must run before the core deploy.
- The Stream webhook stamps `coach_replied_at` on a coach's message, with no event and no push. Messages waiting = unactioned `message_received` events in 7 days, newer than `coach_replied_at`.
- Open: the Calories pill uses the coach's habit rule (PER-223), which can disagree with the 5/6 figure. Messages over-count until coaches reply after deploy.

### 2026-12-05 — Client settings coaching details, ten feature switches and outline End coaching (PER-208) ([#633](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/633))

Web (`packages/web/src/coach`) and core. No migration, mobile, native or new-package change.

- **Feature switches:**
  - Ten switches in canvas order.
  - Four new per-client flags (`trainingPlan`, `workoutLogging`, `mealPlans`, `aiSummary`) in the existing `coach_client_settings.features` JSON (`FEATURE_KEYS` in `coaching/clientSettings.ts`).
  - "Food logging" is `nutrition`. On old rows `mealPlans` reads as `nutrition` (`resolveFeatures`); the first `nutrition` write pins `mealPlans` (`mergeFeatures`), so Food logging off never turns Meal plans off.
  - The flags are stored and returned, including on `GET /users/me/coaching`. Nothing reads them yet to hide anything.
- **Coaching details:**
  - Client since comes from Client Detail `client.clientSince` (shared key with the header).
  - Type comes from roster `delivery` plus a new additive `deliveryPlace` (`rosterDeliveryPlaces` in `trainers/clients/rosterExtras.ts`: the next in-person booking's place, else the latest earlier one; coach- and current-relationship-scoped).
  - Seat is "1 of your N" from roster `seatLimit`.
  - Rows show only when known (`coachingDetails` in `lib/settings.ts`). There's no Tag: nothing stores one.
- **End coaching:**
  - Outline red, full-width button.
  - `DELETE /trainers/me/clients/:clientId` miss → 403 `not_your_client` (was 404 `not_found`). Same authorization predicate.
  - Spec 25 design note updated.
- **Hook:** `ClientSettingsView` `sharesSlot` for "Sam shares with you" (PER-212 / PER-225).
- **Tests:**
  - core: wrong coach → 403 with no teardown or notification; the new switches round-trip per coach; Food logging off keeps Meal plans on; an old Nutrition-off row keeps Meal plans off when Food logging goes back on; place selection and scoping on PGlite.
  - web: the ten switches in order, a new switch saves, the older-server default, Coaching rows, no-facts → no section, the outline button, the 403 message.
- **Unverified:** browser check against a live API. Screens rendered with the coach web Vite harness and fixtures.

### 2026-12-05 — Nutrition card on the client Overview (PER-219) ([#632](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/632))

Web (`packages/web/src/coach`) plus one additive backend field. No new endpoint, migration, native or mobile change. Canvas is the source of truth (Brad, 2 Dec).

- **Card:** `clients/sections/NutritionSection.tsx` fills the Overview `nutrition` slot (title "Nutrition", link to the tab). "6 /7 days on target" from the adherence report's calories (never blended). The 7-bar chart (`nutritionBars`, 300 × 70): cyan on, amber over/under, violet target tick. "Plans": live plans' kcal plus "own" target. "Plan meals logged 19 / 24" (ember when missed, green when all logged). Pure helpers are in `clients/sections/nutrition.ts`.
- **Switches:** Nutrition off → one "switched off" line with Settings; plans aren't read once the switch is known. Track calories off, or no `calories` in the report → "Calories aren't tracked for Sam. Settings", and Plans stay. No canvas off state exists, so the wording matches the sibling cards.
- **Reads:** same keys as the This week band (`clientAdherence`) and the Nutrition tab (`clientMealPlans`), so the page asks once.
- **Backend:** `listClientAssignments` adds `mealsThisWeek {logged, expected}` (`planMealsThisWeek`): distinct (UTC day, slot) pairs per plan in the last 7 days, counting only the plan's own slots, out of days eaten from the plan × the plan's distinct slots. Two meals in one slot (two snacks) count as that slot once a day; the label stays "Plan meals logged". It doesn't use `sourcePlanMealId`, because `replace` re-inserts meals with new ids on every save. The route is already `resolveCoachScope`-gated. Integration tests cover the other coach and the 403 for an ended relationship.
- **"Plans" kcal** is the plan's total kcal: plans have no target of their own in the schema yet. Switch to per-plan targets when they exist.
- **Tests:** `overviewNutrition.test.tsx` (13), `planMealsThisWeek.test.ts` (5), and 2 integration tests (including edits that keep the count). `clientFrames` was updated (no NOT_YET left on the Overview).
- **Unverified:** a staging check with real logged plan meals. Screens were rendered with the coach web harness.

### 2026-12-05 — Next session hero and Quick edit on the client Training tab (PER-214) ([#631](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/631))

- **Mobile:**
  - `ClientNextSessionPresenter` (K3b) is rendered first by `ClientProgrammesPresenter` through its new `hero` slot.
  - `ClientProgrammesContainer` builds the hero from `nextSession()`, plus `getWorkout` for the exercise count.
  - New route `/(app)/clients/[id]/quick-edit` uses `CoachQuickEditContainer` and `CoachQuickEditPresenter` + `QuickEditSheet` (C5d/C5e).
  - Domain logic is in `domain/services/coachQuickEdit.service.ts`; the form is in `ui/forms/quickEditForms.ts`.
  - New port method `swapClientProgrammeWorkout`, plus the `nothing_to_swap` program code.
- **Core:**
  - `PATCH /trainers/me/clients/:clientId/program-assignments/:id/workouts` (`trainersClientProgrammeWorkoutSwapHandler`, `swapClientProgrammeWorkoutOnBehalf`).
  - `ProgramAssignmentRepository.swapProgrammeWorkouts(…, fromAssignmentId, toWorkoutId)` reads Next's slot from its row. It moves only open rows in that slot that are on Next's current version (untouched originals only when that is Next's version), keeps the first original in `swapped_from_workout_id`, and reports `nextKept` (from what the update changed) and `keptDifferent`.
  - Audit `workout_swapped` on `program_assignments`.
- **No migration:** client-only changes are copy-on-write (a hidden private copy, `showInOwnerLibrary: false`) and then a swap.
- **Open:**
  - Ongoing programme top-ups still use the template.
  - Hidden copies accumulate. The app never deletes one; they need a server-side clean-up.
  - The canvas "last time" weight and client-equipment subline aren't available to coaches.

### 2026-12-05 — You place with practice numbers, training and settings (PER-217) ([#628](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/628))

Backend + web. No migration, native or new-package change. Canvas is the source of truth (Brad, 2 Dec). Adherence is per area (3 Dec). Brad's answers of 4 Dec are applied.

- **Backend:** new read-only `GET /trainers/me/practice` (`coaching/practice/`, mounted last in `coachingRoutes`).
  - It returns the coach's local month:
    - active clients now vs at the start of the month;
    - 90-day retention plus the latest departures;
    - records by active clients, with the top exercises;
    - check-ins answered vs reviewed, with the average reply;
    - seats, where "used" is `countActiveTrainerClients`, the seat cap's own count;
    - the per-coach setup checklist.
  - The active-programme summary (`ActiveProgrammeSummary`) gains `assignedById`. The You page decides "set by you" by it.
  - New `GET /subscriptions/me/management`: the caller's own RevenueCat v2 `management_url` and `store`, only when their live plan row is a RevenueCat mirror and from the subscription whose entitlement maps to that plan's tier. Otherwise, and on any failure, it returns null. Mounted last in `subscriptionsRoutes`. Adds `SubscriptionRepository.findLivePlanSource`.
  - The setup checklist is six steps, all from existing rows: a name, a live plan, an invite code, a client ever activated, a programme with `created_by` the coach, and a `coach_notification_settings` row.
  - Coach-only (403), caller-scoped, and covered by `coachWorkspaceGuard`. PER-216 can reuse it.
  - "Active at the start of the month" and "left" come from the relationship rows (`activated_at`/`created_at`, and `terminated` with `end_date`). There's no status history.
- **Web:**
  - `/coach/you` (`you/`) is live in the rail:
    - practice cells per area from Today's strip, with no blended cell;
    - today's own session, with the coach's programme line under it ("<name> · week N of M · set by you", from `/users/me/home` `activeProgramme`, no dates);
    - the week from `/users/me/recap?period=week`;
    - app-only actions show a note.
  - Edit profile is a react-hook-form dialog (name only) over `PATCH /profile`, opened by `?edit=profile`.
  - Settings: Notifications, Invite codes, Subscription (opens RevenueCat's management link in a new tab with a store label when there is one, else the plans page), Setup checklist (`/coach/you/setup`) and Sign out (via `useCoachLayout()`).
  - Notification settings moved to `/coach/you/notifications`. The old path redirects.
- **Not built:**
  - Branding (out of scope).
  - Purchasing on the web (RevenueCat Web Billing, a separate ticket).
- **Tests:**
  - PGlite integration (numbers, setup, isolation, 401/403), model tests, the `PATCH /profile` own-profile test, and the management endpoint on a stubbed fetch.
  - Web container, lib, api, Edit profile (including rename keeps "set by you"), Manage subscription and setup page tests, with `you/*` at about 97%.
- **Unverified:** browser check against staging data.

### 2026-12-05 — Coach iPhone client Body and Notes tabs (PER-213) ([#630](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/630))

Mobile only (`packages/mobile`). No backend, endpoint, migration, native or new-package change.

- **Body (C3.5b):** `ClientBodyContainer` reads the 90-day body trend (existing) and `GET /trainers/me/clients/:clientId/measurements?limit=100` (existing route, new `ApiPort.getClientMeasurements`).
  - `coachClientBody.service`: `bodyHero` (weight in the coach's unit, week change, `paceOf` as the web's PER-203, 362 × 96 line with the goal's dashed target) and `measureRows` (Weight, Body fat, Waist, Chest, Arm, Thigh: Now, Week, Start; Week green when up).
  - "Log weight for <name>" opens the existing Log weight screen, in the first week too.
  - A 403 shows no data and no Log weight.
- **Notes (C3.8b):** `ClientNotesContainer` reads `GET /trainers/me/clients/:clientId/notes-timeline` (route built by PER-218, not on main at the time; new `ApiPort.getCoachClientNotesTimeline`).
  - All, Private and Briefs chips with counts (sessions under All).
  - A private entry opens CoachNoteSheet to edit.
  - "Add note" and "Send brief" are pinned via the new `ClientDetailPresenter.tabFooter`.
  - `send-brief-sheet` gains `onSent`, so a sent brief re-reads the tab.
  - If the timeline read fails (not a 403), the aggregate's private notes show, with a "private notes only" line and Retry.
- **Kept:** the Overview's Notes row and Weight "Log" link.
- **Consent:** no per-area body consent exists (photos are the only per-area grant). Both Body reads are behind `assertTrainerCanActForClient`.
- **Tests:** service, presenter, container, hook and adapter suites; ClientDetailContainer and ClientDetailPresenter updated. Coverage on changed files ≥ 93.6% branches, ≥ 99% lines.
- **Unverified:** device check; Notes shows briefs and sessions only once PER-218's route is deployed.

### 2026-12-05 — Client Body, Habits and Notes tabs (PER-218) ([#629](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/629))

- **Web:** `packages/web/src/coach/clients/tabs/` (BodyTab, HabitsTab, NotesTab, ClientTabsContainers, api, forms, lib, types, tabs.css). `ClientPage` `WEB_TABS` gains body, habits and notes, and the Overview cards now link to them.
- **Core:**
  - new `GET /trainers/me/clients/:clientId/notes-timeline` (active-coach scope, audit `notes_timeline`, cap 100)
  - `habits-week` takes `?days=7|28` and returns `period` and `setByYou`
  - repository gains `privateNotes`, `briefs` and `sessionNotes`
- No migration. Writes reuse measurements POST, habits config PUT, notes POST and brief POST.
- **Consent:** active relationship plus C3.9 switches only. There is no per-area athlete consent table.
- **Open:** canvas deviations listed in the PR wait for Brad's OK. No pace-goal data.

### 2026-12-04 — This week panel under Schedule on Today (PER-223) ([#627](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/627))

Backend (core) and web (`packages/web/src/coach/notifications`). No migration, native or mobile change. Canvas is the source of truth (Brad, 2 Dec).

- **Backend:** `GET /trainers/me/today` adds `data.thisWeek` = `{ checkIns: { reviewed, total }, sessionsLogged, onTrack: { training?, calories? }, programmesEnding }` from `coaching/events/thisWeek.ts`. Rolling last 7 days. Coach-scoped to the caller's active, non-AI clients with a live account; forms by `trainer_id`, programmes by `assigned_by`. Check-ins leave out exit forms and cancelled requests; sessions count from the coaching start; programmes ending use the daily programme-ending check's rules (dated ≤ 7 days, or sequence with 1–2 left). `todayAdherence` builds the strip and the on-track counts from one set of reports.
- **On track (per area, never blended, only against coach-set targets; Brad 4 Dec):** Training = `trainingOnTrack` (coach's sessions-per-week target met; no target or mid-week joiner left out). Calories, Gym, Steps, Water, Sleep = `adherence/habitsOnTrack.ts`: habits THIS coach assigned (`user_goals.assigned_by_user_id`), active, area switched on (Calories: Track calories + Nutrition feature; others: Habits feature), habit and coaching covering the whole window; judged with the habit streak's `weekMet` (calories against the Fuel target ± the coach's leniency on the coach's days a week). No invented threshold; no migration.
- **Web:** `TodayView` wraps Schedule today and This week in `.nt-side`. `weekRows` gives Check-ins reviewed "x of y", Sessions clients logged, one "Clients on track · <area> x of y" row per area with a coach-set target (Training, Calories, Gym/Steps/Water/Sleep habit; green), or "Not tracked", and Programmes ending. Panel hidden when the server sends no `thisWeek`.
- **Tests:** `thisWeek.integration.test.ts` (PGlite, two coaches, scoping and every edge, coach-set habits, route 200/403/401), `clientsOnTrack.test.ts`, `habitsOnTrack.test.ts`, web `todayThisWeek.test.tsx`. 100% lines on changed files.
- **Unverified:** staging check with real data.

### 2026-12-04 — Coach iPhone client Overview matches C3b/C3c/C10n (PER-190) ([#624](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/624))

Mobile only (`packages/mobile`). No backend, endpoint, migration, native or new-package change. Canvas is the source of truth (Brad, 2 Dec); no per-screen glow and no opaque `$bg` root.

- **Order:** plan line ("N plans" → Training) → quick actions → This week → AI summary → Last 7 days → Muscles → Nutrition → Weight → Weekly check-in → Photos. Removed: Current programme card, Programme / Training plan, Upcoming sessions, Primary goal, Body/Trend + Log weight, Targets, Notes.
- **Plan line:** `planLine(active, programmes)`. Programmes come from `useCoachClientPlans` (programme list plus the live details, the same reads as PER-140). No dates.
- **Quick actions:** cyan dumbbell, gold apple, violet flag, ember chat; 48pt tiles. `IconFlag` and `IconUserPlus` were added to the end of `icons.ts`.
- **Short rows:** Nutrition uses per-day bars vs each day's target from `last7Days.calories.perDay`, calories only. Weight uses `weightView` (ported from web K2a `bodyView`/`sparkGeometry`), with a dashed goal target. Check-in and Photos use `.eb` eyebrows, a violet Review button and 56 × 72 thumbs.
- **AI summary:** violet sparkle eyebrow with the range and "Updated"; "Ask <first>" opens the thread; no Regenerate (PER-156). `useWeeklySummaryView` lets the page read once and tell the first week.
- **First week (C10n):** new copy with the first summary's day, then "So far" (forms sent, workouts done). Week sections and short rows are hidden. The C8 row keeps the old copy.
- **Actions kept reachable (Brad, 4 Dec):** Weight row "Log" → Log weight; Goals → edit only a coach-set goal (`assignedByCoach`), else create; Notes row ("Add", latest note → edit, "N older notes" lists every note to edit) at the end of the Overview, first week included; "Swap" on Training's single workouts → swap sheet. All reuse the existing sheets and screen. The first week keeps the quick actions and plan line.
- **Tests:** presenter, rows, summary presenter and container, sections presenter and container, Client Detail container, service, hook. Coverage on changed files is ≥ 92.8% lines and ≥ 93% branches; ClientDetailContainer is at 95.2% branches.
- **Checks:** jest on the 9 affected files only (`--maxWorkers=2`), mobile typecheck (local missing-package errors only), mobile oxlint (0 errors), prettier on changed files. Full suite not run.
- **Unverified:** device check. Rendered with the web harness.

### 2026-12-04 — Client week panel beside the Messages thread (PER-224) ([#626](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/626))

Coach web only (`packages/web/src/coach`). No backend, endpoint, migration, native or new-package change. Canvas is the source of truth (Brad, 2 Dec).

- **Panel:** "{First name} this week" sits above "Shared in this chat" in the Messages side column (`chat/ClientWeekPanel.tsx`, rows in `chat/clientWeek.ts`). Rows, in canvas order:
  - Sessions: roster `adherenceByArea.training`, "x of y", amber when behind. Training only; never a blended score.
  - Next: the calendar's next booked session in 28 days, under the `coachKeys.nextSessions` key that the C8a row also uses. Written "Fri 12:30 · video", or with the workout's name.
  - Check-in: roster `checkIn`, "Sent Sun · to review"; overdue in red.
  - One amber note row per **Yes** answer with details on the newest repeating (weekly/daily) check-in, if submitted in the last 7 days; intake, one-off and exit forms never count, labelled with the question's prompt (`coachKeys.responses`, shared with the Check-ins tab).
  - Programme: the newest live programme ("Fat loss · wk 3/10"), or "No programme".
- **Visibility:** the panel shows only for an active thread whose client is active on the roster. A frozen thread keeps just Shared.
- **Tests:** helpers, presenter tones, container reads (another client's or a cancelled session skipped; failed reads), and the panel on and off on the page. Changed files at 100% lines.
- **Unverified:** a live check against staging data. Rendered locally from the test harness against the C6a frame.

### 2026-12-04 — One food view (N3) for tapping a logged food and for Scan (PER-173) ([#625](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/625))

- Issue: [PER-173](https://linear.app/evans-software-solutions/issue/PER-173/food-view-n3-tapping-a-logged-food-and-scan-both-open-it), canvas NutLog N3/N2c.
- Outcome: one shared `FoodViewPresenter`. Tapping a Fuel Log row opens it through the root `FoodViewSheetContainer` (`useFuelSheets.openFood`): save amount (queued PUT), Remove (queued DELETE). The barcode scan result now uses the same view (serving choice, typed amount, chips, Meal picker over Your meals, facts with Per 100 g, "Log N kcal to <meal>", "Numbers wrong?" opens Quick log). The Servings/Grams/Cups sheet is removed. Pure helpers are in `foodView.service.ts`; the Amount field uses react-hook-form (`foodViewForm.ts`) through `useFoodPortion`.
- Verified: typecheck, lint, prettier, and per-file jest on the touched suites with ≥90% coverage on changed files. Web harness renders are compared with the canvas.
- Open: saturates/sugars/fibre/salt rows need new food columns; moving a logged entry between Your meals needs `userMealId` on PUT; label-photo Quick log (N2d) isn't built.

### 2026-12-04 — Client Training tab matches K3a (PER-204) ([#623](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/623))

- **Issue:** [PER-204](https://linear.app/evans-software-solutions/issue/PER-204/coach-web-client-training-tab-matches-k3a)
- **Outcome:** `ClientTrainingView` uses a 3-column `grid-k3` layout. `ClientProgrammesView` draws collapsible blocks (first open), with "N exercises · Done/Next" from `programmeWorkoutLine`, the closed-block line from `collapsedProgrammeLine`, and a PR pill matched by name from training-week sessions with `record`. `LastSevenDaysSection` shows headline figures (reusing the Overview's `BigFigure`/`DayDots`, now exported), day circles and plain rows. `CoachChangesSection` shows "Wk N · …" via `changeWhen(at, programmes)` ("Wk N" from the start day of the earliest live programme when it is dated, the day when it is sequence; `useClientProgrammes(id, { fetch: false })` reads the start days from cache), three at a time with All/Fewer. The Assign picker shows name over length (`cp-pick-tx`). The in-column "+ Assign" is removed and the header's flow is passed through as `onAssign`. `WeekStrip`, `Stat`, `stripRecord` and `assignedLine` are removed.
- **Verified:** web typecheck, lint, build and the full vitest suite (2588) pass. Harness screenshots compared against K3a.
- **Not done (rules or missing data):** no weekday, time or end date on programme work. No History link (no client history page). Start session is PER-220.

### 2026-12-04 — Notifications and notification settings match C10e/C6b (PER-201) ([#622](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/622))

Web (`packages/web/src/coach/notifications`), core (coach events) and one infra env line. No SQL migration, no deploy. Canvas is the source of truth (Brad, 2 Dec).

- **C10e:**
  - Rows have type icons (`FeedIcon` in `describeEvent`).
  - Pills have an icon and a word. A row shows its action while there is one, else its pill.
  - "Open client" is violet and "Mark read" grey.
  - The chips are All, Check-ins, Forms and Workouts (`feedTypeOf`: a missed check-in is a check-in). The client filter is a styled combobox (`notifications/Dropdown.tsx`).
- **C6b:**
  - `SETTINGS_ROWS` holds the canvas's 12 rows. A row covers `kinds[]` ("Client joined or left" = `client_accepted` + `client_left`), and rows the server doesn't know are dropped.
  - Styled dropdowns, the "You · settings" eyebrow, the two-column layout and "Emails still arrive." are in place.
  - The entry point is unchanged until PER-217.
- **Kinds:** `client_left`, `progress_photos_added`, `meal_plan_not_opened` (no writer: needs an opened signal, so a migration), `habit_streak_broken` and `seat_limit_reached` were added at the end of `COACH_EVENT_KINDS`.
- **Writers:**
  - `recordClientLeft` runs in the end-coaching tx when the client leaves. `noPush`; the feed keeps it after the end. The existing leave push is gated by `coachPushWanted` (Inspector Brad #622).
  - `safeRecordSeatLimitReached` is called from `notifyTrainerClientLimitReached`. Daily dedupe, `noPush`. The existing seat push is gated by `coachPushWanted`.
  - `safeRecordPhotosAdded` runs after `completeSet` makes a set ready. Only coaches with a photo grant hear about it.
  - `safeRecordHabitStreakBroken` is wired through the new `streakCron` `onHabitStreakBroken` dependency.
- **Email:**
  - `coachEmail.ts`: the `payload.emailPending` flag is claimed atomically in chunks of 10. Emails are sent via Resend `sendEmail` with a 550 ms gap. A 5xx or no answer is retried up to 3 times (`emailAttempts`); a 429 or 401/403 is put back uncounted and stops the run. Each send has a 10 s limit and an `Idempotency-Key` of `coach-event/<id>`, and sends keep a process-wide 550 ms gap. All email delivery keeps to one 240 s scheduler-run deadline (`SchedulerContext.deadline`), and the sweep to the smaller of 60 s and that deadline. and the scheduler sweeps the last 24 hours, reading only coaches with an email channel through `(trainer_id, updated_at)` (`coachPushes` returns `emailed`). A partial index on `emailPending` is a possible follow-up migration.
  - `emailAvailable` is true when `RESEND_API_KEY` is set. `publicPayload` strips the flag from the feed and Today.
  - The coach scheduler Cron gets `RESEND_API_KEY`.
- **Tests:** web vitest (103 tests), core PGlite integration plus unit tests. Coverage on changed files ≥ 90% lines.
- **Unverified:** real Resend delivery, and the screens in a live browser against staging. The screens were rendered from the real views and CSS for a visual check.

### 2026-12-04 — Snap AI review matches canvas N2b with Add missing (PER-175) ([#620](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/620))

Mobile only (`packages/mobile`). No backend, endpoint, migration, native or new-package change. Canvas is the source of truth (Brad, 2 Dec).

- **Rows:** `AiDraftConfirmPresenter` (shared by Snap and Quick add "Or describe it…") draws name, confidence in words (`confidenceWords`: "Likely" at ≥ 0.7 in `$success`, else "Check this" in `$warning`), a portion chip (TextInput sized to its digits) and mono kcal. "Meal" field with an inline dropdown replaces `MealPickerPresenter` here. Cyan "Log N · X kcal". "AI estimate · <note>" heads the rows.
- **No checkbox:** `draftItemsFromEstimate` keeps every item with a portion (`on: estimatedGrams > 0`); `onEditGrams` sets `on` from the new portion, so 0 drops an item. `onToggleItem` is gone from the hook and both presenters.
- **Add missing:** Snap `search` stage (`useSearchFoods`). `addFood` appends `draftItemFromFood(food)`: own serving (`foodOwnServing`), `portionUnit` = food unit, `quantity` = macro-basis multiplier, `foodId`. Confirm logs such items as `{ foodId, servings: quantity }` (not `aiEstimated`).
- **Gold:** only the "SNAP · AI · PREMIUM+" eyebrow (rendered in the sheet body; no `accent`, so the handle is neutral). Recognising overlay and permission/error buttons are `primary`.
- **Tests:** presenter, container and hook suites updated (153 pass). Coverage on Snap files 100% lines.
- **Inspector Brad fixes (#620):** the portion chip keeps raw text while editing and parses decimals (`formatPortion`: whole g/ml, else 2 decimals); search-food servings follow the portion as shown, unrounded (`withPortion`). A 0 g AI item starts in: portioned by its own count/unit (`byQuantity`), or with no basis keeps the AI kcal and reads "calories as estimated" (`fixedKcal`). "We found N foods" counts only AI rows.
- **Unverified:** device check. Not built: the canvas photo with boxes (no photo kept on review, no boxes from the API).

### 2026-12-04 — Clients table, filters, search and check-in column match C8a (PER-202, PER-226) ([#619](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/619))

Branch `claude/per-202-226-coach-clients`, based on PR #618 (PER-188) for the roster `checkIn` field.

- Web `packages/web/src/coach/clients/`:
  - `ClientsList.tsx`: seats eyebrow, search, chips with counts, Client ↑/↓ sort, Check-in column, up to two programme lines then "+N", C8a raised expanded card. Invited clients moved below the table.
  - `roster.ts` (new): pure filters, counts, check-in line, programme lines, per-area tones. Same rules as mobile `clientRoster.service.ts`.
  - `RowWeek.tsx` + `weekDays.ts` (new): THIS WEEK Mon–Sun circles from `training-week`.
  - `Adherence.tsx`: per-area colours; RowFacts split into spaced `.kv` rows (fixes the label/value run-together); `RowThisWeek` removed.
- Core: `GET /trainers/me/clients` adds `programmes[]` and `delivery` per item, plus a sibling `seatLimit`. All additive.
  - `trainers/clients/rosterExtras.ts` (new) is trainer-scoped. Its PGlite suite covers the two-coach authorisation.
- No migration.
- Open decisions for Brad:
  - In person / Online is derived from in-person bookings within ±28 days; there is no stored type.
  - Calories colour threshold is 80%.
  - Ending soon is 14 days.
- Checks: web and core typecheck and lint, web build, and focused vitest all pass. Full suites not run (memory).

### 2026-12-04 — Coach iPhone Notifications, filter and settings match C10k/C10l/C6e (PER-187) ([#621](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/621))

Mobile only (`packages/mobile`). No backend, endpoint, migration, native or new-package change. No per-screen glow and no opaque `$bg` root.

- **Notifications (C10k):** nav row with back to Today and 44pt round buttons: search (opens the filter, as the canvas's `aria-label` says) and the gear (kept until PER-216's Coach You takes settings). Full-width "All clients" field with the people icon opens the filter; "Mark all read" sits on its own line under it when something is unread. Groups: 34pt avatar, top hairline, rows indented 44. `HeaderIcon` moved from `CoachTodayPresenter` to `coachNotifications/kit.tsx`; `Title` takes `size="lg"` (34/40).
- **Filter (C10l):** `CoachNotificationsFilterPresenter` is a transparent `Modal` bottom sheet over the list (`visible` prop; `onBack` became `onClose`). Square 24pt boxes, "Show N notifications" 52pt button. The container renders both; the sheet edits a draft and only Apply stores it.
- **Settings (C6e):** quiet-hours switch on the row (turning it on opens the times), "CLIENT EVENTS" eyebrow, rows in canvas order and words ("Check-in overdue" = `form_missed`, "Workout missed" = `training_behind`), violet values / grey Off, chevron-down. No intro line, no "Per client" section. `settingsRows(defaults)` shows a row only for kinds the server reports, so Progress photos added, Meal plan not opened for 3 days and Habit streak broken appear once the backend adds `progress_photos_added`, `meal_plan_not_opened` and `habit_streak_broken` (not built; PER-201 shares it). Email still hidden while `emailAvailable: false`.
- **Tests:** container tests for the sheet and the C6e rows/switch, service test for `settingsRows`, new `kit.test.tsx`. Coverage on changed files ≥ 93% branches, ≥ 94% lines.
- **Checks:** jest on the eight affected files only (`--maxWorkers=2`), mobile typecheck, oxlint and prettier on changed files. Full suite not run (memory).
- **Unverified:** device check. Screens rendered with the web harness.

### 2026-12-04 — Coach iPhone Clients list matches canvas C8c (PER-188) ([#618](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/618))

No STATE.md entry in the PR body. See [#618](https://github.com/Evans-Software-Solutions-Limited/persistence-backend-sst/pull/618) for the change and its tests.

### 2026-12-04 — Athlete You, History and Recap match Y1/Y2/Y4 ([PER-183](https://linear.app/evans-software-solutions/issue/PER-183); branch `claude/per-183-you-history-recap`)

Mobile only (`packages/mobile`). No backend, endpoint, SQL migration, native
or new-package change. Canvas is the source of truth (Brad, 2 Dec); no
per-screen glow and no opaque `$bg` root.

- **You (Y1):** coaches, then "Have a coach's code?" only. The "Request
  sent to X — awaiting acceptance" and "N pending requests · Review" rows
  are gone, with their props (`pendingRequestCount`,
  `myPendingCoachRequests`, `onOpenRequests`) and the container's
  computation. Incoming requests are still reached from their notification
  (`persistencemobile://requests` → `/(app)/requests`); a request the
  athlete sent no longer shows anywhere on the phone.
- **Top lifts (Y1c):** no empty state. With no lifts in the last 7 days the
  whole section (heading and list) is hidden.
- **History (Y2):** the selected day is the canvas ring: a 2pt cyan ring on a
  44pt circle, its opening painted `$bg` so the 36pt day has a 2pt gap
  (canvas `box-shadow: 0 0 0 2px #0a0b12, 0 0 0 4px #22d3ee`). The coverage
  line ("This phone keeps your history from …") is gone.
- **Recap (Y4):** the coverage line ("From …, when this phone started
  keeping your history.") is gone.
- **Effort chip (Y2b):** `WorkoutSession.rating?` (1-10). The summary
  screen saves the rating screen's effort with the finished workout's
  training-log entry (`training_log.payload` is JSON, so no SQL migration).
  `HistoryWorkoutContainer` passes it (`effortOf`, whole 1-10 only) to the
  carousel and Workout details, which already draw "Effort 8/10 · Hard".
  The server already stores it (`difficulty_ranking`, from the bulk record)
  but `GET /users/me/history?date=` doesn't return it, so a workout read
  from the server, or logged before this change, shows no chip.
- **Tests:** presenter tests for no request rows, no lifts → no section, the
  ring's style, no coverage lines; container tests for the rating kept in
  the log and passed to both Y2b views, `effortOf`. Coverage on changed
  files ≥ 92% branches, 100% lines (SessionSummaryContainer 98.9% lines).
- **Checks:** jest on the eight affected files only (`--maxWorkers=2`),
  mobile typecheck, oxlint on changed files (0), prettier on changed files.
  Full suite not run (memory).
- **Unverified:** device check. Screens rendered with the web harness.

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
