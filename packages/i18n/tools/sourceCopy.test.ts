import { describe, expect, it } from "vitest";
import { comparable, sourceCopy } from "./sourceCopy";

const pieces = (code: string) => sourceCopy(code, "file.tsx").pieces;

describe("the copy in a file", () => {
  it("reads text beside values as one piece, and stops at an element", () => {
    expect(
      pieces("<Text>\n  {done} of {total} sets\n  <B>today</B> only\n</Text>"),
    ).toEqual([["{} of {} sets"], ["only"], ["today"]]);
  });

  it("gives each wording of a conditional", () => {
    expect(pieces('<Text>{n} set{n === 1 ? "" : "s"}</Text>')).toEqual([
      ["{} set", "{} sets"],
    ]);
    expect(
      pieces('<A label={open ? `Hide ${x}` : "Show " + x} hint={x && "Go"} />'),
    ).toEqual([["Hide {}", "Show {}"], ["Go"]]);
    expect(pieces('<A title={name ?? ("Someone" as string)} />')).toEqual([
      ["Someone"],
    ]);
  });

  it("finds copy in props, objects, alerts and toasts", () => {
    expect(pieces('<A placeholder="kg" />')).toEqual([["kg"]]);
    expect(pieces('const a = { label: "Reps", "aria-label": "b" };')).toEqual([
      ["Reps"],
      ["b"],
    ]);
    expect(pieces('Alert.alert("Leave?", message, "ok")')).toEqual([
      ["Leave?"],
    ]);
    expect(pieces('toast("Saved it"); toast.error("It failed")')).toEqual([
      ["Saved it"],
      ["It failed"],
    ]);
    expect(pieces('showToast({ message: "Saved" })')).toEqual([["Saved"]]);
  });

  it("leaves names, values and code alone", () => {
    expect(
      pieces(`
        <A testID="some-id" color="$primary" text="center" saveLabel="kg" title />;
        log("Something went wrong"); const a = { [title]: "Some copy", body: "json" };
        <>{/* a note */}{count}</>;
      `),
    ).toEqual([]);
  });

  it("caps the wordings of a template with many conditionals", () => {
    const code = `<A label={\`${'${x ? "a" : "b"}'.repeat(12)} Words\`} />`;
    expect(pieces(code)[0]).toHaveLength(64);
  });

  it("keeps every string, copy or not, except import paths", () => {
    const { strings } = sourceCopy(
      'import x from "some/path"; const NAMES = { a: "Upper body" };',
      "file.ts",
    );
    expect([...strings]).toEqual(["Upper body"]);
  });
});

it("compares a catalogue message with the text it came from", () => {
  expect(comparable("{{count}}  sets")).toEqual(["{} sets"]);
  expect(comparable("Read <1>the terms</1> first")).toEqual([
    "Read",
    "the terms",
    "first",
  ]);
  expect(comparable("{{a}} · {{b}}")).toEqual([]);
});
