import type { ReactElement } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { FakeChatTransport } from "@/adapters/chat/__tests__/fake-chat.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { ChatChannel, ChatMessage } from "@/domain/models/chat";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useChatSession } from "@/ui/hooks/useChatSession";
import { renderWithTheme } from "../../../../__tests__/test-utils";

export const ME = "user-1";

export const channel = (over: Partial<ChatChannel> = {}): ChatChannel => ({
  relationshipId: "rel-1",
  channelId: "coach-rel-1",
  otherParty: { id: "client-1", name: "Priya Shah", avatarUrl: null },
  state: "active",
  ...over,
});

export const message = (
  id: string,
  userId: string,
  minute: number,
  over: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  channelId: "coach-rel-1",
  userId,
  text: `text ${id}`,
  createdAt: new Date(Date.UTC(2026, 10, 29, 9, minute)).toISOString(),
  attachments: [],
  ...over,
});

/** Mounts the chat session the way the tab layout does. */
function Session(p: { registerPush: boolean; children: ReactElement }) {
  useChatSession({ enabled: true, registerPush: p.registerPush });
  return p.children;
}

export function chatHarness(
  opts: {
    channels?: ChatChannel[];
    online?: boolean;
    withChat?: boolean;
    registerPush?: boolean;
    notifications?: Partial<Adapters["notifications"]>;
    /** Who is signed in (default `ME`). */
    userId?: string;
    /** Share one transport between harnesses, like the app's one adapter. */
    chat?: FakeChatTransport;
  } = {},
) {
  const api = new InMemoryApiAdapter();
  api.chatChannels = opts.channels ?? [channel()];
  const userId = opts.userId ?? ME;
  api.chatToken = { ...api.chatToken, userId };
  const storage = new InMemoryStorageAdapter();
  const netInfo = new InMemoryNetInfoAdapter(opts.online ?? true);
  const chat = opts.chat ?? new FakeChatTransport();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId,
    email: "c@example.com",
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
  const notifications = {
    getPermissionStatus: jest.fn(async () => "granted" as const),
    getNativePushToken: jest.fn(async () =>
      ok({ token: "apns", provider: "apn" as const }),
    ),
    ...opts.notifications,
  } as unknown as Adapters["notifications"];
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications,
    netInfo,
    ...(opts.withChat === false ? {} : { chat }),
  };
  let registerPush = opts.registerPush ?? false;
  const wrap = (ui: ReactElement) => (
    <AdapterProvider adapters={adapters}>
      <Session registerPush={registerPush}>{ui}</Session>
    </AdapterProvider>
  );
  const render = (ui: ReactElement) => {
    const utils = renderWithTheme(wrap(ui));
    return {
      ...utils,
      rerenderWith: (next: ReactElement) => utils.rerender(wrap(next)),
      /** Re-render with `registerPush` changed (e.g. switched to coach). */
      setRegisterPush: (next: boolean, ui: ReactElement) => {
        registerPush = next;
        utils.rerender(wrap(ui));
      },
    };
  };
  return { api, storage, netInfo, chat, notifications, render };
}
