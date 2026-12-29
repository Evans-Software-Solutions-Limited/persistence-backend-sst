/** The staging site opens the staging app; every other host, the store app. */
export function appFor(hostname: string) {
  return hostname.startsWith("staging.")
    ? {
        scheme: "persistencemobile-staging",
        androidPackage: "com.bradleyevans96.persistence.staging",
      }
    : {
        scheme: "persistencemobile",
        androidPackage: "com.bradleyevans96.persistence",
      };
}
