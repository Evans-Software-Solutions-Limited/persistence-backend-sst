/**
 * PER-164: whether each new App Store version becomes the minimum for iPhones.
 * Production only, and on by default there. Set the `APP_MIN_IOS_FROM_APP_STORE`
 * GitHub variable to `false` and deploy to turn it off; `APP_MIN_IOS_VERSION`
 * then decides alone, as it always does on other stages. A typo fails the deploy.
 */
export function appStoreMinimumEnvironment(
  stage: string,
  value: string | undefined,
): { APP_MIN_IOS_FROM_APP_STORE: "" | "1" } {
  switch ((value ?? "").trim().toLowerCase()) {
    case "":
    case "true":
    case "1":
    case "on":
      return { APP_MIN_IOS_FROM_APP_STORE: stage === "production" ? "1" : "" };
    case "false":
    case "0":
    case "off":
      return { APP_MIN_IOS_FROM_APP_STORE: "" };
    default:
      throw new Error(
        "APP_MIN_IOS_FROM_APP_STORE must be true/false, 1/0, or on/off",
      );
  }
}
