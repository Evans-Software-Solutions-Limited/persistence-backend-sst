import { TogetherSdkErrorLog } from "../sdkErrors";

const event = (data?: Record<string, unknown>) =>
  ({ type: "log", message: "connection failed", data }) as never;

it("keeps only log lines that carry an SDK domain and code, with their transport", () => {
  const log = new TogetherSdkErrorLog();
  log.observe("lan", event());
  log.observe("lan", event({ endpointId: "e" }));
  log.observe("lan", event({ domain: "NWError.posix" }));
  log.observe("lan", event({ domain: 1, errorCode: 1 }));
  expect(log.recent()).toEqual([]);
  log.observe("lan", event({ domain: "NWError.posix", errorCode: 61 }));
  log.observe(
    "lan",
    event({ domain: "java.net", errorCode: "ConnectException" }),
  );
  expect(log.recent()).toEqual([
    { transport: "lan", domain: "NWError.posix", code: 61 },
    { transport: "lan", domain: "java.net", code: "ConnectException" },
  ]);
  log.clear();
  expect(log.recent()).toEqual([]);
});

it("holds the latest six, and a caller cannot change what it holds", () => {
  const log = new TogetherSdkErrorLog();
  for (let i = 0; i < 9; i++)
    log.observe("nearby", event({ domain: "d", errorCode: i }));
  expect(log.recent().map((e) => e.code)).toEqual([3, 4, 5, 6, 7, 8]);
  (log.recent() as unknown[]).length = 0;
  expect(log.recent()).toHaveLength(6);
});
