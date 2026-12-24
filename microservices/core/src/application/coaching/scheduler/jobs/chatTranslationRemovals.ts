import type { SchedulerJob } from "../coachScheduler";
import { getStreamClient } from "../../../chat/chatChannels";
import { removeChatTranslations } from "../../../chat/chatTranslationRemoval";

/**
 * PER-246: takes translations off chat messages once the client stopped
 * agreeing to them or coaching ended, for whatever the queue didn't manage. It
 * runs with translation switched off too: what was agreed to be deleted is.
 */
export const chatTranslationRemovalsJob: SchedulerJob = {
  name: "chat_translation_removals",
  cadence: "tick",
  async run() {
    const stream = getStreamClient();
    if (!stream) return { removed: 0, failed: 0 };
    return { ...(await removeChatTranslations(stream)) };
  },
};
