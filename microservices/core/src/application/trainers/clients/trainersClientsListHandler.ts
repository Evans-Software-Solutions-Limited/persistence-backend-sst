import Elysia from "elysia";
import { getDb } from "@persistence/db/client";
import {
  sharingForTrainerClients,
  type SharingAreas,
} from "../../relationships/sharingAreas";
import { TrainerService } from "../../repositories/trainerService";
import { byAdherenceNullsLast } from "../../repositories/trainerRepository";
import { ClientProfileRepository } from "../../coaching/clientProfileRepository";
import { rosterAdherenceByArea } from "../../adherence/coachAdherence";
import { rosterCheckIns } from "../../coaching/forms/rosterCheckIns";
import {
  rosterDelivery,
  rosterDeliveryPlaces,
  rosterProgrammes,
} from "./rosterExtras";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";

/**
 * GET /trainers/me/clients — the Clients-tab roster. Returns one
 * `TrainerClient` per active/pending non-AI relationship, with v1 28-day
 * adherence + band, last-seen, and the derivable flags. Trainer-role-gated:
 * returns 403 when the caller is not a trainer / physiotherapist (or admin).
 *
 * PER-108 (design A D3): adds a sibling `invited` field — the coach's invited
 * client profiles that haven't accepted yet. `data` is exactly as before, so
 * 1.2.0 coach bundles, which read `data` only, see no change.
 *
 * PER-114 (design B D3): each item gains `adherenceByArea` — per tracked area,
 * from the one shared calculation (rolling 7 days). `null` for a pending
 * client (no active relationship yet); `{}` when the coach tracks nothing.
 * The legacy `adherence`, `band` (old 28-day assignment calculation) and the
 * sort order are unchanged, so 1.2.0 bundles show exactly what they do today.
 *
 * PER-188 / PER-226 (C8c, C8a): each item gains `checkIn` — the check-in
 * line ("Sun · to review", "Overdue 3 d", "Sun · reviewed") as
 * `{ state, at }`, from this coach's forms on the current relationship.
 * `null` for a pending client or when there is nothing to show. Additive:
 * older bundles ignore it.
 *
 * PER-202 / PER-226 (C8a, coach web): each item also gains `programmes` —
 * every live programme this coach assigned (`[]` for a pending client) — and
 * `delivery` ("in_person" | "online", null for a pending client), and the
 * response gains a sibling `seatLimit` (the coach's plan's client cap, null
 * when unknown) for the "14 OF 20 SEATS" eyebrow. All additive.
 *
 * PER-208 (C3.9a): each item also gains `deliveryPlace` — where an in-person
 * client trains ("Studio A"), from the same bookings as `delivery`; null when
 * online, pending, or no place is written on the booking. Additive.
 */
export const trainersClientsListHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(TrainerService)
  .get("/trainers/me/clients", async (ctx) => {
    const { sub: userId } = getUser(ctx);

    if (!(await ctx.TrainerRepository.isTrainer(userId))) {
      ctx.set.status = 403;
      return { code: "forbidden", message: "Forbidden" };
    }

    const roster = await ctx.TrainerRepository.getClients(userId);
    const active = roster.filter((c) => c.status === "active");
    const current = active.map((c) => ({
      clientId: c.id,
      relationshipId: c.relationshipId,
    }));
    const [byArea, checkIns, programmes, delivery, seatLimit, places] =
      await Promise.all([
        rosterAdherenceByArea(
          userId,
          active.map((c) => c.id),
        ),
        rosterCheckIns(userId, current),
        rosterProgrammes(
          userId,
          active.map((c) => c.id),
        ),
        rosterDelivery(userId, current),
        ctx.TrainerRepository.getTrainerClientLimit(userId),
        rosterDeliveryPlaces(userId, current),
      ]);
    // PER-212: what each active client shares with this coach. With
    // Workouts and records off, the row's workout-based numbers (28-day
    // adherence, band, last seen, NEW PR / MISSED / IDLE flags) are emptied;
    // `adherenceByArea` already leaves an unshared area out. Re-sorted after
    // masking, so a hidden client joins the no-adherence group at the end.
    const sharing = await sharingForTrainerClients(
      getDb(),
      userId,
      active.map((c) => c.id),
    );
    const rows = roster.map((c) => ({
      ...maskRosterRow(c, sharing.get(c.id)),
      sharing: sharing.get(c.id) ?? null,
      adherenceByArea: byArea.get(c.id) ?? null,
      checkIn: checkIns.get(c.id) ?? null,
      programmes: programmes.get(c.id) ?? [],
      delivery: delivery.get(c.id) ?? null,
      deliveryPlace: places.get(c.id) ?? null,
    }));
    // With a row hidden, ties in the null group go by client id, so a hidden
    // client's place never follows their hidden number (Inspector Brad
    // #636). With none hidden, getClients' order is kept exactly, as 1.2.0
    // bundles show it today.
    const anyHidden = roster.some((c) => sharing.get(c.id)?.workouts === false);
    const data = anyHidden
      ? rows.sort(
          (a, b) =>
            byAdherenceNullsLast(a, b) ||
            (a.adherence === null ? a.id.localeCompare(b.id) : 0),
        )
      : rows;
    const invited = await new ClientProfileRepository().invitedSummaries(
      userId,
    );
    return { data, invited, seatLimit };
  });

/** A roster row with Workouts and records not shared (PER-212). */
export function maskRosterRow<
  T extends {
    adherence: number | null;
    band: unknown;
    lastSeenAt: string | null;
    flags: unknown[];
  },
>(row: T, sharing: SharingAreas | undefined): T {
  if (!sharing || sharing.workouts) return row;
  return { ...row, adherence: null, band: null, lastSeenAt: null, flags: [] };
}
