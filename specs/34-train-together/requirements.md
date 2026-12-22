# Train Together — requirements

## Staging corrections — 9 October 2026 (PER-22)

- **AC23 — Reachable join:** Together lists verified reachable open sessions and
  accepted partners inline, with Join and Scan invitation available before a
  personal workout exists. Link opening only selects; admission stays deliberate.
- **AC24 — Invitation links:** session QR/Copy/Share carry a variant-specific app
  link to invitation review. Local signed invitations and online tokens remain
  independently validated. Invalid/expired links never erase personal work.
- **AC25 — Explicit discard:** stopping sharing does not save or rate a workout.
  Finish/save and confirmed discard are separate choices, including from rating
  and unhappy-path recovery. Discard creates no completed history or statistics,
  retires the own draft, preserves peers' work and cannot resurrect on restart.
- **AC26 — Hub and identity:** the hub includes partners and available sessions,
  pull-to-refresh and guided workout selection/setup. No raw IDs as names;
  missing profile identity has a neutral fallback and an edit-profile entry.
- **AC27 — Lifecycle and requests:** UI navigation and permission prompts do not
  end sharing. Real background still clears transport/keys under the existing
  contract. Partner requests atomically create an in-app notification and attempt
  preference-gated push after commit, without duplicate notifications on retry.

These are Brad's approved amendments to the reviewed Together design.

## Approved lobby scope — 1 October 2026

- **AC21 — Bounded training lobbies:** hosts choose invite-only or open for join
  requests. Open local lobbies are discoverable through nearby device transport;
  open Wi-Fi/hotspot lobbies are discoverable on the same reachable local network,
  including without internet. Network/radio discovery is not authorization or
  proof of an exact physical distance. Non-friends require host approval;
  verified accepted friends retain deliberate automatic admission. Existing
  four-person capacity, blocking, eligibility and separate PREV/logging consent
  apply. Before admission, show only the authorized lobby summary, never logs.
- **AC22 — Remote discovery boundary:** online/remote sessions use friends or
  explicit invitation links/codes. No worldwide public session directory in the
  first release. Existing server venue-based `nearby` discovery is not proof of
  local presence and must not stand in for a local/network lobby. Keep that
  discovery path disabled or align it with this scope before activation.

This supersedes conflicting venue-public discovery expectations below. Local
permissions, network isolation and unreachable-peer states must offer an honest
tested local-radio/hotspot alternative without discarding the owner's workout.

## Approved amendment — 30 September 2026

This amendment supersedes conflicting historical two-person, mandatory host
approval and online-only initial-promotion requirements. Brad approved execution.
PR #462 is merged (22 September, `7ef07b39`); its evidence remains the old
cloud/two-person baseline, not evidence for the changes below.

- **AC15 — Four athletes and trusted joining:** maximum four including host.
  Each join is deliberate and explicitly consents to the session. Accepted
  friends/training partners of the host do not need a second host approval;
  other joiners do. Existing accepted friendships are the trust relationship.
  Neither friendship nor transport discovery grants history or log-for access.
  Check blocks against every participant, paid eligibility, invite validity,
  exercise visibility, active draft and capacity atomically. Existing one-use
  invitations stay one-use: use a separate invitation for each new participant.
- **AC16 — Previous values:** private by default; owner selects recipients for
  relevant exercise previous values in the current session only. Revocation
  stops later reads/replay and purges partner caches. Already seen values cannot
  be made unseen. Current-number visibility and delegated logging stay separate.
- **AC17 — Explicit completion:** nonhost saves own and leaves; host may save
  everyone independently, or save own/end sharing while others continue solo.
  Empty workouts create no result. No inactivity auto-save; host disconnection
  never becomes an explicit finish. Offline sets remain recoverable and require
  athlete review before updating that same completed execution/result, with
  duplicate-safe histories, PRs, volume and streak effects.
- **AC18 — Fully offline nearby:** nearby collaboration must start and work
  without internet, including same Wi-Fi or a phone hotspot without internet.
  Offer a local connection option as well as online remote collaboration.
  Reconcile to the server when reachable. Cloud-only retries do not satisfy this.
  Existing account/identity and workout data must be available on the device;
  do not claim a new online sign-in or uncached download works without internet.
- **AC19 — Durable poor-signal operation:** commit personal changes locally
  before claiming local save; acknowledge peer receipt only after durable commit;
  show server sync separately. Restart, disconnect, duplicate/out-of-order
  delivery, lost acknowledgements and transport switching must not silently lose
  sets or create duplicate workouts. A connected Wi-Fi network is not proof of
  internet or peer reachability. Never silently overwrite a conflict.
