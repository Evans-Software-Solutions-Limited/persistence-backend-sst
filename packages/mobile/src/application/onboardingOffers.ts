import { marketsOffered } from "@/application/foodMarket";
import { languagesOffered } from "@/application/language";
import type { HealthPort } from "@/domain/ports/health.port";

/** The language and country step has something to choose (PER-242). */
export const offersLanguageStep = (): boolean =>
  languagesOffered().length > 1 || marketsOffered().length > 1;

const HEALTH_ANSWER_MS = 2000;

/**
 * Whether to ask for health data in onboarding: the phone has it, and nobody
 * has been asked on this phone yet. Once anything is granted or denied they
 * have, and iOS wouldn't show its sheet again. A phone that fails to answer, or
 * takes too long, isn't asked: onboarding never waits on this.
 */
export async function canAskForHealth(health: HealthPort): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), HEALTH_ANSWER_MS);
  });
  const ask = async () => {
    if (!(await health.isAvailable())) return false;
    const status = await health.getPermissionStatus();
    return Object.values(status).every((one) => one === "not_determined");
  };
  try {
    return await Promise.race([ask(), tooLong]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
