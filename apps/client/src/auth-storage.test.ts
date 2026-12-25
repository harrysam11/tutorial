import { beforeEach, describe, expect, it, vi } from "vitest";

const { secureGet, secureSet, secureDelete, secureAvailable, legacyGet, legacySet, legacyRemove } = vi.hoisted(() => ({
  secureGet: vi.fn(),
  secureSet: vi.fn(),
  secureDelete: vi.fn(),
  secureAvailable: vi.fn(),
  legacyGet: vi.fn(),
  legacySet: vi.fn(),
  legacyRemove: vi.fn()
}));

vi.mock("expo-secure-store", () => ({
  isAvailableAsync: secureAvailable,
  getItemAsync: secureGet,
  setItemAsync: secureSet,
  deleteItemAsync: secureDelete
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: legacyGet, setItem: legacySet, removeItem: legacyRemove }
}));

import { createMigratingSecureStorage } from "./auth-storage";

describe("native Supabase secure session storage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    secureAvailable.mockResolvedValue(true);
    secureGet.mockResolvedValue(null);
    secureSet.mockResolvedValue(undefined);
    secureDelete.mockResolvedValue(undefined);
    legacyGet.mockResolvedValue(null);
    legacySet.mockResolvedValue(undefined);
    legacyRemove.mockResolvedValue(undefined);
  });

  const createStorage = () => createMigratingSecureStorage(
    { isAvailableAsync: secureAvailable, getItemAsync: secureGet, setItemAsync: secureSet, deleteItemAsync: secureDelete },
    { getItem: legacyGet, setItem: legacySet, removeItem: legacyRemove }
  );

  it("migrates an existing AsyncStorage session only after writing it securely", async () => {
    legacyGet.mockResolvedValue("legacy-session");
    await expect(createStorage().getItem("sb-project-auth-token")).resolves.toBe("legacy-session");
    expect(secureSet).toHaveBeenCalledWith("sb-project-auth-token", "legacy-session");
    expect(legacyRemove).toHaveBeenCalledWith("sb-project-auth-token");
  });

  it("prefers the protected value and does not read the legacy store", async () => {
    secureGet.mockResolvedValue("protected-session");
    await expect(createStorage().getItem("session")).resolves.toBe("protected-session");
    expect(legacyGet).not.toHaveBeenCalled();
  });

  it("does not delete the legacy session if the secure migration write fails", async () => {
    legacyGet.mockResolvedValue("legacy-session");
    secureSet.mockRejectedValue(new Error("keystore write failed"));
    await expect(createStorage().getItem("session")).rejects.toThrow("keystore write failed");
    expect(legacyRemove).not.toHaveBeenCalled();
  });

  it("writes protected session data before clearing the legacy copy", async () => {
    await createStorage().setItem("session", "new-session");
    expect(secureSet).toHaveBeenCalledWith("session", "new-session");
    expect(legacyRemove).toHaveBeenCalledWith("session");
  });

  it("removes both protected and legacy session data on sign-out", async () => {
    await createStorage().removeItem("session");
    expect(secureDelete).toHaveBeenCalledWith("session");
    expect(legacyRemove).toHaveBeenCalledWith("session");
  });

  it("fails closed rather than falling back to plaintext storage", async () => {
    secureAvailable.mockResolvedValue(false);
    await expect(createStorage().getItem("session")).rejects.toThrow("Secure device storage is unavailable");
    expect(legacyGet).not.toHaveBeenCalled();
  });
});
