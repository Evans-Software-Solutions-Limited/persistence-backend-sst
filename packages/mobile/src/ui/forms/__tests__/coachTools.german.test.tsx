import { setCurrentLanguage } from "@persistence/i18n";
import { act, renderHook } from "@testing-library/react-native";
import { type FieldValues, type Resolver, useForm } from "react-hook-form";
import {
  ME,
  assignButtonLabel,
  assignProgramResolver,
  assignSummary,
  startsInOrderLine,
} from "../assignProgramForms";
import {
  LINK_RESOURCE_SERVER_FIELDS,
  RESOURCE_NAME_SERVER_FIELDS,
  linkResourceResolver,
  resourceNameResolver,
} from "../resourceForms";
import { clientRuleResolver, sendSheetResolver } from "../ruleForms";

const RULE = {
  weekday: null,
  timeLocal: null,
  dueAfterHours: null,
  reminders: [],
};

/** Submits an invalid form, reads its errors, then again after a switch. */
async function errorsInBoth<T extends FieldValues>(
  resolver: Resolver<T>,
  values: T,
) {
  const read = async () => {
    const { errors } = await resolver(values, undefined, {
      fields: {},
      shouldUseNativeValidation: false,
    } as never);
    const out: string[] = [];
    const walk = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const { message } = node as { message?: unknown };
      if (typeof message === "string") out.push(message);
      else Object.values(node).forEach(walk);
    };
    walk(errors);
    return out;
  };
  const english = await read();
  setCurrentLanguage("de");
  return { english, german: await read() };
}

describe("coach tools forms in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("asks who and which programme in the language on screen", async () => {
    const { english, german } = await errorsInBoth(assignProgramResolver, {
      targets: [],
      programId: "",
      showInPlan: true,
      showInLibrary: true,
    });
    expect(english).toEqual(["Pick who to assign it to.", "Pick a programme."]);
    expect(german).toEqual([
      "Wähle, wem du es zuweist.",
      "Wähle ein Programm.",
    ]);
  });

  it("explains a bad link and name", async () => {
    const link = await errorsInBoth(linkResourceResolver, {
      title: "",
      url: "studio",
    });
    expect(link.english).toEqual([
      "Add a name of up to 120 characters.",
      "Enter a full link starting with https://",
    ]);
    expect(link.german).toEqual([
      "Gib einen Namen mit höchstens 120 Zeichen ein.",
      "Gib einen vollständigen Link ein, der mit https:// beginnt",
    ]);
    setCurrentLanguage("en");
    const name = await errorsInBoth(resourceNameResolver, { title: " " });
    expect(name.english).toEqual(["Add a name of up to 120 characters."]);
    expect(name.german).toEqual([
      "Gib einen Namen mit höchstens 120 Zeichen ein.",
    ]);
  });

  it("asks for a day, a time and a client", async () => {
    const weekly = await errorsInBoth(clientRuleResolver, {
      trigger: "weekly",
      rule: RULE,
    });
    expect(weekly.english).toEqual([
      "Choose a day to send it.",
      "Choose a time to send it.",
    ]);
    expect(weekly.german).toEqual([
      "Wähle einen Tag zum Senden.",
      "Wähle eine Uhrzeit zum Senden.",
    ]);
    setCurrentLanguage("en");
    const send = await errorsInBoth(sendSheetResolver, {
      trigger: "on_join",
      audience: "selected",
      selectedIds: [],
      rule: RULE,
    });
    expect(send.english).toEqual([
      "Forms for when they join go to every new client.",
      "Add at least one client.",
    ]);
    expect(send.german).toEqual([
      "Formulare zu Beginn gehen an alle neuen Kunden.",
      "Füge mindestens einen Kunden hinzu.",
    ]);
  });

  it("reads the server's field messages when they are needed", () => {
    expect(LINK_RESOURCE_SERVER_FIELDS.url).toMatchObject({
      message: "Enter a full link starting with https://",
    });
    setCurrentLanguage("de");
    expect(LINK_RESOURCE_SERVER_FIELDS.url).toMatchObject({
      message: "Gib einen vollständigen Link ein, der mit https:// beginnt",
    });
    for (const map of [
      LINK_RESOURCE_SERVER_FIELDS,
      RESOURCE_NAME_SERVER_FIELDS,
    ]) {
      expect(map.title).toMatchObject({
        message: "Gib einen Namen mit höchstens 120 Zeichen ein.",
      });
    }
  });

  it("shows an error in a mounted form in the new language when it's checked again", async () => {
    const { result } = renderHook(() => {
      const form = useForm({
        defaultValues: { title: "" },
        resolver: resourceNameResolver,
      });
      return { form, message: form.formState.errors.title?.message };
    });
    await act(async () => {
      await result.current.form.trigger();
    });
    expect(result.current.message).toBe("Add a name of up to 120 characters.");
    await act(async () => {
      setCurrentLanguage("de");
      await result.current.form.trigger();
    });
    expect(result.current.message).toBe(
      "Gib einen Namen mit höchstens 120 Zeichen ein.",
    );
  });

  it("names people on the button and in the summary", () => {
    setCurrentLanguage("de");
    const nameOf = (id: string) => id;
    expect(assignButtonLabel([], nameOf)).toBe("Programm zuweisen");
    expect(assignButtonLabel([ME], nameOf)).toBe("An dich zuweisen");
    expect(assignButtonLabel([ME, "Tom", "Sam"], nameOf)).toBe(
      "An dich, Tom und Sam zuweisen",
    );
    expect(assignButtonLabel([ME, "a", "b", "c"], nameOf)).toBe(
      "An dich und 3 Kunden zuweisen",
    );
    expect(assignButtonLabel(["a", "b", "c", "d"], nameOf)).toBe(
      "An 4 Kunden zuweisen",
    );
    expect(
      assignSummary(
        [
          { target: ME, kind: "assigned" },
          { target: "Tom", kind: "queued" },
          { target: "Sam", kind: "failed" },
        ],
        nameOf,
      ),
    ).toBe(
      "Zugewiesen an dich. Wartet auf Versand an Tom: Die Zuweisung erfolgt, sobald du wieder online bist. Zuweisung an Sam hat nicht geklappt.",
    );
    expect(startsInOrderLine(ME)).toMatch(/^Du beginnst mit Workout 1/);
    expect(startsInOrderLine("Priya")).toMatch(/^Priya beginnt mit Workout 1/);
    expect(startsInOrderLine(null)).toMatch(/^Los geht es mit Workout 1/);
  });
});
