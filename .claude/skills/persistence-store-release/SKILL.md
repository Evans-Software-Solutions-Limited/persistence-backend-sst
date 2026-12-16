---
name: persistence-store-release
description: Use for any Persistence App Store or Google Play release work - release notes, What's New, staging a version in App Store Connect or Play Console, subscription metadata, review notes or store checks.
---

# Persistence store release (iOS + Android)

Apple rejected 1.2.0 (Nov 2026) under **Guideline 2.3.10** because the App
Store "What's New" text contained an Android line. Everything below exists to
stop that happening again and to get both stores staged the same way each time.

## Hard rules

1. **Platform-only release notes.** App Store text never mentions Android,
   Google, Play, Pixel or Samsung. Play text never mentions iOS, iPhone, iPad,
   Apple, App Store, TestFlight, Face ID or HealthKit. Most features are shared
   and appear in both; platform-only fixes appear only in their own store.
2. **Brad presses the final buttons.** Stage everything, then stop before
   App Store Connect "Add for Review" / "Submit for Review" and Play Console
   "Start rollout" / "Send for review", unless Brad says otherwise in chat.
3. **No builds without authorisation.** Never start an EAS, native or prebuild
   build unless Brad authorises that specific build. Uploading a finished build
   he asked to ship is fine.
4. **Subscription copy and prices.** Shortened subscription copy is confirmed
   with Brad before saving. Every price saved is read back from the page.
5. **Mobile changes only.** Notes list only what changed in the app
   (`packages/mobile`). Backend, coach-web, infra and tooling changes stay out,
   even when they affect the app's results, so testers are not told about
   things the new build did not change. When one commit changes both server
   and app, describe only the app part.
6. **Play uploads are drafts.** The production submit profile uses
   `track: production, releaseStatus: draft`. Never use a tool that cannot set
   draft (the Expo MCP `build_submit` has no release-status option).

## Facts

- EAS project `255d542d-8dae-43c9-8d98-d9a3a325a470`, owner `bradleyevans96`.
- Bundle / package: `com.bradleyevans96.persistence`.
- App Store Connect app ID (production): `6755091280`. Team `U9S9BFTM4V`.
- Workflow `.github/workflows/mobile-build-production.yml` (manual dispatch,
  platform ios/android/all). iOS builds are uploaded to App Store Connect by the
  workflow. Android submit only runs when the repo variable
  `GOOGLE_PLAY_SUBMIT_ENABLED` is `true`; while it is off, the AAB must be
  uploaded in Play Console by hand.
- Limits: App Store What's New 4,000 characters; Play release notes 500
  characters per language (en-GB).

## Steps

1. **Find the builds.** Expo `build_list` with `buildProfile: production`.
   Note each platform's app version, build number and git commit, and the
   previous production release's commit (the last version live in each store).
2. **List the changes.** `git log --format='%h %s' PREV..NEW -- packages/mobile`
   (fetch enough depth first). Commits that do not touch `packages/mobile` are
   out (rule 5). For each candidate line, check with
   `git show --stat COMMIT -- packages/mobile` that the app code really
   changed for that feature, not only the server.
3. **Classify each user-visible change** as shared, iOS-only or Android-only:
   - `git log PREV..NEW -- packages/mobile/android packages/mobile/ios
     packages/mobile/plugins packages/mobile/modules packages/mobile/app.json
     packages/mobile/app.config.ts packages/mobile/firebase`
   - `git diff PREV NEW -- packages/mobile/src packages/mobile/app` and look
     for added `Platform.OS === "ios" | "android"` branches, `.ios.tsx` /
     `.android.tsx` files, HealthKit vs Health Connect, Apple vs Google sign-in,
     Firebase/FCM.
   - Design names like "coach iPhone" usually mean the coach mobile UI on both
     platforms. Check the code before calling something iOS-only, and never
     write "iPhone" in Play text.
4. **Write two sets of notes** from the classification: grouped by area
   (Coach, Training, Nutrition, Progress photos, For coaches, Fixes) for the App
   Store, condensed to 500 characters or fewer for Play. Plain, user-facing
   words; no ticket IDs, canvas codes or internal names.
5. **Check the notes mechanically.** Count characters and grep each set for
   the other platform's forbidden words (rule 1). Both must be clean.
6. **Check subscriptions.** If tiers, product names or prices changed since the
   last release, list what the store listings need and confirm the copy with
   Brad before saving anything (rule 4).
7. **Stage iOS** in App Store Connect: open the app's iOS version for the new
   app version (create it if missing), select the production build, paste
   What's New, save. A new version copies the previous App Review notes:
   rewrite their top (version, build, what's new, any permission changes) and
   keep the ATT, sign-in, account deletion and test-account sections. Check
   the release option (manual vs automatic) and tell Brad which is set. Read the page back to confirm the build
   number and text. Stop before Add for Review.
8. **Stage Android** in Play Console: Production > Create new release (or edit
   the draft), add the AAB (upload by hand while `GOOGLE_PLAY_SUBMIT_ENABLED`
   is off; never pick an older bundle from the library), paste the en-GB
   notes, save as draft. Play pre-fills a placeholder `<en-GB>` block: replace
   the whole box, not append. Read back the version code
   and notes. Stop before review/rollout.
9. **Report** to Brad: build numbers per store, notes as saved, anything still
   needing him (subscription copy, final submit and rollout buttons).
