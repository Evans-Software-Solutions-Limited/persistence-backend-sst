import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import {
  answerFor,
  hasPendingAnswer,
  holdEmailAnswer,
} from "@/application/emailUpdates/emailUpdates";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import type { PrivacySettingsPresenterProps } from "@/ui/presenters/PrivacySettingsPresenter";
import { PrivacySettingsContainer } from "../PrivacySettingsContainer";

const mockProbe: { props: PrivacySettingsPresenterProps | null } = {
  props: null,
};
jest.mock("@/ui/presenters/PrivacySettingsPresenter", () => ({
  PrivacySettingsPresenter: (props: PrivacySettingsPresenterProps) => {
    mockProbe.props = props;
    return null;
  },
}));
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}));
jest.mock("@/ui/hooks/useAdapters");
jest.mock("@/ui/hooks/useAuth");
jest.mock("@/ui/hooks/useProfilePage");
jest.mock("@/ui/hooks/useDeleteAccountFlow", () => ({
  useDeleteAccountFlow: () => jest.fn(),
}));
jest.mock("@/application/analytics/metaAttribution", () => ({
  getMetaAttributionConsent: jest.fn(async () => "denied"),
  isMetaAttributionConfigured: jest.fn(() => true),
}));

const store = new Map<string, string>();
const EMAIL = "sam@example.com";
const offline = {
  ok: false as const,
  error: {
    kind: "api" as const,
    code: "network" as const,
    message: "offline",
  },
};
let api: InMemoryApiAdapter;
let announce: jest.SpyInstance;

const settle = () =>
  act(async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });

async function open() {
  render(<PrivacySettingsContainer />);
  await settle();
}

const set = async (on: boolean) => {
  await act(async () => mockProbe.props!.onSetEmailUpdates(on));
  await settle();
};

beforeEach(() => {
  jest.clearAllMocks();
  store.clear();
  jest
    .mocked(AsyncStorage.getItem)
    .mockImplementation(async (key) => store.get(key) ?? null);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (key, value) => {
    store.set(key, value);
  });
  jest.mocked(AsyncStorage.removeItem).mockImplementation(async (key) => {
    store.delete(key);
  });
  mockProbe.props = null;
  api = new InMemoryApiAdapter();
  announce = jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => undefined);
  jest.mocked(useAdapters).mockReturnValue({ api, storage: {} } as never);
  jest
    .mocked(useAuth)
    .mockReturnValue({ session: { userId: "u1", email: EMAIL } } as never);
  jest.mocked(useProfilePage).mockReturnValue({ payload: null } as never);
});