- **AC20 — Offline trust and release evidence:** transport peers must prove
  identity; display names and endpoint IDs are not trusted identities. Document
  bounded offline authorization and unavoidable delay in learning remote
  revocations. Stop sharing on locally known revocation, preserve own recovery,
  and revalidate before cloud reconciliation. Physical iOS/Android testing is a
  release gate, including four devices, no-internet Wi-Fi/hotspot and blocked
  LAN discovery. Native builds remain Brad-owned.

Paid coach classes and scheduling remain separate follow-ups (PER-61/62).
The [offline design](../milestones/TRAIN-TOGETHER/OFFLINE-DESIGN.md) separates
approved behaviour from transport choices still requiring native proof.

21 September 2026 execution update: Brad expanded PR #462 to include all Together
backend work across PER-20, PER-21 and the server portion of PER-22. E1–3/server
E7 implementation and local evidence are recorded in
[RECOVERY-PROOF](../milestones/TRAIN-TOGETHER/RECOVERY-PROOF.md). This supersedes
the earlier proof-only and discussion-only scope. No mobile implementation,
provider activation, two-phone latency proof or integrated release is implied.

> Current execution contract: the 17 September amendment below supersedes conflicting draft decisions/statuses. Earlier text is retained as scope history. Brad authorized finalizing and merging briefs; individual defaults below are our selected working decisions, not claims of separate product approval. This documentation task does not implement the feature.

15 September 2026 · Discussion draft; not signed off or authorized for implementation.

## Intent and scope history

The original 15 September brief proposed separate private-pair, friends, nearby and competition releases. Brad subsequently requested the whole feature together. The current proposal combines shared sessions, friends, venue/nearby discovery and reusable workout sharing in one coordinated release, delivered through internal engineering stages. Competition, participant limit and simultaneous editing remain discussion decisions.

## Acceptance criteria

- **AC1 — Eligibility:** Both participants require effective active Premium, Premium Plus or eligible coach membership. Server checks enforce this at creation, joining and privileged operations. Free/expired users cannot collaborate; expiry preserves recorded work and save/exit.
- **AC2 — Join and consent:** An athlete promotes a solo draft into a shared session, invites by expiring link/code/QR or publishes an explicitly chosen audience, and approves join requests. Joining explains logging authority and data visibility. Existing active drafts require an explicit finish/discard decision.
- **AC3 — Individual results:** Both phones display the shared plan and live progress. Sets retain athlete-specific load, repetitions and completion. Applying values to both is explicit. Each athlete receives exactly one personal history entry with their own statistics/PRs, including early departure or interrupted finalization.
- **AC4 — Reliability:** Duplicate/reordered commands, disconnects, app termination and stale writers cannot silently overwrite acknowledged work. UI distinguishes pending, stale and synchronized state. Target: foreground propagation within two seconds at p95 on a stable connection, to validate in the spike.
- **AC5 — Friends:** Request/accept/remove/block friendships; discover friends' explicitly joinable sessions. Blocking prevents invitations, discovery and joining. Session summaries reveal no live sets before approval.
- **AC6 — Nearby:** Athletes deliberately publish a time-limited session at a selected venue/area; others search by venue/area and request to join. Visibility defaults private. Exact device position is never public; manual selection works without location permission. GPS-assisted search remains a discussion choice.
- **AC7 — Reuse:** Share a reusable exercise plan with a friend, who explicitly saves an independent copy. Sharing excludes private session results and health data; later edits do not silently change the recipient's copy.
- **AC8 — Safety and regression:** Report/block controls apply throughout. Sharing grants no historic/health/coaching access. Solo offline start/save remains supported. Measure invites, eligible joins, completed/repeat pairs and reusable saves without relaxing eligibility.

## Decisions required before sign-off

Choose one nominated logger versus both-phone editing; two participants versus groups; competition included now or separately; manual venue search versus optional foreground GPS. Competition needs its own scoring, fairness and duplicate-prevention ACs before inclusion. Paid collaboration does not yet determine entitlement for friendship or template sharing.

## Research amendment — 15 September 2026 (proposed, not approved)

See [research evidence and validation protocol](./RESEARCH-2026-09-15.md). Direct adjacent live-sync products exist; novelty and retention benefits are not established. The intended value is fewer logging interruptions with accurate personal history. One integrated release remains the proposal; research/pilot stages are validation, not a return to staggered public releases.

- **AC9 — Individual pacing:** proposed extension to AC3: athletes may use different rest periods, skip/substitute an exercise and finish separately without mutating a partner's personal results. Specify how shared exercise order relates to personal substitutions before coding.
- **AC10 — Validation evidence:** before release, record baseline versus shared logging effort, unaided join success, repeat pair use, recovery failures and paid-eligibility abandonment separately. Use the research note's provisional thresholds for discussion; they are not industry benchmarks or evidence already collected. Unknowns and small-cohort limits remain visible.

