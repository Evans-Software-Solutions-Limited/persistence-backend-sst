# Train Together — design

## D12 — Staging correction architecture, 9 October 2026

`together/join` is an authenticated standalone route using the existing lobby,
shared-plan and cloud adapters. The Train Together hub composes reachable local
discovery and the existing partners body directly; a separate guided start route
uses the cached workout library and existing detail/setup/start authority.

Application invitation helpers normalize variant-specific custom-scheme links
and legacy raw tokens. Expo native-intent maps `together/join`; scanners and
paste share the parser. Selection validates authority before explicit Join.
QR/Copy/Share emit the same link; iOS Share uses its URL field for AirDrop.
Opening or browsing never replaces a live lobby or an existing own workout.

The composition root owns adapter cancellation on sign-out/background/disposal.
Screen unmount invalidates UI callbacks only. Camera permission inactivity is
nonterminal. Stop sharing persists closure without navigating to rating; own
discard uses the existing durable draft retirement command with account/workout
guards and is exposed in finish, rating and recovery journeys.

Cloud `POST /together/sessions/:id/stop-sharing` accepts only an empty body and
an idempotency key. Host closure freezes every athlete's plan; guest departure
retires only their sharing membership and purges grants. Neither finalizes a
result, creates history, nor prevents continued private own logging. Replays
cannot revoke a later roster's grants. Finish/close retain their rating/review
contracts and discard retains its durable retirement contract.

Social request creation inserts `friend_request` through NotificationRepository
in the same actor-locked transaction. Post-commit NotificationDispatcher uses
existing preferences/device tokens; replay does not insert or send again.
No schema extension or new notification type is needed.

## Bounded offline PREV transfer — 5 October 2026

[TRANSFER](../milestones/TRAIN-TOGETHER/TRANSFER.md) extends the approved peer
protocol with bounded, authenticated chunk reassembly and plan-hash references.
The complete signed recipient-encrypted snapshot remains the atomic authority
and cache unit; cloud and local authorization never switch implicitly.

## PREV consent contract — 1 October 2026

[PREV-CONSENT](../milestones/TRAIN-TOGETHER/PREV-CONSENT.md) defines the AC16
backend wire contract, session/recipient scope, independent consent version,
history projection and mobile cache-purge requirements. PREV values are fetched
only through current authorization; durable replay carries invalidations only.
Cloud grants do not establish native offline authority. Mobile integration and
physical-device proof remain required for delivery.

## D11 — Approved four-person/offline amendment, 30 September 2026

AC15–20 supersede the historical online-only/two-person/mandatory-approval
contract below. Use one four-seat admission transaction for stranger approval
and trusted friend admission, preserving current authorization before idempotent
receipt reads. Accepted friendships are the existing training-partner identity;
check candidate blocks against every participant. One invitation remains one-use.

Keep personal execution identities stable across cloud/local transports, solo
conversion and late-work recovery. A transport endpoint cannot authorize an
athlete. Durable local, peer and server acknowledgements are distinct states.
Never infer Internet reachability from Wi-Fi connection or finish a workout on
host disconnect. See [offline design](../milestones/TRAIN-TOGETHER/OFFLINE-DESIGN.md)
for native transport feasibility and remaining contracts. Existing D8/ADR evidence
covers the merged cloud baseline only; offline admission/import is new work.

## Backend implementation amendment — 21 September 2026

PR #462 now covers E1–3/server E7 across PER-20/PER-21/backend PER-22, as described in
[TRANSPORT-ADR](../milestones/TRAIN-TOGETHER/TRANSPORT-ADR.md), with
[wire examples](../milestones/TRAIN-TOGETHER/WIRE-EXAMPLES.json) and
[evidence/gates](../milestones/TRAIN-TOGETHER/RECOVERY-PROOF.md).
HTTP remains authoritative; selected WebSocket frames are content-free
`{type:"sync_required"}` wakeups. Durable D8 event bodies are returned only by
currently authorized HTTP replay. This refines the earlier “broadcast revisions”
wording to avoid a payload leak across a revocation/send race. Commands committed
before revocation stand; previously authorized in-flight responses cannot be
recalled. No Together routes or provider infrastructure are activated by E1.