describe("PrivacySettingsContainer — Email updates", () => {
  it("shows the server's answer", async () => {
    api.emailUpdates = { status: "on", basis: "consent", answeredAt: null };
    await open();
    expect(mockProbe.props!.emailUpdatesReady).toBe(true);
    expect(mockProbe.props!.emailUpdatesOn).toBe(true);
  });

  it("is off, not pre-ticked, for someone never asked", async () => {
    await open();
    expect(mockProbe.props!.emailUpdatesOn).toBe(false);
    expect(mockProbe.props!.emailUpdatesReady).toBe(true);
  });

  it("saves the switch with the settings surface and wording", async () => {
    await open();
    await set(true);
    expect(api.emailAnswers).toEqual([
      { wants: true, surface: "app_settings", wording: "settings-1" },
    ]);
    expect(mockProbe.props!.emailUpdatesOn).toBe(true);
    expect(mockProbe.props!.emailUpdatesFailed).toBe(false);
  });

  it("puts the switch back, shows and announces a failed save", async () => {
    api.emailUpdates = { status: "on", basis: "consent", answeredAt: null };
    await open();
    jest.spyOn(api, "setEmailUpdates").mockResolvedValueOnce(offline);

    await set(false);

    expect(mockProbe.props!.emailUpdatesOn).toBe(true);
    expect(mockProbe.props!.emailUpdatesFailed).toBe(true);
    expect(announce).toHaveBeenCalledWith(
      "We couldn’t save that change. Please try again.",
    );

    await set(false);
    expect(mockProbe.props!.emailUpdatesFailed).toBe(false);
    expect(mockProbe.props!.emailUpdatesOn).toBe(false);
  });

  it("counts a change as saved when only the reply was lost", async () => {
    // An older yes is still held on the phone.
    api.emailUpdates = { status: "on", basis: "consent", answeredAt: null };
    await open();
    store.set(
      "persistence.email-updates.pending.v1:" + EMAIL,
      JSON.stringify({ wants: true, surface: "app_sign_up", wording: "box-1" }),
    );
    const put = api.setEmailUpdates.bind(api);
    jest.spyOn(api, "setEmailUpdates").mockImplementationOnce(async (input) => {
      await put(input);
      return offline;
    });

    await set(false);

    // The server has the no: no error, and the held yes can't undo it later.
    expect(mockProbe.props!.emailUpdatesOn).toBe(false);
    expect(mockProbe.props!.emailUpdatesFailed).toBe(false);
    expect(announce).not.toHaveBeenCalled();
    expect(store.has("persistence.email-updates.pending.v1:" + EMAIL)).toBe(
      false,
    );
  });

  it("shows the real position when the save did not happen", async () => {
    api.emailUpdates = { status: "on", basis: "consent", answeredAt: null };
    await open();
    jest.spyOn(api, "setEmailUpdates").mockResolvedValueOnce(offline);

    await set(false);

    expect(mockProbe.props!.emailUpdatesOn).toBe(true);
    expect(mockProbe.props!.emailUpdatesFailed).toBe(true);
  });

  it("stays locked until it knows where a failed save left the switch", async () => {
    await open();
    const put = jest
      .spyOn(api, "setEmailUpdates")
      .mockResolvedValueOnce(offline);
    let answer: () => void = () => undefined;
    const get = api.getEmailUpdates.bind(api);
    jest.spyOn(api, "getEmailUpdates").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(get());
        }),
    );

    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      first = Promise.resolve(mockProbe.props!.onSetEmailUpdates(true));
    });
    await settle();
    // A second move while the first is still being checked is ignored.
    await set(false);
    expect(put).toHaveBeenCalledTimes(1);
    expect(mockProbe.props!.emailUpdatesOn).toBe(true);

    await act(async () => {
      answer();
      await first;
    });
    await settle();
    expect(mockProbe.props!.emailUpdatesOn).toBe(false);
    expect(mockProbe.props!.emailUpdatesFailed).toBe(true);
  });

  it("assumes nothing changed when the record can't be read either", async () => {
    api.emailUpdates = { status: "on", basis: "consent", answeredAt: null };
    await open();
    jest.spyOn(api, "setEmailUpdates").mockResolvedValueOnce(offline);
    jest.spyOn(api, "getEmailUpdates").mockResolvedValueOnce(offline);

    await set(false);

    expect(mockProbe.props!.emailUpdatesOn).toBe(true);
    expect(mockProbe.props!.emailUpdatesFailed).toBe(true);
  });

  it("shows the last known position, unmovable only when there is none", async () => {
    jest.spyOn(api, "getEmailUpdates").mockResolvedValue(offline);
    await open();
    expect(mockProbe.props!.emailUpdatesReady).toBe(false);

    store.set("persistence.email-updates.on.v1:u1", "1");
    await open();
    expect(mockProbe.props!.emailUpdatesReady).toBe(true);
    expect(mockProbe.props!.emailUpdatesOn).toBe(true);
  });

  it("drops an older waiting answer once the switch is saved", async () => {
    jest.spyOn(api, "setEmailUpdates").mockResolvedValueOnce(offline);
    await holdEmailAnswer(EMAIL, answerFor(true, "app_sign_up"));
    await open();
    expect(await hasPendingAnswer(EMAIL)).toBe(true);

    await set(false);

    expect(await hasPendingAnswer(EMAIL)).toBe(false);
  });

  it("ignores a second move while the first is saving", async () => {
    await open();
    const save = jest.spyOn(api, "setEmailUpdates");
    await act(async () => {
      mockProbe.props!.onSetEmailUpdates(true);
      mockProbe.props!.onSetEmailUpdates(false);
    });
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does nothing signed out", async () => {
    jest.mocked(useAuth).mockReturnValue({ session: null } as never);
    await open();
    await set(true);
    expect(api.emailAnswers).toEqual([]);
  });
});
