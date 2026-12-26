import type { JournalTrade, TradeReviewMetadata } from "./storage.types";
const EMOTIONS = ["neutral","calm","confident","anxious","impulsive","frustrated","disciplined"] as const;
export function reviewMetadataForSync(trade: JournalTrade): TradeReviewMetadata {
 const metadata:TradeReviewMetadata={};
 if(trade.setup!==undefined)metadata.setup=trade.setup;
 if(trade.confluences!==undefined)metadata.confluences=[...trade.confluences];
 if(trade.emotion!==undefined)metadata.emotion=trade.emotion;
 if(trade.notes!==undefined)metadata.notes=trade.notes;
 if(trade.lesson!==undefined)metadata.lesson=trade.lesson;
 validateReviewMetadata(metadata);return metadata;
}
export function validateReviewMetadata(value:unknown):asserts value is TradeReviewMetadata {
 if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Remote trade review metadata must be an object.");
 const row=value as Record<string,unknown>;
 if(Object.keys(row).some(k=>!["setup","confluences","emotion","notes","lesson"].includes(k)))throw new Error("Remote trade review metadata contains an unsupported field.");
 for(const [key,max] of [["setup",80],["emotion",32],["notes",5000],["lesson",2000]] as const){
  const v=row[key];if(v!==undefined&&v!==null&&(typeof v!=="string"||v.length>max))throw new Error("Remote trade review field is invalid: "+key+".");
 }
 if(row.emotion!==undefined&&row.emotion!==null&&!EMOTIONS.includes(row.emotion as typeof EMOTIONS[number]))throw new Error("Remote trade emotion is unsupported.");
 if(row.confluences!==undefined&&(!Array.isArray(row.confluences)||row.confluences.length>20||row.confluences.some(v=>typeof v!=="string"||v.length>64)))throw new Error("Remote trade confluences are invalid.");
 if(JSON.stringify(row).length>8192)throw new Error("Remote trade review metadata is too large.");
}
export function reviewFieldsFromRemote(value:unknown):Pick<JournalTrade,"setup"|"confluences"|"emotion"|"notes"|"lesson">{
 if(value===null||value===undefined)return{};validateReviewMetadata(value);const row=value as TradeReviewMetadata;
 return {
  ...(row.setup!==undefined&&row.setup!==null?{setup:row.setup}:{}),
  ...(row.confluences!==undefined?{confluences:[...row.confluences]}:{}),
  ...(row.emotion!==undefined&&row.emotion!==null?{emotion:row.emotion}:{}),
  ...(row.notes!==undefined&&row.notes!==null?{notes:row.notes}:{}),
  ...(row.lesson!==undefined&&row.lesson!==null?{lesson:row.lesson}:{})
 };
}
