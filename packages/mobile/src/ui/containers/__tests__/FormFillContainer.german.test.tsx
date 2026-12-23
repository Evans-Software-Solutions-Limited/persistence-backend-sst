/**
 * PER-246: "Filled for you" when the language changes. The data is read once,
 * the labels follow the language, and answers are compared as numbers.
 */
import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AthleteFormRequest } from "@/domain/models/athleteForms";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { FormFillContainer } from "../FormFillContainer";

jest.mock("@/lib/sentry", () => ({ captureSyncFailure: jest.fn() }));
jest.mock("expo-crypto", () => {
  let n = 0;
  return { randomUUID: () => `uuid-${++n}` };
});
jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: "jpeg" },
}));
jest.mock("@/ui/hooks/formPhotoPicker", () => ({ pickFormPhoto: jest.fn() }));
jest.mock("@/ui/hooks/useProgressPhotoCapture", () => ({
  useProgressPhotoCapture: () => ({ capture: jest.fn() }),
}));
jest.mock("expo-router", () => {
  const router = { back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
  return {
    useRouter: () => router,
    useLocalSearchParams: () => ({ id: "req-1" }),
  };
});

const USER = "athlete-1";
const ago = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();

const REQUEST: AthleteFormRequest = {
  id: "req-1",
  formId: "f",
  title: "Weekly check-in",
  description: null,
  coach: { id: "ellie", name: "Ellie Hart" },
  trigger: "weekly",
  periodKey: "p",
  sentAt: "2026-11-23T09:00:00Z",
  dueAt: null,
  closesAt: null,
  status: "pending",
  late: false,
  version: {
    id: "v",
    version: 1,
    questions: [
      { id: "win", type: "short_text", prompt: "Biggest win", required: false },
      {
        id: "weight",
        type: "number",
        prompt: "Weight",
        required: false,
        unit: "kg",
        prefill: "weight",
      },
      {
        id: "sessions",
        type: "number",
        prompt: "Sessions done",
        required: false,
        prefill: "sessions_done",
      },
    ],
  },
};

let fetchMock: jest.Mock;

function phone(): InMemoryStorageAdapter {
  const storage = new InMemoryStorageAdapter();
  storage.cacheFormRequests(USER, { requests: [REQUEST], asOf: "a" });
  storage.markTrainingLogSince(USER, ago(60));
  storage.saveTrainingLogEntry(USER, {
    id: "s1",
    userId: USER,
    workoutId: null,
    name: "Upper A",
    status: "completed",
    startedAt: ago(1),
    completedAt: ago(1),
    exercises: [],
    notes: null,
  });
  storage.cacheBodyTrend(USER, [
    {
      date: ago(2).slice(0, 10),
      measuredAt: ago(2),
      weightKg: 82.4,
      bodyFat: null,
    },
  ]);
  return storage;
}

async function open(storage: InMemoryStorageAdapter) {
  const api = new InMemoryApiAdapter();
  api.formRequests = { requests: [REQUEST], asOf: "a" };
  const session = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const adapters = {
    api,
    storage,
    netInfo: new InMemoryNetInfoAdapter(false),
    health: {},
    notifications: {},
    auth: {
      getSession: async () => ok(session),
      onAuthStateChange: (cb: (s: typeof session) => void) => {
        cb(session);
        return () => {};
      },
      getAccessToken: async () => "t",
    },
  } as unknown as Adapters;
  const view = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <FormFillContainer />
    </AdapterProvider>,
  );
  await act(async () => {});
  return view;
}

const local = (storage: InMemoryStorageAdapter) =>
  storage.getLocalFormStates(USER).find((l) => l.requestId === "req-1");

async function sent(storage: InMemoryStorageAdapter) {
  await waitFor(() => expect(local(storage)?.sentAt).not.toBeNull());
  const call = fetchMock.mock.calls.find((c) =>
    String(c[0]).includes("/users/me/form-requests/req-1/response"),
  );
  return JSON.parse(call![1].body);
}

beforeEach(() => {
  fetchMock = jest.fn(async () => ({
    ok: true,
    status: 201,
    text: async () => "{}",
    json: async () => ({ data: {} }),
  }));
  (globalThis as Record<string, unknown>).fetch = fetchMock;
});
afterEach(() => setCurrentLanguage("en"));

