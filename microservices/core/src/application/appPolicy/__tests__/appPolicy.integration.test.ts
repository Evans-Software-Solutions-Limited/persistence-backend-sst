import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { drizzle } from "drizzle-orm/pglite";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

/** PER-164: GET /app-policy, on the real migration. Apple is always faked. */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => {
    if (holder.db instanceof Error) throw holder.db;
    return holder.db;
  },
}));

import { appPolicyHandler } from "../appPolicyHandler";
import { forgetAppStoreRelease } from "../appStoreRelease";
import { forgetSetMinimums } from "../setMinimums";
import { isAppVersion } from "../versions";
import { lookup } from "./lookup.fixture";

const sql = (dir: string) =>
  readFile(
    new URL(
      `../../../../../../supabase/${dir}/20261224200000_app_minimum_versions.sql`,
      import.meta.url,
    ),
    "utf8",
  );

const NOW = Date.parse("2026-12-24T12:00:00Z");
const HOUR = 60 * 60 * 1000;
const apple = vi.fn<typeof fetch>();
let pg: PGlite;
let working: unknown;

/** What Brad does in the table editor. */
const save = (platform: string, version: string | null) =>
  pg.query(
    "update app_minimum_versions set minimum_version = $2 where platform = $1",
    [platform, version],
  );
const rows = async () =>
  (
    await pg.query(
      "select platform, minimum_version from app_minimum_versions order by platform desc",
    )
  ).rows;
/** As if another server instance answered, with nothing remembered. */
const freshInstance = () => {
  forgetSetMinimums();
  forgetAppStoreRelease();
};
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

const iPhone = (version: string) => ({
  "x-app-platform": "ios",
  "x-os-version": version,
});
/** 1.3.0 and earlier: only iOS's own User-Agent. */
const olderApp = (darwin: string) => ({
  "user-agent": `Persistence/212 CFNetwork/1408.0.4 Darwin/${darwin}`,
});
const ask = async (headers: Record<string, string> = {}) => {
  const r = await appPolicyHandler.handle(
    new Request("http://localhost/app-policy", { headers }),
  );
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toBe("no-store");
  const body = (await r.json()) as Record<string, string>;
  // The app rejects an answer without two X.Y.Z versions.
  expect(Object.keys(body).sort()).toEqual([
    "androidMinimumVersion",
    "iosMinimumVersion",
  ]);
  for (const version of Object.values(body))
    expect(isAppVersion(version)).toBe(true);
  return body;
};
const minimum = async (headers: Record<string, string> = iPhone("18.0")) =>
  (await ask(headers)).iosMinimumVersion;
const live = (over: Record<string, unknown> = {}) =>
  apple.mockImplementation(async () => Response.json(lookup(over)));

beforeAll(async () => {
  pg = await PGlite.create();
  await pg.exec("create role anon; create role authenticated;");
  // As on Supabase, where new tables start out open to both roles.
  await pg.exec(
    "alter default privileges in schema public grant all on tables to anon, authenticated",
  );
  await pg.exec(await sql("migrations"));
  working = drizzle(pg, { schema });
});
afterAll(() => pg.close());

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", apple);
  apple.mockReset();
  live();
  vi.stubEnv("APP_STORE_MINIMUM", "1");
  holder.db = working;
  freshInstance();
  await pg.exec("update app_minimum_versions set minimum_version = null");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the table", () => {
  it("starts with a blank row each, and a re-run keeps what was set", async () => {
    expect(await rows()).toEqual([
      { platform: "ios", minimum_version: null },
      { platform: "android", minimum_version: null },
    ]);
    await save("ios", "1.4.1");
    await pg.exec(await sql("migrations"));
    expect(await rows()).toEqual([
      { platform: "ios", minimum_version: "1.4.1" },
      { platform: "android", minimum_version: null },
    ]);
  });

  it("accepts exactly the versions the server does", async () => {
    for (const good of ["1.4.1", "0.0.0", "10.20.30", "99999.0.1"]) {
      expect(isAppVersion(good)).toBe(true);
      await save("ios", good);
    }
    for (const bad of [
      "1.4",
      "1.4.1.2",
      "v1.4.1",
      "1.4.1 ",
      " 1.4.1",
      "1.4.1\n",
      "1,4,1",
      "01.4.1",
      "1.4.x",
      "100000.0.0",
      "NULL",
      " ",
    ]) {
      expect(isAppVersion(bad)).toBe(false);
      await expect(save("ios", bad)).rejects.toThrow(
        "app_minimum_versions_format_check",
      );
    }
    expect(await rows()).toContainEqual({
      platform: "ios",
      minimum_version: "99999.0.1",
    });
  });

  it("holds iOS and Android only, once each", async () => {
    const add = (platform: string) =>
      pg.query("insert into app_minimum_versions values ($1, '1.4.1')", [
        platform,
      ]);
    await expect(add("web")).rejects.toThrow(
      "app_minimum_versions_platform_check",
    );
    await expect(add("ios")).rejects.toThrow("app_minimum_versions_pkey");
  });

  it.each(["anon", "authenticated"])("is closed to %s", async (role) => {
    const as = async (statement: string) => {
      await pg.exec(`set role ${role}`);
      try {
        return await pg.query(statement);
      } finally {
        await pg.exec("reset role");
      }
    };
    const attempts = [
      "select * from app_minimum_versions",
      "update app_minimum_versions set minimum_version = '9.9.9'",
      "delete from app_minimum_versions",
    ];
    for (const attempt of [
      ...attempts,
      "insert into app_minimum_versions values ('ios', '9.9.9')",
    ])
      await expect(as(attempt)).rejects.toThrow("permission denied");

    // Row level security holds on its own if the grants ever come back.
    await pg.exec(`grant all on app_minimum_versions to ${role}`);
    try {
      for (const attempt of attempts) {
        const result = await as(attempt);
        expect([result.rows.length, result.affectedRows]).toEqual([0, 0]);
      }
    } finally {
      await pg.exec(`revoke all on app_minimum_versions from ${role}`);
    }
    expect(await rows()).toHaveLength(2);
  });

  it("rolls back and forward, and a server that never read it answers 1.1.3", async () => {
    await pg.exec(await sql("rollbacks"));
    expect(await ask(iPhone("18.0"))).toEqual({
      iosMinimumVersion: "1.1.3",
      androidMinimumVersion: "1.1.3",
    });
    await pg.exec(await sql("migrations"));
    expect(await rows()).toHaveLength(2);
  });
});

