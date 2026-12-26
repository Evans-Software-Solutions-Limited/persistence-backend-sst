/**
 * PER-130 — C4f filling in a form: every question on one page, answered in
 * any order (Brad, Dec 2026), the draft saved as you go, Send queued
 * offline, photos uploaded first (needs a connection), 409 "This check-in
 * is no longer needed" and 422 errors on the questions.
 */
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { ScrollView } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type {
  AthleteFormRequest,
  LocalFormState,
} from "@/domain/models/athleteForms";
import { fail, ok } from "@/shared/errors";
import type { TranslationConsent } from "@/domain/models/translationConsent";
import { agreedOn, consentOf } from "./translationConsentKit";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { translatedQuestion } from "@/ui/components/translation/__tests__/coachTextScreens";
import { renderWithTheme, settleDelay } from "../../../../__tests__/test-utils";
import {
  CHECK_ANSWERS,
  FormFillContainer,
  PHOTOS_NEED_CONNECTION,
  PHOTO_UNREADABLE,
  SEND_FAILED,
} from "../FormFillContainer";

jest.mock("@/lib/sentry", () => ({ captureSyncFailure: jest.fn() }));
jest.mock("expo-crypto", () => {
  let n = 0;
  return { randomUUID: () => `uuid-${++n}` };
});
jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(async () => ({ uri: "file://resized.jpg" })),
  SaveFormat: { JPEG: "jpeg" },
}));
const mockPick = jest.fn<Promise<string | null>, []>();
jest.mock("@/ui/hooks/formPhotoPicker", () => ({
  pickFormPhoto: () => mockPick(),
}));
// PER-154: a progress-photos pose, as `useProgressPhotoCapture` returns it.
const mockCapture = jest.fn(async (pose: string) => ({
  pose,
  uri: `file://${pose}.jpg`,
  bytes: 1000,
  width: 1500,
  height: 2000,
}));
jest.mock("@/ui/hooks/useProgressPhotoCapture", () => ({
  useProgressPhotoCapture: () => ({ capture: mockCapture }),
}));

const mockParams: { id: string; then?: string } = { id: "req-1" };
const mockRouter = {
  back: jest.fn(),
  replace: jest.fn(),
  push: jest.fn(),
  canGoBack: jest.fn(() => true),
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));

const USER = "athlete-1";

function request(
  id: string,
  extra: Partial<AthleteFormRequest> = {},
): AthleteFormRequest {
  return {
    id,
    formId: `f-${id}`,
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
        {
          id: "energy",
          type: "scale",
          prompt: "Energy this week",
          required: true,
        },
        {
          id: "weight",
          type: "number",
          prompt: "Weight",
          required: false,
          min: 30,
          max: 300,
          unit: "kg",
          help: "Morning, before breakfast.",
        },
      ],
    },
    ...extra,
  };
}

const PHOTO_REQUEST = request("req-1", {
  version: {
    id: "v",
    version: 1,
    questions: [
      { id: "front", type: "photo", prompt: "Front photo", required: true },
    ],
  },
});

let fetchMock: jest.Mock;

function setup(opts: {
  requests?: AthleteFormRequest[];
  locals?: LocalFormState[];
  online?: boolean;
  noCache?: boolean;
  storage?: InMemoryStorageAdapter;
}) {
  const api = new InMemoryApiAdapter();
  const requests = opts.requests ?? [request("req-1")];
  api.formRequests = { requests, asOf: "a" };
  const storage = opts.storage ?? new InMemoryStorageAdapter();
  if (!opts.noCache) storage.cacheFormRequests(USER, { requests, asOf: "a" });
  for (const l of opts.locals ?? []) storage.saveLocalFormState(USER, l);
  const netInfo = new InMemoryNetInfoAdapter(opts.online ?? true);
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo,
  };
  const utils = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <FormFillContainer />
    </AdapterProvider>,
  );
  const local = () =>
    storage.getLocalFormStates(USER).find((l) => l.requestId === "req-1");
  return { api, storage, netInfo, local, ...utils };
}

beforeEach(() => {
  mockParams.id = "req-1";
  delete mockParams.then;
  for (const fn of Object.values(mockRouter)) fn.mockClear();
  mockRouter.canGoBack.mockReturnValue(true);
  mockPick.mockReset();
  fetchMock = jest.fn(async (url: string) => {
    if (url.startsWith("file://")) {
      return { ok: true, status: 200, blob: async () => ({ size: 2048 }) };
    }
    return {
      ok: true,
      status: 201,
      text: async () => "{}",
      json: async () => ({ data: {} }),
    };
  });
  (globalThis as Record<string, unknown>).fetch = fetchMock;
});

/** How long an edited draft waits before it is saved again. */
const SAVE_DELAY_MS = 400;
afterEach(() => jest.useRealTimers());

