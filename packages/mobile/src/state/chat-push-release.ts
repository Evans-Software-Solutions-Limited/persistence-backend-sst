import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * PER-153: the phone's Stream push records, in device-global AsyncStorage.
 *
 *  - "Release pending": when an athlete signs out, this holds the phone's
 *    native push token until the server confirms it has taken the token off
 *    whoever held it in Stream. It holds ONLY the token.
 *  - "Registered": the token the server last registered for an athlete on
 *    this phone, and for whom. Sign-out reads it to write the release record
 *    straight away, with no permission check or native call (which can be
 *    refused, or hang while offline), even on a later launch.
 *
 * Device-global, deliberately: both must outlive sign-out (which wipes the
 * SQLite cache via `storage.clearAll()`) and an app restart, so a phone that
 * signed out offline still releases the token once it's online, whoever is
 * signed in by then. Never logged.
 */
export type RegisteredChatDevice = { userId: string; token: string };

export interface ChatReleaseStore {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  /** Clear the record, only if it still holds `token`. */
  clear(token: string): Promise<void>;
  /** The device last registered on this phone, on any launch. */
  getRegistered(): Promise<RegisteredChatDevice | null>;
  setRegistered(device: RegisteredChatDevice): Promise<void>;
  /** Forget the registered device, only if it still holds `token`. */
  clearRegistered(token: string): Promise<void>;
}

export const CHAT_RELEASE_STORAGE_KEY = "persistence.chatPushRelease";
export const CHAT_REGISTERED_STORAGE_KEY = "persistence.chatPushRegistered";

function parseRegistered(
  value: string | null | undefined,
): RegisteredChatDevice | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as RegisteredChatDevice).userId === "string" &&
      typeof (parsed as RegisteredChatDevice).token === "string" &&
      (parsed as RegisteredChatDevice).token.length > 0
    ) {
      const { userId, token } = parsed as RegisteredChatDevice;
      return { userId, token };
    }
  } catch {
    // A corrupt record is no record.
  }
  return null;
}

/** Storage failures never throw: a lost record only means no retry. */
export const asyncStorageChatReleaseStore: ChatReleaseStore = {
  async get() {
    try {
      const value = await AsyncStorage.getItem(CHAT_RELEASE_STORAGE_KEY);
      return value && value.length > 0 ? value : null;
    } catch {
      return null;
    }
  },
  async set(token) {
    try {
      await AsyncStorage.setItem(CHAT_RELEASE_STORAGE_KEY, token);
    } catch {
      // Best effort.
    }
  },
  async clear(token) {
    try {
      const value = await AsyncStorage.getItem(CHAT_RELEASE_STORAGE_KEY);
      if (value === token) {
        await AsyncStorage.removeItem(CHAT_RELEASE_STORAGE_KEY);
      }
    } catch {
      // Best effort.
    }
  },
  async getRegistered() {
    try {
      return parseRegistered(
        await AsyncStorage.getItem(CHAT_REGISTERED_STORAGE_KEY),
      );
    } catch {
      return null;
    }
  },
  async setRegistered({ userId, token }) {
    try {
      await AsyncStorage.setItem(
        CHAT_REGISTERED_STORAGE_KEY,
        JSON.stringify({ userId, token }),
      );
    } catch {
      // Best effort.
    }
  },
  async clearRegistered(token) {
    try {
      const current = parseRegistered(
        await AsyncStorage.getItem(CHAT_REGISTERED_STORAGE_KEY),
      );
      if (current?.token === token) {
        await AsyncStorage.removeItem(CHAT_REGISTERED_STORAGE_KEY);
      }
    } catch {
      // Best effort.
    }
  },
};

/** An in-memory store, for tests and harnesses. */
export function memoryChatReleaseStore(
  initial: string | null = null,
  initialRegistered: RegisteredChatDevice | null = null,
): ChatReleaseStore & {
  value: string | null;
  registered: RegisteredChatDevice | null;
} {
  const store = {
    value: initial,
    registered: initialRegistered,
    async get() {
      return store.value;
    },
    async set(token: string) {
      store.value = token;
    },
    async clear(token: string) {
      if (store.value === token) store.value = null;
    },
    async getRegistered() {
      return store.registered;
    },
    async setRegistered(device: RegisteredChatDevice) {
      store.registered = { ...device };
    },
    async clearRegistered(token: string) {
      if (store.registered?.token === token) store.registered = null;
    },
  };
  return store;
}
