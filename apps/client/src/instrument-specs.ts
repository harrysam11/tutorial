import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ConfirmedInstrumentSpec } from "./financial-analytics";
import { instrumentSpecKey,validateInstrumentSpec,validateInstrumentSpecs } from "./instrument-spec-validation";
const KEY="samfxbook.instrument-specs.v1";
export async function loadInstrumentSpecs():Promise<ConfirmedInstrumentSpec[]>{
 const raw=await AsyncStorage.getItem(KEY);if(!raw)return[];
 let value:unknown;try{value=JSON.parse(raw);}catch{throw new Error("Saved instrument specifications are corrupted. Restore them from an encrypted backup.");}
 return validateInstrumentSpecs(value);
}
export async function saveInstrumentSpec(value:ConfirmedInstrumentSpec):Promise<ConfirmedInstrumentSpec[]>{
 const spec=validateInstrumentSpec(value),current=await loadInstrumentSpecs(),key=instrumentSpecKey(spec);
 const next=validateInstrumentSpecs([...current.filter(item=>instrumentSpecKey(item)!==key),spec]);
 await AsyncStorage.setItem(KEY,JSON.stringify(next));return next;
}
export async function assertInstrumentSpecMerge(incoming:ConfirmedInstrumentSpec[]):Promise<void>{
 const current=await loadInstrumentSpecs(),validated=validateInstrumentSpecs(incoming),byKey=new Map(current.map(spec=>[instrumentSpecKey(spec),spec]));
 for(const spec of validated){const existing=byKey.get(instrumentSpecKey(spec));if(existing&&JSON.stringify(existing)!==JSON.stringify(spec))throw new Error("Backup contains a different confirmed specification for "+spec.symbol+" / "+spec.accountCurrency+". Resolve that specification before restoring.");}
}
export async function mergeInstrumentSpecs(incoming:ConfirmedInstrumentSpec[]):Promise<number>{
 await assertInstrumentSpecMerge(incoming);
 const current=await loadInstrumentSpecs(),keys=new Set(current.map(instrumentSpecKey));
 const additions=validateInstrumentSpecs(incoming).filter(spec=>!keys.has(instrumentSpecKey(spec)));
 if(additions.length)await AsyncStorage.setItem(KEY,JSON.stringify(validateInstrumentSpecs([...current,...additions])));
 return additions.length;
}
