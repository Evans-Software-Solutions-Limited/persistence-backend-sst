# Together integrated test handoff — 5 October 2026

Brad requested the remaining agreed peer-Together work in one PR, based on merged
#485 (`bc4c34f3`). This consolidates the earlier sequential slices. Brad has authorized release-build availability and enabled backend configuration.
This is a source/test handoff, not a deployment or physical-device sign-off.

## Source included

- Reviewed lobby/invitation flows, explicit paid-only admission, accepted-friend
  auto-admission after Join, stranger approval, four-person limits and host removal.
- Host plan sharing, independent own drafts, named partner views, nonnumeric plan
  progress, separate numeric/PREV/delegated-logging grants, revocation and private
  cache purge. Delegated edits carry the revision the editor actually saw.
- Durable own logging, original-key offline recovery, explicit review/acceptance,
  independent results and signed host finish-all/save-own or guest leave. Unsupported
  local edits remain in the personal checkpoint with explicit recovery omissions.
- Cloud invitation/friend sessions, pending/admitted own drafts, numeric consent,
  guest leave and removal; account-scoped retry, explicit authority and recovery.
- Person-code/QR friendship, block/report and independent sanitized template copies.
- Nearby radio and explicit Android hotspot-owner transport source, plus the existing
  authenticated same-network LAN path. No automatic cloud/transport handover.

Keep the [reviewed frontend](./FRONTEND_BRIEF.md) layouts/components. Lower-priced
subscriptions and coached classes are outside this PR.

## Brad-owned environment and build prerequisites

No agent should execute native, prebuild, EAS, mobile build or deployment workflows.
Brad supplies the compatible binary and authorizes the test-stage infrastructure.
Changing environment variables locally does not deploy the backend.

