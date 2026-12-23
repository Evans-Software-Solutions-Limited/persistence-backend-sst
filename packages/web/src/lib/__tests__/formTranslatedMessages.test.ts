import { loadLanguage, setCurrentLanguage, t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { firstMessage, messageAt, schemaResolver } from "../form";

const opts = {
  fields: {},
  names: [] as never[],
  shouldUseNativeValidation: false,
};

/** Follows the language: "Done" / "Fertig". */
const done = () => t("done");
const cancel = () => t("cancel");

// The web fetches a language before it shows it.
beforeAll(() => loadLanguage("de"));
afterEach(() => setCurrentLanguage("en"));

describe("a message given as a function (PER-246)", () => {
  // Built once, in English, as the forms build theirs.
  const schema = Type.Object({
    name: Type.String({ minLength: 1, errorMessage: done }),
    plain: Type.String({ minLength: 1, errorMessage: "Add a name." }),
    tags: Type.Array(Type.String({ minLength: 1, errorMessage: done }), {
      minItems: 1,
      maxItems: 2,
      errorMessage: { ArrayMinItems: cancel, ArrayMaxItems: "Two tags." },
    }),
    note: Type.Optional(Type.String({ maxLength: 1, errorMessage: done })),
    address: Type.Object({
      town: Type.String({ minLength: 1, errorMessage: done }),
    }),
    rows: Type.Array(
      Type.Object({
        reps: Type.Integer({
          minimum: 1,
          errorMessage: { IntegerMinimum: done },
        }),
      }),
    ),
    choice: Type.Union([Type.Literal("a"), Type.Literal("b")], {
      errorMessage: done,
    }),
    size: Type.Optional(
      Type.Union([Type.Null(), Type.Integer()], {
        errorMessage: { Union: done },
      }),
    ),
  });
  const bad = {
    name: "",
    plain: "",
    tags: [] as string[],
    note: "long",
    address: { town: "" },
    rows: [{ reps: 1 }, { reps: 0 }],
    choice: "c",
    size: "x",
  };
  const resolve = schemaResolver<typeof bad>(schema);
  const paths = [
    "name",
    "plain",
    "tags",
    "note",
    "address.town",
    "rows.1.reps",
    "choice",
    "size",
  ];
  const messages = async (values: typeof bad) => {
    const { errors } = await resolve(values, undefined, opts);
    return paths.map((path) => messageAt(errors, path));
  };

  it("is read at each check, wherever the field sits in the schema", async () => {
    expect(await messages(bad)).toEqual([
      "Done",
      "Add a name.",
      "Cancel",
      "Done",
      "Done",
      "Done",
      "Done",
      "Done",
    ]);
    setCurrentLanguage("de");
    expect(await messages(bad)).toEqual([
      "Fertig",
      "Add a name.",
      "Abbrechen",
      "Fertig",
      "Fertig",
      "Fertig",
      "Fertig",
      "Fertig",
    ]);
  });

  it("covers items in a list, next to a plain message for the list", async () => {
    setCurrentLanguage("de");
    const item = await resolve({ ...bad, tags: ["a", ""] }, undefined, opts);
    expect(messageAt(item.errors, "tags.1")).toBe("Fertig");
    const many = await resolve(
      { ...bad, tags: ["a", "b", "c"] },
      undefined,
      opts,
    );
    expect(messageAt(many.errors, "tags")).toBe("Two tags.");
  });

  it("gives firstMessage text, not the function", async () => {
    setCurrentLanguage("de");
    const { errors } = await resolve(bad, undefined, opts);
    expect(firstMessage(errors)).toBe("Fertig");
  });

  it("falls back to TypeBox for a failure kind with no message", async () => {
    const { errors } = await resolve(
      { ...bad, rows: [{ reps: 1.5 }] },
      undefined,
      opts,
    );
    expect(messageAt(errors, "rows.0.reps")).toMatch(/integer/i);
  });

  it("is not called for a form that passes", async () => {
    const message = vi.fn(() => "never");
    const ok = schemaResolver(
      Type.Object({
        name: Type.String({ minLength: 1, errorMessage: message }),
      }),
    );
    expect(await ok({ name: "Lena" }, undefined, opts)).toEqual({
      values: { name: "Lena" },
      errors: {},
    });
    expect(message).not.toHaveBeenCalled();
  });
});
