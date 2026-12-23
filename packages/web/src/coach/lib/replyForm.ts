import { FORM_REPLY_MAX } from "@persistence/form-limits";
import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed } from "@/lib/form";

/**
 * Reply to a check-in (C3.3, PER-147). The API takes up to 2,000 characters
 * (`REPLY_MAX`); the button stays off until there is something to send.
 */
export interface ReplyValues {
  reply: string;
}

export const REPLY_MAX = FORM_REPLY_MAX;

export const replySchema = Type.Object({
  reply: Type.String({
    minLength: 1,
    maxLength: REPLY_MAX,
    errorMessage: {
      StringMinLength: () => t("webCoach:checkins.writeReply"),
      StringMaxLength: () => t("webCoach:checkins.replyTooLong"),
    },
  }),
});

export const replyResolver = schemaResolver<ReplyValues>(replySchema, {
  prepare: trimmed,
});