Wire operation discriminators use `type`; explicit `finished_empty` is valid for
finish/leave as already required by D8's lifecycle prose. The local executable
projection and broader static D8/D9 examples have separate evidence labels.
Finish/leave retries retain their original effect identity but return current own
completion status/history after validating the unchanged request hash. A worker
completion advances the session revision and emits a durable completion event;
repeated worker execution does neither again. Dispatch passes session routing
metadata to the server adapter, never in the content-free client frame.
Private sessions do not depend on a place provider. Production HTTP adapters,
schema, finalization and conditional infrastructure are implemented behind default-off
flags. Provider activation, real multi-connection PostgreSQL and physical phones
remain unverified. Account deletion may return `hostId:null`; surviving athletes
retain own recovery. Five active sockets per athlete/session are allowed;
`CONNECTION_LIMIT` is a 409 without consuming the ticket. Observed entitlement
loss permanently severs collaboration even if the denied operation rolls back.
See the ADR for setup, retention and compatibility-safe rollback. Exercise
selection must satisfy existing visibility for every recipient. Minimal durable
exercise definitions and stable private recipient copies preserve saved results
when a custom exercise or its creator is deleted; see the ADR for copy semantics.

> Current execution contract: the 17 September amendment below supersedes conflicting draft decisions/statuses. Earlier text is retained as scope history. Brad authorized finalizing and merging briefs; individual defaults below are our selected working decisions, not claims of separate product approval. This documentation task does not implement the feature.

Discussion draft; authority for architecture after sign-off.

## D1. Existing foundation

Solo start currently writes SQLite locally; completion queues `/sessions/record` with stable client IDs. The record pipeline deduplicates per athlete and applies statistics/PR effects. The `gym_buddy` entitlement currently permits everyone and must change. Existing friendship/gym-buddy schema fields do not establish a working friend product. These are local-checkout observations, not deployed verification.

## D2. Session protocol and authorization

Keep solo drafts local. Explicit promotion creates a server-backed session; initial connectivity and acknowledgement are required. Proposed entities: session (state, writer generation, revision), participants/consent, expiring invitations, shared exercise plan, athlete sets, ordered commands and participant completion mappings.

Authenticated API operations cover create, join request/approval, snapshot, command submission, leave, writer transfer and finalize. Every command validates actor, entitlement, membership, status, allowed fields, unique command ID and expected revision. Broadcast acknowledged revisions only. Reconnect loads a snapshot/missing revisions; stale writes require explicit reconciliation. Central entitlement rules include paid grants, coach catalog identifiers and grace periods.

A single nominated logger is the initial design candidate, not an approved constraint. Transfer increments a writer generation so queued old-writer commands cannot replay. Both-phone editing requires per-athlete authority and conflict rules before sign-off. Losing eligibility preserves save/exit while stopping further paid collaboration.

## D3. Mobile, offline and completion

Pure domain state machines and session/realtime/storage ports sit behind application commands; HTTP/WebSocket and SQLite adapters implement them. Containers orchestrate consent, invitation/discovery, active session, sync status and recovery presenters.

Persist pending commands locally with command IDs/revisions; the guest displays stale status during disconnect. Do not silently apply generic last-write-wins to shared sets. Leaving preserves acknowledged personal work. Completed personal results become immutable to partners. Finalize through the existing record pipeline with unique session/participant mappings; retry unfinished participants only and suppress the former solo enqueue after promotion.

## D4. Social discovery and sharing

Friendship APIs implement pending/accepted/removed/blocked state. Discovery returns bounded, paginated joinable summaries respecting audience, expiry, blocks and host approval. Store selected venue/place references and coarse search coordinates separately from private session content; geocoding provider/cost remains open. Report endpoints and moderation handling precede public discovery.

Template-sharing APIs expose a sanitized plan snapshot and explicit copy action; exclude athlete sets, private notes and health data. Link revocation affects future access, not already accepted independent copies. Membership for these supporting actions requires a product decision.

## D5. Transport and release compatibility

Spike managed realtime versus authenticated AWS WebSockets on access revocation, ordering, reconnection, latency and operational cost. Keep the protocol transport-independent. Built-in WebSocket does not inherently require a native library, but OTA suitability depends on the actual released runtime and update configuration.

The inspected mobile app lacks `expo-location` and direct location permission configuration. Adding foreground GPS requires a new owner-built binary and permission copy. Manual venue/town selection does not need device-location access. Never initiate native/EAS/mobile builds without Brad explicitly authorizing that specific build.

## D6. Evidence and release

Validate unauthorized subscriptions, invite replay, entitlement combinations, independent weights/PRs, reconnect, writer loss, early leave, partial finalization, blocks, expiry, copy privacy and solo regressions. Use two physical phones with an interrupted gym session and record latency evidence. Ship the agreed integrated feature together behind rollout controls; engineering stages are not separate product releases. No date commitment before the protocol spike and product decisions.

