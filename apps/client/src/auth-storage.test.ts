import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMigratingSecureStorage } from "./auth-storage";

describe("native Supabase secure session storage", () => {
  let secure: {
    isAvailableAsync: ReturnType<typeof vi.fn>;
    getItemAsync: ReturnType<typeof vi.fn>;
    setItemAsync: ReturnType<typeof vi.fn>;
    deleteItemAsync: ReturnType<typeof vi.fn>;
  };
  let legacy: {
    getItem: ReturnType<typeof vi.fn>;
    setItem: ReturnType<typeof vi.fn>;
    removeItem: ReturnType<typeof vi.fn>;
  };

  const storage = () => createMigratingSecureStorage(secure, legacy);

  beforeEach(() => {
    secure = {
      isAvailableAsync: vi.fn().mockResolvedValue(true),
      getItemAsync: vi.fn().mockResolvedValue(null),
      setItemAsync: vi.fn().mockResolvedValue(undefined),
      deleteItemAsync: vi.fn().mockResolvedValue(undefined)
    };
    legacy = {
      getItem: vi.fn().mockResolvedValue(null),
      setItem: vi.fn().mockResolvedValue(undefined),
      removeItem: vi.fn().mockResolvedValue(undefined)
    };
  });

  it("migrates an existing AsyncStorage session only after writing it securely", async () => {
    legacy.getItem.mockResolvedValue("legacy-session");
    await expect(storage().getItem("sb-project-auth-token")).resolves.toBe("legacy-session");
    expect(secure.setItemAsync).toHaveBeenCalledWith("sb-project-auth-token", "legacy-session");
    expect(legacy.removeItem).toHaveBeenCalledWith("sb-project-auth-token");
  });

  it("prefers the protected value and does not read the legacy store", async () => {
    secure.getItemAsync.mockResolvedValue("protected-session");
    await expect(storage().getItem("session")).resolves.toBe("protected-session");
    expect(legacy.getItem).not.toHaveBeenCalled();
  });

  it("does not delete the legacy session if the secure migration write fails", async () => {
    legacy.getItem.mockResolvedValue("legacy-session");
    secure.setItemAsync.mockRejectedValue(new Error("keystore write failed"));
    await expect(storage().getItem("session")).rejects.toThrow("keystore write failed");
    expect(legacy.removeItem).not.toHaveBeenCalled();
  });

  it("writes protected session data before clearing the legacy copy", async () => {
    await storage().setItem("session", "new-session");
    expect(secure.setItemAsync).toHaveBeenCalledWith("session", "new-session");
    expect(legacy.removeItem).toHaveBeenCalledWith("session");
  });

  it("removes both protected and legacy session data on sign-out", async () => {
    await storage().removeItem("session");
    expect(secure.deleteItemAsync).toHaveBeenCalledWith("session");
    expect(legacy.removeItem).toHaveBeenCalledWith("session");
  });

  it("fails closed rather than falling back to plaintext storage", async () => {
    secure.isAvailableAsync.mockResolvedValue(false);
    await expect(storage().getItem("session")).rejects.toThrow("Secure device storage is unavailable");
    expect(legacy.getItem).not.toHaveBeenCalled();
  });
});
