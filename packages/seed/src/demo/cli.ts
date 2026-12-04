/**
 * `bun run seed:demo --stage staging --email <owner>` — loads the staging demo
 * dataset for one account. `--reset` removes it again.
 *
 * Runs from the "Seed Database" workflow (dataset demo / demo-reset) with the
 * staging environment's DATABASE_URL on the session pooler (5432). Refuses to
 * run without `--stage staging`, or against the production project.
 */

import { createDb } from "@persistence/db";
import { ArgsError, parseDemoArgs } from "./args";
import { assertSafeTarget, UnsafeTargetError } from "./guard";
import { DemoSeedError, resetDemo, seedDemo, type DemoDb } from "./runner";

async function main(): Promise<number> {
  let args;
  try {
    args = parseDemoArgs(process.argv.slice(2));
    assertSafeTarget({
      stage: args.stage,
      databaseUrl: process.env.DATABASE_URL,
      email: args.email,
    });
  } catch (err) {
    if (err instanceof ArgsError || err instanceof UnsafeTargetError) {
      console.error(`[seed:demo] ${err.message}`);
      return 2;
    }
    throw err;
  }

  // Exactly the URL the guard checked — never an SST-linked resource.
  const db = createDb(process.env.DATABASE_URL!);
  try {
    if (args.reset) {
      console.log("[seed:demo] removing the demo dataset…");
      const result = await resetDemo(db as unknown as DemoDb);
      console.log(
        `[seed:demo] removed ${result.demoUsersRemoved} demo users and every demo row.` +
          (result.ownerRestored
            ? ` Restored the role and subscription of account ${result.ownerRestored}.`
            : ""),
      );
      return 0;
    }
    console.log(`[seed:demo] seeding the demo dataset for ${args.email}…`);
    const result = await seedDemo(db as unknown as DemoDb, {
      email: args.email!,
    });
    console.log(
      `[seed:demo] owner ${result.ownerId}; ${result.users} demo users.`,
    );
    console.log(
      `[seed:demo] coach subscription: ${result.subscription.action} (${result.subscription.tierName}).`,
    );
    for (const [table, s] of Object.entries(result.steps)) {
      const note = s.missingTable
        ? " (table missing on this database: skipped)"
        : s.skipped > 0
          ? ` (${s.skipped} skipped: a real row already held the key)`
          : "";
      console.log(`[seed:demo]   ${table}: ${s.inserted}/${s.planned}${note}`);
    }
    return 0;
  } catch (err) {
    if (err instanceof DemoSeedError) {
      console.error(`[seed:demo] ${err.message}`);
      return 1;
    }
    throw err;
  } finally {
    await (db.$client as { end: () => Promise<void> }).end();
  }
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error("[seed:demo] failed:", err);
    process.exit(1);
  },
);