## D7. Research-driven design questions (proposed)

Trace AC9–10 to the [research protocol](./RESEARCH-2026-09-15.md). Distinguish common plan exercise IDs from athlete-specific execution/override records; an individual substitution or skipped set must not rewrite the shared plan or partner history. Independent rest state is per athlete. Resolve concurrent edit authority alongside this model before implementation.

Measure the pair journey using minimal session/pair identifiers: invite, open, eligibility result, approval, recorded personal work, successful completion for both and repeat session. Separate true paid-gate rejection, technical failure, abandoned invitation and unavailable partner. Do not record exercise details in the product-growth events. Compare total logging effort across both people so moving all work to the host is not mislabeled an improvement. Nearby search success requires venue/time density and must be evaluated separately from private pair use.

## D8. Executable protocol — supersedes D2–5 proposals

All following routes are new under the existing authenticated API, implemented in `microservices/core/src/application/together/` and mounted in `microservices/core/src/api.ts`. Actor derives exclusively from verified JWT, never body IDs. IDs are UUIDs except opaque invitation/place/cursor tokens. Dates are UTC ISO strings. Authorize every request and subscription delivery; never trust a client entitlement. Use the central subscription catalog and entitlement resolver, including effective grants/grace rules; update `gym_buddy` consistently on both platforms. Do not infer eligibility from display text.

Every mutation requires `Idempotency-Key` UUID. Persist `(actor, route, key, requestHash, result)` atomically with effects for the feature data lifetime; same key/body returns the original authorized result, different body returns 409 `IDEMPOTENCY_MISMATCH`. Replays after revoked access return 403 without exposing prior partner payloads. Responses: `{data, revision?}`; paginated reads `{data:[],nextCursor:null|string}`. Errors `{error:{code,message,currentRevision?}}`: 400 invalid schema, 401 unauthenticated, 403 `FORBIDDEN`/`PAID_REQUIRED`/`DELEGATION_REVOKED`, 404 inaccessible resource, 409 `VERSION_CONFLICT`/`SESSION_FULL`/`INVALID_STATE`/`ACTIVE_SESSION_EXISTS`, 410 `INVITE_EXPIRED`/`CURSOR_EXPIRED`, 429 rate limit with Retry-After. Never reveal blocked relationships through error details. Enforce bounded arrays (100 exercises, 100 sets per exercise), nonnegative finite weights, integer reps 0–10000 and validated existing exercise IDs.

### HTTP contract

| Method and path                                                 | Request → response / authority                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| POST `/together/sessions`                                       | `{clientDraftId,plan,ownExecution}` → `{sessionId,revision:1,snapshot}`. Paid actor; one unfinished session per athlete. Unique `(actor,clientDraftId)` prevents duplicate promotion even with a different key.                                                                      |
| GET `/together/sessions/active`                                 | → own recoverable session references; usable after expiry/block.                                                                                                                                                                                                                     |
| GET `/together/sessions/:id`                                    | → authorized snapshot; joined members only; after exit/block own execution and frozen plan only.                                                                                                                                                                                     |
| POST `/together/sessions/:id/invites`                           | `{expiresInMinutes:15}` → `{token,expiresAt}`; host, active paid session, one unused invite; opaque secret stored hashed.                                                                                                                                                            |
| DELETE `/together/sessions/:id/invites/:tokenId`                | → `{revoked:true}`; host. Creation response also includes tokenId.                                                                                                                                                                                                                   |
| POST `/together/join-requests`                                  | `{inviteToken,consentVersion:"together-v1",consentAccepted:true}` OR `{sessionId,consentVersion:"together-v1",consentAccepted:true}` → `{requestId,status:"pending"}`; both paid, audience allowed, not blocked, no other active draft/session. Token never authorizes subscription. |
| GET `/together/sessions/:id/join-requests`                      | → paginated pending requests with public profile only; host.                                                                                                                                                                                                                         |
| POST `/together/sessions/:id/join-requests/:requestId/decision` | `{decision:"approve"                                                                                                                                                                                                                                                                 | "reject",expectedRevision}` → snapshot; host. Atomic capacity check and both entitlements; approval consumes invite and records applicant consent from request.                                  |
| POST `/together/sessions/:id/commands`                          | Command below → `{commandId,revision,event}`; joined and authorized actor.                                                                                                                                                                                                           |
| PUT `/together/sessions/:id/delegation`                         | `{allowPartnerLogging:boolean}` → `{generation,allowed}`; owner only. Atomic increment generation, no stale-version barrier to revocation.                                                                                                                                           |
| PUT `/together/sessions/:id/visibility`                         | `{audience:"private"                                                                                                                                                                                                                                                                 | "friends"                                                                                                                                                                                        | "nearby",placeId?:string,expiresAt}` → revision; host, paid. Nearby requires place; expiry ≤4 hours. |
| GET `/together/discovery`                                       | `audience=friends                                                                                                                                                                                                                                                                    | nearby&placeId?&cursor?&limit?` → public summaries (sessionId, host public profile, place label, expiry, occupancy); no sets, live coordinates or private notes. Nearby requires selected place. |
| GET `/together/sessions/:id/events`                             | `afterRevision` → authorized ordered events; bounded 500; retention 24 hours, otherwise 410 then fresh snapshot.                                                                                                                                                                     |
| POST `/together/sessions/:id/realtime-ticket`                   | `{}` → `{ticket,expiresAt,endpoint}`; authorized member, one-use ≤60-second ticket. Provider ADR fixes framing without altering domain semantics.                                                                                                                                    |
| POST `/together/sessions/:id/finish`                            | `{expectedOwnRevision}` → `{status:"pending"                                                                                                                                                                                                                                         | "saved",historyId?:string}`; owner; retryable independently of partner/host/entitlement.                                                                                                         |
| POST `/together/sessions/:id/leave`                             | `{expectedOwnRevision}` → own completion status; owner; same durable finalization as finish, then revoke access.                                                                                                                                                                     |

