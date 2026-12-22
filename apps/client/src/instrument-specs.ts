import type { ConfirmedInstrumentSpec } from "./financial-analytics";
import { loadInstrumentSpecs as loadStoredSpecs, saveInstrumentSpec as saveStoredSpec } from "./storage";
import { instrumentSpecKey, validateInstrumentSpec, validateInstrumentSpecs } from "./instrument-spec-validation";
export async function loadInstrumentSpecs():Promise<ConfirmedInstrumentSpec[]>{return validateInstrumentSpecs(await loadStoredSpecs());}
export async function saveInstrumentSpec(value:ConfirmedInstrumentSpec):Promise<ConfirmedInstrumentSpec[]>{return validateInstrumentSpecs(await saveStoredSpec(validateInstrumentSpec(value)));}
export async function assertInstrumentSpecMerge(incoming:ConfirmedInstrumentSpec[]):Promise<void>{
 const current=await loadInstrumentSpecs(),validated=validateInstrumentSpecs(incoming),byKey=new Map(current.map(s=>[instrumentSpecKey(s),s]));
 for(const spec of validated){const old=byKey.get(instrumentSpecKey(spec));if(old&&JSON.stringify(old)!==JSON.stringify(spec))throw new Error("Backup contains a different confirmed specification for "+spec.symbol+" / "+spec.accountCurrency+". Resolve that specification before restoring.");}
}
export async function mergeInstrumentSpecs(incoming:ConfirmedInstrumentSpec[]):Promise<number>{
 await assertInstrumentSpecMerge(incoming);const current=await loadInstrumentSpecs(),keys=new Set(current.map(instrumentSpecKey)),additions=validateInstrumentSpecs(incoming).filter(s=>!keys.has(instrumentSpecKey(s)));
 for(const spec of additions)await saveInstrumentSpec(spec);return additions.length;
}
