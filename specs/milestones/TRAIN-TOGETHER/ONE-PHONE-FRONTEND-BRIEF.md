# One-phone partner workouts — frontend brief

PER-254, 22 December 2026. Parent scope PER-251, designs PER-252, backend PER-253.
Written from the approved
[scope proposal](https://linear.app/evans-software-solutions/document/one-phone-partner-workouts-scope-proposal-and-design-brief-22d0ee8962d4),
the signed-off canvas (page "One phone · PER-252", rows A, P, S and H) and
[the backend brief](./ONE-PHONE-BACKEND-BRIEF.md), which owns the routes and rules.

## Spec alignment

Implements the app half of [design](../../34-train-together/design.md) D18 and
[requirements](../../34-train-together/requirements.md) "One-phone partner workouts"
AC21–25. `packages/mobile` only: no backend change, no native code.

## Split

The ticket is too big for one reviewable PR. Two PRs, opened one after the other:

| PR  | Canvas                 | What it delivers                                                                                       |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | P0–P13, S1–S5, HW1–HW2 | The partner's side: requests, waiting workouts, review, accept, decline, settings                      |
| 2   | A1–A14                 | The athlete's side: choice, partner list, logging on one phone, ratings hand-over, send outbox, status |

The partner's side goes first. Nothing can be sent from the app until PR 2, so PR 1
is safe to ship alone, and every sent workout then has somewhere to land.

## PR 1 — partner's side

- **API:** `OnePhoneApi` port and `adapters/onePhone`, reusing the Together
  validators. Every response is checked before use.
- **Partner requests (P0):** one host at the signed-in root. It reads
  `GET /social/requests` every 4 s while this person's own QR is on screen, once on
  launch and on each return to the foreground, and when a `friend_request` push
  arrives. It stops when the QR closes or the app leaves the foreground. A request
  is offered once: Accept decides it, "Not now" leaves it in Training partners.
- **Waiting list:** one store, keyed to the account, feeds the hub section and Home.
  It refreshes on focus, on the foreground and on a `sent_workout` push.
  `useOnePhoneWaitingCount` gives the number for the Together and Train tabs.
- **Review (P6–P13):** `react-hook-form` over sets and effort. The server decides
  each state: waiting, access ended, saved, not saved, expired. Accept is locked
  while in flight and reuses its key for the same corrections; the server saves once.
- **Settings (S1–S5):** the logging switch, previous numbers and muted people, plus
  the partner sheet rows.
- **Links:** `together/sent-workouts/:id`, from a push, a notification row or the OS.

## PR 2 — athlete's side

- One-phone session kept in the phone's own storage per account, beside the workout.
- Its own wrapper around the shipped logging screen. `TogetherPartnerPresenter` takes
  only props (a snapshot and an outbox object), so it accepts phone data for every
  athlete. One optional prop is needed: its bar says "changes Jo's record", which is
  untrue here and absent from A8.
- `WorkoutRatingPresenter` needs optional props for the A9 and A11 titles and buttons.
- Send outbox: one entry per partner, survives a restart, sent once
  (`clientWorkoutId` and recipient are the identity), kept while access has ended.
- `canReceiveOnePhoneWorkout` on the partner list, the "Trained with" statuses, and
  the `sent/:clientWorkoutId` link used by the sender's notices.

## Boundaries

- PER-242 owns the header, tab bar and Train tabs. The counts on them (P4, P5) are
  not wired here.
- PER-247 owns `HomePresenter` and the hub and settings layouts. Sections here are
  standalone and are inserted through one optional prop each.
- PR 701 owns `TogetherJoin*`, `TogetherLobby*` and `adapters/together/*`.

## Decided by Brad (23 Dec 2026)

1. P0 can show on any screen, but never during a workout: open or minimised,
   being logged, rated or reviewed. A request it hides is offered afterwards.
   The one exception is while the athlete has their own QR open: they are
   adding someone, so the request shows over the QR.
2. The sender isn't notified when a partner doesn't save, or lets it expire.

## Tests

Behaviour tests at 90% on changed files, including offline, access ended, expired,
declined, already saved, account switch, double tap on Accept, and polling start and
stop. `rawTextOutsideText` on every new screen.