`plan={name,exercises:[{planExerciseId,exerciseId,order,targetSets,targetReps?}]}`. `ownExecution={exercises:[{planExerciseId,substituteExerciseId?,skipped,sets:[{setId,reps,weightKg,completed}]}]}`; imported solo work belongs only to creator. Guest starts empty execution against shared plan, never copies completed sets. Snapshot contains state, hostId, revision, planVersion, plan, authorized participants (userId, status, ownRevision, delegationGeneration, execution) and pending personal completion status. Apply-to-both creates two explicit commands with separate authority/acknowledgements; no implicit copy.

Command `{commandId,expectedVersion,target:{kind:"plan"|"execution",athleteId?},delegationGeneration?,operation}`. `operation` is discriminated `replacePlan{plan}`, `upsertSet{planExerciseId,set}`, `removeSet{planExerciseId,setId}`, `substitute{planExerciseId,exerciseId|null}`, `skip{planExerciseId,skipped}`, or `rest{endsAt:null|ISO}`. Host only replaces plan. Once any participant has recorded execution for a planExerciseId, its underlying exerciseId is immutable and that reference cannot be removed; order may change. Reject a replacePlan that changes either with 409 INVALID_STATE, including when only the other participant has recorded work. Perform this check in the same transaction as plan replacement and serialize against execution writes, so concurrent first-set recording cannot bypass it. New exercise identities require new planExerciseIds; athlete substitutions remain explicit execution overrides and never rewrite acknowledged set identity or history/PR attribution. For each athlete/planExerciseId, substituteExerciseId may change or reset to null only before that athlete has acknowledged sets. After any set has been acknowledged, reject a substitute command that changes or resets the existing value with 409 INVALID_STATE; a same-value command is a no-op. Serialize substitution validation with first-set writes in the same transaction, and persist an ever-acknowledged identity-lock tombstone even if all acknowledged sets are subsequently removed; deletion cannot unlock identity for offline or replayed commands. The shared plan identity lock also derives from these persistent tombstones across participants, not merely currently present sets. Thus one exercise execution cannot retroactively reattribute prior sets by changing or clearing its substitution. Execution commands target self or an explicitly delegating active partner. Generation required for partner commands. Compare target version transactionally; each accepted command increments target and session revisions and emits `{revision,commandId,target,newVersion,operation}` through a durable outbox. Two athletes' unrelated changes can succeed without false global conflicts; same-target stale edits return 409 and require visible reconciliation, never silent last-write-wins. Ownership/entitlement/block/generation checks precede dedup response delivery.

Host loss does not elect another writer: guest keeps own logging/rest/substitution/finish; shared plan remains frozen until host returns. Session closes when both finish, or host finishes with no guest. Host finish removes discovery and invitations, but a joined partner can finish separately. Expiry/block closes collaboration and delegation immediately; own pending execution is accepted through the command route in recovery-only mode (no plan/partner edits), then finish. Event delivery filters after current authorization; sockets are disconnected on block/leave and clients purge partner cache. Commands already committed before revocation stand; later commands fail. No endpoint exposes historical or health records through this membership.

