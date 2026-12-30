import { currentLanguage, t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import {
  COACH_CLIENT_BANDS,
  formatGbp,
  type CoachClientBand,
  type CoachTierId,
  type TierPricing,
} from "@persistence/subscription-catalog";
import { schemaResolver, trimmed } from "@/lib/form";
import { displayLocale } from "@/lib/locale";
import type { CoachCadence } from "../api/coachCheckout";

/** Rules and helpers for the web coach sign-up (`CoachJoin.tsx`). */

export const COACH_TIER_ORDER: readonly CoachTierId[] = [
  "individual_trainer",
  "start_up_coach_plus",
  "coach",
  "coach_pro",
];

/**
 * Where an email confirmation or a magic link brings a new coach back. No
 * query on it: see `rememberJoinReturn` for why and for what replaces it.
 */
export function joinCallbackUrl(origin: string): string {
  return `${origin}/coach/callback`;
}

export interface JoinAccountValues {
  email: string;
  password: string;
  confirmPassword: string;
  /** "Don't email me these" (PER-266). Never needed to create an account. */
  noEmails: boolean;
}

/** The app's sign-up rules (`SignUpContainer`), as one schema. */
export const accountResolver = schemaResolver<JoinAccountValues>(
  Type.Object({
    email: Type.String({
      pattern: String.raw`^[^\s@]+@[^\s@]+\.[^\s@]+$`,
      maxLength: 320,
      errorMessage: () => t("webCoachTools:join.enterEmail"),
    }),
    password: Type.String({
      minLength: 6,
      errorMessage: () => t("webCoachTools:join.passwordShort"),
    }),
    confirmPassword: Type.String({
      minLength: 1,
      errorMessage: () => t("webCoachTools:join.fillAll"),
    }),
  }),
  {
    prepare: (v) => ({ ...trimmed(v), password: v.password }),
    refine: (v: JoinAccountValues) => ({
      confirmPassword:
        v.password !== v.confirmPassword
          ? t("webCoachTools:join.mismatch")
          : undefined,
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
      { errorMessage: () => t("webCoachTools:join.chooseBand") },
    ),
    trainsSelf: Type.Union([Type.Literal("yes"), Type.Literal("no")], {
      errorMessage: () => t("webCoachTools:join.chooseYesNo"),
    }),
  }),
);

export interface JoinPlanValues {
  tier: CoachTierId;
  cadence: CoachCadence;
  noEmails: boolean;
}

export function priceLabel(
  pricing: TierPricing | undefined,
  cadence: CoachCadence,
): string | null {
  const amount = cadence === "annual" ? pricing?.annual : pricing?.monthly;
  if (amount === null || amount === undefined) return null;
  // The same price, written as the language writes money: "34,99 £".
  const price =
    currentLanguage() === "en"
      ? formatGbp(amount)
      : amount.toLocaleString(displayLocale(), {
          style: "currency",
          currency: "GBP",
          minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
          maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
        });
  return t(
    cadence === "annual"
      ? "webCoachTools:join.perYear"
      : "webCoachTools:join.perMonth",
    { price },
  );
}
