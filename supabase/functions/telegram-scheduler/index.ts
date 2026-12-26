import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{
  status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}
});

Deno.serve(async(req:Request)=>{
  if(req.method!=="POST")return json(405,{error:"Method not allowed."});
  try{
    const body=await req.json();
    const timestamp=Number(body?.timestamp);
    const nonce=typeof body?.nonce==="string"?body.nonce:"";
    const signature=typeof body?.signature==="string"?body.signature:"";
    if(!Number.isSafeInteger(timestamp)||!/^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(nonce)||!/^[0-9a-f]{64}$/i.test(signature)){
      return json(400,{error:"Invalid scheduler request."});
    }
    const url=Deno.env.get("SUPABASE_URL");
    const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if(!url||!serviceKey)return json(503,{error:"Scheduler is not configured."});
    const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:verified,error:verifyError}=await admin.rpc("verify_telegram_scheduler_request",{
      p_timestamp:timestamp,p_nonce:nonce,p_signature:signature
    });
    if(verifyError||verified!==true)return json(401,{error:"Invalid or expired scheduler signature."});

    const {data:items,error:claimError}=await admin.rpc("claim_due_telegram_summaries");
    if(claimError)throw claimError;
    let sent=0,failed=0;
    for(const item of (Array.isArray(items)?items:[])){
      const deliveryId=String(item.delivery_id);
      let state:"sent"|"failed"="failed";
      let messageId:number|null=null;
      let errorCode="delivery_failed";
      try{
        const message=[
          "SamFXBook scheduled journal summary",
          "Total trades: "+Number(item.total_trades||0),
          "Closed: "+Number(item.closed_trades||0)+" · Open: "+Number(item.open_trades||0),
          "Wins: "+Number(item.wins||0)+" · Losses: "+Number(item.losses||0)+" · Breakeven: "+Number(item.breakeven||0),
          "Aggregate journal counts only. No monetary P&L or trade notes were shared."
        ].join("\n");
        const response=await fetch("https://api.telegram.org/bot"+item.bot_token+"/sendMessage",{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({chat_id:item.chat_id,text:message}),
          signal:AbortSignal.timeout(10000)
        });
        const result=await response.json().catch(()=>null);
        if(response.ok&&result?.ok===true){
          state="sent";messageId=Number.isSafeInteger(result.result?.message_id)?result.result.message_id:null;
        }else{
          errorCode=response.status===429?"telegram_rate_limited":"telegram_rejected";
        }
      }catch{
        errorCode="telegram_network_error";
      }
      const {error:completeError}=await admin.rpc("complete_telegram_summary_delivery",{
        p_delivery_id:deliveryId,p_status:state,p_message_id:messageId,p_error_code:state==="failed"?errorCode:null
      });
      if(completeError){failed++;continue;}
      if(state==="sent")sent++;else failed++;
    }
    return json(200,{processed:sent+failed,sent,failed});
  }catch{
    // Never log provider URLs, bot tokens, request bodies, or database exception text.
    return json(500,{error:"Scheduled Telegram delivery failed."});
  }
});
