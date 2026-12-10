import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

/**
 * 20261210160000_drop_invite_client_by_email.sql and its rollback, run on
 * PGlite against the function as the checked-in migrations build it: the 007
 * definition, then the search_path pin and the anon revoke from 2026-06-26.
 */

const sqlFile = (dir: "migrations" | "rollbacks", name: string) =>
  readFileSync(
    new URL(`../../../../../../../supabase/${dir}/${name}`, import.meta.url),
    "utf8",
  );
const NAME = "20261210160000_drop_invite_client_by_email.sql";
const drop = sqlFile("migrations", NAME);
const rollback = sqlFile("rollbacks", NAME);
const invitations = sqlFile(
  "migrations",
  "007_trainer_invitations_and_push_notifications.sql",
);
const SIGNATURE = "public.invite_client_by_email(uuid, text, text)";
const line = (file: string, pattern: RegExp) => {
  const found = sqlFile("migrations", file)
    .split("\n")
    .find((l) => pattern.test(l));
  if (!found) throw new Error(`${pattern} not found in ${file}`);
  return found;
};

async function definition(pg: PGlite) {
  const { rows } = await pg.query<{
    src: string;
    config: string[] | null;
    acl: string | null;
    secdef: boolean;
    comment: string | null;
  }>(
    `SELECT prosrc AS src, proconfig AS config, proacl::text AS acl,
            prosecdef AS secdef,
            obj_description(oid, 'pg_proc') AS comment
       FROM pg_proc WHERE proname = 'invite_client_by_email'`,
  );
  return rows;
}

describe(NAME, () => {
  let pg: PGlite;
  beforeEach(async () => {
    pg = await PGlite.create();
    // The body references tables and auth.uid(), which plpgsql only resolves
    // when called; the roles are what the grants name.
    await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated;`);
    const created = invitations.match(
      /CREATE OR REPLACE FUNCTION invite_client_by_email\([\s\S]*?\$\$ LANGUAGE plpgsql SECURITY DEFINER;/,
    )![0];
    const comment = invitations.match(
      /COMMENT ON FUNCTION invite_client_by_email IS [^\n]*;/,
    )![0];
    await pg.exec(created);
    await pg.exec(comment);
    await pg.exec(
      line(
        "20260626104757_set_search_path_security_definer_functions.sql",
        /invite_client_by_email/,
      ),
    );
    await pg.exec(
      line(
        "20260626104612_revoke_anon_execute_security_definer_functions.sql",
        /invite_client_by_email/,
      ),
    );
  });
  afterEach(async () => {
    await pg.close();
  });

  it("drops the function, and a re-run is a no-op", async () => {
    expect(await definition(pg)).toHaveLength(1);
    await pg.exec(drop);
    expect(await definition(pg)).toEqual([]);
    await pg.exec(drop);
    expect(await definition(pg)).toEqual([]);
  });

  it("drops only that function (exact signature in the SQL)", () => {
    const statements = drop
      .split("\n")
      .filter((l) => l.trim() && !l.trim().startsWith("--"));
    expect(statements).toEqual([`DROP FUNCTION IF EXISTS ${SIGNATURE};`]);
  });

  it("the rollback recreates it exactly as the later migrations left it, and can run twice", async () => {
    const before = await definition(pg);
    expect(before[0]!.config).toEqual(["search_path=public"]);
    expect(before[0]!.secdef).toBe(true);
    await pg.exec(drop);
    await pg.exec(rollback);
    expect(await definition(pg)).toEqual(before);
    await pg.exec(rollback);
    expect(await definition(pg)).toEqual(before);
  });
});
