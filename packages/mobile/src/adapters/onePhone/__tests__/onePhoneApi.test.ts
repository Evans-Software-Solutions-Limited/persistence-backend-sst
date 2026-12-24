import { createOnePhoneApi } from "../onePhoneApi";
import {
  bradley,
  HISTORY,
  SENDER,
  settledDetail,
  waitingDetail,
  waitingRow,
  WORKOUT,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";

const KEY = "99999999-9999-4999-8999-999999999999";
function setup() {
  const request = jest.fn(async (..._args: unknown[]) => ({
    ok: true as const,
    value: undefined,
  }));
  const api = createOnePhoneApi(request as never);
  const last = () =>
    request.mock.calls.at(-1) as unknown as [
      string,
      {
        method: string;
        body?: unknown;
        idempotencyKey?: string;
        validateResponse(v: unknown): boolean;
      },
    ];
  return { api, last };
}

it("sends each request as the contract has it", async () => {
  const { api, last } = setup();
  const seen = async (call: Promise<unknown>) => {
    await call;
    const [path, o] = last();
    return [o.method, path, o.idempotencyKey, o.body];
  };
  const body = {
    execution: waitingDetail().workout.execution,
    ratings: { difficultyRanking: 5, overallRpe: 5 },
  };
  const w = `/together/sent-workouts/${WORKOUT}`;
  const one = "/together/one-phone";
  expect(await seen(api.waiting())).toEqual([
    "GET",
    "/together/sent-workouts",
    undefined,
    undefined,
  ]);
  expect(await seen(api.read(WORKOUT))).toEqual([
    "GET",
    w,
    undefined,
    undefined,
  ]);
  expect(await seen(api.accept(WORKOUT, KEY, body))).toEqual([
    "POST",
    `${w}/accept`,
    KEY,
    body,
  ]);
  expect(await seen(api.decline(WORKOUT, KEY))).toEqual([
    "POST",
    `${w}/decline`,
    KEY,
    {},
  ]);
  expect((await seen(api.settings()))[1]).toBe(`${one}/settings`);
  expect(await seen(api.setPartnersCanLog(KEY, false))).toEqual([
    "PUT",
    `${one}/settings`,
    KEY,
    { partnersCanLogForMe: false },
  ]);
  expect(await seen(api.setMuted(SENDER, KEY, true))).toEqual([
    "PUT",
    `${one}/muted/${SENDER}`,
    KEY,
    { muted: true },
  ]);
  expect((await seen(api.previousNumbers()))[1]).toBe(
    `${one}/previous-numbers`,
  );
  expect(await seen(api.setPreviousNumbers(SENDER, KEY, true))).toEqual([
    "PUT",
    `${one}/previous-numbers/${SENDER}`,
    KEY,
    { allowed: true },
  ]);
});

it("accepts the contract's answers and refuses anything else", async () => {
  const { api, last } = setup();
  const check = async (call: Promise<unknown>, v: unknown) => {
    await call;
    return last()[1].validateResponse(v);
  };
  const detail = waitingDetail();
  const waiting = (v: unknown) => check(api.waiting(), v);
  expect(await waiting([waitingRow()])).toBe(true);
  expect(await waiting([{ ...waitingRow(), sender: null }])).toBe(false);
  expect(await waiting([{ ...waitingRow(), expiresAt: "soon" }])).toBe(false);
  expect(await waiting({})).toBe(false);

  const read = (v: unknown) => check(api.read(WORKOUT), v);
  expect(await read(detail)).toBe(true);
  expect(
    await read({
      ...detail,
      overlap: {
        historyId: HISTORY,
        name: null,
        startedAt: detail.startedAt,
        completedAt: detail.completedAt,
        exerciseCount: 4,
        volumeKg: 5120.5,
      },
    }),
  ).toBe(true);
  expect(await read({ ...detail, overlap: { historyId: HISTORY } })).toBe(
    false,
  );
  for (const status of ["saved", "not_saved", "expired"] as const)
    expect(await read(settledDetail(status))).toBe(true);
  // A settled workout keeps no content; a waiting one always has it.
  expect(await read({ ...detail, status: "expired" })).toBe(false);
  expect(await read({ ...detail, workout: null })).toBe(false);
  expect(await read({ ...detail, status: "lost" })).toBe(false);
  expect(
    await read({
      ...detail,
      workout: {
        ...detail.workout,
        ratings: { difficultyRanking: 11, overallRpe: null },
      },
    }),
  ).toBe(false);

  const saved = {
    id: WORKOUT,
    status: "saved",
    historyId: null,
    offerPreviousNumbers: true,
  };
  const accept = (v: unknown) =>
    check(api.accept(WORKOUT, KEY, {} as never), v);
  expect(await accept(saved)).toBe(true);
  expect(await accept({ ...saved, status: "not_saved" })).toBe(false);
  expect(await accept({ ...saved, offerPreviousNumbers: "yes" })).toBe(false);
  expect(
    await check(api.decline(WORKOUT, KEY), {
      id: WORKOUT,
      status: "not_saved",
    }),
  ).toBe(true);

  const settings = (v: unknown) => check(api.settings(), v);
  const muted = [{ person: bradley, mutedSince: "2026-12-09T12:00:00Z" }];
  expect(await settings({ partnersCanLogForMe: true, muted })).toBe(true);
  expect(await settings({ partnersCanLogForMe: true })).toBe(false);
  expect(
    await check(api.setPartnersCanLog(KEY, true), {
      partnersCanLogForMe: true,
    }),
  ).toBe(true);
  expect(
    await check(api.setMuted(SENDER, KEY, true), {
      userId: SENDER,
      muted: true,
    }),
  ).toBe(true);
  const row = {
    person: bradley,
    allowed: false,
    allowedSince: null,
    sharesWithMe: false,
  };
  expect(await check(api.previousNumbers(), [row])).toBe(true);
  expect(await check(api.previousNumbers(), [{ ...row, allowed: 1 }])).toBe(
    false,
  );
  expect(
    await check(api.setPreviousNumbers(SENDER, KEY, true), {
      userId: SENDER,
      allowed: true,
      allowedSince: "2026-12-09T12:00:00Z",
    }),
  ).toBe(true);
});

it("sends a partner's half and reads the sender's side as the contract has it", async () => {
  const { api, last } = setup();
  const body = { recipientId: SENDER } as never;
  await api.send(KEY, body);
  expect(last()).toEqual([
    "/together/sent-workouts",
    expect.objectContaining({ method: "POST", idempotencyKey: KEY, body }),
  ]);
  const waiting = {
    id: WORKOUT,
    status: "waiting",
    expiresAt: "2026-12-19T19:02:00Z",
    resolvedAt: null,
  };
  const settled = (status: string) => ({
    id: WORKOUT,
    status,
    expiresAt: null,
    resolvedAt: "2026-12-17T21:14:00Z",
  });
  const valid = (v: unknown) => last()[1].validateResponse(v);
  expect(valid(waiting)).toBe(true);
  for (const s of ["saved", "not_saved", "expired"])
    expect(valid(settled(s))).toBe(true);
  expect(valid({ ...waiting, expiresAt: null })).toBe(false);
  expect(valid({ ...settled("saved"), resolvedAt: null })).toBe(false);
  expect(valid(settled("lost"))).toBe(false);
  await api.sentStatus(WORKOUT);
  expect(last()[0]).toBe(`/together/sent-workouts/sent/${WORKOUT}`);
  expect(valid([waiting, settled("saved")])).toBe(true);
  expect(valid([1, 2, 3, 4].map(() => waiting))).toBe(false);
  await api.previousValues(SENDER, [WORKOUT]);
  expect(last()).toEqual([
    `/together/one-phone/previous-numbers/${SENDER}/values`,
    expect.objectContaining({
      method: "POST",
      body: { exerciseIds: [WORKOUT] },
    }),
  ]);
  const row = {
    exerciseId: WORKOUT,
    setNumber: 1,
    reps: 5,
    weightKg: 60.5,
    recordedAt: "2026-12-10T09:00:00Z",
  };
  expect(valid({ ownerId: SENDER, values: [row] })).toBe(true);
  // Another person's numbers never pass for theirs.
  expect(valid({ ownerId: HISTORY, values: [row] })).toBe(false);
  expect(valid({ ownerId: SENDER, values: [{ ...row, weightKg: NaN }] })).toBe(
    false,
  );
});
