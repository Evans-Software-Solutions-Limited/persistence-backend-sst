import { setCurrentLanguage } from "@persistence/i18n";
import { act, renderHook } from "@testing-library/react-native";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { useFuelProfileEditor } from "../useFuelProfileEditor";
import type { ProfilePageData } from "@/domain/models/profilePage";
import { localDayISO } from "@/shared/utils";

let mockStorage: InMemoryStorageAdapter;
let mockSession: { userId: string } | null = { userId: "user-1" };
jest.mock("../useAdapters", () => ({
  useAdapters: () => ({ storage: mockStorage, auth: {} }),
}));
jest.mock("../useAuth", () => ({ useAuth: () => ({ session: mockSession }) }));
jest.mock("@/adapters/api", () => ({
  getApiBaseUrl: () => "https://example.test",
}));
jest.mock("@/application/commands/sync.command", () => ({
  processSyncQueue: jest.fn(async () => {
    throw new Error("offline");
  }),
}));

const profile = {
  dateOfBirth: "1990-01-01",
  gender: "male" as const,
  heightCm: 178,
  heightUnit: "cm" as const,
  weightUnit: "kg" as const,
};
const init = (overrides = {}) =>
  renderHook(() => useFuelProfileEditor({ ...profile, ...overrides }, 80));

beforeEach(() => {
  mockStorage = new InMemoryStorageAdapter();
  mockSession = { userId: "user-1" };
  mockStorage.cacheProfilePage("user-1", {
    profile: { ...profile, id: "user-1" },
  } as ProfilePageData);
});

it("saves DOB into the offline profile cache and queue, immediately updating age's source", async () => {
  const { result } = init();
  act(() => result.current.open("age"));
  expect(result.current.editor?.value).toBe("1990-01-01");
  act(() => result.current.change("1995-04-12"));
  await act(async () => result.current.save());
  expect(result.current.profile?.dateOfBirth).toBe("1995-04-12");
  expect(result.current.editor).toBeNull();
  expect(
    mockStorage.getCachedProfilePage("user-1")?.payload.profile.dateOfBirth,
  ).toBe("1995-04-12");
  expect(JSON.parse(mockStorage.getUncompletedMutations()[0].payload)).toEqual({
    dateOfBirth: "1995-04-12",
  });
});

it.each(["", "bad", "2000-02-30", "2999-01-01", localDayISO()])(
  "rejects DOB %s before queueing",
  (value) => {
    const { result } = init();
    act(() => result.current.open("age"));
    act(() => result.current.change(value));
    act(() => result.current.save());
    expect(result.current.editor?.error).toMatch(/date of birth/);
    expect(mockStorage.getUncompletedMutations()).toHaveLength(0);
  },
);

it.each(["male", "female", "other"])(
  "persists %s without resetting other accepted changes",
  async (value) => {
    const { result } = init({ gender: null });
    act(() => result.current.open("height"));
    act(() => result.current.change("180"));
    await act(async () => result.current.save());
    act(() => result.current.open("gender"));
    expect(result.current.editor?.value).toBe("");
    act(() => result.current.change(value));
    await act(async () => result.current.save());
    expect(result.current.profile).toMatchObject({
      gender: value,
      heightCm: 180,
    });
    expect(
      JSON.parse(mockStorage.getUncompletedMutations()[0].payload),
    ).toEqual({ gender: value, heightCm: 180 });
  },
);

it("rejects an unselected sex and lets cancellation discard the input", () => {
  const { result } = init({ gender: null });
  act(() => result.current.open("gender"));
  act(() => result.current.save());
  expect(result.current.editor?.error).toMatch(/Choose a sex/);
  act(() => result.current.change("female"));
  expect(result.current.editor?.error).toBeNull();
  act(() => result.current.close());
  expect(result.current.profile?.gender).toBeNull();
  expect(mockStorage.getUncompletedMutations()).toHaveLength(0);
});

