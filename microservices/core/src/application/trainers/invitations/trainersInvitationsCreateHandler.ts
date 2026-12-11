import Elysia from "elysia";
import {
  getAuthUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";

/** Stable error code for the retired invite-by-email route. */
export const INVITE_ROUTE_RETIRED_CODE = "invite_route_retired";

/**
 * User-facing copy. Released mobile builds (1.2.x / 1.3.x) still mount the
 * AddClient sheet, which POSTs here and shows `message` in an "Error" alert
 * for any unknown code — so this reads as an instruction, not a fault.
 */
export const INVITE_ROUTE_RETIRED_MESSAGE =
  "Inviting clients by email has moved. Update the app, or add the client from your coach dashboard on the web.";

/**
 * POST /trainers/me/invitations — RETIRED (410 Gone).
 *
 * This was the legacy invite-by-email route (a port of a legacy Supabase
 * RPC, since dropped by 20261210160000_drop_invite_client_by_email.sql). It
 * sent no email, and its response told the caller whether the address
 * belonged to an existing account (`relationship_created` vs
 * `invitation_created`, plus the account's name). Current web and mobile
 * invite through the client-profile flow
 * (`POST /trainers/me/client-profiles/:id/invite` → `clientInviteDelivery`,
 * delivered off the request by the `ClientInviteQueue` worker).
 *
 * The route stays mounted only because released mobile binaries (1.2 / 1.3)
 * can still reach it from the coach You page. It does no lookup and touches
 * no data: every authenticated caller gets the same 410 body, whatever the
 * request carries, so it can't be used to probe whether an email has an
 * account. Remove it once those builds are below the supported floor.
 */
export const trainersInvitationsCreateHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .post("/trainers/me/invitations", (ctx) => {
    ctx.set.status = 410;
    return {
      code: INVITE_ROUTE_RETIRED_CODE,
      message: INVITE_ROUTE_RETIRED_MESSAGE,
    };
  });