| Prerequisite           | Exact source contract                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mobile capability      | Together is composed in release and development builds; no public test flag. Native app 1.1.3 includes TogetherLan, TogetherNearby and ExpoApplication. The root app-update gate blocks unsupported release binaries before AppProviders mounts.                                                                                                                                                       |
| API/auth environment   | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` must identify the same authorized test environment. Identity/cache databases are scoped by API environment and account. Follow `packages/mobile/.env.example`; do not paste credentials into this document.                                                                                                         |
| Backend rollout        | Together infrastructure defaults enabled on the next owner-run deployment. `TOGETHER_ENABLED=false` is an explicit operational rollback switch. Keep `TOGETHER_DISCOVERY_ENABLED=false`: that switch gates only historical venue-directory discovery; accepted-friend discovery/visibility works independently. Existing stage variables set to false must be changed by the owner when enabling.      |
| Token secret           | SST secret `TogetherTokenSecret` supplies `TOGETHER_TOKEN_SECRET`; configure a stable, server-only value of at least 32 characters through the normal secret-management process. Never put it in an `EXPO_PUBLIC_*` variable.                                                                                                                                                                          |
| Offline issuer         | SST secret `TogetherOfflineAuthority` supplies `TOGETHER_OFFLINE_AUTHORITY`. Its JSON shape is `{keyId, privateKey, publicKeys}`: matching Ed25519 private key and canonical SPKI PEM public-key map, at most 32 issuer keys, current `keyId` present. Preserve trusted old public keys during rotation. Missing/mismatched configuration fails closed. No key values belong in source or screenshots. |
| Infrastructure         | `infra/together.ts` derives `TOGETHER_WEBSOCKET_URL`, `TOGETHER_MANAGEMENT_ENDPOINT` and `TOGETHER_QUEUE_URL` from its gated resources. Use the normal stage database/auth configuration; do not invent local substitutes for the recovery queue/worker. `GeoapifyApiKey`/`GEOAPIFY_API_KEY` are not needed for bounded LAN/Nearby or invitation-only cloud testing.                                   |
| Database               | Apply outstanding migrations through the owner-controlled database workflow before testing against that stage. New files: `20261005120000_together_numbers_consent.sql` (numeric grants, removal marker and original-start timestamps) and `20261005130000_social_person_codes.sql` (server-only hashed person codes). Corresponding files exist under `supabase/rollbacks/`.                          |
| Merged schema baseline | Stage must already include `20260921211637_together_backend.sql`, `20260930160418_together_offline_recovery.sql`, `20261001120000_together_reviewed_results.sql` and `20261001133310_together_previous_consent.sql`, plus the repository's preceding migrations. Apply migration order, not a cherry-picked schema.                                                                                    |
| Test accounts          | Two, three and four distinct qualifying paid accounts; accepted-friend and stranger pairs; separate free/expired fixtures for refusal. Provision offline credentials while signed in and online before the warm-cache offline cases. Personal logging/recovery remains available when sharing cannot be authorized.                                                                                    |

Native setup is specified in the [Nearby module README](../../../packages/mobile/modules/together-nearby/README.md).
The configured plugin is `./modules/together-nearby/plugin/withTogetherNearby.js`.
Android uses `com.google.android.gms:play-services-nearby:19.5.0`; the owner-run
CocoaPods hook links `NearbyConnections` at commit
`8b96295426de02266e59efb7b28d6846704c8c97`. Old binaries may return no adapter.
Android hotspot-owner mode requires a **manually enabled** hotspot and explicit
transport selection; the app does not create or control the hotspot.

## Evidence boundary and known limits

Focused source tests use real signatures/encryption and SQLite with simulated
native delivery, plus API/database and UI fixtures. They cover account/lifecycle
races, admission, consent/revocation, removal, stale delegated edits and recovery.
These are not radio, network-route, permission-prompt or physical-device proof.
The final full-repository checks, visual comparison and local Inspector outcome
must be recorded in the PR; this document does not predeclare those gates passed.

Native Swift/Kotlin compilation, actual generated-project dependency resolution,
mixed-device connectivity, AP-owner NSD routing and battery behavior remain unproven
until Brad builds and executes [SMOKE_TEST.md](./SMOKE_TEST.md). Swift syntax and
project-file fixtures cannot establish SDK compatibility.

- Cloud capacity counts concurrent participants: removal/leave frees a seat, while
  the removed athlete keeps a private result and cannot rejoin that cloud session.
  LAN removal frees its current roster slot, but the removed athlete requires a
  fresh deliberate host approval to rejoin; an old invitation/friend proof alone
  is insufficient.
- The signed offline recovery plan is immutable. Adopt/append a shared template
  before promotion; replacing requires an empty draft. Preserve existing own sets.
  Do not relabel a slot after it has ever logged a set, including after removal of
  that set. Unsupported post-promotion edits pause sharing and remain locally
  recoverable; partial server acceptance must not retire the retained differences.
- “Projection received” acknowledges a shared view, not a full private journal,
  server save or completed result. Each athlete reviews and saves their own result.
- Numeric/PREV/logging grants are independent. On disconnection private caches are
  purged; reconnect cannot use a cached grant as proof of current authorization.
- Nearby SDK media selection is not proof that bytes traversed a particular hotspot.
  Android owner mode verifies a directly connected local route, not the OS AP role;
  OEM discovery/routing remains a physical-device check.

## Local handoff evidence

Earlier implementation `cabba195` (superseded by release follow-up below): local Inspector full-diff and incremental review clean.
Typecheck 9/9, lint 6/6, non-mobile build 12/12 and non-mobile tests 18/18 pass
(core 5,466; web 1,594). Final mobile run passed 7,905 tests / 584 suites but a Jest
worker crashed with SIGSEGV loading the unrelated YouContainer suite; its isolated
rerun passed 14/14. This is 7,919 passing tests across those runs, not a claim that
the full command exited successfully. Aggregate coverage exceeds 90% all metrics;
existing warnings and broad ActiveSession/Rating file coverage gaps remain.

Actual current presenters were compared in RNWeb against the sole reviewed Claude
artifact: sharing/recovery, Partners/Add/profile/code, partner read-only/logging/
private progress, cloud idle/full and retained recovery. Dark theme only; actual
fonts/components with web-native compatibility shims and simulated fixtures. The
screenshots do not establish native layout, camera/QR scanning or transport proof.

## Mandatory native updates (release follow-up)

The native app version is bumped to 1.1.3; `runtimeVersion: {policy: "appVersion"}`
keeps its new SDKs out of older OTA runtimes. The root gate reads
`ExpoApplication.nativeApplicationVersion` from the installed binary, never the
OTA manifest version, and requires the Together native modules. Production
variants have App Store/Play update links, and the staging iPhone app opens its
page in TestFlight. Other internal variants (staging Android, development) require
the latest owner-distributed build and show a recheck action. None is sent to
another build's listing. No dismiss path or data deletion is introduced.

Public `GET /app-policy` returns independent iOS/Android minimum versions.
They are set in Supabase's `app_minimum_versions` table and default to 1.1.3, or to
the App Store version on production iPhones (PER-164, see "Making a new version
required" in `docs/mobile-release-pipeline.md`). Raise each only once its compatible
update is available in that distribution. The table's format check refuses a
malformed version, and a failed read never blocks anyone.

The gate asks on every fresh open and every return to the app (PER-164, Brad,
24 Dec 2026). It sends the phone's OS version (`X-App-Platform`, `X-OS-Version`),
so the server never requires a release the phone can't install.

- **Fresh open:** a required update always shows, even with a workout running. The
  workout stays on the phone and comes back after the update.
- **App already open:** a workout on it is never interrupted. The first return to
  the app after it ends shows the update.
- **No answer from the server** (offline, over 3 seconds, or an error): the person is
  let in, and the next return asks again. No policy is cached.
- **How it asks:** the phone's own alert over a plain dark background, with one button and
  no way to dismiss it. It returns whenever the person comes back without updating.
  "Update now" opens the App Store, Google Play or, for the staging iPhone app,
  TestFlight. Staging Android and development builds have no page to open, so they
  say to install the latest test build and offer "Check again".
- The bundled native minimum and missing native modules always block, offline too.

**Existing 1.1.2 binaries cannot enforce code they do not contain.** They need a
separately reviewed bootstrap OTA compatible with their original runtime (or a
native update) before they can honor this policy. Publishing a 1.1.3 runtime alone
does not force every already-installed older binary to update. No bootstrap OTA,
store binary, build or deployment has been executed by this task.

PREV no longer truncates a workout at 100 history rows: a real 105-row workout was
verified through SQLite lookup and recipient-encrypted sharing. The follow-up transfer protocol supports PREV envelopes up to 2 MiB using
12,000-character authenticated chunks; other envelopes retain the 30,000-byte cap.
Incomplete snapshots never populate recipient history.

Release follow-up validation: full mobile 587 suites / 7,942 tests passed;
non-mobile tests 18/18 (core 5,472), typecheck 9/9, lint 6/6 and non-mobile
build 12/12 passed. Final update-policy/SQLite tests passed 36/36; restoring
the removed SQL limit made the 105-row regression fail. Local Inspector follow-up
and final incremental review are clean. Store-update, store-error and internal
distribution screens were visually verified at 320×680 in simulated RNWeb.

Transfer follow-up: 50-exercise ×5-set snapshots now pass through real secure
channel/link code in simulated transport, with revocation and disconnect tests.
The maximum 100-exercise ×100-set payload passes encrypted engine validation.
Neither test establishes physical-radio throughput. Fixed 60-second reassembly
expiry, bounded queues, whole-message signatures and recipient encryption apply.
Owner-only API hydration uses relevant exercise IDs and the original start cutoff;
offline admission and cached sharing remain available. Target 36 keeps existing
Android permission behavior; target 37 declares and requests local-network access
for Nearby and LAN/hotspot. Native source-contract checks are not compilation or
physical prompt evidence. Brad must build and exercise the device matrix.