it.each(["", "NaN", "Infinity", "0", "-1", "40", "300"])(
  "rejects invalid height %s",
  (value) => {
    const { result } = init();
    act(() => result.current.open("height"));
    act(() => result.current.change(value));
    act(() => result.current.save());
    expect(result.current.editor?.error).toBeTruthy();
    expect(mockStorage.getUncompletedMutations()).toHaveLength(0);
  },
);

it("converts feet/inches to centimetres and pre-fills in profile units", async () => {
  const { result } = init({ heightUnit: "ftin" });
  act(() => result.current.open("height"));
  expect(result.current.editor).toMatchObject({
    value: "5",
    inches: "10.08",
  });
  act(() => result.current.change("6"));
  act(() => result.current.change("1", true));
  await act(async () => result.current.save());
  expect(result.current.profile?.heightCm).toBeCloseTo(185.42);
});

it.each([
  ["5.5", "0"],
  ["5", "12"],
  ["5", "-1"],
  ["5", "NaN"],
  ["5", ""],
])("rejects invalid imperial height %s/%s", (feet, inches) => {
  const { result } = init({ heightUnit: "ftin" });
  act(() => result.current.open("height"));
  act(() => result.current.change(feet));
  act(() => result.current.change(inches, true));
  act(() => result.current.save());
  expect(result.current.editor?.error).toMatch(/valid height/);
  expect(mockStorage.getUncompletedMutations()).toHaveLength(0);
});

it.each(["kg", "lb"] as const)(
  "logs today's weight in %s through the measurement queue",
  async (weightUnit) => {
    const { result } = init({ weightUnit });
    act(() => result.current.open("weight"));
    expect(result.current.editor?.value).toBe(
      weightUnit === "kg" ? "80" : "176.4",
    );
    act(() => result.current.change("100"));
    await act(async () => result.current.save());
    const expected = weightUnit === "kg" ? 100 : 45.359237;
    expect(result.current.weightKg).toBeCloseTo(expected);
    expect(mockStorage.getCachedBodyTrend("user-1")[0].weightKg).toBeCloseTo(
      expected,
    );
    expect(mockStorage.getUncompletedMutations()[0]).toMatchObject({
      endpoint: "/measurements",
      entityId: localDayISO(),
    });
  },
);

it("rejects out-of-range weight without an optimistic update", () => {
  const { result } = init();
  act(() => result.current.open("weight"));
  act(() => result.current.change("1000"));
  act(() => result.current.save());
  expect(result.current.editor?.error).toMatch(/realistic weight/);
  expect(result.current.weightKg).toBe(80);
});

it("handles missing profile fields, unavailable profile and no session", () => {
  const { result, rerender } = renderHook(
    ({ available }) =>
      useFuelProfileEditor(
        available ? { ...profile, dateOfBirth: null, heightCm: null } : null,
        null,
      ),
    { initialProps: { available: true } },
  );
  for (const field of ["age", "height", "weight"] as const) {
    act(() => result.current.open(field));
    expect(result.current.editor?.value).toBe("");
  }
  rerender({ available: false });
  act(() => result.current.save());
  expect(result.current.editor?.error).toMatch(/profile is still loading/);
  mockSession = null;
  rerender({ available: true });
  act(() => result.current.save());
  expect(mockStorage.getUncompletedMutations()).toHaveLength(0);
});

it("retains form input on storage failure", () => {
  const { result } = init();
  jest.spyOn(mockStorage, "enqueueMutation").mockImplementation(() => {
    throw new Error("disk");
  });
  act(() => result.current.open("weight"));
  act(() => result.current.change("75"));
  act(() => result.current.save());
  expect(result.current.editor).toMatchObject({
    value: "75",
    error: "Couldn't save your details. Please try again.",
  });
});

it("does not apply one account's accepted edits to another", async () => {
  const { result, rerender } = init();
  act(() => result.current.open("height"));
  act(() => result.current.change("180"));
  await act(async () => result.current.save());
  mockSession = { userId: "user-2" };
  rerender({});
  expect(result.current.profile?.heightCm).toBe(178);
  act(() => result.current.close());
  act(() => result.current.change("unused"));
  act(() => result.current.save());
  expect(result.current.editor).toBeNull();
});

