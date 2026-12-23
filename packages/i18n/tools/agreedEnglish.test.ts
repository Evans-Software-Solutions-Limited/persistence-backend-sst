import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { agreedEnglish } from "./agreedEnglish";

const i18n = (files: Record<string, string>) => {
  const root = mkdtempSync(path.join(tmpdir(), "agreed-"));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
};
const OLD = { "agreed-english.json": '{ "Back": "why" }' };

it("counts the entries in the file and in every file of the folder", () => {
  const root = i18n({
    ...OLD,
    "agreed-english/reference.json": '{ "Chest": "why" }',
    "agreed-english/train.json": '{ "Today": "why" }',
    "agreed-english/notes.md": "not a list",
  });
  expect([...agreedEnglish(root)].sort()).toEqual(["Back", "Chest", "Today"]);
});

it("works without the folder", () => {
  expect([...agreedEnglish(i18n(OLD))]).toEqual(["Back"]);
});

it("names a file that isn't valid JSON", () => {
  const root = i18n({ ...OLD, "agreed-english/train.json": '{ "Today": ' });
  expect(() => agreedEnglish(root)).toThrow("agreed-english/train.json");
});
