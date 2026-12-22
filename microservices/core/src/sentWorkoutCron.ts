import { initSentry, wrapLambda } from "./shared/sentry";
import { sweepSentWorkouts } from "./application/together/sentWorkoutSweep";
initSentry();
/** Every 15 minutes (infra/together.ts): reminders and 2-day removal. */
export const handler = wrapLambda(async () => {
  const result = await sweepSentWorkouts();
  console.log(`[sent-workouts:summary] ${JSON.stringify(result)}`);
  return result;
});
