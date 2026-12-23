import type { SQSEvent } from "aws-lambda";
import {
  contentTranslationQueue,
  parseContentTranslationJob,
} from "./contentTranslationQueue";
import { TranslationError } from "./text";
import { translateContent } from "./translateContent";

/**
 * The `ContentTranslationQueue` consumer (`infra/translation.ts`), one job at a
 * time. Throwing is the retry; after three tries the job goes to the failed
 * queue. Until then, and if it never works, clients read the original.
 */
export async function handleContentTranslationEvent(
  event: SQSEvent,
): Promise<{ status: string }> {
  const record = event.Records?.[0];
  if (!record) return { status: "empty" };
  const job = parseContentTranslationJob(record.body);
  if (!job) {
    console.error("[content-translation:summary] unparseable queue item");
    return { status: "unparseable" };
  }
  try {
    const { status, saved, left } = await translateContent(job);
    if (left.length > 0) {
      await contentTranslationQueue().send({ ...job, items: left });
    }
    console.log(
      `[content-translation:summary] ${JSON.stringify({ status, saved, left: left.length })}`,
    );
    return { status };
  } catch (err) {
    // A new error: a query's or provider's own message can quote the text.
    const why =
      err instanceof TranslationError
        ? err.message
        : err instanceof Error
          ? err.name
          : "unknown error";
    throw new Error(`content translation will be retried: ${why}`);
  }
}
