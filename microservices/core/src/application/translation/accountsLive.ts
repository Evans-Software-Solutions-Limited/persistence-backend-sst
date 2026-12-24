import { and, inArray, isNull } from "drizzle-orm";
import { profiles } from "@persistence/db";
import type { DbOrTx } from "../repositories/personalRecordsRepository";

/**
 * Whether none of these accounts is set for deletion (PER-246). Its owner can
 * stay signed in for the 30 days before it is erased, but nothing is translated
 * for them or from them meanwhile.
 *
 * With `hold`, none can be set for deletion until the transaction ends. Like
 * `loadOriginals` it never waits: it throws if one is being changed right now.
 */
export async function accountsLive(
  db: DbOrTx,
  userIds: string[],
  { hold = false } = {},
): Promise<boolean> {
  const ids = [...new Set(userIds)];
  const query = db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(inArray(profiles.id, ids), isNull(profiles.deletedAt)));
  const live = await (hold ? query.for("share", { noWait: true }) : query);
  return live.length === ids.length;
}