Working name under discussion: Persistence Together; no naming approval or clearance implied. Customer interviews, prototypes, pilot results and account willingness-to-pay evidence have not yet been collected.

## Execution amendment — 17 September 2026

- **AC11 — Release contract:** Working label **Persistence Together**, action **Train together**. Exactly two athletes; shared live sessions, friendship, nearby discovery and independent plan reuse form one release. Competitive scoring stays a separate backlog. Research may revise defaults through a spec amendment.
- **AC12 — Authority:** Both phones edit their owner's execution. Each athlete separately grants/revokes partner logging. No default delegation; revocation invalidates queued partner writes. Host owns shared plan order; per-athlete substitutions, skipped sets, rest and finish do not alter the other athlete. Completed execution is immutable to partners.
- **AC13 — Access and exit:** Authenticated free users can manage friendships and browse summaries. Creating/joining live sessions and sharing/saving shared templates require effective active Premium, Premium Plus or eligible coach entitlement; joining cannot begin until both qualify. Expiry pauses collaboration, preserves acknowledged work and own pending-work recovery/finalization. Block immediately severs live cross-user access and grants neither party the other's data. No host presence required to recover or finalize one's own workout.
- **AC14 — Location and recovery:** Optional foreground GPS assists discovery; manual place selection is always available. No background tracking or public exact position. Leave, logout, device change and cancellation never silently discard pending commands: resolve acknowledged status, retain recoverable local work and explicitly explain device-local unsent data. Already uploaded work is recoverable on another authenticated device.

AC1–10 remain requirements except their explicitly unresolved choices are resolved by AC11–14. AC10 thresholds remain provisional research criteria, not collected evidence. Research evidence gates release validation; it does not prevent the independent technical spike.

### Roster-scoped logging consent

Partner-logging consent covers only the current session roster. Every successful admission atomically revokes existing participants' logging grants and increments their delegation generations. A newly admitted participant never inherits a prior grant. Queued commands carrying old generations remain rejected, including commands from previously authorised participants; each owner must explicitly grant logging again for the expanded roster. Existing committed sets remain unchanged.

### QR scanning follow-up (PER-22)

Session invitations reduce QR payload density without dropping signed authority, expiry or admission checks. All invite/settings QR displays have a larger responsive black/white code and clear white margin; old raw invitations continue to join. Validate round-trip signatures and malformed/oversized compressed input, then check OS Camera and in-app scanning on both staging iPhones.

### TestFlight hub correction (PER-22)

Use Sessions and plain “No workouts available to you” without searching cards or descriptions. One Join entry provides open-session browsing and invitations. No continuous hub discovery/partner polling or automatic pull spinner. Keep My QR without a profile card; accepted partners show the accepted relationship. Present compact whole-row sessions/workout choices and an unboxed start action.

### 10 October staging acceptance (PER-22)

Friend-request push/inbox taps open partner requests. Partner workout headers
respect the notch and safe area, share active-workout visual structure and show
exercise progress before any sets, without requiring PREV consent. Athletes can
switch workouts and open explicit numeric/PREV/logging sharing controls from the
start. Discard confirmation matches the existing workout design and preserves
account/workout identity guards. Verify an idle connected session and logging on
two foreground phones; capture any disconnect code/lifecycle and retain own work.

### One-phone partner workouts — 22 December 2026 (PER-251 / PER-253)

Approved by Brad on 17–21 December (scope proposal, decisions 1–6, PER-252 designs).
AC12 is unchanged: only the owner of a workout puts it in their history. Here the
owner does that by accepting it.

- **AC21 — Send:** An athlete with Train together access logs for up to three accepted training partners on one phone. Each partner's half is sent to that partner and waits for them. A Free athlete cannot send. A resend never creates a second workout.
- **AC22 — Receive:** The recipient sees the whole workout, can correct sets and ratings, then saves it or doesn't. Saving needs Train together access at that moment; seeing it never does. It is saved once, dated to when it took place, and only then counts toward records, streaks, volume and coach views. A workout overlapping one the recipient already logged is flagged.
- **AC23 — Expiry:** A workout waits 2 days from when the server receives it. The recipient is reminded at about 24 hours and again a few hours before it is removed.
- **AC24 — Sender's view:** The sender sees one status per partner: waiting, saved, not saved or expired. A save sends them no notification. They never see corrections, history or why something was not saved. A send refused because the partner turned logging off or muted them reads as not saved.
- **AC25 — Control:** "Partners can log for me" is on by default. Muting is per person and the muted person is not told. Sharing previous numbers is a standing permission per pair and per direction, off by default. Removing or blocking a partner deletes workouts waiting between the two and clears that permission both ways. A block also deletes both people's notifications about workouts between them.
