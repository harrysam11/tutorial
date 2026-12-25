import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

type SecureKeyValueStore = {
  isAvailableAsync(): Promise<boolean>;
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

type LegacyKeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/**
 * Supabase native session storage. SecureStore uses Android Keystore-backed
 * encryption. Existing AsyncStorage sessions are migrated only after the
 * secure write succeeds; if secure storage is unavailable, fail closed.
 */
export function createMigratingSecureStorage(
  secure: SecureKeyValueStore,
  legacy: LegacyKeyValueStore
) {
  async function assertSecureStorage() {
    if (!(await secure.isAvailableAsync())) {
      throw new Error("Secure device storage is unavailable; refusing to store an authentication session insecurely.");
    }
  }

  return {
    async getItem(key: string): Promise<string | null> {
      await assertSecureStorage();
      const protectedValue = await secure.getItemAsync(key);
      if (protectedValue !== null) return protectedValue;
      const legacyValue = await legacy.getItem(key);
      if (legacyValue === null) return null;
      await secure.setItemAsync(key, legacyValue);
      await legacy.removeItem(key);
      return legacyValue;
    },
    async setItem(key: string, value: string): Promise<void> {
      await assertSecureStorage();
      await secure.setItemAsync(key, value);
      await legacy.removeItem(key);
    },
    async removeItem(key: string): Promise<void> {
      await assertSecureStorage();
      await secure.deleteItemAsync(key);
      await legacy.removeItem(key);
    }
  };
}

export const nativeAuthStorage = createMigratingSecureStorage(
  {
    isAvailableAsync: () => SecureStore.isAvailableAsync(),
    getItemAsync: key => SecureStore.getItemAsync(key),
    setItemAsync: (key, value) => SecureStore.setItemAsync(key, value),
    deleteItemAsync: key => SecureStore.deleteItemAsync(key)
  },
  AsyncStorage
);
