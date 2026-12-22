# 14 — Navigation: Manual Smoke Test

> Reviewer's step-by-step e2e walkthrough for the navigation acceptance gate
> (`tasks.md` T-14.9.4 + T-14.6.4 + T-14.8.3). Run against `bun run dev` on a
> dev build (the `(dev)` primitive-review routes were removed; sense-check on
> the running app). Each step maps to an acceptance criterion.
>
> The cross-cutting flow is also covered automatically by
> `packages/mobile/app/__tests__/navigation-flow.test.tsx` (mode-driven IA +
> drawer slice + mode-switch eligibility). This document covers the on-device
> visual + gesture behaviour the jsdom tests can't assert (animation, blur,
> safe-area float, real Linking).

## Setup

- A trainer-tier account (so coach mode is eligible) and, ideally, a free/
  premium account (so the mode-switch card is hidden).

## Athlete flow

1. Launch the app → land on **Home** (athlete). _(STORY-001, index branch)_
2. Tab bar shows exactly four tabs: **Home · Train · Fuel · You**, cyan
   accent on the active tab, no COACH dot. _(STORY-001 AC 1.1–1.6, STORY-008)_
3. Tap **Train** → header tabs **Library · Together** (with a coach or your own
   programme: **Plan · Library · Together**). Library shows **Workouts ·
   Exercises · Gyms** underneath. _(STORY-005, revised by PER-242)_
   3a. With a coach: Plan is the coach's page, with a Messages button in the
   header. Unread messages show on Plan and on the Train tab, and clear once read.
   3b. Open a coached-session notification → Train › Plan on that session.
4. Tap **Library › Exercises** → the exercises list shows. Go to Together and
   back to Library → it is still on Exercises.
   4a. On the Exercises segment, tap the filter button → adjust any axis → tap
   **Show N exercises**. The modal dismisses and lands back on the Train hub's
   **Library › Exercises** with the filter applied (not on a dead route).
   _(review #93 — `exercises/filters/_layout.tsx` dismissTo repointed at Train)_
5. Kill + relaunch the app → Train opens on **Exercises** (the last segment
   persisted). _(STORY-005 AC 5.2)_
6. Tap **Fuel** → `ComingSoon` placeholder. _(STORY-006)_
7. Tap **You** → the You placeholder (06 ships real content). _(STORY-001 1.2)_
8. Confirm the tab bar floats clear of the home indicator on a device that has
   one (e.g. iPhone 14) and sits naturally on one that doesn't (iPhone SE /
   Android). _(STORY-008 AC 8.1, 8.3 — T-14.8.3)_

## Drawer + mode switch (trainer account)

9. From any screen, tap the **avatar** in the header → the ProfileDrawer
   slides in from the left over a dimmed page. _(STORY-004 AC 4.2–4.4)_
10. Tap outside it, swipe it left, or press Android back → the drawer
    slides out and closes. Relaunch the app →
    the drawer is closed (not persisted). _(STORY-004 AC 4.5)_
11. Open the drawer → tap **Switch to Coach** → the drawer closes, the tab-bar
    accent animates **cyan → violet over ~200ms**, the tab spec swaps, the
    pill on the bar changes from ATHLETE to COACH, and you land on a tab that exists in coach mode (the
    equivalent of where you were; Train→Clients, Fuel→Programs, else Home).
    No flash of the wrong tabs. _(STORY-003 AC 3.7 — T-14.6.4)_
12. Coach tab bar shows exactly: **Today · Clients · Library · You** (no Fuel).
    Every one has a Messages button before the bell; it opens the inbox, and
    Back returns to the same tab. _(STORY-002, revised by PER-242)_
13. Open the drawer → **Switch to Athlete** → accent animates violet → cyan,
    tabs swap back to Home · Train · Fuel · You.
14. (Optional) Enable the OS **Reduce Motion** setting and repeat 11/13 → the
    accent jumps to the target colour with no transition (still correct).

## P and the quick actions (PER-242)

- Athlete: tap **P** → Empty workout, From a saved workout, Train together,
  Log food, Weigh in, Talk to log. The page dims, the bar stays lit, P becomes
  an X. Each action opens its page or sheet; Talk to log does nothing. Tapping
  the top of P, above the bar, works too.
- Start a workout and leave it with the chevron → no floating bar; P has a ring
  and a ticking clock. Tap P → the workout, its clock and **Open workout** on
  top, with only the three start actions greyed out. Open it, End it → P goes
  back to normal.
- With Fuel open on yesterday, P → Log food → the food lands on today.
- Coach: P is violet, on the tabs and on a client's page. Train a client now and
  Log a client's weight ask for the client first. **Athlete mode** from a
  client's page lands on the tabs, and Back doesn't return to the client.
- Android: Back closes the panel. VoiceOver / TalkBack: P says what it does, and
  the clock while a workout runs.
- Fuel → Mealprint with a workout running → nothing covers its button (PER-257).

## Non-eligible account

15. Sign in with a free/premium (non-trainer) account → open the drawer → the
    mode-switch card is **not** shown (08 composes the card; eligibility is
    `useUserMode().isTrainerEligible`). The tab bar stays athlete-only.
    _(STORY-003 AC 3.3)_

## Eligibility downgrade (watchdog)

16. While in coach mode, simulate a subscription downgrade out of trainer tier
    (or use a test account that loses eligibility) → on next foreground the
    app force-falls-back to **athlete** mode. _(STORY-003 AC 3.5)_

## Out of scope for this gate

- Legacy `persistence://` deep-link redirects — **deferred** (Phase 14.7; no
  released users). See `tasks.md` Phase 14.7 note. When picked up, add the
  redirect steps here.
- ProfileDrawer body content (identity / subscription / preferences) — owned
  by `08-profile-settings`; this gate only checks the drawer opens/closes.

## Known transitional issues (top safe-area inset)

Setting `headerShown: false` in `(tabs)/_layout.tsx` (Phase 14.4 — the Option 3
design uses the design-system `<HeaderBar>`, not Expo's native header) removed
the native header bar that previously supplied the **top** safe-area spacing.
Screen content now starts under the status bar / notch until each screen reads
`useSafeAreaInsets().top` itself. STORY-008 scopes only the **bottom** inset
(tab bar vs. home indicator) to this spec; the top inset is per-screen.

Two cases, two owners:

1. **Home / You** — `06-progress-goals` stubs today; `06` rebuilds them with
   `<HeaderBar>` and will apply `insets.top` then. No action here.
2. **Train hub header** — this is permanent `14-navigation` code, so nothing
   downstream sweeps it up. The `<HeaderBar>` primitive (01-design-system)
   currently uses a flat `paddingTop` and doesn't consume `insets.top`.
   **Follow-up:** either have `<HeaderBar>` opt into the top inset (a small
   `01-design-system` amendment — preferred, fixes every consumer at once) or
   wrap the Train hub header in a `SafeAreaView`/`insets.top` padding. Deferred
   by owner decision (2026-05-31, no released users); cosmetic only. Track as a
   `14-navigation` / `01-design-system` follow-up before first release.
