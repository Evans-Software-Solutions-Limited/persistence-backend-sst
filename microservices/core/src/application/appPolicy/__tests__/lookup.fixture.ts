/**
 * The parts of Apple's lookup answer we read, made by hand: Apple's archived
 * documentation doesn't show an app's full answer, and nothing here has been
 * compared with the live endpoint.
 */
export const lookup = (over: Record<string, unknown> = {}) => ({
  resultCount: 1,
  results: [
    {
      wrapperType: "software",
      kind: "software",
      trackId: 6755091280,
      bundleId: "com.bradleyevans96.persistence",
      version: "1.4.0",
      minimumOsVersion: "16.4",
      releaseDate: "2026-02-01T08:00:00Z",
      currentVersionReleaseDate: "2026-12-20T08:00:00Z",
      ...over,
    },
  ],
});
