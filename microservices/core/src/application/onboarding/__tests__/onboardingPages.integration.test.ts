/**
 * PER-242: the two added pages on a real Postgres (PGlite), with the shipped
 * migrations and the real routes and repository.
 */
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as schema from "@persistence/db/schema";
import { migrationSql } from "../../nutrition/__tests__/nutritionTestDb";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: async (header?: string) => (header ? { sub: header } : null),
  requireAuth: () => undefined,
  getUser: (ctx: { user: unknown }) => ctx.user,
}));

import { onboardingRoutes } from "../onboardingRoutes";

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MIGRATION = "20261224193000_onboarding_language_and_health_pages.sql";
const NEW_APP = "?pages=language,health";

/** The pages of versions 1.1.3 to 1.4.0. Fixed: those apps are released. */
const OLD_PAGES = [
  "welcome",
  "profile",
  "role",
  "habits",
  "nutrition",
  "train",
  "recommendation",
];

type State = {
  currentPage: string;
  completedPages: string[];
  skippedPages: string[];
  status: string;
  [key: string]: unknown;
};

let pg: PGlite;
beforeAll(async () => {
  pg = await PGlite.create();
  holder.db = drizzle(pg, { schema });
  await pg.exec("CREATE ROLE anon; CREATE ROLE authenticated;");
});
afterAll(async () => {
  await pg.close();
});
beforeEach(async () => {
  await pg.exec(`
    DROP TABLE IF EXISTS public.onboarding_states;
    DROP TABLE IF EXISTS public.profiles;
    CREATE TABLE public.profiles (id uuid PRIMARY KEY);
    INSERT INTO public.profiles VALUES ('${USER}');
  `);
  for (const file of [
    "20260901120000_onboarding_states.sql",
    "20261208130000_onboarding_meal_plans_coach_trains_self.sql",
  ])
    await pg.exec(migrationSql("migrations", file));
});

const migrate = () => pg.exec(migrationSql("migrations", MIGRATION));

const insert = (page: string, completed: string[] = []) =>
  pg.query(
    `INSERT INTO onboarding_states (user_id, current_page, completed_pages, path)
     VALUES ($1, $2, $3, 'athlete')`,
    [USER, page, completed],
  );

async function call(query: string, body?: object) {
  const res = await onboardingRoutes.handle(
    new Request(`http://localhost/users/me/onboarding${query}`, {
      method: body ? "PUT" : "GET",
      headers: { authorization: USER, "content-type": "application/json" },
      body: body && JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as { data: State };
  return { status: res.status, state: json.data };
}

const input = (over: Partial<State>) => ({
  version: 1,
  currentPage: "welcome",
  completedPages: [],
  skippedPages: [],
  status: "in_progress",
  path: "athlete",
  coachClientBand: null,
  intentKeys: [],
  ...over,
});

describe("the migration", () => {
  it("lets the added pages in, and only those", async () => {
    await expect(insert("language")).rejects.toThrow(/page_check/);
    await migrate();
    await insert("language", ["health"]);
    await pg.query(`UPDATE onboarding_states SET skipped_pages = '{health}'`);
    await expect(
      pg.query(`UPDATE onboarding_states SET current_page = 'country'`),
    ).rejects.toThrow(/page_check/);
    await expect(
      pg.query(`UPDATE onboarding_states SET completed_pages = '{country}'`),
    ).rejects.toThrow(/completed_pages_check/);
    await expect(
      pg.query(`UPDATE onboarding_states SET skipped_pages = '{country}'`),
    ).rejects.toThrow(/skipped_pages_check/);
  });

  it("runs twice and leaves existing journeys alone", async () => {
    await insert("recommendation", OLD_PAGES);
    await pg.query(
      `UPDATE onboarding_states SET status = 'completed', completed_at = now()`,
    );
    const rows = () => pg.query(`SELECT * FROM onboarding_states`);
    const before = (await rows()).rows;
    await migrate();
    await migrate();
    expect((await rows()).rows).toEqual(before);
  });
});

describe("the rollback", () => {
  it("moves journeys off the added pages, twice over", async () => {
    await migrate();
    await insert("health", ["language", "welcome", "profile"]);
    for (let i = 0; i < 2; i++)
      await pg.exec(migrationSql("rollbacks", MIGRATION));
    const { rows } = await pg.query(
      `SELECT current_page, completed_pages FROM onboarding_states`,
    );
    expect(rows).toEqual([
      { current_page: "role", completed_pages: ["welcome", "profile"] },
    ]);
    await expect(
      pg.query(`UPDATE onboarding_states SET current_page = 'health'`),
    ).rejects.toThrow(/page_check/);
    await migrate();
    await pg.query(`UPDATE onboarding_states SET current_page = 'health'`);
  });
});

describe("the new app", () => {
  it("saves both added pages and resumes on them", async () => {
    await migrate();
    for (const currentPage of ["language", "health"]) {
      const body = input({
        currentPage,
        completedPages: ["language", "welcome"],
        skippedPages: ["health"],
      });
      const saved = await call(NEW_APP, body);
      expect(saved.status).toBe(200);
      expect(saved.state).toMatchObject(body);
      expect((await call(NEW_APP)).state).toMatchObject(body);
    }
  });
});

describe("versions 1.1.3 to 1.4.0", () => {
  beforeEach(migrate);

  it.each([
    ["language", "welcome"],
    ["health", "role"],
  ])(
    "open on a page they have when the new app stopped at %s",
    async (stopped, opens) => {
      await call(NEW_APP, input({ currentPage: stopped }));
      expect((await call("")).state.currentPage).toBe(opens);
      // Looking doesn't move the new app's own place.
      expect((await call(NEW_APP)).state.currentPage).toBe(stopped);
    },
  );

  it.each(OLD_PAGES)("still open on %s", async (page) => {
    await call("", input({ currentPage: page }));
    expect((await call("")).state.currentPage).toBe(page);
  });

  it("can finish a journey the new app started, keeping its pages", async () => {
    await call(
      NEW_APP,
      input({
        currentPage: "health",
        completedPages: ["language", "welcome", "profile"],
      }),
    );
    let { state } = await call("");
    // What those versions do on Continue: add the page, move on, save it all.
    while (state.currentPage !== "recommendation") {
      const page = state.currentPage;
      expect(OLD_PAGES).toContain(page);
      const { userId: _u, updatedAt: _t, ...rest } = state;
      const saved = await call("", {
        ...rest,
        currentPage: OLD_PAGES[OLD_PAGES.indexOf(page) + 1],
        completedPages: [...state.completedPages, page],
      });
      expect(saved.status).toBe(200);
      state = saved.state;
    }
    const { userId: _u, updatedAt: _t, ...rest } = state;
    const done = await call("", { ...rest, status: "completed" });
    expect(done.state.status).toBe("completed");
    expect(done.state.completedPages).toEqual([
      "language",
      "welcome",
      "profile",
      "role",
      "habits",
      "nutrition",
      "train",
    ]);
  });

  it("a finished journey stays finished for the new app", async () => {
    await call("", input({ status: "completed" }));
    await call(NEW_APP, input({ currentPage: "language" }));
    expect((await call(NEW_APP)).state.status).toBe("completed");
  });
});
