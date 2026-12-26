import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const roles = ["admin", "editor", "analyst", "viewer"] as const;
type MemberRole = typeof roles[number];

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function readKey(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      if (typeof parsed.default === "string") return parsed.default;
      const first = Object.values(parsed).find(value => typeof value === "string");
      if (typeof first === "string") return first;
    }
  } catch { /* Legacy single-key environment variable. */ }
  return raw;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const publishableKey = readKey(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")) ?? Deno.env.get("SUPABASE_ANON_KEY");
    const secretKey = readKey(Deno.env.get("SUPABASE_SECRET_KEYS")) ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !publishableKey || !secretKey) return json(503, { error: "Workspace administration is not configured on the server." });

    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return json(401, { error: "Sign in is required." });

    const userClient = createClient(url, publishableKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return json(401, { error: "Your session is invalid or expired. Sign in again." });

    const admin = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const body = await req.json();
    const action = body?.action;
    const workspaceId = typeof body?.workspace_id === "string" ? body.workspace_id : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) {
      return json(400, { error: "A valid workspace ID is required." });
    }

    const { data: actor, error: actorError } = await admin
      .from("workspace_members").select("role")
      .eq("workspace_id", workspaceId).eq("user_id", authData.user.id).maybeSingle();
    if (actorError) throw actorError;
    if (!actor || !["owner", "admin"].includes(actor.role)) return json(403, { error: "Only workspace owners and admins can manage members." });
    const isOwner = actor.role === "owner";

    if (action === "list") {
      const { data: rows, error } = await admin.from("workspace_members")
        .select("user_id,role,created_at").eq("workspace_id", workspaceId).order("created_at", { ascending: true }).limit(100);
      if (error) throw error;
      const members = await Promise.all((rows ?? []).map(async row => {
        const { data } = await admin.auth.admin.getUserById(row.user_id);
        return { user_id: row.user_id, role: row.role, created_at: row.created_at, email: data.user?.email ?? null };
      }));
      return json(200, { actor_role: actor.role, members });
    }

    if (action === "invite") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const role = body.role as MemberRole;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json(400, { error: "Enter a valid email address." });
      if (!roles.includes(role)) return json(400, { error: "Choose a supported workspace role." });
      if (!isOwner && role === "admin") return json(403, { error: "Only an owner can invite an admin." });
      const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email);
      if (inviteError) {
        const message = inviteError.message.toLowerCase().includes("already") || inviteError.message.toLowerCase().includes("registered")
          ? "That email already has an account. Existing-account invitations need the recipient to be added through a verified invitation flow."
          : "Supabase could not send the invitation. Check Auth email delivery and try again.";
        return json(409, { error: message });
      }
      if (!invited.user) return json(502, { error: "Supabase did not return an invited user." });
      const { error: memberError } = await admin.from("workspace_members")
        .insert({ workspace_id: workspaceId, user_id: invited.user.id, role });
      if (memberError) {
        // Invitation may already have been sent. Do not delete the Auth user automatically.
        return json(502, { error: "The invitation was sent, but workspace access could not be assigned. Ask an owner to reconcile this invitation." });
      }
      return json(200, { invited: true, email, role });
    }

    const targetUserId = typeof body.user_id === "string" ? body.user_id : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
      return json(400, { error: "A valid member ID is required." });
    }
    const { data: target, error: targetError } = await admin.from("workspace_members")
      .select("role").eq("workspace_id", workspaceId).eq("user_id", targetUserId).maybeSingle();
    if (targetError) throw targetError;
    if (!target) return json(404, { error: "Workspace member not found." });
    if (target.role === "owner") return json(403, { error: "The workspace owner cannot be changed or removed." });
    if (!isOwner && target.role === "admin") return json(403, { error: "Only an owner can manage another admin." });
    if (targetUserId === authData.user.id) return json(403, { error: "You cannot remove or change your own workspace role." });

    if (action === "set-role") {
      const role = body.role as MemberRole;
      if (!roles.includes(role)) return json(400, { error: "Choose a supported workspace role." });
      if (!isOwner && role === "admin") return json(403, { error: "Only an owner can grant admin access." });
      const { error } = await admin.from("workspace_members")
        .update({ role }).eq("workspace_id", workspaceId).eq("user_id", targetUserId);
      if (error) throw error;
      return json(200, { updated: true, user_id: targetUserId, role });
    }

    if (action === "remove") {
      const { error } = await admin.from("workspace_members")
        .delete().eq("workspace_id", workspaceId).eq("user_id", targetUserId);
      if (error) throw error;
      return json(200, { removed: true, user_id: targetUserId });
    }

    return json(400, { error: "Unsupported workspace administration action." });
  } catch (error) {
    console.error("workspace-admin failed", error);
    return json(500, { error: "Workspace administration failed. Try again or contact the owner." });
  }
});
