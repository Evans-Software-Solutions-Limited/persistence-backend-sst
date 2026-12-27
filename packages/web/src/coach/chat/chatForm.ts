import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver } from "@/lib/form";
import { LINK_KINDS, type ChatLink } from "./chatLink";
import { CHAT_TEXT_MAX } from "./chatModel";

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
const emptyMessage = () => t("webCoachTools:chat.emptyMessage");

export const composerSchema = Type.Object({
  text: Type.String({
    maxLength: CHAT_TEXT_MAX,
    errorMessage: {
      StringMaxLength: () => t("webCoachTools:chat.tooLong"),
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
    return !v.text && !v.link && !v.photo ? { text: emptyMessage() } : {};
  },
});