describe("offering translation above Send (PER-246, H6)", () => {
  const typed = request("req-1", {
    version: {
      id: "v",
      version: 1,
      questions: [
        { id: "a", type: "scale", prompt: "Energy", required: false },
        { id: "b", type: "long_text", prompt: "Any pain?", required: false },
      ],
    },
  });
  const withEllie = { id: "ellie", name: "Ellie Hart" };
  async function open(
    consents: TranslationConsent[],
    requests = [typed],
    online = true,
  ) {
    const storage = new InMemoryStorageAdapter();
    storage.cacheTranslationConsents(USER, consents);
    const utils = setup({ requests, storage, online });
    utils.api.translationConsents = consents;
    await act(async () => {});
    return utils;
  }
  const type = (u: ReturnType<typeof setup>, text: string) =>
    act(async () => {
      fireEvent.changeText(u.getByTestId("form-fill-answer-1-text"), text);
    });

  it("only once something is typed; agreeing is saved from the form", async () => {
    const u = await open([consentOf({ other: withEllie })]);
    expect(u.queryByTestId("translation-prompt")).toBeNull();
    fireEvent.press(u.getByTestId("form-fill-answer-0-scale-4"));
    await type(u, "12");
    expect(u.queryByTestId("translation-prompt")).toBeNull();
    await type(u, "My knee hurts");
    expect(u.getByText("Ellie reads German")).toBeTruthy();
    // No "Not now" here: sending without answering is fine.
    expect(u.queryByTestId("translation-prompt-not-now")).toBeNull();

    fireEvent.press(u.getByTestId("translation-prompt-turn-on"));
    fireEvent.press(u.getByTestId("translation-consent-checkbox"));
    await act(async () => {
      fireEvent.press(u.getByTestId("translation-consent-confirm"));
    });
    expect(u.api.translationChoices).toEqual([
      { relationshipId: "rel-1", choice: "agree", source: "form" },
    ]);
    expect(u.queryByTestId("translation-prompt")).toBeNull();
    expect(u.getByDisplayValue("My knee hurts")).toBeTruthy();
    await settleDelay(SAVE_DELAY_MS);
  });

  it("closing the sheet means Not now, and it isn't offered again", async () => {
    const u = await open([consentOf({ other: withEllie })]);
    await type(u, "My knee hurts");
    fireEvent.press(u.getByTestId("translation-prompt-turn-on"));
    await act(async () => {
      fireEvent.press(u.getByTestId("translation-consent-dismiss"));
    });
    expect(u.api.translationChoices).toEqual([]);
    expect(u.storage.getCachedTranslationConsents(USER)![0]!.state).toBe("off");
    expect(u.queryByTestId("translation-prompt")).toBeNull();
    await settleDelay(SAVE_DELAY_MS);
  });

  it("Send works without an answer", async () => {
    const u = await open([consentOf({ other: withEllie })]);
    await type(u, "My knee hurts");
    expect(u.getByTestId("translation-prompt")).toBeTruthy();
    fireEvent.press(u.getByTestId("form-fill-send"));
    await waitFor(() => expect(u.local()?.sentAt).not.toBeNull());
    expect(u.api.translationChoices).toEqual([]);
    await settleDelay(SAVE_DELAY_MS);
  });

  it.each([
    ["switched off", []],
    ["already answered", [consentOf({ other: withEllie, state: "off" })]],
    ["already on", [agreedOn({ other: withEllie })]],
    ["another coach", [consentOf()]],
  ])("isn't offered when %s", async (_why, consents) => {
    const u = await open(consents);
    await type(u, "My knee hurts");
    expect(u.queryByTestId("translation-prompt")).toBeNull();
    await settleDelay(SAVE_DELAY_MS);
  });

  it("doesn't even ask for a form nobody can type in", async () => {
    const u = await open([consentOf({ other: withEllie })], [request("req-1")]);
    expect(u.api.translationConsentsCalls).toBe(0);
  });
});

