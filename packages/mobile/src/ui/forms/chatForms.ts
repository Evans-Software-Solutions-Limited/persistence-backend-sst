import { Type } from "@sinclair/typebox";
import { schemaResolver } from "@/shared/form";
import { CHAT_LINK_KINDS, CHAT_TEXT_MAX } from "@/domain/models/chat";
import type { ChatDraft } from "@/domain/models/chat";
import { t } from "@persistence/i18n";

/**
 * The message composer (C6d / C3.6b, PER-136) as a react-hook-form with a
 * TypeBox schema (Brad's hard rule: every form). A message needs some text,
 * a photo or a link, and text stays under `CHAT_TEXT_MAX`. Stream keeps the
 * final say: a refused send shows on the message itself ("Not sent").
 */
export type ChatComposerValues = ChatDraft;

// The composer's own code builds a link, so only what every kind needs is
// checked; a workout's other fields (PER-262) pass through.
const linkSchema = Type.Object({
  kind: Type.Union(CHAT_LINK_KINDS.map((k) => Type.Literal(k))),
  id: Type.String({ minLength: 1 }),
  title: Type.String({ minLength: 1 }),
});

export const chatComposerSchema = Type.Object({
  text: Type.String({
    maxLength: CHAT_TEXT_MAX,
    errorMessage: {
      StringMaxLength: () => t("together:chat.error.long"),
    },
  }),
  link: Type.Union([linkSchema, Type.Null()]),
  imageUri: Type.Union([Type.String({ minLength: 1 }), Type.Null()]),
});

export const chatComposerResolver = schemaResolver<ChatComposerValues>(
  chatComposerSchema,
  {
    prepare: (v) => ({ ...v, text: v.text.trim() }),
    refine: (prepared) => {
      const v = prepared as ChatComposerValues;
      return v.text.length === 0 && v.link === null && v.imageUri === null
        ? { text: t("together:chat.error.empty") }
        : {};
    },
  },
);

export const EMPTY_COMPOSER: ChatComposerValues = {
  text: "",
  link: null,
  imageUri: null,
};
