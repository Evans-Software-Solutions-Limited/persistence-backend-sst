import Elysia, { t } from "elysia";
import { iosMinimum } from "./iosMinimum";
import { iosVersionOf } from "./phoneOs";
import { setMinimums } from "./setMinimums";
import { BUILT_IN_MINIMUM } from "./versions";

// Public bootstrap metadata: available before sign-in and independent of Together.
export const appPolicyHandler = new Elysia({ name: "appPolicyHandler" }).get(
  "/app-policy",
  async ({ request, set }) => {
    set.headers["cache-control"] = "no-store";
    const { ios, android } = await setMinimums();
    return {
      iosMinimumVersion: await iosMinimum(ios, iosVersionOf(request.headers)),
      androidMinimumVersion: android ?? BUILT_IN_MINIMUM,
    };
  },
  {
    response: {
      200: t.Object({
        iosMinimumVersion: t.String(),
        androidMinimumVersion: t.String(),
      }),
    },
  },
);
