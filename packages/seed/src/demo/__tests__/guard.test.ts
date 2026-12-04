import { describe, expect, it } from "vitest";
import {
  assertSafeTarget,
  PRODUCTION_PROJECT_REF,
  UnsafeTargetError,
} from "../guard";
import { ArgsError, parseDemoArgs } from "../args";

const STAGING =
  "postgresql://postgres.stagingref123:pw@aws-1-eu-west-2.pooler.supabase.com:5432/postgres";
const PROD = `postgresql://postgres.${PRODUCTION_PROJECT_REF}:pw@aws-1-eu-west-2.pooler.supabase.com:5432/postgres`;

const ok = (over: Partial<Parameters<typeof assertSafeTarget>[0]> = {}) =>
  assertSafeTarget({
    stage: "staging",
    databaseUrl: STAGING,
    email: "owner@example.com",
    ...over,
  });

describe("assertSafeTarget (production guard)", () => {
  it("allows an explicit staging run against a non-production URL", () => {
    expect(() => ok()).not.toThrow();
    expect(() => ok({ email: undefined })).not.toThrow();
  });

  it("refuses without --stage", () => {
    expect(() => ok({ stage: undefined })).toThrow(UnsafeTargetError);
    expect(() => ok({ stage: undefined })).toThrow(/--stage staging/);
  });

  it.each(["production", "Production", "prod", "STAGING", "staging "])(
    "refuses --stage %j",
    (stage) => {
      expect(() => ok({ stage })).toThrow(UnsafeTargetError);
    },
  );

  it("refuses the production project in the pooler user", () => {
    expect(() => ok({ databaseUrl: PROD })).toThrow(/PRODUCTION/);
  });

  it("refuses the production project as a direct host, in any case", () => {
    expect(() =>
      ok({
        databaseUrl: `postgresql://postgres:pw@db.${PRODUCTION_PROJECT_REF.toUpperCase()}.supabase.co:5432/postgres`,
      }),
    ).toThrow(/PRODUCTION/);
  });

  it("refuses the production ref hidden by percent-encoding", () => {
    const encoded = [...PRODUCTION_PROJECT_REF]
      .map((c) => `%${c.charCodeAt(0).toString(16)}`)
      .join("");
    expect(() =>
      ok({
        databaseUrl: `postgresql://postgres.${encoded}:pw@aws-1-eu-west-2.pooler.supabase.com:5432/postgres`,
      }),
    ).toThrow(/PRODUCTION/);
  });

  it("refuses the production ref anywhere in the URL", () => {
    expect(() =>
      ok({
        databaseUrl: `${STAGING}?options=project%3D${PRODUCTION_PROJECT_REF}`,
      }),
    ).toThrow(/PRODUCTION/);
  });

  it("refuses a missing, blank or non-postgres URL", () => {
    expect(() => ok({ databaseUrl: undefined })).toThrow(/not set/);
    expect(() => ok({ databaseUrl: "   " })).toThrow(/not set/);
    expect(() => ok({ databaseUrl: "not a url" })).toThrow(/valid/);
    expect(() => ok({ databaseUrl: "https://example.com/db" })).toThrow(
      /postgres URL/,
    );
  });

  it("refuses an owner email that isn't an address or is a demo user", () => {
    expect(() => ok({ email: "nope" })).toThrow(/email address/);
    expect(() => ok({ email: "demo+sam@persistence.test" })).toThrow(
      /demo user/,
    );
  });

  it("checks the stage before anything else, even for a production URL", () => {
    expect(() => ok({ stage: "production", databaseUrl: PROD })).toThrow(
      /--stage staging/,
    );
  });
});

describe("parseDemoArgs", () => {
  it("reads --email, --stage and --reset in both spellings", () => {
    expect(parseDemoArgs(["--stage", "staging", "--email", "a@b.co"])).toEqual({
      stage: "staging",
      email: "a@b.co",
      reset: false,
    });
    expect(
      parseDemoArgs(["--stage=staging", "--email= a@b.co ", "--reset"]),
    ).toEqual({ stage: "staging", email: "a@b.co", reset: true });
  });

  it("lets reset run without an email", () => {
    expect(parseDemoArgs(["--stage", "staging", "--reset"])).toEqual({
      stage: "staging",
      email: undefined,
      reset: true,
    });
  });

  it("rejects unknown flags, missing values and a missing email", () => {
    expect(() => parseDemoArgs(["--stage", "staging", "--force"])).toThrow(
      ArgsError,
    );
    expect(() => parseDemoArgs(["--email"])).toThrow(/needs a value/);
    expect(() => parseDemoArgs(["--email", "--reset"])).toThrow(
      /needs a value/,
    );
    expect(() => parseDemoArgs(["--email="])).toThrow(/needs a value/);
    expect(() => parseDemoArgs(["--stage", "staging"])).toThrow(
      /--email is required/,
    );
  });
});
