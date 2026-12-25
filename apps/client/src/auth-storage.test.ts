import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMigratingSecureStorage } from "./auth-storage";

describe("native Supabase secure session storage", () => {
  let secureAvailable: ReturnType<typeof vi.fn>;
  let secureGet: ReturnType<typeof vi.fn>;
  let secureSet: ReturnType<typeof vi.fn>;
  let secureDelete: ReturnType<typeof vi.fn>;
  let legacyGet: ReturnType<typeof vi.fn>;
  let legacyRemove: ReturnType<typeof vi.fn>;
  let secure: {
    isAvailableAsync: () => Promise<boolean>;
    getItemAsync: (key: string) => Promise<string | null>;
    setItemAsync: (key: string, value: string) => Promise<void>;
    deleteItemAsync: (key: string) => Promise<void>;
  };
  let legacy: {
    getItem: (key: string) => Promise<string | null>;
    setItem: (key: string, value: string) => Promise<void>;
    removeItem: (key: string) => Promise<void>;
  };

  const storage = () => createMigratingSecureStorage(secure, legacy);

  beforeEach(() => {
    secureAvailable = vi.fn().mockResolvedValue(true);
    secureGet = vi.fn().mockResolvedValue(null);
    secureSet = vi.fn().mockResolvedValue(undefined);
    secureDelete = vi.fn().mockResolvedValue(undefined);
    legacyGet = vi.fn().mockResolvedValue(null);
    legacyRemove = vi.fn().mockResolvedValue(undefined);
    secure = {
      isAvailableAsync: secureAvailable as () => Promise<boolean>,
      getItemAsync: secureGet as (key: string) => Promise<string | null>,
      setItemAsync: secureSet as (key: string, value: string) => Promise<void>,
      deleteItemAsync: secureDelete as (key: string) => Promise<void>
    };
    legacy = {
      getItem: legacyGet as (key: string) => Promise<string | null>,
      setItem: vi.fn().mockResolvedValue(undefined) as (key: string, value: string) => Promise<void>,
      removeItem: legacyRemove as (key: string) => Promise<void>
    };
  });

  it("migrates an existing AsyncStorage session only after writing it securely", async () => {
    legacyGet.mockResolvedValue("legacy-session");
    await expect(storage().getItem("sb-project-auth-token")).resolves.toBe("legacy-session");
    expect(secureSet).toHaveBeenCalledWith("sb-project-auth-token", "legacy-session");
    expect(legacyRemove).toHaveBeenCalledWith("sb-project-auth-token");
  });

  it("prefers the protected value and does not read the legacy store", async () => {
    secureGet.mockResolvedValue("protected-session");
    await expect(storage().getItem("session")).resolves.toBe("protected-session");
    expect(legacyGet).not.toHaveBeenCalled();
  });

  it("does not delete the legacy session if the secure migration write fails", async () => {
    legacyGet.mockResolvedValue("legacy-session");
    secureSet.mockRejectedValue(new Error("keystore write failed"));
    await expect(storage().getItem("session")).rejects.toThrow("keystore write failed");
    expect(legacyRemove).not.toHaveBeenCalled();
  });

  it("writes protected session data before clearing the legacy copy", async () => {
    await storage().setItem("session", "new-session");
    expect(secureSet).toHaveBeenCalledWith("session", "new-session");
    expect(legacyRemove).toHaveBeenCalledWith("session");
  });

  it("removes both protected and legacy session data on sign-out", async () => {
    await storage().removeItem("session");
    expect(secureDelete).toHaveBeenCalledWith("session");
    expect(legacyRemove).toHaveBeenCalledWith("session");
  });

  it("fails closed rather than falling back to plaintext storage", async () => {
    secureAvailable.mockResolvedValue(false);
    await expect(storage().getItem("session")).rejects.toThrow("Secure device storage is unavailable");
    expect(legacyGet).not.toHaveBeenCalled();
  });
});
