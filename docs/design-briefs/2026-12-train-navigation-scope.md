# Design brief: Train navigation, quick start and audit design items (scope only)

**Status:** scoping. Not for implementation until Claude Design returns reviewed
designs and Brad approves them.
**Source:** staging test session, 9 Dec 2026 (Brad + tester), and Brad's follow-up
on 10 Dec. The bug fixes from the same session are done separately; this brief
covers only the navigation and structure work Brad asked to scope.

## Problem

From the session:

- The Train tab has too many tabs and too much content. Today it is one hub with
  five segments: **Training · Workouts · Exercises · Together · Gyms**
  (`useTrainSegment.ts`, `TrainHubContainer.tsx`), and the header action changes
  with each segment.
- It mixes two kinds of task. Gyms, Workouts and Exercises are **setup**: things
  you make before training. Training (coach plan or your own programme) and
  Together are **doing**: what you are about to train, alone or with someone.
  Tester: "you need a distinction between things you're setting up … versus what
  am I doing right now, which is training on my own or with a friend."
- Starting a session is not the obvious first action. Brad wants a **quick start
  style button in the navigation bar**: one tap to start training from anywhere.
- Training partners are hard to find. The partner list, your code and QR, and
  scanning are reached through two small header icons on the Together segment.
  Tester: "it works, but it's not user friendly at all." Adding a partner felt
  like it should be part of starting a session, not a separate setup page.
- The three setup segments are inconsistent. Gyms and Workouts have a primary
  Create button; on Exercises it is a small soft button (fixed for now in the
  audit bug fixes).

## Current structure (for reference)

| Mode    | Tabs                                                       |
| ------- | ---------------------------------------------------------- |
| Athlete | Home · Train · Fuel · You (+ Coach while coached, PER-126) |
| Coach   | Today · Clients · Library · Messages · You                 |

Train segments: Training (shown only with a coach or own programme), Workouts,
Exercises, Together, Gyms. The Together header holds Partners (code/QR) and
Together settings. Sessions start from Home, workout cards, the Training segment
and Together's start sheet (solo / nearby / online).

Spec of record: `specs/14-navigation/` (design.md § TabsLayout, § TrainHubContainer).

## What we want from design

1. **Start training.** A primary start action in the tab bar (athlete mode), or
   an equivalent that is always one tap away. It opens a start sheet that
   covers: today's assigned session (coach or programme) first, then a chosen
   workout, an empty session, and "train with someone" (nearby / online /
   partner). It must coexist with the active-workout bar
   (`ActiveWorkoutBar`) and resume an in-progress session instead of starting a
   second one. Say how it behaves in coach mode (likely hidden).
2. **Train tab structure.** Split setup from doing. Options to explore:
   - Train = what to do now (today's plan, programme, recent workouts, start
     together), with Workouts / Exercises / Gyms moved to a "Library" or "Set
     up" area inside Train.
   - Keep segments but cut them to 2–3, with setup grouped.
     Pick one and show both states (with and without a coach/programme).
3. **Training partners.** Put "add a partner" where people start a shared
   session (inside the start sheet), with scan-to-add opening the camera in a
   sheet. The partner code text is no longer shown (audit fix), so design around
   QR + share/copy only.
4. **Consistency rules** for setup lists: one primary Create placement, and the
   same filter/search pattern for Workouts, Exercises and Gyms.
5. **Onboarding: coaching others vs training yourself.** In the session, picking
   "Coach others" still walked the tester through athlete pages, and the choice
   felt like it belonged at the very start. #672 added "Will you train with the
   app yourself?" on the role page and skips the nutrition and train pages for
   coaches. Design should settle where that choice lives (first step, or a
   switch on the role page), whether "me and others" is a third option, how the
   rest of the journey branches for each answer, and the welcome screen's step
   count for the shorter coach path (it still says five steps).
6. **A session today, on both Today screens.**
   - Coach: "Needs you" / Today should say there is a session with a client
     today, not only list it under a tab. Tester: "the Needs you should
     probably say that there's gonna be a session in there today."
   - Athlete: the bug fix makes a booked session appear on Home with the
     existing session card, and the notification opens it. Design should
     decide whether it needs a stronger "Today with your coach" treatment.
7. **Workout share image.** Finishing a workout now shares an image instead of
   text (bug fix). Design the share card itself: layout, what it shows (time,
   volume, PRs, muscles worked), branding, and the Together variant (both
   names).

## Constraints

- Brad approves any change to the navigation model. This brief is scope, not
  approval.
- Keep the existing design system (glass tab bar, accent per mode, COACH chrome).
  New components only where nothing existing fits.
- Deep links (`notificationRoute.ts`, `/exercises/create`, Together invites) must
  still land somewhere sensible. List the redirects the new structure needs.
- Android back must close sheets before leaving a screen (audit fix in place).
- Free-tier limits and Premium gates (Together, unlimited workouts) stay where
  the catalogue puts them; show where the gate appears in the new flow.

## Deliverables

- Screens: tab bar with the start action (athlete; coach shown unchanged), start
  sheet (idle, with assigned session, with session in progress), the new Train
  tab (with and without a coach), the setup area, and the partner add/scan flow.
- Onboarding role step (both answers), and the coach journey after it.
- Coach Today with a session due; athlete Home with a session booked.
- Workout share card (solo and Together).
- A short route map, old → new, including deep-link redirects.
- Open questions for Brad.

## Out of scope

Fuel and Coach tab structure; coach-mode navigation beyond the Today session
cue in item 6; new features in Together
itself (transport and sync fixes are handled by the bug work).
