import { parse } from "@babel/parser";
import { expect, it } from "vitest";
import plugin, { createRule } from "./no-hard-coded-copy.js";

const root = new URL("../../../", import.meta.url).pathname;
const rule = createRule({
  unconverted: new Set(["packages/web/src/Old.tsx"]),
  never: ["packages/web/src/admin"],
});

/** Runs the rule as the linter does: each node by type, then Program:exit. */
function lint(file: string, code: string, using = rule) {
  const reports: { messageId: string; data?: { text: string } }[] = [];
  const visitor = using.create({
    filename: root + file,
    report: (r: (typeof reports)[number]) => reports.push(r),
  }) as Record<string, ((node: unknown) => void) | undefined>;
  const visit = (node: { type: string }) => {
    visitor[node.type]?.(node);
    for (const child of Object.values(
      node,
    ).flat() as unknown[] as (typeof node)[])
      if (child && typeof child.type === "string") visit(child);
  };
  const { program } = parse(code, {
    sourceType: "module",
    plugins: ["estree", "typescript", "jsx"],
  });
  visit(program);
  visitor["Program:exit"]?.(program);
  return reports.map((r) => r.data?.text ?? r.messageId);
}

it("reports copy in a file that isn't on a list", () => {
  expect(
    lint("packages/web/src/New.tsx", '<A title="Hello">Some words</A>'),
  ).toEqual(["Some words", "Hello"]);
  expect(lint("packages/web/src/New.tsx", '<A title={t("a")} />')).toEqual([]);
});

it("allows it in a listed file, until its copy is gone", () => {
  expect(lint("packages/web/src/Old.tsx", "<A>Some words</A>")).toEqual([]);
  expect(lint("packages/web/src/Old.tsx", '<A>{t("a")}</A>')).toEqual(["done"]);
});

it("reports copy given as a default", () => {
  expect(
    lint(
      "packages/web/src/New.tsx",
      'function Back({ label = "Back", size = "small" }) {}',
    ),
  ).toEqual(["Back"]);
});

it("doesn't take a colour or a measure for words", () => {
  expect(
    lint(
      "packages/web/src/New.tsx",
      'const a = { text: "#F4F4F8", label: "0.16em" };',
    ),
  ).toEqual([]);
  expect(
    lint("packages/web/src/New.tsx", 'const a = { label: "12 kg" };'),
  ).toEqual(["12 kg"]);
});

it("skips what stays in English", () => {
  expect(lint("packages/web/src/admin/A.tsx", "<A>Words</A>")).toEqual([]);
  expect(lint("packages/web/src/administer.tsx", "<A>Words</A>")).toEqual([
    "Words",
  ]);
});

it("loads the real lists", () => {
  const real = plugin.rules["no-hard-coded-copy"];
  expect(
    lint("packages/mobile/src/ui/Brand.tsx", "<A>Words</A>", real),
  ).toEqual(["Words"]);
  expect(lint("packages/web/src/admin/Any.tsx", "<A>Words</A>", real)).toEqual(
    [],
  );
});
