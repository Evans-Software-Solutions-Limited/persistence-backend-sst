import Elysia, { t } from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { emailMarketingSubscriptions } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { eq } from "drizzle-orm";
import { getAuthUserIdentity } from "../account/supabaseAdminClient";
import { rateLimitExceeded } from "../leads/rateLimit";
import {
  accountIsDeleted,
  claimForAccount,
  cleanEmail,
  recordEmailAnswer,
  viewOf,
  withoutAddressInErrors,
} from "./emailConsent";
import { pushToResend } from "./emailListSync";
import {
  ACCOUNT_SURFACES,
  basisFor,
  provesOwnership,
  wordingFor,
} from "./surfaces";

/**
 * A signed-in person's own answer about marketing email, "Email updates"
 * (PER-266, canvas "Email updates" 1–3).
 *
 *   GET /me/email-updates → { data: { status, basis, answeredAt } }
 *     `status`: `on`, `off`, or `not_asked` when this account has no answer
 *     on record (the apps then show the one-time question).
 *
 *   PUT /me/email-updates { wants, surface, wording?, campaign? } → same body
 *     Records the answer and updates the Resend list. The apps send their own
 *     four surfaces; the website sends the paid sign-ups (after the purchase
 *     has gone through) and voucher redemption (frames 4, 5).
 *
 * The account and its email come from the verified token only, never from the
 * body, so nobody can read or change another person's answer. A website
 * sign-up made with the same address before the account existed is linked to
 * the account once Supabase says that address is confirmed.
 *
 * Errors: 409 `consent_wording_changed` (a yes must name the wording the app
 * showed, and it must be the one the server records: update the app), 409
 * `email_not_confirmed` (a first yes, or an address that already has an
 * answer, needs an account that has confirmed the address), 409
 * `account_deleted` (no yes from an account scheduled for deletion), 422
 * `no_email`, 429 `rate_limited`. A no is always taken.
 *
 * Database errors leave here without their parameters (the address).
 *
 * Nothing here touches `profiles.marketing_consent` (advertising measurement).
 */
export const ANSWERS_PER_MINUTE = 20;

/** Thrown inside the transaction to roll it back. */
class NotThisAccounts extends Error {}

type Identity = typeof getAuthUserIdentity;

/** Whether Supabase has this account's address confirmed. Fails closed. */
const confirmedBy =
  (identity: Identity, userId: string, email: string) => async () => {
    try {
      const account = await identity(userId);
      return (
        account.emailConfirmedAt !== null &&
        account.email !== null &&
        cleanEmail(account.email) === email
      );
    } catch (err) {
      console.error("[email-updates] could not check the account's email", {
        error: err instanceof Error ? err.name : "unknown error",
      });
      return false;
    }
  };

