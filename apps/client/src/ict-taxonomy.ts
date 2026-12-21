export const ICT_SETUP_PRESETS=[
 "OTE continuation","Liquidity sweep reversal","CISD displacement","FVG retracement",
 "Order Block mitigation","SMT divergence","Premium/Discount reversal","Kill Zone continuation"
] as const;
export const ICT_CONFLUENCE_PRESETS=[
 "Liquidity sweep","CISD","FVG","Order Block","OTE","SMT","Premium/Discount","Kill Zone",
 "BOS","MSS","CHOCH","Equal highs/lows","Displacement","Breaker block","Mitigation block"
] as const;
/** Toggle one recorded tag, deduplicate case-insensitively and cap at the backup schema limit. */
export function toggleConfluenceSelection(current:string[],value:string):string[]{
 const label=value.trim();if(!label)return current;
 const existing=current.findIndex(item=>item.trim().toLowerCase()===label.toLowerCase());
 if(existing>=0)return current.filter((_,index)=>index!==existing);
 return current.length>=20?current:[...current,label];
}
