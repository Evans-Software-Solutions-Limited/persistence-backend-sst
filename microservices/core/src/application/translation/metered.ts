import { randomUUID } from "node:crypto";
import { AiUsageMeter } from "../ai/provider/aiUsageMeter";
import { AiUsageLogRepository } from "../repositories/aiUsageLogRepository";

/**
 * Makes one paid call, counted against someone's daily limit before it is made
 * and priced afterwards. Null when the limit is reached.
 *
 * The call is handed in so that whatever sends text to the model still imports
 * `translator.ts` itself: `media/__tests__/noAiPhotos.test.ts` finds AI paths
 * by that import.
 */
export async function metered<T>(
  bill: { userId: string; endpoint: string; dailyLimit: number },
  call: () => Promise<T>,
  usageLog: AiUsageLogRepository = new AiUsageLogRepository(),
): Promise<T | null> {
  const id = randomUUID();
  const allowed = await usageLog.reserveForUserToday({
    userId: bill.userId,
    endpoint: bill.endpoint,
    limit: bill.dailyLimit,
    requestSizeBytes: null,
    id,
  });
  if (!allowed) return null;
  const meter = new AiUsageMeter();
  const startedAt = Date.now();
  try {
    return await meter.run(call);
  } finally {
    await usageLog
      .recordReservedUsage({
        userId: bill.userId,
        id,
        ms: Date.now() - startedAt,
        usage: meter.total(),
      })
      .catch(() => console.warn("[translation] usage not recorded"));
  }
}
