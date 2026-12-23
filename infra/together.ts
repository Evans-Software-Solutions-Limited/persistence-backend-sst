import {
  databaseUrl,
  sentryDsn,
  togetherTokenSecret,
  togetherOfflineAuthority,
  geoapifyApiKey,
  expoAccessToken,
} from "./secrets";
import { supabaseUrl } from "./domains";
import { togetherEnabledForDeployment } from "./togetherFlag";
import { languageEnvironment } from "./languageFlag";

// Enabled for release. Explicit false remains an operational rollback switch.
const enabled = togetherEnabledForDeployment(process.env.TOGETHER_ENABLED);
export const togetherSocket = enabled
  ? new sst.aws.ApiGatewayWebSocket("TogetherSocket", {
      accessLog: { retention: "1 week" },
      transform: {
        stage: {
          defaultRouteSettings: {
            throttlingBurstLimit: 50,
            throttlingRateLimit: 25,
          },
        },
      },
    })
  : undefined;
export const togetherDlq = enabled
  ? new sst.aws.Queue("TogetherRecoveryDlq")
  : undefined;
export const togetherQueue = enabled
  ? new sst.aws.Queue("TogetherRecoveryQueue", {
      visibilityTimeout: "3 minutes",
      dlq: { queue: togetherDlq!.arn, retry: 5 },
    })
  : undefined;
export const togetherEnvironment = {
  TOGETHER_ENABLED: enabled ? "true" : "false",
  TOGETHER_DISCOVERY_ENABLED:
    enabled && process.env.TOGETHER_DISCOVERY_ENABLED === "true"
      ? "true"
      : "false",
  TOGETHER_WEBSOCKET_URL: togetherSocket?.url ?? "",
  TOGETHER_MANAGEMENT_ENDPOINT: togetherSocket?.managementEndpoint ?? "",
  TOGETHER_QUEUE_URL: togetherQueue?.url ?? "",
  TOGETHER_TOKEN_SECRET: togetherTokenSecret.value,
  TOGETHER_OFFLINE_AUTHORITY: togetherOfflineAuthority.value,
  GEOAPIFY_API_KEY: geoapifyApiKey.value,
};
const environment = {
  DATABASE_URL: databaseUrl.value,
  SUPABASE_URL: supabaseUrl,
  SENTRY_DSN: sentryDsn.value,
  ...togetherEnvironment,
};
if (togetherSocket) {
  // Ticket consumed transactionally during $connect. HTTP JWT is required to mint it.
  for (const route of ["$connect", "$disconnect", "$default"]) {
    togetherSocket.route(route, {
      handler: "microservices/core/src/togetherSocket.handler",
      timeout: "20 seconds",
      environment,
    });
  }
}
export const togetherWorker =
  togetherQueue && togetherSocket
    ? togetherQueue.subscribe(
        {
          handler: "microservices/core/src/togetherWorker.handler",
          timeout: "120 seconds",
          environment,
          link: [togetherSocket, togetherQueue],
        },
        {
          batch: { size: 1 },
          transform: {
            eventSourceMapping: { scalingConfig: { maximumConcurrency: 2 } },
          },
        },
      )
    : undefined;
// This sweep is a recovery backstop; SQS wakes dispatch promptly after commit.
export const togetherRecoveryCron =
  togetherQueue && togetherSocket
    ? new sst.aws.Cron("TogetherRecoverySweep", {
        schedule: "rate(1 minute)",
        job: {
          handler: "microservices/core/src/togetherWorker.handler",
          timeout: "120 seconds",
          environment,
          link: [togetherSocket, togetherQueue],
        },
      })
    : undefined;
/**
 * One-phone partner workouts (PER-253): reminders at about 24 hours and a few
 * hours before removal, and removal at 2 days. Reads already treat a workout
 * past its time as expired, so a late run never lets one be saved.
 */
export const sentWorkoutCron = enabled
  ? new sst.aws.Cron("SentWorkoutSweep", {
      schedule: "rate(15 minutes)",
      job: {
        handler: "microservices/core/src/sentWorkoutCron.handler",
        timeout: "120 seconds",
        environment: {
          ...languageEnvironment($app.stage),
          DATABASE_URL: databaseUrl.value,
          TOGETHER_ENABLED: "true",
          // Same binding as the API route, so reminder pushes work with Expo
          // Enhanced Security on.
          EXPO_ACCESS_TOKEN: expoAccessToken.value,
          SENTRY_DSN: sentryDsn.value,
        },
      },
    })
  : undefined;
