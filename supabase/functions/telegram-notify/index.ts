import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@1.10.0";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
function json(status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers});}
const handler=withSupabase({auth:"user"},async(req,ctx)=>{
 try{
  const userId=ctx.userClaims?.id;if(!userId)return json(401,{error:"Sign in is required."});
  const body=await req.json();const workspaceId=typeof body?.workspace_id==="string"?body.workspace_id:"";
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId))return json(400,{error:"A valid workspace ID is required."});
  const {data:hasMfa,error:mfaError}=await ctx.supabase.rpc("current_user_has_verified_mfa");if(mfaError)throw mfaError;
  if(hasMfa===true&&ctx.jwtClaims?.aal!=="aal2")return json(403,{error:"Complete authenticator verification before using integrations."});
  const {data:member,error:memberError}=await ctx.supabaseAdmin.from("workspace_members").select("role").eq("workspace_id",workspaceId).eq("user_id",userId).maybeSingle();
  if(memberError)throw memberError;if(!member)return json(403,{error:"Workspace membership is required."});
  const action=body?.action;
  if(action==="schedule_get"){
   const {data,error}=await ctx.supabaseAdmin.rpc("get_telegram_summary_schedule",{p_workspace_id:workspaceId,p_user_id:userId});
   if(error)throw error;const schedule=Array.isArray(data)?data[0]??null:data??null;
   return json(200,{schedule});
  }
  if(action==="schedule_save"){
   const frequency=body?.frequency==="weekly"?"weekly":body?.frequency==="daily"?"daily":"";
   const weekday=frequency==="weekly"?Number(body?.weekday):null;
   const sendTime=typeof body?.send_time==="string"?body.send_time:"";
   const timezone=typeof body?.timezone==="string"?body.timezone.trim():"";
   if(!frequency||!/^([01]\d|2[0-3]):[0-5]\d$/.test(sendTime)||!timezone||timezone.length>80||
      (frequency==="weekly"&&(weekday===null||!Number.isInteger(weekday)||weekday<1||weekday>7)))return json(400,{error:"Choose a valid frequency, time, timezone and weekday."});
   const {data,error}=await ctx.supabaseAdmin.rpc("save_telegram_summary_schedule",{
    p_workspace_id:workspaceId,p_user_id:userId,p_frequency:frequency,p_weekday:weekday,
    p_send_time:sendTime,p_timezone:timezone,p_enabled:body?.enabled===true
   });
   if(error)throw error;return json(200,{schedule:Array.isArray(data)?data[0]:data});
  }
  if(action==="schedule_pause"){
   const {data,error}=await ctx.supabaseAdmin.rpc("set_telegram_summary_schedule_enabled",{
    p_workspace_id:workspaceId,p_user_id:userId,p_enabled:body?.enabled===true
   });
   if(error)throw error;return json(200,{updated:data===true,enabled:body?.enabled===true});
  }
  if(action==="schedule_delete"){
   const {data,error}=await ctx.supabaseAdmin.rpc("delete_telegram_summary_schedule",{p_workspace_id:workspaceId,p_user_id:userId});
   if(error)throw error;return json(200,{deleted:data===true});
  }
  if(action==="schedule_history"){
   const {data,error}=await ctx.supabaseAdmin.rpc("get_telegram_summary_history",{
    p_workspace_id:workspaceId,p_user_id:userId,p_limit:20
   });
   if(error)throw error;return json(200,{history:Array.isArray(data)?data:[]});
  }
  if(action==="save"){
   const token=typeof body.bot_token==="string"?body.bot_token.trim():"";
   const chatId=typeof body.chat_id==="string"?body.chat_id.trim():"";
   if(!/^\d{5,15}:[A-Za-z0-9_-]{20,}$/.test(token)||! /^-?\d{5,20}$/.test(chatId))return json(400,{error:"Enter a valid Telegram bot token and numeric destination chat ID."});
   const {error}=await ctx.supabaseAdmin.rpc("save_telegram_connection",{p_workspace_id:workspaceId,p_user_id:userId,p_bot_token:token,p_chat_id:chatId});
   if(error)throw error;
   return json(200,{saved:true,connected:true,chat_id:chatId});
  }
  if(action==="status"){
   const {data,error}=await ctx.supabaseAdmin.rpc("get_telegram_connection_status",{p_workspace_id:workspaceId,p_user_id:userId});
   if(error)throw error;
   const status=Array.isArray(data)?data[0]:data;
   return json(200,{connected:status?.connected===true,chat_id:status?.chat_id??null,updated_at:status?.updated_at??null});
  }
  if(action==="delete"){
   const {data,error}=await ctx.supabaseAdmin.rpc("delete_telegram_connection",{p_workspace_id:workspaceId,p_user_id:userId});
   if(error)throw error;
   return json(200,{deleted:data===true,connected:false});
  }
  if(action!=="test"&&action!=="summary")return json(400,{error:"Unsupported Telegram action."});
  const {data:connectionData,error:connectionError}=await ctx.supabaseAdmin.rpc("get_telegram_connection",{p_workspace_id:workspaceId,p_user_id:userId});
  if(connectionError)throw connectionError;
  const connection=Array.isArray(connectionData)?connectionData[0]:connectionData;
  if(!connection?.bot_token||!connection?.chat_id)return json(409,{error:"Save your Telegram bot credentials before sending a message."});
  let message="SamFXBook connection test successful. No trade or account data was included.";
  if(action==="summary"){
   const s=body.summary;
   const valid=(v:unknown):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=1000000;
   if(!s||!valid(s.totalTrades)||!valid(s.closedTrades)||!valid(s.wins)||!valid(s.losses)||!valid(s.breakeven)||!valid(s.openTrades)||s.closedTrades>s.totalTrades||s.wins+s.losses+s.breakeven>s.closedTrades)return json(400,{error:"The supplied journal summary is invalid."});
   message=["SamFXBook journal summary","Total trades: "+s.totalTrades,"Closed: "+s.closedTrades+" · Open: "+s.openTrades,"Directional wins: "+s.wins+" · Losses: "+s.losses+" · Breakeven: "+s.breakeven,"This is a journal count summary, not monetary P&L or a trading recommendation."].join("\n");
  }
  const response=await fetch("https://api.telegram.org/bot"+connection.bot_token+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:connection.chat_id,text:message}),signal:AbortSignal.timeout(10000)});
  const result=await response.json().catch(()=>null);
  if(response.status===429)return json(429,{error:"Telegram rate limit reached. Try again later."});
  if(!response.ok||result?.ok!==true)return json(502,{error:"Telegram rejected the request. Verify the saved bot token, chat ID and that the bot can message the destination."});
  return json(200,{sent:true,kind:action,message_id:result.result?.message_id??null});
 }catch{console.error("telegram credential operation failed; provider details redacted");return json(500,{error:"Telegram operation failed. Try again later."});}
});
Deno.serve(req=>req.method==="OPTIONS"?new Response("ok",{headers}):req.method!=="POST"?json(405,{error:"Method not allowed."}):handler(req));
