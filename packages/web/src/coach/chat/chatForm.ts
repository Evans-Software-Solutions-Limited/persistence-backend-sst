import { Type } from "@sinclair/typebox";
import { schemaResolver } from "@/lib/form";
import { CHAT_TEXT_MAX, LINK_KINDS, type ChatLink } from "./chatModel";

/**
 * The message composer (C6a / C3.6a, PER-136) as a react-hook-form with a
 * TypeBox schema. A message needs text, a photo or a link; text stays under
 * 2,000 characters. Stream keeps the final say: a refused send shows on the
 * message ("Not sent").
 */
export interface ComposerValues {
  text: string;
  link: ChatLink | null;
  /** The chosen photo's file name (the File itself stays with the pane). */
  photo: string | null;
}

export const EMPTY_COMPOSER: ComposerValues = {
  text: "",
  link: null,
  photo: null,
};
export const EMPTY_MESSAGE = "Write a message, or add a photo or link.";

export const composerSchema = Type.Object({
  text: Type.String({
    maxLength: CHAT_TEXT_MAX,
    errorMessage: {
      StringMaxLength: "Keep the message under 2,000 characters.",
    },
  }),
  link: Type.Union([
    Type.Object({
      kind: Type.Union(LINK_KINDS.map((k) => Type.Literal(k))),
      id: Type.String({ minLength: 1 }),
      title: Type.String({ minLength: 1 }),
    }),
    Type.Null(),
  ]),
  photo: Type.Union([Type.String({ minLength: 1 }), Type.Null()]),
});

export const composerResolver = schemaResolver<ComposerValues>(composerSchema, {
  prepare: (v) => ({ ...v, text: v.text.trim() }),
  refine: (prepared) => {
    const v = prepared as ComposerValues;
    return !v.text && !v.link && !v.photo ? { text: EMPTY_MESSAGE } : {};
  },
});
