/**
 * TrainerInvitation domain model (10-trainer-features, Coach You slice).
 *
 * `TrainerInvitation` mirrors the backend `trainer_invitations` row
 * (`$inferSelect`, camelCase over the wire). The old invite-by-email send
 * (`POST /trainers/me/invitations`) is retired (410 Gone); coaches now invite
 * through the client-profile flow on web.
 *
 * Backend source of truth: packages/db/src/schema.ts (trainerInvitations).
 */

export type TrainerInvitation = {
  id: string;
  trainerId: string;
  clientEmail: string;
  relationshipReason: string | null;
  /** "pending" | "accepted" | "cancelled" — defaults to "pending". */
  status: string | null;
  invitedAt: string | null;
  acceptedAt: string | null;
  cancelledAt: string | null;
};
