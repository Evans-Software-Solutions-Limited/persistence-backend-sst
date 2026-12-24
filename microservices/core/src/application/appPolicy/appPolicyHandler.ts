import Elysia, { t } from "elysia";
import { iosMinimum } from "./iosMinimum";
import { iosVersionOf } from "./phoneOs";
import { isAppVersion } from "./versions";

// Public bootstrap metadata: available before sign-in and independent of Together.
export const appPolicyHandler = new Elysia({ name: "appPolicyHandler" }).get(
  "/app-policy",
  async ({ request, set }) => {
    const configuredIos = process.env.APP_MIN_IOS_VERSION || "1.1.3";
    const androidMinimumVersion =
      process.env.APP_MIN_ANDROID_VERSION || "1.1.3";
    set.headers["cache-control"] = "no-store";
    if (!isAppVersion(configuredIos) || !isAppVersion(androidMinimumVersion)) {
      set.status = 503;
      return { error: "App version policy is unavailable" };
    }
    return {
      iosMinimumVersion: await iosMinimum(
        configuredIos,
        iosVersionOf(request.headers),
      ),
      androidMinimumVersion,
    };
  },
  {
    response: {
      200: t.Object({
        iosMinimumVersion: t.String(),
        androidMinimumVersion: t.String(),
      }),
      503: t.Object({ error: t.String() }),
    },
  },
);
