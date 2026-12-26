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
 * Migrate legacy sessions only after the secure write succeeds. If secure
 * storage is unavailable, fail closed rather than falling back to plaintext.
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

// Metro selects auth-storage.native.ts on Android and auth-storage.web.ts on web.
// This fallback exists only for TypeScript and unsupported platforms.
const unsupported = async (): Promise<never> => {
  throw new Error("Native secure session storage is unavailable on this platform.");
};
export const nativeAuthStorage = {
  getItem: unsupported,
  setItem: unsupported,
  removeItem: unsupported
};
