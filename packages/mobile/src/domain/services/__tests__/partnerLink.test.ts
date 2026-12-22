import { redirectSystemPathForDeepLink } from "@/application/notifications/deep-link";
import { partnerCodeFrom } from "../partnerLink";

const CODE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ_-2345";

it("reads a bare code and a link to it", () => {
  expect(partnerCodeFrom(` ${CODE}\n`)).toBe(CODE);
  expect(
    partnerCodeFrom(`persistencemobile://together/partners?code=${CODE}`),
  ).toBe(CODE);
  expect(
    partnerCodeFrom(
      `exp://192.168.0.2:8081/--/together/partners?a=1&code=${CODE}`,
    ),
  ).toBe(CODE);
});

it("refuses anything else", () => {
  for (const value of [
    null,
    undefined,
    "",
    "1",
    "short",
    `${CODE}x`,
    "persistencemobile://together/partners?code=1",
    "persistencemobile://together/partners?other=1",
    `persistencemobile://together/join?code=${CODE}`,
  ])
    expect(partnerCodeFrom(value)).toBeNull();
});

it("the link opens Training partners with its code", () => {
  expect(
    redirectSystemPathForDeepLink(
      `persistencemobile://together/partners?code=${CODE}`,
    ),
  ).toBe(`/(app)/together/partners?code=${CODE}`);
});
