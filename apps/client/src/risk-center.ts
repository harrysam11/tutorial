type Decimal={coefficient:bigint;scale:number};
const MAX_LENGTH=64;
function parse(value:string,label:string):Decimal{
 if(typeof value!=="string"||value.length===0||value.length>MAX_LENGTH||!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value))throw new Error(label+" must be a plain decimal string (maximum 64 characters).");
 const [whole="0",fraction=""]=value.split(".");
 return{coefficient:BigInt(whole+fraction),scale:fraction.length};
}
function positive(value:string,label:string):Decimal{const d=parse(value,label);if(d.coefficient<=0n)throw new Error(label+" must be greater than zero.");return d;}
function align(a:Decimal,b:Decimal){const scale=Math.max(a.scale,b.scale);return{a:a.coefficient*10n**BigInt(scale-a.scale),b:b.coefficient*10n**BigInt(scale-b.scale),scale};}
function compare(a:Decimal,b:Decimal){const v=align(a,b);return v.a<v.b?-1:v.a>v.b?1:0;}
function subtract(a:Decimal,b:Decimal):Decimal{const v=align(a,b);return{coefficient:v.a-v.b,scale:v.scale};}
function multiply(a:Decimal,b:Decimal):Decimal{return{coefficient:a.coefficient*b.coefficient,scale:a.scale+b.scale};}
function format(d:Decimal):string{
 const digits=d.coefficient.toString().padStart(d.scale+1,"0");
 if(!d.scale)return digits;
 const whole=digits.slice(0,-d.scale),fraction=digits.slice(-d.scale).replace(/0+$/,"");
 return fraction?whole+"."+fraction:whole;
}
function divideFloor(a:Decimal,b:Decimal,precision:number):string{
 let numerator=a.coefficient*10n**BigInt(b.scale+precision);
 let denominator=b.coefficient*10n**BigInt(a.scale);
 const value=numerator/denominator;
 if(value<=0n)throw new Error("Calculated position size is below the supported precision.");
 return format({coefficient:value,scale:precision});
}
export type PositionSizeInput={equity:string;riskPercent:string;entry:string;stop:string;valuePerPriceUnit:string;side:"Long"|"Short"};
export type PositionSizeResult={riskAmount:string;stopDistance:string;riskPerUnit:string;quantity:string;rounding:"rounded down to 8 decimal places"};
export function calculatePositionSize(input:PositionSizeInput):PositionSizeResult{
 const equity=positive(input.equity,"Account equity"),riskPercent=positive(input.riskPercent,"Risk percentage");
 if(compare(riskPercent,{coefficient:100n,scale:0})>0)throw new Error("Risk percentage cannot exceed 100%.");
 const entry=positive(input.entry,"Entry price"),stop=positive(input.stop,"Stop price"),value=positive(input.valuePerPriceUnit,"Value per price unit");
 if(input.side==="Long"&&compare(stop,entry)>=0)throw new Error("For a long position, the stop price must be below entry.");
 if(input.side==="Short"&&compare(stop,entry)<=0)throw new Error("For a short position, the stop price must be above entry.");
 const distance=subtract(compare(entry,stop)>0?entry:stop,compare(entry,stop)>0?stop:entry);
 const riskAmount=multiply(equity,riskPercent);
 const riskPerUnit=multiply(distance,value);
 const quantity=divideFloor(riskAmount,{coefficient:riskPerUnit.coefficient*100n,scale:riskPerUnit.scale},8);
 return{riskAmount:format({coefficient:riskAmount.coefficient,scale:riskAmount.scale+2}),stopDistance:format(distance),riskPerUnit:format(riskPerUnit),quantity,rounding:"rounded down to 8 decimal places"};
}
export type DailyLossStatus={remaining:string;usedPercent:number;limitReached:boolean};
export function calculateDailyLossStatus(dailyLoss:string,dailyLossLimit:string):DailyLossStatus{
 const loss=parse(dailyLoss,"Daily loss"),limit=positive(dailyLossLimit,"Daily loss limit");
 if(compare(loss,limit)>=0)return{remaining:"0",usedPercent:100,limitReached:true};
 const remaining=subtract(limit,loss);
 const basisPoints=(loss.coefficient*10n**BigInt(limit.scale+4))/(limit.coefficient*10n**BigInt(loss.scale));
 const usedPercent=Number(basisPoints)/100;
 return{remaining:format(remaining),usedPercent:Math.max(0,Math.min(100,usedPercent)),limitReached:false};
}
