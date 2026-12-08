# Privacy-notice wording, sharing data with your coach (PER-212)

**Signed off by Brad, 8 Dec 2026.** Every point marked for confirmation was signed off as
written; each is marked below with the option chosen. Not legal advice. The
"release with Sleep and heart data" section is published under PER-239.
**Date:** 6 Dec 2026 · **Replaces:** the "Sharing data with your coach" section
of the privacy page (`packages/web/src/pages/Privacy.tsx`) and the matching
in-app privacy policy. Draft text from `../LEGAL_GUIDANCE.md` § 4.

## Why it changes

The live section says a coach sees a fixed list, and that Apple Health or
Health Connect data (sleep, heart rate, steps) is never shared. After PER-212:

- the athlete chooses what each coach sees, per area;
- steps are under Habits and steps;
- Sleep and heart data is an optional area a coach can read once it is
  released.

The wording below is for the release that turns on Sleep and heart data. If
Brad wants the per-area wording live before Sleep is released, use the
**interim** version in the second section.

Chosen (8 Dec 2026): the release section, published in the PER-239 release
PR together with the reset, the server gate and the v2 consent version. The
interim section is not used.

---

## Proposed section (release with Sleep and heart data)

> ### Sharing data with your coach
>
> If you connect with a coach or trainer in the app, you choose what they can
> see before anything is shared, and you give your explicit consent. You choose
> separately for each coach, one area at a time:
>
> - **Workouts and records:** your workout sessions and personal records.
> - **Food and calories:** your food log, calories and macros, and the
>   plan meals you log.
> - **Weight and body:** your body measurements, including weight and body fat.
> - **Habits and steps:** your goals, your habits and your daily steps.
> - **Progress photos:** the progress photos you take in the app.
> - **Sleep and heart data:** your sleep (how long you slept each night and its
>   stages, where known) and your resting heart rate, for up to the last four
>   weeks.
>
> Every area starts switched off. Sleep, heart rate, body and other health
> information is special-category (health) data under UK data protection law.
> We share it with a coach only with your explicit consent, and only with the
> coaches you choose.
>
> You can change what a coach sees at any time from your Coach tab, and the
> change applies straight away. You can withdraw all consent by ending coaching
> with that coach, which immediately stops all further sharing. If you later
> start coaching with them again, you choose again.
>
> We keep a record of what you agreed to share, and when you changed or
> withdrew it. We also keep a record of when a coach viewed your data, for 12
> months, so we can answer any request about who has seen your information.

## Interim section (per-area wording, Sleep not yet released)

> ### Sharing data with your coach
>
> If you connect with a coach or trainer in the app, you choose what they can
> see before anything is shared, and you give your explicit consent. You choose
> separately for each coach, one area at a time: workouts and records, food and
> calories, weight and body, habits and steps (your goals, habits and daily
> steps), and progress photos. Every area starts switched off.
>
> Coaches cannot see your sleep or heart-rate data.
>
> You can change what a coach sees at any time from your Coach tab, and the
> change applies straight away. You can withdraw all consent by ending coaching
> with that coach, which immediately stops all further sharing.
>
> We keep a record of what you agreed to share, and when you changed or
> withdrew it. We also keep a record of when a coach viewed your data, for 12
> months, so we can answer any request about who has seen your information.

## Also check at the same release

- **Earlier Sleep ticks are cleared.** The release resets every Sleep tick
  stored under the old copy (DPIA addendum, section 7, step 2), and the server
  refuses Sleep from app versions that showed the old copy (step 3). Together,
  these make the "Every area starts switched off" and "only with your explicit
  consent" lines above true for every athlete from release day on. Optional sentence, if Brad wants
  to tell athletes _(confirmed by Brad, 8 Dec 2026)_: optional, so not added to the
  privacy notice in this release (the consent-copy draft's proposal is that
  athletes are not told):

  > If you ticked Sleep and heart data before this update, we have switched
  > it off. Tick it again on your Coach tab if you want your coach to see it.

- **"Health & body metrics"** in "What we collect" already covers data read
  from Apple Health or Health Connect with consent. No change is needed unless
  a server sync of Health app sleep or heart data is added (see the DPIA
  addendum, risk S6).
- **App Store privacy labels** _(confirmed by Brad, 8 Dec 2026)_ as a release check: whether "Health & Fitness, linked to
  the user, shared with third parties" needs updating, now that a coach can
  receive sleep and heart data.
- **Coach terms** _(confirmed by Brad, 8 Dec 2026)_: coaches must keep client health data
  confidential and use it only for coaching that client.
