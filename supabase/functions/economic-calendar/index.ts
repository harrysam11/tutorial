import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@1.10.0";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
function json(status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers});}
function validDate(value:unknown):value is string{return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+"T00:00:00Z"))&&new Date(value+"T00:00:00Z").toISOString().slice(0,10)===value;}
const handler=withSupabase({auth:"user"},async(req,ctx)=>{
 try{
  const userId=ctx.userClaims?.sub;if(!userId)return json(401,{error:"Sign in is required."});
  const body=await req.json();
  if(body?.action==="status")return json(200,{configured:Boolean(Deno.env.get("FMP_API_KEY")),provider:"FMP",timezone:"UTC"});
  if(body?.action!=="fetch")return json(400,{error:"Unsupported calendar action."});
  const {data:hasMfa,error:mfaError}=await ctx.supabase.rpc("current_user_has_verified_mfa");
  if(mfaError)throw mfaError;
  if(hasMfa===true&&ctx.userClaims?.aal!=="aal2")return json(403,{error:"Complete authenticator verification before using integrations."});
  const workspaceId=typeof body.workspace_id==="string"?body.workspace_id:"";
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId))return json(400,{error:"A valid workspace ID is required."});
  const {data:member,error:memberError}=await ctx.supabaseAdmin.from("workspace_members").select("role").eq("workspace_id",workspaceId).eq("user_id",userId).maybeSingle();
  if(memberError)throw memberError;if(!member)return json(403,{error:"Workspace membership is required."});
  const from=body.from,to=body.to;
  if(!validDate(from)||!validDate(to)||from>to||Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z")>90*86400000)return json(400,{error:"Choose a valid UTC date range of 90 days or less."});
  const key=Deno.env.get("FMP_API_KEY");
  if(!key)return json(503,{error:"Economic calendar provider is not configured. CSV import remains available offline."});
  const url=new URL("https://financialmodelingprep.com/stable/economic-calendar");
  url.searchParams.set("from",from);url.searchParams.set("to",to);url.searchParams.set("apikey",key);
  if(typeof body.country==="string"&&/^[A-Z]{2}$/.test(body.country))url.searchParams.set("country",body.country);
  const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(response.status===429)return json(429,{error:"Economic calendar provider rate limit reached. Try again later."});
  if(response.status===401||response.status===403)return json(502,{error:"Economic calendar provider rejected the configured key or plan entitlement."});
  if(!response.ok)return json(502,{error:"Economic calendar provider is temporarily unavailable ("+response.status+")."});
  const events=await response.json();
  if(!Array.isArray(events))return json(502,{error:"Economic calendar provider returned an invalid response."});
  return new Response(JSON.stringify({provider:"FMP",timezone:"UTC",events:events.slice(0,5000)}),{status:200,headers:{...headers,"Cache-Control":"private, max-age=300"}});
 }catch(error){console.error("economic-calendar failed",error);return json(500,{error:"Economic calendar request failed. Try again later."});}
});
Deno.serve(req=>req.method==="OPTIONS"?new Response("ok",{headers}):req.method!=="POST"?json(405,{error:"Method not allowed."}):handler(req));