it.each([
  ["cm", "180", "", 180],
  ["in", "70", "", 177.8],
  ["mcm", "1", "80", 180],
  ["ftin", "5", "10", 177.8],
] as const)(
  "saves %s entry in canonical centimetres",
  async (format, value, secondary, cm) => {
    const { result } = init();
    act(() => result.current.open("height"));
    act(() => result.current.changeHeightFormat(format));
    act(() => result.current.change(value));
    if (secondary) act(() => result.current.change(secondary, true));
    await act(async () => result.current.save());
    expect(result.current.profile?.heightCm).toBeCloseTo(cm, 8);
    expect(
      JSON.parse(mockStorage.getUncompletedMutations()[0].payload).heightCm,
    ).toBeCloseTo(cm, 8);
  },
);
it("switches formats repeatedly without rounding the stored height", async () => {
  const { result } = init({ heightCm: 178.123456 });
  act(() => result.current.open("height"));
  for (let i = 0; i < 5; i++)
    for (const mode of ["ftin", "mcm", "in", "cm"] as const)
      act(() => result.current.changeHeightFormat(mode));
  await act(async () => result.current.save());
  expect(result.current.profile?.heightCm).toBe(178.123456);
});
it("keeps an invalid draft editable rather than switching to an old height", () => {
  const { result } = init();
  act(() => result.current.open("height"));
  act(() => result.current.change("bad"));
  act(() => result.current.changeHeightFormat("in"));
  expect(result.current.editor).toMatchObject({
    value: "bad",
    heightFormat: "cm",
  });
  expect(result.current.editor?.error).toMatch(/valid height/);
  expect(mockStorage.getUncompletedMutations()).toHaveLength(0);
});

it("in German, saving an untouched weight keeps its decimals (PER-246)", async () => {
  setCurrentLanguage("de");
  try {
    const { result } = renderHook(() => useFuelProfileEditor(profile, 81.125));
    act(() => result.current.open("weight"));
    expect(result.current.editor?.value).toBe("81,125");
    await act(async () => result.current.save());
    expect(result.current.editor).toBeNull();
    expect(result.current.weightKg).toBe(81.125);
  } finally {
    act(() => setCurrentLanguage("en"));
  }
});

describe.each([
  ["en", "de"],
  ["de", "en"],
] as const)(
  "the language changes from %s to %s with the editor open",
  (from, to) => {
    beforeEach(() => setCurrentLanguage(from));
    afterEach(() => act(() => setCurrentLanguage("en")));
    const text = (language: string, value: string) =>
      language === "de" ? value.replace(".", ",") : value;

    it("saves the same weight", async () => {
      const { result } = renderHook(() =>
        useFuelProfileEditor(profile, 81.125),
      );
      act(() => result.current.open("weight"));
      expect(result.current.editor?.value).toBe(text(from, "81.125"));
      act(() => setCurrentLanguage(to));
      expect(result.current.editor?.value).toBe(text(to, "81.125"));
      await act(async () => result.current.save());
      expect(result.current.weightKg).toBe(81.125);
    });

    it("keeps typed inches when feet are edited", async () => {
      const { result } = init({ heightUnit: "ftin" });
      act(() => result.current.open("height"));
      act(() => result.current.change(text(from, "1.125"), true));
      act(() => setCurrentLanguage(to));
      act(() => result.current.change("6"));
      await act(async () => result.current.save());
      expect(result.current.profile?.heightCm).toBeCloseTo(73.125 * 2.54);
    });

    it("leaves a date of birth alone", () => {
      const { result } = init();
      act(() => result.current.open("age"));
      act(() => setCurrentLanguage(to));
      expect(result.current.editor?.value).toBe("1990-01-01");
    });
  },
);
