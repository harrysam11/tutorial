import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { nativeAuthStorage } from "./auth-storage";
import { Platform } from "react-native";

declare const process: { env?: Record<string, string | undefined> };
declare global {
  interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL?: string;
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
    readonly PROD: boolean;
  }
  interface ImportMeta { readonly env: ImportMetaEnv; }
}

const env = typeof process !== "undefined" ? process.env ?? {} : {};
const projectUrl = import.meta.env.VITE_SUPABASE_URL ?? env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

function makeStorage() {
  if (Platform.OS === "web") {
    if (typeof window === "undefined" || !window.localStorage) {
      throw new Error("Browser session storage is unavailable. Enable local storage and reload.");
    }
    return window.localStorage;
  }
  return nativeAuthStorage;
}

let client: SupabaseClient | undefined;

/** Uses only the Supabase publishable key. Never configure a service-role key in the app. */
export function getSupabase(): SupabaseClient {
  if (!projectUrl || !publishableKey) {
    throw new Error("Cloud account is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY; local journal mode remains available.");
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl)) {
    throw new Error("Supabase project URL is invalid.");
  }
  if (!publishableKey.startsWith("sb_publishable_") && !publishableKey.startsWith("eyJ")) {
    throw new Error("Use a Supabase publishable/anon key, never a secret or service-role key.");
  }
  if (!client) {
    client = createClient(projectUrl, publishableKey, {
      auth: {
        storage: makeStorage(),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === "web",
        flowType: "pkce"
      }
    });
  }
  return client;
}

export async function signInWithPassword(email: string, password: string): Promise<Session> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Enter a valid email address.");
  }
  if (!password) throw new Error("Enter your password.");
  const { data, error } = await getSupabase().auth.signInWithPassword({ email: normalizedEmail, password });
  if (error) throw new Error(error.message);
  if (!data.session) throw new Error("Sign-in did not create a session.");
  return data.session;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Enter a valid email address.");
  }
  const { error } = await getSupabase().auth.resetPasswordForEmail(normalizedEmail);
  if (error) throw new Error(error.message);
}

export async function updateAccountPassword(password: string): Promise<void> {
  if (password.length < 12) throw new Error("Use at least 12 characters for your new password.");
  const { data, error } = await getSupabase().auth.updateUser({ password });
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error("Password update was not confirmed by Supabase Auth.");
}

export async function signOut(): Promise<void> {
  const { error } = await getSupabase().auth.signOut();
  if (error) throw new Error(error.message);
}

export async function currentSession(): Promise<Session | null> {
  const { data, error } = await getSupabase().auth.getSession();
  if (error) throw new Error(error.message);
  return data.session;
}

export function onSessionChange(callback: (session: Session | null) => void): () => void {
  const { data } = getSupabase().auth.onAuthStateChange((_event, session) => callback(session));
  return () => data.subscription.unsubscribe();
}

/** Creates the signed-in user's personal workspace via the RLS-protected invoker RPC. */
export async function createPersonalWorkspace(name = "My Workspace"): Promise<string> {
  const cleanName = name.trim();
  if (!cleanName || cleanName.length > 100) throw new Error("Workspace name must contain 1–100 characters.");
  const { data, error } = await getSupabase().rpc("create_personal_workspace", { workspace_name: cleanName });
  if (error) throw new Error(error.message);
  if (typeof data !== "string") throw new Error("Workspace creation returned an invalid identifier.");
  return data;
}

export type TotpFactor = { id: string; status: "verified" | "unverified"; friendly_name?: string | null };
export async function getTotpFactors(): Promise<TotpFactor[]> {
  const { data, error } = await getSupabase().auth.mfa.listFactors();
  if (error) throw new Error(error.message);
  return (data.totp ?? []) as TotpFactor[];
}
export async function getMfaAssurance(): Promise<{ currentLevel: string | null; nextLevel: string | null }> {
  const { data, error } = await getSupabase().auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw new Error(error.message);
  return { currentLevel: data.currentLevel, nextLevel: data.nextLevel };
}
export async function beginTotpEnrollment(): Promise<{ id: string; secret: string; uri: string; qrCode: string }> {
  const { data, error } = await getSupabase().auth.mfa.enroll({ factorType: "totp", friendlyName: "SamFXBook authenticator" });
  if (error) throw new Error(error.message);
  if (!data.id || !data.totp?.secret || !data.totp?.uri || !data.totp?.qr_code) throw new Error("Supabase did not return complete authenticator setup details.");
  return { id: data.id, secret: data.totp.secret, uri: data.totp.uri, qrCode: data.totp.qr_code };
}
export async function verifyTotpEnrollment(factorId: string, code: string): Promise<void> {
  const clean = code.replace(/\\s/g, "");
  if (!/^\\d{6}$/.test(clean)) throw new Error("Enter the six-digit code from your authenticator app.");
  const { data: challenge, error: challengeError } = await getSupabase().auth.mfa.challenge({ factorId });
  if (challengeError) throw new Error(challengeError.message);
  const { error } = await getSupabase().auth.mfa.verify({ factorId, challengeId: challenge.id, code: clean });
  if (error) throw new Error(error.message);
}
export async function verifyTotpChallenge(factorId: string, challengeId: string, code: string): Promise<void> {
  const clean = code.replace(/\\s/g, "");
  if (!/^\\d{6}$/.test(clean)) throw new Error("Enter the six-digit code from your authenticator app.");
  const { error } = await getSupabase().auth.mfa.verify({ factorId, challengeId, code: clean });
  if (error) throw new Error(error.message);
}
export async function removeTotpFactor(factorId: string): Promise<void> {
  const { error } = await getSupabase().auth.mfa.unenroll({ factorId });
  if (error) throw new Error(error.message);
}
