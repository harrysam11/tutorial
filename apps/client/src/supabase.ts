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
  if (!normalizedEmail || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail)) {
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