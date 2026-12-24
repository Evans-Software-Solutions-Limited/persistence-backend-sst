import type {
  HealthPort,
  HealthBodyFat,
  HealthDailySteps,
  HealthPermissionStatus,
  HealthSleep,
  HealthWeight,
  HealthError,
} from "@/domain/ports/health.port";
import { fail, type Result } from "@/shared/errors";
import { t } from "@persistence/i18n";

const UNAVAILABLE: HealthError = {
  kind: "health",
  code: "unavailable",
  get message() {
    return t("account:health.error.stub");
  },
};

const NOT_DETERMINED: HealthPermissionStatus = {
  steps: "not_determined",
  calories: "not_determined",
  bodyWeight: "not_determined",
  heartRate: "not_determined",
  sleep: "not_determined",
};

/**
 * No-op health adapter. Replaced in milestone 07.
 */
export class StubHealthAdapter implements HealthPort {
  async isAvailable() {
    return false;
  }
  async requestPermissions(): Promise<
    Result<HealthPermissionStatus, HealthError>
  > {
    return fail(UNAVAILABLE);
  }
  async getPermissionStatus() {
    return NOT_DETERMINED;
  }
  async getStepsToday(): Promise<Result<number, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async getStepsLastNDays(
    _days: number,
  ): Promise<Result<readonly HealthDailySteps[], HealthError>> {
    return fail(UNAVAILABLE);
  }
  async getActiveCaloriesToday(): Promise<Result<number, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async getBasalCaloriesToday(): Promise<Result<number, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async getStandTimeTodayMinutes(): Promise<Result<number, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async getLatestBodyWeight(): Promise<
    Result<HealthWeight | null, HealthError>
  > {
    return fail(UNAVAILABLE);
  }
  async getHeartRateLatest(): Promise<Result<number | null, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async getLatestBodyFat(): Promise<Result<HealthBodyFat | null, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async writeBodyWeight(): Promise<Result<void, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async writeBodyFat(): Promise<Result<void, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async getSleepLastNight(): Promise<Result<HealthSleep | null, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async writeSleep(): Promise<Result<void, HealthError>> {
    return fail(UNAVAILABLE);
  }
  async disconnect() {}
}
