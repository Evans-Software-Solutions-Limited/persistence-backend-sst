/**
 * SST adapter — the language on every call that answers with exercise names
 * (PER-246). English requests must stay exactly as installed versions send
 * them.
 */

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiUrl: "http://test.local" } } },
}));

// eslint-disable-next-line import/first
import { setCurrentLanguage } from "@persistence/i18n";
// eslint-disable-next-line import/first
import { langQuery } from "@/adapters/api/langParam";
// eslint-disable-next-line import/first
import { SSTApiAdapter } from "@/adapters/api/sst-api.adapter";

const scope = globalThis as unknown as { fetch: unknown };
const originalFetch = scope.fetch;
afterEach(() => {
  scope.fetch = originalFetch;
  setCurrentLanguage("en");
});

const ID = "11111111-1111-4111-8111-111111111111";
type Call = (api: SSTApiAdapter) => Promise<unknown> | undefined;
const any = {} as never;

const calls: [string, Call][] = [
  ["workouts", (a) => a.getWorkouts()],
  ["workout", (a) => a.getWorkout(ID)],
  ["create workout", (a) => a.createWorkout(any)],
  ["update workout", (a) => a.updateWorkout(ID, any)],
  ["loadout preview", (a) => a.previewLoadout(ID, any)],
  ["variation", (a) => a.createWorkoutVariation(ID, any)],
  ["session summary", (a) => a.getSession(ID, { summary: true })],
  ["record session", (a) => a.recordSession(any)],
  ["dashboard", (a) => a.getDashboard()],
  ["home", (a) => a.getHome()],
  ["bootstrap", (a) => a.getBootstrap({ include: ["home"] })],
  ["records", (a) => a.getRecentPRs(20)],
  ["muscle volume", (a) => a.getMuscleVolume(7)],
  ["history month", (a) => a.getHistoryMonth("2026-12")],
  ["history day", (a) => a.getHistoryDay("2026-12-01")],
  ["recap", (a) => a.getRecap("month" as never)],
  ["substitutes", (a) => a.getExerciseSubstitutes(any)],
  ["client", (a) => a.getClientDetail(ID)],
  ["notifications", (a) => a.getCoachNotifications()],
  ["training review", (a) => a.getCoachClientTrainingReview(ID)],
  ["training week", (a) => a.getCoachClientTrainingWeek(ID)],
  ["practice", (a) => a.getCoachPractice()],
  ["Together", (a) => a.togetherCloud?.snapshot(ID)],
  ["Together preview", (a) => a.togetherCloud?.preview({ code: "ABC123" })],
  ["friends training now", (a) => a.togetherCloud?.friends()],
  ["sent workout", (a) => a.onePhone?.read(ID)],
];

async function requested(call: Call) {
  const seen: { url: string; init: unknown }[] = [];
  scope.fetch = jest.fn(async (url: unknown, init: RequestInit) => {
    seen.push({
      url: String(url),
      init: { method: init.method, body: init.body },
    });
    return new Response(JSON.stringify({ data: null }), { status: 500 });
  });
  await Promise.resolve(call(new SSTApiAdapter())).catch(() => undefined);
  expect(seen.length).toBeGreaterThan(0);
  return seen[0]!;
}

it.each(calls)("%s: German adds only the language", async (_name, call) => {
  const english = await requested(call);
  expect(english.url).not.toContain("lang");
  setCurrentLanguage("de");
  const german = await requested(call);
  const url = new URL(german.url);
  expect(url.searchParams.getAll("lang")).toEqual(["de"]);
  url.searchParams.delete("lang");
  expect(url.href).toBe(new URL(english.url).href);
  expect(german.init).toEqual(english.init);
});

it("a full session read, which has no names to translate, is unchanged", async () => {
  setCurrentLanguage("de");
  const { url } = await requested((a) => a.getSession(ID));
  expect(url).not.toContain("lang");
});

it("gives the same as the end of an address", () => {
  expect(langQuery()).toBe("");
  setCurrentLanguage("de");
  expect(langQuery()).toBe("?lang=de");
});
