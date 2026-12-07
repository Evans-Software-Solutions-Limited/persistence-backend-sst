import { and, desc, eq, gte, isNotNull, lte } from "drizzle-orm";
import {
  dailyActivityData,
  ptClientRelationships,
  sleepData,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { sharesArea } from "../../relationships/sharingAreas";
import { isoDay } from "../../training/trainingReadRepository";

/** One night of sleep, as the coach sees it. */
export interface CoachSleepNight {
  /** The client's local date the night is filed under (YYYY-MM-DD). */
  date: string;
  durationMinutes: number | null;
  deepMinutes: number | null;
  lightMinutes: number | null;
  remMinutes: number | null;
  awakeMinutes: number | null;
  start: string | null;
  end: string | null;
  /** Where the night came from: a health provider, or `manual`. */
  source: string | null;
}

/** One day's resting heart rate, in beats per minute. */
export interface CoachRestingHeartRate {
  date: string;
  bpm: number;
}

/**
 * PER-212 PR B: a coach's read of a client's Sleep and heart data (sleep
 * nights and resting heart rate).
 *
 * DANGEROUS AREA (special-category health data, UK GDPR Art 9). Every query:
 *  - takes the coach first and joins the coach's ACTIVE relationship with
 *    this client, so a coach without one reads nothing;
 *  - is masked by `sharesArea(relationship, "sleep")`, so a client who has
 *    not shared Sleep and heart data with THIS coach (or the area's release
 *    flag is off) reads nothing, whichever route calls it.
 *
 * Callers still run `resolveCoachScope` first and answer 403 `not_shared`
 * when the area is off; the SQL mask is the second lock.
 */
export class CoachSleepRepository {
  /**
   * Nights filed under a local date in [from, to], newest first. Where a day
   * has rows from several sources, the newest row wins (the self read's
   * rule, specs/20-sleep-quicklog D3).
   */
  async nights(
    trainerId: string,
    clientId: string,
    from: string,
    to: string,
  ): Promise<CoachSleepNight[]> {
    const rows = await getDb()
      .select({
        date: sleepData.sleepDate,
        durationMinutes: sleepData.durationMinutes,
        deepMinutes: sleepData.deepSleepMinutes,
        lightMinutes: sleepData.lightSleepMinutes,
        remMinutes: sleepData.remSleepMinutes,
        awakeMinutes: sleepData.awakeMinutes,
        start: sleepData.sleepStart,
        end: sleepData.sleepEnd,
        source: sleepData.dataSource,
      })
      .from(sleepData)
      .innerJoin(
        ptClientRelationships,
        and(
          eq(ptClientRelationships.clientId, sleepData.userId),
          eq(ptClientRelationships.trainerId, trainerId),
          eq(ptClientRelationships.status, "active"),
        ),
      )
      .where(
        and(
          eq(sleepData.userId, clientId),
          gte(sleepData.sleepDate, from),
          lte(sleepData.sleepDate, to),
          sharesArea(ptClientRelationships.id, "sleep"),
        ),
      )
      .orderBy(desc(sleepData.sleepDate), desc(sleepData.createdAt));

    const out: CoachSleepNight[] = [];
    const seen = new Set<string>();
    for (const r of rows) {
      // `sleep_date` is a Postgres DATE (postgres.js gives a Date).
      const date = isoDay(r.date);
      if (seen.has(date)) continue;
      seen.add(date);
      out.push({
        ...r,
        date,
        start: r.start ? r.start.toISOString() : null,
        end: r.end ? r.end.toISOString() : null,
      });
    }
    return out;
  }

  /**
   * Resting heart rate per local date in [from, to], newest first. Where a
   * day has rows from several sources, the lowest reading is kept.
   */
  async restingHeartRate(
    trainerId: string,
    clientId: string,
    from: string,
    to: string,
  ): Promise<CoachRestingHeartRate[]> {
    const rows = await getDb()
      .select({
        date: dailyActivityData.activityDate,
        bpm: dailyActivityData.restingHeartRate,
      })
      .from(dailyActivityData)
      .innerJoin(
        ptClientRelationships,
        and(
          eq(ptClientRelationships.clientId, dailyActivityData.userId),
          eq(ptClientRelationships.trainerId, trainerId),
          eq(ptClientRelationships.status, "active"),
        ),
      )
      .where(
        and(
          eq(dailyActivityData.userId, clientId),
          gte(dailyActivityData.activityDate, from),
          lte(dailyActivityData.activityDate, to),
          isNotNull(dailyActivityData.restingHeartRate),
          sharesArea(ptClientRelationships.id, "sleep"),
        ),
      )
      .orderBy(desc(dailyActivityData.activityDate));

    const byDate = new Map<string, number>();
    for (const r of rows) {
      // `activity_date` is a Postgres DATE (postgres.js gives a Date).
      const date = isoDay(r.date);
      const bpm = r.bpm as number;
      const prev = byDate.get(date);
      if (prev === undefined || bpm < prev) byDate.set(date, bpm);
    }
    return [...byDate].map(([date, bpm]) => ({ date, bpm }));
  }
}