Session state is `active|closed`; participant state is `active|finalizing|saved|finished_empty`. Finish/leave atomically checks ownRevision and transitions active→finalizing, freezing that athlete's execution before enqueueing the durable job. Further edits receive 409 INVALID_STATE; retry or job recovery completes finalizing→saved (or finished_empty with no performed sets). Failure never reopens writes or loses the persisted job. Snapshot and finish response include `status:"finished_empty"` when appropriate. Rest timestamps are advisory local timers, not proof of performed exercise. Promotion and joins atomically enforce the one-active-session invariant; local unresolved drafts must be resolved before request submission.

### Durability and mobile integration

Persist local commands before optimistic display; retain ack status and target versions across restart. Reconnect fetches snapshot, reconciles command IDs and retries unchanged pending keys; stale edits require explicit compare/reapply with a new command ID. Do not automatically rebase conflicting completed sets. Finish/leave drains or explicitly resolves pending commands first. On unrecoverable permission failure preserve owner's pending work as a recoverable draft; rejected partner edits are shown to their author for correction, never silently attributed to self. Other devices recover server state, not unavailable local-only commands; disclose this limitation before switching/logout.

Promotion uses a durable local promotion marker keyed clientDraftId: timeout queries/retries same identity before solo save; after server acknowledgement disable ordinary solo completion enqueue. A transaction creates a unique `(sharedSessionId,athleteId)` finalization job and stable record client ID. Reuse the existing recording service's statistics/PR behavior, not a second implementation; write record, completion mapping and effects atomically or with durable idempotent outbox stages. Server retries crashed jobs; GET snapshot exposes status; repeated finish returns the same history. Never require both athletes to commit together. A no-work athlete gets a finished/no-history result explicitly; exactly one history applies to athletes with recorded work.

## D9. Shared social and place contracts

Together backend owns these common contracts, schema and migrations; coach discovery consumes them and must not create competing primitives. All list limits default 20/max 50; opaque cursors bind query and actor. Authenticated reads permitted to free members.

- `GET /places/search?q=...&cursor=&limit=`: q trimmed length 2–100 → paginated `Place={placeId,label,center:{latitude,longitude}}`. Center is a provider's coarse locality/venue centroid, never an athlete location. Validate lat/lon ranges. Resolver adapter/provider choice in spike; no paid account activation. `GET /places/nearby?latitude=&longitude=&cursor=&limit=` offers foreground assistance; coordinates are ephemeral, excluded from logs/analytics/storage. Persist only a deliberately selected placeId and display metadata. GPS denial/revocation always leads to manual search.
- `PUT /social/profile {discoverable:boolean}` → `{discoverable}` sets own opt-in searchable profile status (default false), without publishing sessions or health data.
- `GET /social/people?q=&cursor=&limit=`: q 2–100, opt-in public profiles only, omit blocked users; return `{userId,displayName,avatarUrl?}`. `GET /social/friends` and `/social/requests` return accepted/pending relationships respectively.
- `POST /social/requests {userId}` → `{requestId,status}`; `POST /social/requests/:id/decision {decision:"accept"|"reject"}` recipient only; `DELETE /social/friends/:userId` removes relationship bilaterally. Removal hides friends-only discoveries and revokes unused friend invitations/template offers; an already consented session remains until leave/block.
- `PUT /social/blocks/:userId {}` and `DELETE /social/blocks/:userId` → `{blocked:boolean}`. Self block invalid. Shared backend `canInteract(actorId,targetId)` checks either-direction block; used by coach contact/profile access and Together subscriptions/invites/sharing. Block strips friendship, closes shared access and hides both profiles/discovery; unblock never restores grants. Report UI can block immediately.
- `POST /social/reports {subjectUserId,context:"together"|"coach",resourceId?,reason:"harassment"|"spam"|"unsafe"|"other",details?}` → `{reportId}`; details ≤2000 characters, authorized context only. Store private moderation record; backend operations queue with staff-only access, no peer notification or report disclosure. Public discovery rollout requires named moderation ownership and documented review procedure.
- `POST /together/templates {recipientUserId,plan}` → `{shareId}`; accepted unblocked friend and both paid, store sanitized immutable plan. `GET /together/templates?cursor=&limit=` lists own sent/received shares; `GET /together/templates/:id` permitted parties only. `POST /together/templates/:id/copy {}` → `{workoutId}`; paid recipient, unique `(shareId,recipientId)` prevents duplicate retry copies. `DELETE /together/templates/:id` revokes future access, sender only; existing independent copy survives. Never include notes, sets/results or health data.