describe("a version set by hand", () => {
  it.each(["1", ""])(
    "is the minimum on every stage (App Store check '%s')",
    async (check) => {
      vi.stubEnv("APP_STORE_MINIMUM", check);
      await save("ios", "1.4.1");
      await save("android", "1.5.0");
      expect(await ask(iPhone("18.0"))).toEqual({
        iosMinimumVersion: "1.4.1",
        androidMinimumVersion: "1.5.0",
      });
      expect(apple).not.toHaveBeenCalled();
    },
  );

  it("beats the App Store even when lower, until it is cleared", async () => {
    expect(await minimum()).toBe("1.4.0");
    for (const lower of ["1.3.0", "1.0.0"]) {
      await save("ios", lower);
      freshInstance();
      expect(await minimum()).toBe(lower);
    }
    // The table editor can leave empty text behind instead of NULL.
    for (const blank of [null, ""]) {
      await save("ios", blank);
      freshInstance();
      expect(await minimum()).toBe("1.4.0");
    }
  });

  it("never asks a phone for a version it can't install", async () => {
    await save("ios", "1.5.0");
    expect(await minimum(iPhone("16.4"))).toBe("1.5.0");
    expect(await minimum(iPhone("15.8.5"))).toBe("1.3.0");
    expect(await minimum(olderApp("21.6.0"))).toBe("1.3.0");
    expect(await minimum({})).toBe("1.3.0");
    await save("ios", "1.2.0");
    freshInstance();
    expect(await minimum(iPhone("15.8.5"))).toBe("1.2.0");
    expect(await minimum({})).toBe("1.2.0");
  });

  it("leaves the other platform alone", async () => {
    await save("android", "1.4.1");
    vi.stubEnv("APP_STORE_MINIMUM", "");
    expect(await ask(iPhone("18.0"))).toEqual({
      iosMinimumVersion: "1.1.3",
      androidMinimumVersion: "1.4.1",
    });
  });
});

