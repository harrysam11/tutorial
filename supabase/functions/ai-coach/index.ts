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
  if(memberError)throw memberError;if(member?.role!=="owner")return json(403,{error:"Only the workspace owner can use the external AI coach."});
  const apiKey=Deno.env.get("AI_GATEWAY_API_KEY"),model=Deno.env.get("AI_GATEWAY_MODEL");
  const configured=Boolean(apiKey&&model);
  if(body?.action==="status")return json(200,{configured,model:configured?model:null,provider:"Vercel AI Gateway"});
  if(body?.action!=="ask")return json(400,{error:"Unsupported AI coach action."});
  const question=typeof body.question==="string"?body.question.trim():"";
  if(!question||question.length>1200)return json(400,{error:"Enter a question of 1–1,200 characters."});
  if(!configured)return json(503,{configured:false,error:"External AI is not configured. The built-in rules-based coach remains available."});
  const response=await fetch("https://ai-gateway.vercel.sh/v1/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model,messages:[{role:"system",content:"You are a cautious trading-journal reflection coach. Help the user examine process, risk discipline, uncertainty and learning. Do not provide live trade signals, promise outcomes, or tell the user to buy or sell. Distinguish facts from hypotheses, encourage validation, and keep the response educational. You have received no journal data; do not imply otherwise."},{role:"user",content:question}],max_tokens:450,temperature:0.3}),signal:AbortSignal.timeout(25000)});
  if(response.status===429)return json(429,{error:"AI provider rate limit reached. Try again later."});
  if(response.status===402)return json(402,{error:"AI provider budget or billing limit was reached."});
  if(!response.ok)return json(502,{error:"AI provider request failed ("+response.status+"). Check the configured model and provider access."});
  const result=await response.json();const answer=result?.choices?.[0]?.message?.content;
  if(typeof answer!=="string"||!answer.trim())return json(502,{error:"AI provider returned an empty or unsupported response."});
  return json(200,{answer:answer.slice(0,12000),model,provider:"Vercel AI Gateway"});
 }catch(error){console.error("ai-coach failed",error);return json(500,{error:"External AI request failed. Try again later."});}
});
Deno.serve(req=>req.method==="OPTIONS"?new Response("ok",{headers}):req.method!=="POST"?json(405,{error:"Method not allowed."}):handler(req));