describe("Filled for you, when the language changes", () => {
  it("keeps the answers in an open form and changes the labels", async () => {
    const storage = phone();
    const logReads = jest.spyOn(storage, "getTrainingLog");
    const view = await open(storage);
    expect(view.getByText("82.4 kg · from Body")).toBeTruthy();
    expect(view.getByText("1 session · from Train")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("form-fill-answer-0-text"), "PR");
    fireEvent.changeText(view.getByTestId("form-fill-answer-2-number"), "4");
    await waitFor(() => expect(local(storage)?.answers.q2).toBe("4"));
    const reads = logReads.mock.calls.length;

    await act(async () => setCurrentLanguage("de"));
    expect(view.getByText("82,4 kg · aus Körper")).toBeTruthy();
    expect(view.getByTestId("form-fill-answer-0-text").props.value).toBe("PR");
    expect(view.getByTestId("form-fill-answer-2-number").props.value).toBe("4");
    expect(view.queryByTestId("form-fill-prefill-note-2")).toBeNull();
    expect(logReads.mock.calls.length).toBe(reads);

    fireEvent.press(view.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(await sent(storage)).toEqual({
      answers: { win: "PR", weight: 82.4, sessions: 4 },
      prefilled: ["weight"],
    });
  });

  it("still knows a draft saved in English was filled in", async () => {
    const storage = phone();
    const first = await open(storage);
    fireEvent.changeText(first.getByTestId("form-fill-answer-0-text"), "PR");
    await waitFor(() => expect(local(storage)?.answers.q1).toBe("82.4"));
    first.unmount();

    setCurrentLanguage("de");
    const view = await open(storage);
    expect(view.getByText("82,4 kg · aus Körper")).toBeTruthy();
    expect(view.getByText("1 Einheit · aus Training")).toBeTruthy();
    expect(view.getByTestId("form-fill-prefill-note-1").props.children).toBe(
      "Für dich ausgefüllt · aus Körper",
    );

    fireEvent.press(view.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(await sent(storage)).toEqual({
      answers: { win: "PR", weight: 82.4, sessions: 1 },
      prefilled: ["weight", "sessions"],
    });
  });

  it("a retyped weight is a new answer, as before", async () => {
    const storage = phone();
    const view = await open(storage);
    fireEvent.changeText(
      view.getByTestId("form-fill-answer-1-number"),
      "82.40",
    );
    await act(async () => {});
    expect(view.queryByTestId("form-fill-prefill-note-1")).toBeNull();
    fireEvent.press(view.getByTestId("form-fill-send"));
    await act(async () => {});
    expect((await sent(storage)).prefilled).toEqual(["sessions"]);
  });

  it("fills in with a comma in German, and sends the same number", async () => {
    setCurrentLanguage("de");
    const storage = phone();
    const view = await open(storage);
    expect(view.getByTestId("form-fill-answer-1-number").props.value).toBe(
      "82,4",
    );
    fireEvent.press(view.getByTestId("form-fill-send"));
    await act(async () => {});
    expect((await sent(storage)).answers.weight).toBe(82.4);
  });

  /** "10,000" sessions and "1.125" kg typed in English, saved as a draft. */
  async function englishDraft() {
    const storage = phone();
    const view = await open(storage);
    fireEvent.changeText(view.getByTestId("form-fill-answer-0-text"), "10,000");
    fireEvent.changeText(
      view.getByTestId("form-fill-answer-1-number"),
      "1.125",
    );
    fireEvent.changeText(
      view.getByTestId("form-fill-answer-2-number"),
      "10,000",
    );
    await waitFor(() =>
      expect(local(storage)?.answers).toEqual({
        q0: "10,000",
        q1: "1.125",
        q2: "10,000",
      }),
    );
    return { storage, view };
  }
  const shown = (view: Awaited<ReturnType<typeof open>>) => [
    view.getByTestId("form-fill-answer-0-text").props.value,
    view.getByTestId("form-fill-answer-1-number").props.value,
    view.getByTestId("form-fill-answer-2-number").props.value,
  ];
  const TYPED = { win: "10,000", weight: 1.125, sessions: 10000 };

  it("reopens an English draft in German with the same numbers, and back", async () => {
    const { storage, view } = await englishDraft();
    expect(local(storage)?.language).toBe("en");
    view.unmount();

    setCurrentLanguage("de");
    const german = await open(storage);
    expect(shown(german)).toEqual(["10,000", "1,125", "10000"]);
    // An edit saves the draft in German.
    fireEvent.changeText(
      german.getByTestId("form-fill-answer-2-number"),
      "10.000",
    );
    await waitFor(() => expect(local(storage)?.language).toBe("de"));
    expect(local(storage)?.answers.q1).toBe("1,125");
    german.unmount();

    setCurrentLanguage("en");
    const back = await open(storage);
    expect(shown(back)).toEqual(["10,000", "1.125", "10000"]);
    fireEvent.press(back.getByTestId("form-fill-send"));
    await act(async () => {});
    expect((await sent(storage)).answers).toEqual(TYPED);
  });

  it("keeps the numbers when the language changes in an open form, and back", async () => {
    const { storage, view } = await englishDraft();
    await act(async () => setCurrentLanguage("de"));
    expect(shown(view)).toEqual(["10,000", "1,125", "10000"]);
    await waitFor(() => expect(local(storage)?.language).toBe("de"));
    await act(async () => setCurrentLanguage("en"));
    expect(shown(view)).toEqual(["10,000", "1.125", "10000"]);
    await act(async () => setCurrentLanguage("de"));
    fireEvent.press(view.getByTestId("form-fill-send"));
    await act(async () => {});
    expect((await sent(storage)).answers).toEqual(TYPED);
  });

  it("reads a draft with no language as English", async () => {
    const { storage, view } = await englishDraft();
    view.unmount();
    const { language: _language, ...old } = local(storage)!;
    storage.saveLocalFormState(USER, old);

    setCurrentLanguage("de");
    const german = await open(storage);
    expect(shown(german)).toEqual(["10,000", "1,125", "10000"]);
    fireEvent.press(german.getByTestId("form-fill-send"));
    await act(async () => {});
    expect((await sent(storage)).answers).toEqual(TYPED);
  });

  it("doesn't save a draft of an untouched form", async () => {
    const storage = phone();
    const view = await open(storage);
    await act(async () => setCurrentLanguage("de"));
    expect(shown(view)[1]).toBe("82,4");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(local(storage)).toBeUndefined();
  });
});
