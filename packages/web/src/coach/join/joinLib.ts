import { Type } from "@sinclair/typebox";
import {
  COACH_CLIENT_BANDS,
  formatGbp,
  type CoachClientBand,
  type CoachTierId,
  type TierPricing,
} from "@persistence/subscription-catalog";
import { schemaResolver, trimmed } from "@/lib/form";
import type { CoachCadence } from "../api/coachCheckout";

/** Rules and helpers for the web coach sign-up (`CoachJoin.tsx`). */

export const COACH_TIER_ORDER: readonly CoachTierId[] = [
  "individual_trainer",
  "start_up_coach_plus",
  "coach",
  "coach_pro",
];

/** Where an email confirmation or a magic link brings a new coach back. */
export function joinCallbackUrl(origin: string): string {
  return `${origin}/coach/callback?next=join`;
}

export interface JoinAccountValues {
  email: string;
  password: string;
  confirmPassword: string;
}

/** The app's sign-up rules (`SignUpContainer`), as one schema. */
export const accountResolver = schemaResolver<JoinAccountValues>(
  Type.Object({
    email: Type.String({
      pattern: String.raw`^[^\s@]+@[^\s@]+\.[^\s@]+$`,
      maxLength: 320,
      errorMessage: "Enter your email address.",
    }),
    password: Type.String({
      minLength: 6,
      errorMessage: "Password must be at least 6 characters",
    }),
    confirmPassword: Type.String({
      minLength: 1,
      errorMessage: "Please fill in all fields",
    }),
  }),
  {
    prepare: (v) => ({ ...trimmed(v), password: v.password }),
    refine: (v: JoinAccountValues) => ({
      confirmPassword:
        v.password !== v.confirmPassword ? "Passwords do not match" : undefined,
    }),
  },
);

export interface JoinQuestionValues {
  band: CoachClientBand | "";
  trainsSelf: "yes" | "no" | "";
}

export const questionsResolver = schemaResolver<JoinQuestionValues>(
  Type.Object({
    band: Type.Union(
      COACH_CLIENT_BANDS.map((b) => Type.Literal(b)),
      { errorMessage: "Choose how many clients you coach." },
    ),
    trainsSelf: Type.Union([Type.Literal("yes"), Type.Literal("no")], {
      errorMessage: "Choose yes or no.",
    }),
  }),
);

export interface JoinPlanValues {
  tier: CoachTierId;
  cadence: CoachCadence;
}

export function priceLabel(
  pricing: TierPricing | undefined,
  cadence: CoachCadence,
): string | null {
  const amount = cadence === "annual" ? pricing?.annual : pricing?.monthly;
  if (amount === null || amount === undefined) return null;
  return `${formatGbp(amount)} / ${cadence === "annual" ? "year" : "month"}`;
}
