import type { TranslatedEntity } from "@persistence/db";
import { sendToQueue } from "./translationQueues";

export interface ContentRef {
  entity: TranslatedEntity;
  id: string;
}

/** Ids only: no text is ever on the queue. */
export interface ContentTranslationJob {
  readerId: string;
  items: ContentRef[];
}

export interface ContentTranslationQueue {
  send(job: ContentTranslationJob): Promise<void>;
}

export const sqsContentTranslationQueue: ContentTranslationQueue = {
  send: (job) =>
    sendToQueue(
      "ContentTranslationQueue",
      "CONTENT_TRANSLATION_QUEUE_URL",
      job,
    ),
};

let override: ContentTranslationQueue | undefined;
export function setContentTranslationQueueForTests(
  queue: ContentTranslationQueue | undefined,
): void {
  override = queue;
}
export const contentTranslationQueue = (): ContentTranslationQueue =>
  override ?? sqsContentTranslationQueue;

/** The job in a queue body; null when it isn't one of ours. */
export function parseContentTranslationJob(
  body: string,
): ContentTranslationJob | null {
  try {
    const job = JSON.parse(body) as Partial<ContentTranslationJob> | null;
    return typeof job?.readerId === "string" &&
      Array.isArray(job.items) &&
      job.items.every(
        (i) => typeof i?.entity === "string" && typeof i.id === "string",
      )
      ? { readerId: job.readerId, items: job.items }
      : null;
  } catch {
    return null;
  }
}
