# One-phone partner workouts — backend brief

PER-253, 22 December 2026. Parent scope PER-251, designs PER-252, app PER-254.
Written from the approved
[scope proposal](https://linear.app/evans-software-solutions/document/one-phone-partner-workouts-scope-proposal-and-design-brief-22d0ee8962d4),
Brad's decisions of 17, 18 and 21 December and the signed-off canvas.

## Spec alignment

Implements [design](../../34-train-together/design.md) D18, satisfies
[requirements](../../34-train-together/requirements.md) AC21–25 and closes the
backend items under "One-phone partner workouts" in
[tasks](../../34-train-together/tasks.md).

## Scope

`microservices/core`, `packages/db`, `supabase/`, and `infra/` for the sweep only.
No mobile, no web, no pricing or trial change.

## Routes

All are authenticated, behind `TOGETHER_ENABLED`, `no-store`, and rate limited.
Every mutation needs a UUID `Idempotency-Key`. Errors are
`{ "error": { "code", "message" } }`.

| Route                                                      | Caller    | Purpose                                       |
| ---------------------------------------------------------- | --------- | --------------------------------------------- |
| `POST /together/sent-workouts`                             | sender    | Send one partner's half                       |
| `GET /together/sent-workouts/sent/:clientWorkoutId`        | sender    | Status per partner, nothing else              |
| `GET /together/sent-workouts`                              | recipient | Workouts waiting for me                       |
| `GET /together/sent-workouts/:id`                          | recipient | The full workout                              |
| `POST /together/sent-workouts/:id/accept`                  | recipient | Save with corrections                         |
| `POST /together/sent-workouts/:id/decline`                 | recipient | Don't save                                    |
| `GET /together/one-phone/settings`                         | owner     | Logging switch and muted people               |
| `PUT /together/one-phone/settings`                         | owner     | Turn logging for me on or off                 |
| `PUT /together/one-phone/muted/:userId`                    | owner     | Mute or unmute one person                     |
| `GET /together/one-phone/previous-numbers`                 | owner     | Permission per partner, both directions       |
| `PUT /together/one-phone/previous-numbers/:userId`         | owner     | Give or withdraw the permission               |
| `POST /together/one-phone/previous-numbers/:userId/values` | partner   | Read a partner's numbers for listed exercises |

`GET /social/friends` gains `canReceiveOnePhoneWorkout` on each accepted partner.

One request per partner: each half is its own outbox entry, so one partner's
refusal cannot hold back another's. The server caps a client workout id at three
recipients.

## Rules

- **Send** checks, in order: an existing row for this sender, recipient and client
  workout id (returned as it now stands); sender's access (`PAID_REQUIRED`); accepted
  partner and not blocked (`NOT_PARTNER` for both, so a block is not revealed);
  valid content; the recipient's switch and mute; then the caps.
- Behind a block, either way round, status reads return `null` for the person and
  the muted list leaves them out. The status and the mute stay.
- A recipient with logging off, or who muted the sender, gets nothing. The sender
  gets a normal success with status `not_saved`. No code, log line or notification
  tells the sender why.
- A recipient without access still receives the workout. Accept answers
  `403 PAID_REQUIRED` until they have access.
- **Accept** needs at least one completed set (`422 EMPTY_WORKOUT`). Accepting twice
  returns the first result, even if access has since ended.
- Caps: 5 waiting per pair, 20 waiting per recipient (`409 WAITING_LIMIT`).
- Previous numbers need all of: the permission, an accepted partnership, the
  reader's own access, and an owner who can take a one-phone workout. Only
  exercises the reader can see are returned.

## Notifications

One new type, `sent_workout`, with `data.action`: `received`, `reminder`,
`last_reminder` (recipient), `not_saved`, `expired` (sender). A save sends the
sender nothing; they see it in the status (Brad, 22 December). A reminder
replaces the recipient's earlier row instead of stacking. Links use the custom
scheme so builds without the screens open Home.

A block, either way round, deletes every `sent_workout` notification between the
two, settled workouts included, because they carry a name. Removing a partner only
deletes those of waiting workouts (Brad, 22 December).

## Tests

PGlite with the real migrations: a sender, a recipient and an unrelated third
account on every route; every case listed on PER-253; the sweep; block and remove;
migration re-run and rollback. 90% coverage on changed files.
