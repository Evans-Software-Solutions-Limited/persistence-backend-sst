import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * PER-153: the phone's "release pending" record. When an athlete signs out,
 * this holds the phone's native push token until the server confirms it has
 * taken the token off whoever held it in Stream. It holds ONLY the token.
 *
 * Device-global AsyncStorage, deliberately: it must outlive sign-out (which
 * wipes the SQLite cache via `storage.clearAll()`) and an app restart, so a
 * phone that signed out offline still releases the token once it's online,
 * whoever is signed in by then. Never logged.
 */
export interface ChatReleaseStore {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  /** Clear the record, only if it still holds `token`. */
  clear(token: string): Promise<void>;
}

export const CHAT_RELEASE_STORAGE_KEY = "persistence.chatPushRelease";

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
};

/** An in-memory store, for tests and harnesses. */
export function memoryChatReleaseStore(
  initial: string | null = null,
): ChatReleaseStore & { value: string | null } {
  const store = {
    value: initial,
    async get() {
      return store.value;
    },
    async set(token: string) {
      store.value = token;
    },
    async clear(token: string) {
      if (store.value === token) store.value = null;
    },
  };
  return store;
}