Mobile common `LocationPermissionPort` exposes `status(): granted|denied|undetermined` and `requestForeground()` with same result; `PlaceSearchPort` exposes search and nearby. Together frontend owns adapters and permission/config changes; coach frontend imports ports and reusable selector. GPS requires Brad's specifically authorized new native binary, not an OTA assumption.

## D10. Source anchors and implementation gates

Current-main integration anchors (paths, not deployed claims): `packages/mobile/src/state/active-workout.ts`; `application/commands/session/complete-session.command.ts` under mobile src; `application/commands/sync.command.ts`; `domain/ports/{api,storage}.port.ts`; `adapters/api/sst-api.adapter.ts`; `microservices/core/src/application/sessions/record/sessionsRecordHandler.ts`; `microservices/core/src/application/repositories/sessionService.ts`; `microservices/core/src/application/entitlement/assertEntitlement.ts`; `packages/subscription-catalog/src/index.ts`; `packages/db/src/schema.ts`; `microservices/core/src/api.ts`. Recheck anchors before implementation; new modules live beside these conventions.

Protocol spike chooses transport/operational ADR and contract fixtures first. Backend owns migrations/infra/wire types; frontend owns mobile models/ports/adapters/UI and mock fixtures consuming those types; agree any shared type package before editing shared files. Domain-specific conflict semantics above override generic solo last-write-wins. Use rollout flags; one integrated public release only after D6 evidence, AC10 research, moderation ownership, source checks and owner-controlled build compatibility. Never start native/EAS/mobile builds from these briefs.

### Logging grants on admission

The shared admission transaction clears `allowPartnerLogging` and increments `delegationGeneration` for all existing participants before emitting membership change. This applies equally to host-approved and accepted-friend auto-admission. Membership snapshots expose the revoked state; server authority checks reject both stale generations and new-generation commands while consent is disabled. Explicit re-grant creates a fresh generation for the current roster; old queued commands remain invalid. This is the safe boundary for the current session-wide consent model; recipient-specific delegation requires a separate contract/schema change.

### D13. Scannable invitation envelope (PER-22 QR follow-up)

App links retain the existing join route and connection/transport parameters. Local signed JSON may use a versioned `z1.` DEFLATE/base64url invitation value when shorter than percent-encoded raw authority. Decode exactly to the original signed bytes before adapter verification; retain raw invitation/link compatibility. Bound compressed input and decoded UTF-8 to 6,000 bytes, reject malformed/truncated/oversized envelopes, and never infer admission from decoding. Online opaque tokens remain unchanged. No network shortener or native compression dependency.

All session invitation QR surfaces use a shared responsive renderer: 256px code on a normal phone, bounded to available width on narrow devices, solid black/white, 24px white quiet zone, medium error correction, no logo. Actual iPhone scanning remains staging acceptance.

### D14. Staging hub hierarchy and refresh ownership (PER-22)

Brad's TestFlight review supersedes the earlier hub cards: plain Sessions heading, no subtitle, noninteractive “No workouts available to you” empty copy, one Join a session entry for discovery/scan/paste, and a compact unboxed Start a workout action. Sessions and workout choices are whole-row actions with restrained metadata and chevrons; no nested full-width buttons. Partners remain inline with My QR, no own-profile card, and accepted status takes precedence over request direction.

The hub subscribes to known lobby state but never starts or periodically restarts native discovery. Live network browsing is explicitly entered from Join and stops when that screen blurs while still browsing; selected/admitted/active sessions are retained. Partner data refreshes on entry, return to foreground when focused, user pull and mutations, with no polling timer. Only a user pull owns RefreshControl.refreshing; initial/foreground reads must not show the pull indicator. Accepted partners reconcile away obsolete pending requests/notices.

### D15. 10 October staging corrections (PER-22 / PR #490)

Friend-request notification taps use notification type to open Together partners,
including older payloads containing a profile link; unrelated notifications retain
their existing destinations. Apply the same rule to warm/cold push and inbox taps.

