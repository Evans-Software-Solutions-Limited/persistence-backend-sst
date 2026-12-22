import {
  fakeApi,
  ok,
  refuse,
  waitingRow,
  WORKOUT,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { useOnePhoneWaitingStore } from "../one-phone-waiting";
import { usePartnerRequests } from "../partner-requests";

const store = () => useOnePhoneWaitingStore.getState();
beforeEach(() => store().reset());

it("holds one account's list, and drops it for the next account", async () => {
  await store().load("a", fakeApi());
  expect(store().items).toHaveLength(1);
  const slow = fakeApi();
  let answer!: (v: unknown) => void;
  slow.waiting.mockReturnValue(new Promise((r) => (answer = r)) as never);
  const loading = store().load("b", slow);
  expect(store()).toMatchObject({ userId: "b", items: [] });
  answer(ok([]));
  await loading;
  expect(store().items).toEqual([]);
});

it("ignores a late answer for an account that has gone", async () => {
  const api = fakeApi();
  let answer!: (v: unknown) => void;
  api.waiting.mockReturnValue(new Promise((r) => (answer = r)) as never);
  const loading = store().load("a", api);
  store().reset();
  answer(ok([waitingRow()]));
  await loading;
  expect(store()).toMatchObject({ userId: null, items: [] });
});

it("keeps the list when a read fails", async () => {
  const api = fakeApi();
  await store().load("a", api);
  api.waiting.mockResolvedValue(refuse(undefined, "network"));
  await store().load("a", api);
  expect(store().items).toHaveLength(1);
});

it("never brings back a settled workout from a read already in flight", async () => {
  const api = fakeApi();
  await store().load("a", api);
  const loading = store().load("a", api);
  store().settle("b", WORKOUT);
  expect(store().items).toHaveLength(1);
  store().settle("a", WORKOUT);
  await loading;
  expect(store().items).toEqual([]);
});

it("tells the partner list a request was answered", () => {
  const before = usePartnerRequests.getState().revision;
  usePartnerRequests.getState().answered();
  expect(usePartnerRequests.getState().revision).toBe(before + 1);
});