describe("blank rows", () => {
  it("use the App Store on production iPhones, new app or old", async () => {
    expect(await ask(iPhone("16.4"))).toEqual({
      iosMinimumVersion: "1.4.0",
      androidMinimumVersion: "1.1.3",
    });
    expect(await minimum(iPhone("26.1"))).toBe("1.4.0");
    expect(await minimum(olderApp("22.4.0"))).toBe("1.4.0");
    expect(await minimum(olderApp("24.5.0"))).toBe("1.4.0");
  });

  it("never ask Apple on other stages, or for Android and unknown phones", async () => {
    await minimum({ "x-app-platform": "android", "x-os-version": "36" });
    await minimum({ "user-agent": "okhttp/4.12.0" });
    vi.stubEnv("APP_STORE_MINIMUM", "");
    expect(await minimum()).toBe("1.1.3");
    expect(apple).not.toHaveBeenCalled();
  });

  it("never ask a phone for a version it can't install", async () => {
    for (const phone of [
      iPhone("15.8.5"),
      iPhone("16.3.1"),
      olderApp("21.6.0"),
      olderApp("22.3.0"),
      {},
    ])
      expect(await minimum(phone)).toBe("1.1.3");
    live({ version: "2.0.0", minimumOsVersion: "18.0" });
    freshInstance();
    expect(await minimum(iPhone("17.7"))).toBe("1.1.3");
    expect(await minimum(iPhone("18.0"))).toBe("2.0.0");
    // Nor on Apple's word alone.
    live({ version: "1.4.0", minimumOsVersion: "15.1" });
    freshInstance();
    expect(await minimum(iPhone("15.8.5"))).toBe("1.1.3");
  });

  it("wait until the release is more than 24 hours old", async () => {
    const released = (ago: number) =>
      live({ currentVersionReleaseDate: new Date(NOW - ago).toISOString() });
    released(24 * HOUR);
    expect(await minimum()).toBe("1.1.3");
    // The kept answer comes of age without asking Apple again.
    vi.setSystemTime(NOW + 1);
    expect(await minimum()).toBe("1.4.0");
    expect(apple).toHaveBeenCalledTimes(1);
    released(-HOUR);
    freshInstance();
    expect(await minimum()).toBe("1.1.3");
  });

  it("never go below the built-in minimum, or fail when Apple does", async () => {
    live({ version: "1.0.0", minimumOsVersion: "15.1" });
    expect(await minimum()).toBe("1.1.3");
    apple.mockRejectedValue(new TypeError("fetch failed"));
    freshInstance();
    expect(await minimum()).toBe("1.1.3");
  });
});

describe("reading the table", () => {
  const broken = new Error("connection refused");
  /** A query that never finishes. */
  const hung = {
    select: () => ({ from: () => new Promise(() => {}) }),
  };

  it("shows a change within a minute, without reading on every request", async () => {
    const select = vi.spyOn(working as { select: () => unknown }, "select");
    await save("ios", "1.4.1");
    expect(await minimum()).toBe("1.4.1");
    await save("ios", "1.4.2");
    later(59_999);
    expect(await minimum()).toBe("1.4.1");
    expect(select).toHaveBeenCalledTimes(1);
    later(1);
    expect(await minimum()).toBe("1.4.2");
    expect(select).toHaveBeenCalledTimes(2);
  });

  it("keeps the last answer through a failure, then catches up", async () => {
    await save("ios", "1.3.0");
    await save("android", "1.5.0");
    await ask();
    await save("ios", "1.2.0");
    for (const failing of [broken, hung]) {
      holder.db = failing;
      later(60_000);
      expect(await ask(iPhone("18.0"))).toEqual({
        iosMinimumVersion: "1.3.0",
        androidMinimumVersion: "1.5.0",
      });
    }
    expect(apple).not.toHaveBeenCalled();
    holder.db = working;
    later(10_000);
    expect(await minimum()).toBe("1.2.0");
  });

  it("answers 1.1.3 when the first read fails, never the App Store version", async () => {
    // Set to stop a bad 1.4.0, which has been live for more than a day.
    await save("ios", "1.3.0");
    for (const failing of [broken, hung]) {
      freshInstance();
      holder.db = failing;
      expect(await ask(iPhone("18.0"))).toEqual({
        iosMinimumVersion: "1.1.3",
        androidMinimumVersion: "1.1.3",
      });
    }
    expect(apple).not.toHaveBeenCalled();
    // The table is tried again after 10 seconds, not before.
    holder.db = working;
    later(9_999);
    expect(await minimum()).toBe("1.1.3");
    later(1);
    expect(await minimum()).toBe("1.3.0");
  });

  it("uses the App Store version once blank rows have been read", async () => {
    holder.db = broken;
    expect(await minimum()).toBe("1.1.3");
    holder.db = working;
    later(10_000);
    expect(await minimum()).toBe("1.4.0");
    // Blank is a good answer too, and outlives a failure.
    holder.db = broken;
    later(60_000);
    expect(await minimum()).toBe("1.4.0");
  });

  it("answers well inside the app's 3 seconds when both are slow", async () => {
    /** Blank rows, just before the read is given up on. */
    holder.db = {
      select: () => ({
        from: () => new Promise((resolve) => setTimeout(resolve, 700, [])),
      }),
    };
    apple.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) =>
          init!.signal!.addEventListener("abort", () =>
            reject(init!.signal!.reason as Error),
          ),
        ),
    );
    const started = performance.now();
    expect(await minimum()).toBe("1.1.3");
    expect(performance.now() - started).toBeLessThan(2_300);
    // The next request doesn't wait again.
    const again = performance.now();
    expect(await minimum()).toBe("1.1.3");
    expect(performance.now() - again).toBeLessThan(400);
  });
});