Partner workouts own a safe-area-aware screen including the athlete switcher.
Reuse active-workout exercise heading and aligned SET/PREV/REPS/KG styles; show
the owner's plan and progress immediately, including zero sets. Numeric consent
and PREV remain independent. A numeric grant publishes an empty current execution
before the first logged set; it never invents previous values. Extend the existing
shared port with `publishOwnActivity()` using the existing signed `activity`
envelope: after setting a personal plan, publish its exercise identities and
completed-set counts (zero initially) to admitted peers, without numeric values.
Only empty, unskipped `activity` may use revision zero; other envelope revisions
stay positive. Initial publication retries resend the exact signed envelope. Both
phones require this updated app because older parsers reject revision zero.
Keep a visible
Sharing action beside the athlete switcher, available from session admission.

Discard uses the existing centred workout confirmation visual, mounted above
sheets at the authenticated root. Confirmation remains bound to the captured
account/workout and is dismissed on owner unmount; it never rates or saves.

Connection investigation must verify sustained encrypted heartbeat traffic and
retain bounded authentication, frame and queue limits. Do not remove native idle
timeouts on the assumption that no heartbeat exists. Surface an actionable
reconnect state without losing private drafts. A foreground admitted guest gets
one bounded automatic reconnect after a transport/heartbeat failure, using a
fresh authenticated channel and the same signed consent/journal. Cancel this
retry on account/lifecycle/cancellation changes. Protocol/authorization failures
still terminate collaboration; failed recovery requires explicit retry. Private
peer caches stay purged until fresh owner authorization. Exact event attribution requires
device evidence. No native build or staging release is claimed by source tests.

### D16. Crypto hot path: verify once per roster revision and native Curve25519 (PER-64 F1 + F9)

Evidence (11 October, PER-20): a Release Hermes build runs `ed25519.verify` at
≈13 ms, X25519 key agreement at ≈11 ms and `verifyRoster(4)` at ≈137 ms, 5.6–24×
slower than the audit desktop and ≈30–80× slower than JavaScriptCore on the same
Mac. With the current re-verification pattern one logged set costs the host ≈8 s
of crypto at four participants. Both the operation count and the per-operation
cost must fall; neither alone meets AC4 on a phone. The wire protocol, signed
envelopes, per-recipient sealing, host relay, durable-before-ack, `suspendPeer`
purge and fresh-grant-on-reconnect are unchanged.

**F1 — verify once per roster revision.** `TogetherLocalStore` keeps one parsed,
deep-frozen roster chain per session and a per-session open/closed flag in
memory; both are refreshed only by this instance's `commitRoster` and `close`,
which are the sole writers of those tables (one store per account per process,
created in `TogetherLobbyController.createResources`). `TogetherLocalLobby.member`
caches the `verifyRoster` result keyed by chain identity, the sorted denied-pair
set for the current members and a validity window (max `issuedAt`, min credential
and friendship `expiresAt`); it re-verifies when the chain object changes, a
denied pair appears or disappears, `now` leaves the window, or the lobby is
disposed, and it always checks the closed flag. Commit-time verification in
`commitRoster`, admission and explicit roster events is unchanged. Credential
hashes used for member lookup are cached by object identity.
`TogetherSharedSession.key` caches the derived X25519 shared secret per peer
public key for the engine lifetime and returns copies; the cache is zeroed on
`dispose` and on `rosterChanged`. Acceptance: with no roster change, a logged set
at four participants performs ≤ N+3 signature verifications on the sender and ≤ 3
on each receiver; `getSnapshot()` with no change performs 0 SQL statements and 0
verifications; the existing negative tests (expired credential, newly known
block, closed session, `suspendPeer` purge, fresh-grant-on-reconnect, exact retry
immutability) pass unchanged.

