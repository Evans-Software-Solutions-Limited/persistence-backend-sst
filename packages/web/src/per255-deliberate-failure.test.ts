import { expect, it } from "vitest";

it("fails on purpose to prove the check goes red (PER-255)", () => {
  expect("green").toBe("red");
});
