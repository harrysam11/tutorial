import type { ConfirmedInstrumentSpec } from "./financial-analytics";
const DECIMAL=/^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const CURRENCY=/^[A-Z]{3}$/;
const SYMBOL=/^[A-Z0-9._:/ -]{1,32}$/;
const MAX_SPECS=500;
export function validateInstrumentSpec(value:unknown):ConfirmedInstrumentSpec{
 if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Instrument specification must be an object.");
 const row=value as Record<string,unknown>;
 const symbol=typeof row.symbol==="string"?row.symbol.trim().toUpperCase():"";
 const contractMultiplier=typeof row.contractMultiplier==="string"?row.contractMultiplier.trim():"";
 const quoteCurrency=typeof row.quoteCurrency==="string"?row.quoteCurrency.trim().toUpperCase():"";
 const accountCurrency=typeof row.accountCurrency==="string"?row.accountCurrency.trim().toUpperCase():"";
 const quoteToAccountRate=typeof row.quoteToAccountRate==="string"?row.quoteToAccountRate.trim():"";
 const confirmationSource=typeof row.confirmationSource==="string"?row.confirmationSource.trim():"";
 const confirmedAt=typeof row.confirmedAt==="string"?row.confirmedAt:"";
 if(!SYMBOL.test(symbol))throw new Error("Instrument symbol is invalid.");
 if(!DECIMAL.test(contractMultiplier)||!/[1-9]/.test(contractMultiplier))throw new Error("Contract multiplier must be a positive plain decimal.");
 if(!CURRENCY.test(quoteCurrency)||!CURRENCY.test(accountCurrency))throw new Error("Quote and account currencies must be three-letter codes.");
 if(!DECIMAL.test(quoteToAccountRate)||!/[1-9]/.test(quoteToAccountRate))throw new Error("Quote-to-account FX rate must be a positive plain decimal.");
 if(quoteCurrency===accountCurrency&&quoteToAccountRate.replace(/\.0+$/,"")!=="1")throw new Error("FX rate must equal 1 when quote and account currencies match.");
 if(row.confirmedByUser!==true||!confirmationSource||confirmationSource.length>160||!Number.isFinite(Date.parse(confirmedAt)))throw new Error("The specification needs explicit user confirmation, a source and a valid confirmation date.");
 return{symbol,contractMultiplier,quoteCurrency,accountCurrency,quoteToAccountRate,confirmedByUser:true,confirmationSource,confirmedAt};
}
export function instrumentSpecKey(spec:Pick<ConfirmedInstrumentSpec,"symbol"|"accountCurrency">):string{return spec.symbol.trim().toUpperCase()+"::"+spec.accountCurrency.trim().toUpperCase();}
export function validateInstrumentSpecs(value:unknown):ConfirmedInstrumentSpec[]{
 if(!Array.isArray(value)||value.length>MAX_SPECS)throw new Error("Instrument specification list is invalid or too large.");
 const seen=new Set<string>();
 return value.map((item,index)=>{try{const spec=validateInstrumentSpec(item),key=instrumentSpecKey(spec);if(seen.has(key))throw new Error("Duplicate symbol/account-currency specification.");seen.add(key);return spec;}catch(error){throw new Error("Invalid instrument specification "+(index+1)+": "+(error instanceof Error?error.message:"validation failed"));}});
}