**F9 — native Curve25519 behind the existing API.** `security/cryptoBackend.ts`
is the single seam for Ed25519 public key, sign and verify, X25519 shared secret
and SHA-256. `@noble/*` remains the default and the Jest implementation. The local
Expo module `modules/together-crypto` (`TogetherCrypto`: CryptoKit on iOS,
BouncyCastle `bcprov-jdk18on` on Android, synchronous functions over typed
arrays) is installed at Together composition only after a verify-based self-test
against the checked-in wire vector, a fresh sign/verify round trip in both
directions, a tamper rejection, an X25519 agreement equal to the reference and a
known SHA-256 digest; any failure leaves noble installed. Signatures are not
assumed deterministic anywhere: consents carry random nonces, retries resend the
stored signed envelope, and idempotency compares stored envelopes or payload
hashes (CryptoKit's Ed25519 signer is randomized). Native verifiers must reject
S ≥ L and malformed encodings; the self-test covers the vector and tampering, the
noble path keeps the strict wire-vector equality test. Montgomery conversions of
Ed25519 keys stay in JavaScript and run once per peer thanks to the key cache.
The hidden `together-probe` route reports the active backend so the multiplier is
re-measured on device after this lands. Out of scope here: F2–F6 (snapshot
stability, per-peer queues, `accept()` storage, payload diet, Online realtime).

### D17. Membership survives background; transport failures stay reconnectable (PER-80)

Brad's 12 October staging feedback: minimising the app dropped the session with
no way back, and a lobby left open was not found. Both came from the same rule:
a background transition cancelled the lobby, disposed the shared engine, zeroed
the seed and durably closed the local session. D15's "true background ends
sharing" is superseded as follows.

**Suspend.** When the app backgrounds and the own account is in the durable
roster, the controller suspends instead of cancelling: discovery and transport
stop (radios off), timers clear, the snapshot moves to `reconnecting` with no
error, and the signed roster, open local store, signing seed, journal and shared
engine are kept in memory. Peer links drop as before, so `suspendPeer` purges
peers' private caches and sets the fresh-grant barriers. Pre-admission states
(preparing, browsing, selected, searching, pending approval) still cancel.
Explicit cancel, account change and disposal remain terminal and still close the
session durably.

**Resume.** On foreground the controller restarts the transport over the same
resources: the host re-advertises the same session and roster; a guest searches,
reconnects over a fresh authenticated channel and is readmitted from the existing
roster (the host's existing-member branch, same credential and consent hashes).
A manual `reconnect()` now works for hosts as well as guests.

**Recoverable failures.** While membership is intact, a transport failure during
resume or reconnect (unreachable host, native start or stop failure, read/write
timeouts) publishes `reconnecting` with the failure code and keeps the resources,
so the Reconnect action remains available. Protocol and authorization failures
(expired or invalid credentials, removal, full or declined, forbidden pairs,
signed-out, friendship required, version conflicts) stay terminal.

**Re-grant.** The controller remembers each owner-issued consent per recipient.
When a member is readmitted (the `admitted` event, per peer on the host, once on a
guest), the owner re-issues its current grants as fresh revisions beyond the
suspension barrier, so numbers, PREV and logging permissions return without a
manual re-grant. Revoked (all-false) consents are not re-sent.

**Hub and partners.** The hub's empty Sessions state now says what to do ("No
sessions nearby yet. Tap Join a session…") rather than implying nothing exists;
the hub still never starts discovery (D14). The partners list absorbs one
transient automatic load failure on a cold start (unauthorized, network or
timeout, which race the auth bootstrap and the first reachability probe) with a
single 4-second retry; a second failure or a user pull surfaces the error.

### D18. One-phone partner workouts (PER-253, 22 December 2026)

Implements AC21–25. Execution contract:
[ONE-PHONE-BACKEND-BRIEF](../milestones/TRAIN-TOGETHER/ONE-PHONE-BACKEND-BRIEF.md);
app: [ONE-PHONE-FRONTEND-BRIEF](../milestones/TRAIN-TOGETHER/ONE-PHONE-FRONTEND-BRIEF.md).

A sent workout is its own record, not a live session with an absent member. A
session member must have paid access and may hold only one unfinished session
(`together_one_unfinished_idx`), so a waiting workout modelled as membership
would lock the recipient out of Train together.

**Tables** (server-only, RLS on, no client grants)

- `together_sent_workouts`: sender, recipient, client workout id (unique per
  triple), workout name, start and finish, frozen plan, exercise definitions,
  recipient's execution, draft ratings, status, history id, received/expiry/
  resolved times and reminder marks. Plan, definitions, sets and ratings are
  cleared as soon as the workout stops waiting; the row stays for the sender's
  status.
- `together_partner_permissions`: owner → partner, `previous_numbers_since` and
  `muted_since`; null means off.
- `together_one_phone_settings`: `partners_can_log`, true when there is no row.

**Definitions** are read by the server from exercises the sender can see at send
time, never taken from the upload. A custom exercise becomes a private copy in the
recipient's library on accept, as in a live session.

**Accept** calls `TogetherCompletionRepository`, the same path as `reviewCloud`:
`writeRecoveredHistory`, a `together_reviewed_results` row keyed by the sent
workout id, and the existing effects worker. There is no second copy of the
records, streak or volume logic.

**Locks:** every mutation holds the recipient's actor lock, so accept, decline,
block and the sweep cannot overlap for one workout.

**Sweep:** `SentWorkoutSweep` runs every 15 minutes. Reads also treat a workout
past its expiry as expired, so nothing can be saved late between runs.
