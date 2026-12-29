import { redirectSystemPathForDeepLink } from "@/application/notifications/deep-link";
import { partnerCodeFrom, partnerWebLink } from "../partnerLink";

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

it("makes the site's link for a build that has a site, and reads it back", () => {
  const live = partnerWebLink("persistencemobile", CODE);
  expect(live).toBe(
    `https://persistence.evans-software-solutions.com/partner?code=${CODE}`,
  );
  expect(partnerCodeFrom(live)).toBe(CODE);
  const staging = partnerWebLink("persistencemobile-staging", CODE);
  expect(staging).toBe(
    `https://staging.persistence.evans-software-solutions.com/partner?code=${CODE}`,
  );
  expect(partnerCodeFrom(staging)).toBe(CODE);
  for (const scheme of ["persistencemobile-dev", "exp", "", null, undefined])
    expect(partnerWebLink(scheme, CODE)).toBeNull();
});

it("reads the code out of the whole message somebody was sent", () => {
  expect(
    partnerCodeFrom(
      `Become my training partner on Persistence: ${partnerWebLink("persistencemobile", CODE)}\nSee you there`,
    ),
  ).toBe(CODE);
  expect(
    partnerCodeFrom(`https://example.com/partner/?utm=1&code=${CODE}#top`),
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
    `https://persistence.evans-software-solutions.com/partners?code=${CODE}`,
    `https://persistence.evans-software-solutions.com/partner?code=${CODE}x`,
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