describe("FormFillContainer (C4f)", () => {
  it("one page: every question shows, and they can be answered in any order", async () => {
    jest.useFakeTimers();
    const utils = setup({});
    await act(async () => {});
    expect(utils.getByText("Weekly check-in · 0 of 2 answered")).toBeTruthy();
    expect(utils.getByText("Energy this week")).toBeTruthy();
    expect(utils.getByText("Weight")).toBeTruthy();
    expect(utils.getByText("Morning, before breakfast.")).toBeTruthy();
    // No step navigation: one Send, enabled before anything is answered.
    expect(utils.queryByTestId("form-fill-back")).toBeNull();
    expect(utils.queryByText("Next")).toBeNull();
    expect(
      utils.getByTestId("form-fill-send").props.accessibilityState,
    ).toMatchObject({ disabled: false });

    // The last question first, then the first.
    fireEvent.changeText(utils.getByTestId("form-fill-answer-1-number"), "82");
    await act(async () => {});
    expect(utils.getByText("Weekly check-in · 1 of 2 answered")).toBeTruthy();
    // Answering one question doesn't flag the unanswered required one.
    expect(utils.queryByTestId("form-fill-error-0")).toBeNull();
    fireEvent.press(utils.getByTestId("form-fill-answer-0-scale-4"));
    await act(async () => {});
    expect(utils.getByText("Weekly check-in · 2 of 2 answered")).toBeTruthy();

    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(mockRouter.back).toHaveBeenCalled();
    await waitFor(() => expect(utils.local()?.sentAt).not.toBeNull());
    const call = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/users/me/form-requests/req-1/response"),
    );
    expect(JSON.parse(call![1].body)).toEqual({
      answers: { energy: 4, weight: 82 },
    });
    await settleDelay(SAVE_DELAY_MS);
  });

  it("a translated question: read in the client's language, answered with the coach's own option (PER-246)", async () => {
    jest.useFakeTimers();
    const translated = request("req-1", {
      version: { id: "v", version: 1, questions: [translatedQuestion] },
    });
    // Offline, from the phone: saved translations still show.
    const utils = setup({ requests: [translated], online: false });
    await act(async () => {});
    expect(utils.getByText("How did you sleep?")).toBeTruthy();
    expect(utils.getByText("Think of the whole week.")).toBeTruthy();
    expect(utils.queryByText("Gut")).toBeNull();
    // An option with no translation shows as written.
    expect(utils.getByText("Schlecht")).toBeTruthy();
    fireEvent.press(utils.getByText("Well"));
    await act(async () => {});
    expect(
      utils.getByTestId("form-fill-answer-0-choice-0").props.accessibilityState,
    ).toMatchObject({ selected: true });

    fireEvent.press(utils.getByText("Show original"));
    expect(utils.getByText("Wie war dein Schlaf?")).toBeTruthy();
    expect(utils.getByText("Gut")).toBeTruthy();
    expect(
      utils.getByTestId("form-fill-answer-0-choice-0").props.accessibilityState,
    ).toMatchObject({ selected: true });

    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    await waitFor(() => expect(utils.local()?.sentAt).not.toBeNull());
    const call = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/users/me/form-requests/req-1/response"),
    );
    expect(JSON.parse(call![1].body)).toEqual({ answers: { mood: "Gut" } });
    await settleDelay(SAVE_DELAY_MS);
  });

  it("Send with required answers missing: an error on each, scrolled to the first, nothing sent", async () => {
    jest.useFakeTimers();
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    try {
      const utils = setup({
        requests: [
          request("req-1", {
            version: {
              id: "v",
              version: 1,
              questions: [
                {
                  id: "win",
                  type: "short_text",
                  prompt: "Biggest win",
                  required: false,
                },
                {
                  id: "energy",
                  type: "scale",
                  prompt: "Energy this week",
                  required: true,
                },
                {
                  id: "mood",
                  type: "single_choice",
                  prompt: "Mood",
                  required: true,
                  options: ["Good", "Bad"],
                },
              ],
            },
          }),
        ],
      });
      await act(async () => {});
      for (const [i, y] of [
        [0, 80],
        [1, 260],
        [2, 420],
      ] as const) {
        await act(async () => {
          fireEvent(utils.getByTestId(`form-fill-q${i}`), "layout", {
            nativeEvent: { layout: { x: 0, y, width: 350, height: 140 } },
          });
        });
      }
      fireEvent.changeText(utils.getByTestId("form-fill-answer-0-text"), "PR");
      // The first change saves the draft straight away.
      await settleDelay(0);

      fireEvent.press(utils.getByTestId("form-fill-send"));
      await act(async () => {});
      expect(utils.queryByTestId("form-fill-error-0")).toBeNull();
      expect(utils.getByTestId("form-fill-error-1").props.children).toBe(
        "This question needs an answer.",
      );
      expect(utils.getByTestId("form-fill-error-2").props.children).toBe(
        "This question needs an answer.",
      );
      expect(utils.getByText(CHECK_ANSWERS)).toBeTruthy();
      // The first unanswered one, with a little room above it.
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 244, animated: true });
      expect(mockRouter.back).not.toHaveBeenCalled();
      expect(utils.local()?.submittedAt).toBeNull();

      // Answering clears that question's error; then it sends.
      fireEvent.press(utils.getByTestId("form-fill-answer-2-choice-0"));
      await act(async () => {});
      expect(utils.queryByTestId("form-fill-error-2")).toBeNull();
      fireEvent.press(utils.getByTestId("form-fill-answer-1-scale-3"));
      await act(async () => {});
      fireEvent.press(utils.getByTestId("form-fill-send"));
      await act(async () => {});
      expect(mockRouter.back).toHaveBeenCalled();
      expect(utils.local()?.submittedAt).not.toBeNull();
      await settleDelay(SAVE_DELAY_MS);
    } finally {
      scrollTo.mockRestore();
    }
  });

  it("an answer outside the coach's range shows the form's message and holds", async () => {
    const utils = setup({
      locals: [localState({ answers: { q0: 4 }, step: 1 })],
    });
    await act(async () => {});
    fireEvent.changeText(utils.getByTestId("form-fill-answer-1-number"), "12");
    await act(async () => {});
    expect(utils.getByTestId("form-fill-error-1").props.children).toBe(
      "Enter 30 or more.",
    );
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.local()?.submittedAt).toBeNull();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("saves the draft as you go and carries on from it", async () => {
    const utils = setup({});
    await act(async () => {});
    expect(utils.queryByTestId("form-fill-saved")).toBeNull();
    fireEvent.press(utils.getByTestId("form-fill-answer-0-scale-3"));
    await waitFor(() =>
      expect(utils.getByTestId("form-fill-saved")).toBeTruthy(),
    );
    expect(utils.local()?.answers.q0).toBe(3);
    // One page: the stored step is no longer used.
    expect(utils.local()?.step).toBe(0);
  });

  it("a draft saved by an older build, mid-way through, opens with every answer on one page", async () => {
    const utils = setup({
      locals: [localState({ answers: { q0: 2, q1: "80" }, step: 7 })],
    });
    await act(async () => {});
    expect(utils.getByTestId("form-fill-saved")).toBeTruthy();
    expect(utils.getByText("Weekly check-in · 2 of 2 answered")).toBeTruthy();
    expect(
      utils.getByTestId("form-fill-answer-0-scale-2").props.accessibilityState,
    ).toMatchObject({ selected: true });
    expect(utils.getByTestId("form-fill-answer-1-number").props.value).toBe(
      "80",
    );
  });

  it("Send with no photos queues it (works offline) and goes back", async () => {
    const utils = setup({
      online: false,
      locals: [localState({ answers: { q0: 4, q1: "82,5" }, step: 1 })],
    });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(mockRouter.back).toHaveBeenCalled();
    expect(utils.local()?.submittedAt).not.toBeNull();
    // Drained straight away (the fetch mock accepts it).
    await waitFor(() => expect(utils.local()?.sentAt).not.toBeNull());
    const call = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/users/me/form-requests/req-1/response"),
    );
    expect(JSON.parse(call![1].body)).toEqual({
      answers: { energy: 4, weight: 82.5 },
    });
    expect(call![1].headers["Idempotency-Key"]).toBeTruthy();
  });

  it("a joining form carries on to the next one", async () => {
    mockParams.then = "joining";
    const utils = setup({
      requests: [
        request("req-1", { trigger: "on_join" }),
        request("req-2", { trigger: "on_join" }),
      ],
      locals: [localState({ answers: { q0: 4 }, step: 1, trigger: "on_join" })],
    });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: "/(app)/forms/[id]",
      params: { id: "req-2", then: "joining" },
    });
  });

  it("photos: needs a connection to send", async () => {
    mockPick.mockResolvedValue("file://front.jpg");
    const utils = setup({ requests: [PHOTO_REQUEST], online: false });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-answer-0-photo-add"));
    await act(async () => {});
    expect(utils.getByTestId("form-fill-answer-0-photo-image")).toBeTruthy();
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.getByText(PHOTOS_NEED_CONNECTION)).toBeTruthy();
    expect(utils.api.createFormAnswerUploadCalls).toEqual([]);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("photos online: uploads first, then sends, then goes back", async () => {
    mockPick.mockResolvedValue("file://front.jpg");
    const utils = setup({ requests: [PHOTO_REQUEST] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-answer-0-photo-add"));
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.api.createFormAnswerUploadCalls).toHaveLength(1);
    expect(utils.api.putPresignedUploadCalls).toHaveLength(1);
    expect(utils.api.submitFormResponseCalls[0]!.answers).toEqual({
      front: { mediaId: "media-1" },
    });
    expect(mockRouter.back).toHaveBeenCalled();
    expect(utils.local()?.sentAt).not.toBeNull();
  });

  it("photos: a failed send keeps the answers and says so; retake works", async () => {
    jest.useFakeTimers();
    mockPick.mockResolvedValue("file://front.jpg");
    const utils = setup({ requests: [PHOTO_REQUEST] });
    utils.api.submitFormResponseResults.push(
      fail({ kind: "api", code: "network", message: "x" }),
    );
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-answer-0-photo-add"));
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.getByText(SEND_FAILED)).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();

    // Retry: the uploaded photo isn't uploaded again.
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.api.createFormAnswerUploadCalls).toHaveLength(1);
    expect(mockRouter.back).toHaveBeenCalled();
    await settleDelay(SAVE_DELAY_MS);
  });

  it("photos: an unreadable photo asks for it again", async () => {
    mockPick.mockResolvedValue("file://front.jpg");
    fetchMock.mockImplementation(async () => ({
      ok: true,
      status: 200,
      blob: async () => ({ size: 0 }),
    }));
    const utils = setup({ requests: [PHOTO_REQUEST] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-answer-0-photo-add"));
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.getByText(PHOTO_UNREADABLE)).toBeTruthy();
  });

  it("photos: 409 request_closed shows 'This check-in is no longer needed'", async () => {
    mockPick.mockResolvedValue("file://front.jpg");
    const utils = setup({ requests: [PHOTO_REQUEST] });
    utils.api.submitFormResponseResults.push(
      ok({ status: 409, json: { code: "request_closed" } }),
    );
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-answer-0-photo-add"));
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.getByTestId("form-fill-closed")).toBeTruthy();
    expect(utils.getByText("This check-in is no longer needed")).toBeTruthy();
  });

  it("photos: 422 puts the server's errors on the question", async () => {
    jest.useFakeTimers();
    mockPick.mockResolvedValue("file://front.jpg");
    const utils = setup({ requests: [PHOTO_REQUEST] });
    utils.api.submitFormResponseResults.push(
      ok({
        status: 422,
        json: {
          code: "invalid_answers",
          errors: [{ at: "front", message: "must be a photo you uploaded" }],
        },
      }),
    );
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-answer-0-photo-add"));
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.getByText(CHECK_ANSWERS)).toBeTruthy();
    expect(utils.getByTestId("form-fill-error-0").props.children).toBe(
      "Check this answer.",
    );
    await settleDelay(SAVE_DELAY_MS);
  });

  it("422 on a form with several questions marks the right one and scrolls to it", async () => {
    jest.useFakeTimers();
    mockPick.mockResolvedValue("file://front.jpg");
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    try {
      const utils = setup({
        requests: [
          request("req-1", {
            version: {
              id: "v",
              version: 1,
              questions: [
                ...request("req-1").version.questions,
                {
                  id: "front",
                  type: "photo",
                  prompt: "Front photo",
                  required: false,
                },
              ],
            },
          }),
        ],
      });
      utils.api.submitFormResponseResults.push(
        ok({
          status: 422,
          json: {
            code: "invalid_answers",
            errors: [{ at: "weight", message: "must be at most 300" }],
          },
        }),
      );
      await act(async () => {});
      await act(async () => {
        fireEvent(utils.getByTestId("form-fill-q1"), "layout", {
          nativeEvent: { layout: { x: 0, y: 300, width: 350, height: 140 } },
        });
      });
      fireEvent.press(utils.getByTestId("form-fill-answer-0-scale-4"));
      fireEvent.changeText(
        utils.getByTestId("form-fill-answer-1-number"),
        "80",
      );
      fireEvent.press(utils.getByTestId("form-fill-answer-2-photo-add"));
      await act(async () => {});
      fireEvent.press(utils.getByTestId("form-fill-send"));
      await act(async () => {});
      expect(utils.queryByTestId("form-fill-error-0")).toBeNull();
      expect(utils.getByTestId("form-fill-error-1").props.children).toBe(
        "Check this answer.",
      );
      expect(utils.queryByTestId("form-fill-error-2")).toBeNull();
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 284, animated: true });
      await settleDelay(SAVE_DELAY_MS);
    } finally {
      scrollTo.mockRestore();
    }
  });

  it("a queued send the server refused opens with its errors, on that question", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    const utils = setup({
      locals: [
        localState({
          answers: { q0: 4, q1: "500" },
          step: 0,
          rejected: {
            status: 422,
            json: {
              code: "invalid_answers",
              errors: [{ at: "weight", message: "must be at most 300" }],
            },
          },
        }),
      ],
    });
    await act(async () => {});
    expect(utils.getByText(CHECK_ANSWERS)).toBeTruthy();
    expect(utils.queryByTestId("form-fill-error-0")).toBeNull();
    expect(utils.getByTestId("form-fill-error-1").props.children).toBe(
      "Check this answer.",
    );
    // Shown before the page is laid out: it scrolls there once it is.
    try {
      await act(async () => {
        fireEvent(utils.getByTestId("form-fill-q1"), "layout", {
          nativeEvent: { layout: { x: 0, y: 300, width: 350, height: 140 } },
        });
      });
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 284, animated: true });
    } finally {
      scrollTo.mockRestore();
    }
  });

  it("a form closed on the server, or gone, says it's no longer needed", async () => {
    // Recent: a closed form older than two weeks is pruned on load.
    const closed = setup({
      locals: [
        localState({ closed: true, updatedAt: new Date().toISOString() }),
      ],
    });
    await act(async () => {});
    expect(closed.getByTestId("form-fill-closed")).toBeTruthy();
    closed.unmount();

    mockParams.id = "gone";
    const missing = setup({});
    await act(async () => {});
    expect(missing.getByTestId("form-fill-missing")).toBeTruthy();
    fireEvent.press(missing.getByText("Back to Coach"));
    expect(mockRouter.back).toHaveBeenCalled();
    missing.unmount();

    mockRouter.canGoBack.mockReturnValue(false);
    const noBack = setup({});
    await act(async () => {});
    fireEvent.press(noBack.getByTestId("form-fill-close"));
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/(tabs)/train");
    expect(useTrainSegment.getState().segment).toBe("Training");
  });

  it("a form waiting to send opens read-only, with no Send (Inspector Brad, #571)", async () => {
    // Offline, so the mount-time refresh can't drain the row.
    fetchMock.mockImplementation(async () => {
      throw new TypeError("Network request failed");
    });
    const utils = setup({
      locals: [
        localState({ answers: { q0: 4 }, submittedAt: "2026-11-26T08:12:00Z" }),
      ],
    });
    utils.storage.enqueueMutation({
      entityType: "form_response",
      entityId: `${USER}:req-1`,
      operation: "create",
      payload: { answers: { energy: 4 } },
      endpoint: "/users/me/form-requests/req-1/response",
      method: "POST",
    });
    utils.unmount();
    // Remount with the live row in place.
    const again = setup({ storage: utils.storage });
    await act(async () => {});
    expect(again.getByTestId("form-fill-waiting")).toBeTruthy();
    expect(again.getByText("Waiting to send")).toBeTruthy();
    expect(again.queryByTestId("form-fill-send")).toBeNull();
  });

  it("once its queue row is dead, it's fillable again with its answers", async () => {
    const utils = setup({
      locals: [
        localState({ answers: { q0: 4 }, submittedAt: "2026-11-26T08:12:00Z" }),
      ],
    });
    await act(async () => {});
    expect(utils.queryByTestId("form-fill-waiting")).toBeNull();
    expect(utils.getByText("Weekly check-in · 1 of 2 answered")).toBeTruthy();
    expect(
      utils.getByTestId("form-fill-answer-0-scale-4").props.accessibilityState,
    ).toMatchObject({ selected: true });

    // The first edit saves at once and makes it a real draft (#571).
    fireEvent.press(utils.getByTestId("form-fill-answer-0-scale-2"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(utils.local()).toMatchObject({
      answers: { q0: 2 },
      submittedAt: null,
    });
  });

  it("nothing cached yet: waits for the list (loading), then shows the form", async () => {
    const utils = setup({ noCache: true });
    expect(utils.getByTestId("form-fill-loading")).toBeTruthy();
    await act(async () => {});
    await waitFor(() =>
      expect(utils.getByText("Energy this week")).toBeTruthy(),
    );
  });
});

