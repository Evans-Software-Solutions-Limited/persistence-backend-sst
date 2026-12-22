import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * One value kept on the phone for the signed-in account, across restarts.
 * The record names its account and is only ever given back to that account,
 * and `useAuth` clears it on sign-out. Best effort: a storage failure reads
 * as "nothing kept".
 */
export interface AccountSlot<T> {
  read(userId: string): Promise<T | null>;
  write(userId: string, value: T): Promise<void>;
  clear(): Promise<void>;
}

export function accountSlot<T>(
  key: string,
  /** Null for anything that isn't a value this version can use. */
  parse: (value: unknown) => T | null,
): AccountSlot<T> {
  return {
    async read(userId) {
      try {
        const raw = await AsyncStorage.getItem(key);
        const record = (raw ? JSON.parse(raw) : null) as {
          userId?: unknown;
          value?: unknown;
        } | null;
        return record?.userId === userId ? parse(record.value) : null;
      } catch {
        return null;
      }
    },
    async write(userId, value) {
      try {
        await AsyncStorage.setItem(key, JSON.stringify({ userId, value }));
      } catch {
        // Not kept; the caller still has the value for now.
      }
    },
    async clear() {
      try {
        await AsyncStorage.removeItem(key);
      } catch {
        // The record still names its account, so nobody else can read it.
      }
    },
  };
}
