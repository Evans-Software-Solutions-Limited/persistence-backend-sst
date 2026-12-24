import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { notifyChatChanged } from "@/application/commands/chat.command";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { CoachTabContainer } from "@/ui/containers/CoachTabContainer";
import { usePlanCoach } from "@/ui/containers/coachTab/usePlanCoach";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { renderWithTheme } from "../../../../__tests__/test-utils";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: () => void | (() => void)) =>
    jest.requireActual("react").useEffect(() => cb(), [cb]),
}));
jest.mock("@/ui/containers/TrainOverviewContainer", () => ({
  TrainOverviewContainer: () => null,
}));

function Plan() {
  return <CoachTabContainer planCoach={usePlanCoach()} />;
}

const DAY = 86_400_000;

it("the latest message card follows a language change, and the message stays as written (PER-246)", async () => {
  const api = new InMemoryApiAdapter();
  api.myCoaching = {
    coaches: [
      {
        relationshipId: "rel",
        trainerId: "coach",
        name: "Ellie Hart",
        avatarUrl: null,
        since: null,
        features: {
          nutrition: true,
          checkIns: true,
          photos: true,
          habits: true,
          messages: true,
          resources: true,
        },
        due: { forms: 0 },
        newPlans: 0,
        resources: 0,
      },
    ],
    asOf: "a",
  };
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "athlete",
    email: "a@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const storage = new InMemoryStorageAdapter();
  const adapters = {
    api,
    storage,
    netInfo: new InMemoryNetInfoAdapter(true),
    auth: {
      getSession: async () => ok(session),
      onAuthStateChange: (cb: (s: AuthSession | null) => void) => {
        cb(session);
        return () => {};
      },
      getAccessToken: async () => "t",
    },
    health: {},
    notifications: {},
  } as unknown as Adapters;
  const r = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <Plan />
    </AdapterProvider>,
  );
  storage.cacheChatThreads("athlete", [
    {
      relationshipId: "rel",
      channelId: "coach-coach",
      otherParty: { id: "coach", name: "Ellie Hart", avatarUrl: null },
      state: "active",
      lastMessage: {
        id: "m",
        channelId: "coach-coach",
        userId: "athlete",
        text: "See you at the gym",
        createdAt: new Date(Date.now() - DAY).toISOString(),
        attachments: [],
      },
      unread: 0,
      otherLastReadAt: null,
    },
  ]);
  await act(async () => notifyChatChanged());
  expect(r.getByText("You: See you at the gym")).toBeTruthy();
  expect(r.getByText("Yest.")).toBeTruthy();
  try {
    act(() => setCurrentLanguage("de"));
    expect(r.getByText("Du: See you at the gym")).toBeTruthy();
    expect(r.getByText("Gestern")).toBeTruthy();
  } finally {
    act(() => setCurrentLanguage("en"));
  }
});
