import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@1.10.0";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
function json(status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers});}
const handler=withSupabase({auth:"user"},async(req,ctx)=>{
 try{
  const userId=ctx.userClaims?.sub;if(!userId)return json(401,{error:"Sign in is required."});
  const body=await req.json();const workspaceId=typeof body?.workspace_id==="string"?body.workspace_id:"";
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId))return json(400,{error:"A valid workspace ID is required."});
  const {data:hasMfa,error:mfaError}=await ctx.supabase.rpc("current_user_has_verified_mfa");if(mfaError)throw mfaError;
  if(hasMfa===true&&ctx.userClaims?.aal!=="aal2")return json(403,{error:"Complete authenticator verification before using integrations."});
  const {data:member,error:memberError}=await ctx.supabaseAdmin.from("workspace_members").select("role").eq("workspace_id",workspaceId).eq("user_id",userId).maybeSingle();
  if(memberError)throw memberError;if(member?.role!=="owner")return json(403,{error:"Only the workspace owner can configure or test Telegram delivery."});
  const token=Deno.env.get("TELEGRAM_BOT_TOKEN"),chatId=Deno.env.get("TELEGRAM_CHAT_ID");
  const configured=Boolean(token&&chatId&&/^\d+:[A-Za-z0-9_-]{20,}$/.test(token));
  if(body?.action==="status")return json(200,{configured});
  if(body?.action!=="test")return json(400,{error:"Unsupported Telegram action."});
  if(!configured)return json(503,{configured:false,error:"Telegram is not configured. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to Supabase Edge Function secrets."});
  const response=await fetch("https://api.telegram.org/bot"+token+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chatId,text:"SamFXBook connection test successful. No trade or account data was included."}),signal:AbortSignal.timeout(10000)});
  const result=await response.json().catch(()=>null);
  if(response.status===429)return json(429,{error:"Telegram rate limit reached. Try again later."});
  if(!response.ok||result?.ok!==true)return json(502,{error:"Telegram rejected the test message. Verify the bot token, chat ID and that the bot can message the destination."});
  return json(200,{configured:true,sent:true,message_id:result.result?.message_id??null});
 }catch(error){console.error("telegram-notify failed",error);return json(500,{error:"Telegram delivery failed. Try again later."});}
});
Deno.serve(req=>req.method==="OPTIONS"?new Response("ok",{headers}):req.method!=="POST"?json(405,{error:"Method not allowed."}):handler(req));