export const emailUpdatesRoutesWith = (
  identity: Identity = getAuthUserIdentity,
) =>
  new Elysia()
    .derive(async ({ headers }) => ({
      user: await getAuthUser(headers.authorization),
    }))
    .onBeforeHandle(requireAuth)
    .get("/me/email-updates", async (ctx) => {
      const { sub: userId, email: tokenEmail } = getUser(ctx);
      const email = cleanEmail(tokenEmail ?? "");
      const db = getDb();
      const mine = email
        ? await withoutAddressInErrors(() =>
            claimForAccount(db, {
              userId,
              email,
              confirmed: confirmedBy(identity, userId, email),
            }),
          )
        : null;
      return { data: viewOf(mine) };
    })
    .put(
      "/me/email-updates",
      async (ctx) => {
        const { sub: userId, email: tokenEmail } = getUser(ctx);
        const { wants, surface, wording, campaign } = ctx.body;
        if (
          rateLimitExceeded(
            `email-updates:${userId}`,
            ANSWERS_PER_MINUTE,
            60_000,
          )
        ) {
          ctx.set.status = 429;
          return {
            code: "rate_limited",
            message: "Too many attempts. Try again later.",
          };
        }
        const tokenAddress = cleanEmail(tokenEmail ?? "");
        if (!tokenAddress) {
          ctx.set.status = 422;
          return {
            code: "no_email",
            message: "This account has no email address.",
          };
        }
        // A yes is only as good as the wording it was given to, so the app
        // must say which wording it showed. A no is always taken.
        if (wants && wording !== wordingFor(surface)) {
          ctx.set.status = 409;
          return {
            code: "consent_wording_changed",
            message: "The wording has changed. Update the app and try again.",
          };
        }
        const db = getDb();
        const confirmed = confirmedBy(identity, userId, tokenAddress);
        const outcome = await withoutAddressInErrors(async () => {
          // No yes from an account on its way out: it is purged in 30 days.
          if (wants && (await accountIsDeleted(db, userId))) return "deleted";
          const mine = await claimForAccount(db, {
            userId,
            email: tokenAddress,
            confirmed,
          });
          // A yes that starts a subscription needs an account that has
          // proved the address is its own. Having said no first proves
          // nothing, so this is asked whenever the row isn't subscribed.
          // What Supabase vouches for is the token's address. A row kept
          // under an older address is not that address, so a yes never
          // writes to it: already on stays as it is, anything else is
          // refused.
          if (wants && mine && mine.email !== tokenAddress)
            return mine.status === "subscribed" ? mine : "unconfirmed";
          // The same goes for a yes over one nobody proved (the website
          // form): it would count as this account's own.
          const restsOnProof =
            mine?.status === "subscribed" && provesOwnership(mine.surface);
          if (wants && !restsOnProof && !(await confirmed()))
            return "unconfirmed";
          // An account that changed its address keeps the row it answered on.
          const email = mine?.email ?? tokenAddress;
          // The soft opt-in: a paying customer who left "Don't email me
          // these" unticked. It only ever starts a subscription for an
          // address with no answer at all. It never overturns a no or an
          // unsubscribe, and adds nothing to a yes already given.
          const softYes = wants && basisFor(surface) === "soft_opt_in";
          return db
            .transaction(async (tx) => {
              if (softYes) {
                const [answered] = await tx
                  .select()
                  .from(emailMarketingSubscriptions)
                  .where(eq(emailMarketingSubscriptions.email, email))
                  .for("update");
                if (answered) {
                  if (answered.userId !== userId) throw new NotThisAccounts();
                  return answered;
                }
              }
              const row = await recordEmailAnswer(tx, {
                email,
                userId,
                linkAccount: true,
                wants,
                surface,
                campaign,
              });
              // The address already had an answer that isn't this account's
              // (an unconfirmed address, or one another account answered
              // for). Take nothing: the transaction rolls back.
              if (row.userId !== userId) throw new NotThisAccounts();
              return row;
            })
            .catch((err: unknown) => {
              if (err instanceof NotThisAccounts) return "unconfirmed" as const;
              throw err;
            });
        });
        if (outcome === "deleted") {
          ctx.set.status = 409;
          return {
            code: "account_deleted",
            message:
              "Your account is scheduled for deletion. Restore it to continue coaching.",
          };
        }
        if (outcome === "unconfirmed") {
          ctx.set.status = 409;
          return {
            code: "email_not_confirmed",
            message: "Confirm your email address, then try again.",
          };
        }
        const saved = outcome;
        await pushToResend(db, saved.email);
        return { data: viewOf(saved) };
      },
      {
        body: t.Object({
          wants: t.Boolean(),
          surface: t.Union(ACCOUNT_SURFACES.map((s) => t.Literal(s))),
          wording: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
          campaign: t.Optional(t.String({ minLength: 1, maxLength: 60 })),
        }),
        detail: {
          description:
            "The caller's own answer about marketing email (Email updates).",
          tags: ["Email updates"],
        },
      },
    );

export const emailUpdatesRoutes = emailUpdatesRoutesWith();