function localState(extra: Partial<LocalFormState> = {}): LocalFormState {
  return {
    requestId: "req-1",
    title: "Weekly check-in",
    coachId: "ellie",
    trigger: "weekly",
    answers: {},
    step: 0,
    updatedAt: "2026-11-26T08:00:00Z",
    submittedAt: null,
    sentAt: null,
    closed: false,
    rejected: null,
    submitKey: null,
    uploadKeys: {},
    introSeen: false,
    ...extra,
  };
}

// ─── PER-154: "Filled for you" and progress photos (C4f) ─────────────────────

describe("FormFillContainer: Filled for you and progress photos (PER-154)", () => {
  const DAY = 86_400_000;
  const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

  const PREFILL_REQUEST = request("req-1", {
    version: {
      id: "v",
      version: 1,
      questions: [
        {
          id: "win",
          type: "short_text",
          prompt: "Biggest win",
          required: false,
        },
        {
          id: "sessions",
          type: "number",
          prompt: "Sessions done",
          required: true,
          prefill: "sessions_done",
        },
        {
          id: "weight",
          type: "number",
          prompt: "Weight",
          required: false,
          unit: "kg",
          prefill: "weight",
        },
      ],
    },
  });

  /** Three finished workouts this week, an older one, and a weigh-in. */
  function withTrainAndBody(): InMemoryStorageAdapter {
    const storage = new InMemoryStorageAdapter();
    storage.markTrainingLogSince(USER, ago(60));
    for (const [i, days] of [1, 3, 5, 12].entries()) {
      storage.saveTrainingLogEntry(USER, {
        id: `s${i}`,
        userId: USER,
        workoutId: null,
        name: "Upper A",
        status: "completed",
        startedAt: ago(days),
        completedAt: ago(days),
        exercises: [],
        notes: null,
      });
    }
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

  it("fills sessions from Train and weight from Body, lists them, and sends them", async () => {
    const utils = setup({
      requests: [PREFILL_REQUEST],
      storage: withTrainAndBody(),
      online: false,
    });
    await act(async () => {});
    expect(utils.getByTestId("form-fill-filled")).toBeTruthy();
    expect(utils.getByText("3 sessions · from Train")).toBeTruthy();
    expect(utils.getByText("82.4 kg · from Body")).toBeTruthy();

    // Both filled questions are on the page, already answered, each noted.
    expect(utils.getByText("Weekly check-in · 2 of 3 answered")).toBeTruthy();
    expect(utils.getByTestId("form-fill-answer-1-number").props.value).toBe(
      "3",
    );
    expect(utils.getByTestId("form-fill-prefill-note-1").props.children).toBe(
      "Filled for you · from Train",
    );
    expect(utils.getByTestId("form-fill-answer-2-number").props.value).toBe(
      "82.4",
    );
    expect(utils.getByTestId("form-fill-prefill-note-2").props.children).toBe(
      "Filled for you · from Body",
    );
    expect(utils.queryByTestId("form-fill-prefill-note-0")).toBeNull();

    // Changing one: no longer "filled for you", here or in the card.
    fireEvent.changeText(utils.getByTestId("form-fill-answer-2-number"), "83");
    await act(async () => {});
    expect(utils.queryByTestId("form-fill-prefill-note-2")).toBeNull();
    expect(utils.queryByTestId("form-fill-filled-2")).toBeNull();
    expect(utils.getByTestId("form-fill-filled-1")).toBeTruthy();
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(mockRouter.back).toHaveBeenCalled();
    await waitFor(() => expect(utils.local()?.sentAt).not.toBeNull());
    const call = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/users/me/form-requests/req-1/response"),
    );
    // The kept sessions answer is listed as filled in; the changed weight
    // isn't, so the server saves it to Body (Inspector Brad, #590).
    expect(JSON.parse(call![1].body)).toEqual({
      answers: { sessions: 3, weight: 83 },
      prefilled: ["sessions"],
    });
  });

  it("a kept Filled for you weight is sent as filled in, so Body doesn't save it again", async () => {
    const utils = setup({
      requests: [PREFILL_REQUEST],
      storage: withTrainAndBody(),
      online: false,
      locals: [localState({ answers: { q0: "PR" }, step: 2 })],
    });
    await act(async () => {});
    expect(utils.getByTestId("form-fill-answer-2-number").props.value).toBe(
      "82.4",
    );
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    await waitFor(() => expect(utils.local()?.sentAt).not.toBeNull());
    const call = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/users/me/form-requests/req-1/response"),
    );
    expect(JSON.parse(call![1].body)).toEqual({
      answers: { win: "PR", sessions: 3, weight: 82.4 },
      prefilled: ["sessions", "weight"],
    });
  });

  it("the draft remembers which answers were filled in, and with what", async () => {
    const utils = setup({
      requests: [PREFILL_REQUEST],
      storage: withTrainAndBody(),
    });
    await act(async () => {});
    fireEvent.changeText(utils.getByTestId("form-fill-answer-0-text"), "PR");
    await waitFor(() => expect(utils.local()?.answers.q0).toBe("PR"));
    expect(utils.local()?.prefilled).toEqual({ q1: "3", q2: "82.4" });
  });

  it("a resumed draft's kept filled answers are still sent as filled in, even once this open can't fill them", async () => {
    // Filled in on an earlier open. Since then the training log is gone
    // and a newer weigh-in (83.0) was logged, so this open fills nothing
    // over the draft; the kept 82.4 must still not become a new weigh-in
    // (Inspector Brad, #590).
    const storage = new InMemoryStorageAdapter();
    storage.cacheBodyTrend(USER, [
      {
        date: ago(1).slice(0, 10),
        measuredAt: ago(1),
        weightKg: 83,
        bodyFat: null,
      },
    ]);
    const utils = setup({
      requests: [PREFILL_REQUEST],
      storage,
      online: false,
      locals: [
        localState({
          answers: { q0: "PR", q1: "3", q2: "82.4" },
          step: 2,
          prefilled: { q1: "3", q2: "82.4" },
        }),
      ],
    });
    await act(async () => {});
    expect(utils.getByTestId("form-fill-answer-2-number").props.value).toBe(
      "82.4",
    );
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    await waitFor(() => expect(utils.local()?.sentAt).not.toBeNull());
    const call = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/users/me/form-requests/req-1/response"),
    );
    expect(JSON.parse(call![1].body)).toEqual({
      answers: { win: "PR", sessions: 3, weight: 82.4 },
      prefilled: ["sessions", "weight"],
    });
  });

  it("sent untouched, before any draft save, it still records what was filled in", async () => {
    // A one-question weight check-in, sent as filled. If its queue row
    // later dies and it's sent again, the record keeps the weight listed
    // as filled in (Inspector Brad, #590).
    const weightOnly = request("req-1", {
      version: {
        id: "v",
        version: 1,
        questions: [PREFILL_REQUEST.version.questions[2]!],
      },
    });
    const utils = setup({
      requests: [weightOnly],
      storage: withTrainAndBody(),
      online: false,
    });
    await act(async () => {});
    expect(utils.getByTestId("form-fill-answer-0-number").props.value).toBe(
      "82.4",
    );
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    await waitFor(() => expect(utils.local()?.submittedAt).not.toBeNull());
    expect(utils.local()?.prefilled).toEqual({ q0: "82.4" });
  });

  it("an answer saved on the phone wins over a filled one", async () => {
    const utils = setup({
      requests: [PREFILL_REQUEST],
      storage: withTrainAndBody(),
      locals: [localState({ answers: { q1: "2" }, step: 1 })],
    });
    await act(async () => {});
    expect(utils.getByTestId("form-fill-answer-1-number").props.value).toBe(
      "2",
    );
    expect(utils.queryByTestId("form-fill-prefill-note-1")).toBeNull();
    expect(utils.getByText("82.4 kg · from Body")).toBeTruthy();
  });

  it("nothing on the phone to fill from: no card", async () => {
    const utils = setup({ requests: [PREFILL_REQUEST] });
    await act(async () => {});
    expect(utils.queryByTestId("form-fill-filled")).toBeNull();
  });

  const PROGRESS_REQUEST = request("req-1", {
    version: {
      id: "v",
      version: 1,
      questions: [
        {
          id: "progress",
          type: "photo",
          prompt: "Progress photos",
          required: true,
          prefill: "progress_photos",
        },
      ],
    },
  });

  it("progress photos: front, side and back; the front is sent and all three go to Photos", async () => {
    mockCapture.mockClear();
    const utils = setup({ requests: [PROGRESS_REQUEST] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-answer-0-poses-front"));
    await act(async () => {});
    expect(utils.getByText("Front ✓")).toBeTruthy();
    expect(utils.getByText("Weekly check-in · 0 of 1 answered")).toBeTruthy();
    // Only the front: Send says all three are needed, and sends nothing.
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.getByTestId("form-fill-error-0").props.children).toBe(
      "Add a front, side and back photo.",
    );
    expect(utils.api.createFormAnswerUploadCalls).toEqual([]);
    fireEvent.press(utils.getByTestId("form-fill-answer-0-poses-side"));
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-answer-0-poses-back"));
    await act(async () => {});
    expect(utils.getByText("Back ✓")).toBeTruthy();
    expect(utils.queryByTestId("form-fill-error-0")).toBeNull();
    expect(utils.getByText("Weekly check-in · 1 of 1 answered")).toBeTruthy();
    expect(mockCapture.mock.calls.map((c) => c[0])).toEqual([
      "front",
      "side",
      "back",
    ]);

    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.api.createFormAnswerUploadCalls).toHaveLength(1);
    expect(utils.api.submitFormResponseCalls[0]!.answers).toEqual({
      progress: { mediaId: "media-1" },
    });
    expect(mockRouter.back).toHaveBeenCalled();
    const sets = utils.storage.getPendingProgressPhotoSets(USER);
    expect(sets).toHaveLength(1);
    expect(sets[0]!.photos.map((p) => [p.pose, p.uri])).toEqual([
      ["front", "file://front.jpg"],
      ["side", "file://side.jpg"],
      ["back", "file://back.jpg"],
    ]);
    expect(sets[0]!.takenOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("progress photos: a cancelled pose changes nothing, a failed send saves nothing to Photos, and retaking the front uploads it again", async () => {
    jest.useFakeTimers();
    const utils = setup({ requests: [PROGRESS_REQUEST] });
    utils.api.submitFormResponseResults.push(
      fail({ kind: "api", code: "network", message: "x" }),
    );
    await act(async () => {});
    mockCapture.mockResolvedValueOnce(null as never);
    fireEvent.press(utils.getByTestId("form-fill-answer-0-poses-front"));
    await act(async () => {});
    expect(utils.queryByText("Front ✓")).toBeNull();
    for (const pose of ["front", "side", "back"]) {
      fireEvent.press(utils.getByTestId(`form-fill-answer-0-poses-${pose}`));
      await act(async () => {});
    }
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.getByText(SEND_FAILED)).toBeTruthy();
    expect(utils.storage.getPendingProgressPhotoSets(USER)).toEqual([]);

    // Retaking the side keeps the front's upload; retaking the front drops it.
    fireEvent.press(utils.getByTestId("form-fill-answer-0-poses-side"));
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.api.createFormAnswerUploadCalls).toHaveLength(1);
    expect(utils.storage.getPendingProgressPhotoSets(USER)).toHaveLength(1);
    await settleDelay(SAVE_DELAY_MS);
  });

  it("progress photos: retaking the front after an upload uploads the new one", async () => {
    const utils = setup({ requests: [PROGRESS_REQUEST] });
    utils.api.submitFormResponseResults.push(
      fail({ kind: "api", code: "network", message: "x" }),
    );
    await act(async () => {});
    for (const pose of ["front", "side", "back"]) {
      fireEvent.press(utils.getByTestId(`form-fill-answer-0-poses-${pose}`));
      await act(async () => {});
    }
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    mockCapture.mockResolvedValueOnce({
      pose: "front",
      uri: "file://front-2.jpg",
      bytes: 1000,
      width: 1500,
      height: 2000,
    });
    fireEvent.press(utils.getByTestId("form-fill-answer-0-poses-front"));
    await act(async () => {});
    fireEvent.press(utils.getByTestId("form-fill-send"));
    await act(async () => {});
    expect(utils.api.createFormAnswerUploadCalls).toHaveLength(2);
    expect(
      utils.storage.getPendingProgressPhotoSets(USER)[0]!.photos[0]!.uri,
    ).toBe("file://front-2.jpg");
  });
});
