import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@1.10.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

const handler = withSupabase({ auth: "user" }, async (req, ctx) => {
  try {
    const userId = ctx.userClaims?.id;
    const accountEmail = typeof ctx.userClaims?.email === "string" ? ctx.userClaims.email.toLowerCase() : "";
    if (!userId || !accountEmail) return json(401, { error: "A verified signed-in account is required." });

    const body = await req.json();
    if (body?.action !== "delete-account") return json(400, { error: "Unsupported account action." });
    const confirmationEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (body.confirmation !== "DELETE" || confirmationEmail !== accountEmail) {
      return json(400, { error: "Type DELETE and enter the email address on your signed-in account to confirm." });
    }

    const { data: requiresMfa, error: mfaError } = await ctx.supabase.rpc("current_user_has_verified_mfa");
    if (mfaError) throw mfaError;
    if (requiresMfa === true && ctx.jwtClaims?.aal !== "aal2") {
      return json(403, { error: "Complete authenticator verification before deleting this account." });
    }

    const admin = ctx.supabaseAdmin;
    const [owned, ownerMemberships] = await Promise.all([
      admin.from("workspaces").select("id").eq("created_by", userId).limit(1),
      admin.from("workspace_members").select("workspace_id").eq("user_id", userId).eq("role", "owner").limit(1),
    ]);
    if (owned.error) throw owned.error;
    if (ownerMemberships.error) throw ownerMemberships.error;
    if ((owned.data?.length ?? 0) > 0 || (ownerMemberships.data?.length ?? 0) > 0) {
      return json(409, { error: "Transfer ownership of every workspace to another confirmed member before deleting your account." });
    }

    // Supabase Auth deletes the user's sessions and refresh tokens with the user row.
    // Existing stateless access tokens remain valid only until their normal expiry.
    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) throw deleteError;
    return json(200, { deleted: true, local_journal_retained: true });
  } catch (error) {
    console.error("account-admin failed", error);
    return json(500, { error: "Account deletion failed. No local journal data was changed." });
  }
});

Deno.serve(req => req.method === "OPTIONS"
  ? new Response("ok", { headers: corsHeaders })
  : handler(req));
