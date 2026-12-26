import { gcm } from "@noble/ciphers/aes.js";
import { pbkdf2 } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { getRandomBytesAsync } from "expo-crypto";
import type { JournalTrade, Side, TradeExecution } from "./storage.types";
import { validateTradeExecution } from "./execution-ledger";
import type { ConfirmedInstrumentSpec } from "./financial-analytics";
import { validateInstrumentSpecs } from "./instrument-spec-validation";

const FORMAT = "SAMFXBOOK-ENCRYPTED-BACKUP";
const VERSION = 3;
const ITERATIONS = 600_000;
const AAD_V1 = utf8ToBytes("SAMFXBOOK_BACKUP_V1");
const AAD_V2 = utf8ToBytes("SAMFXBOOK_BACKUP_V2");
const AAD_V3 = utf8ToBytes("SAMFXBOOK_BACKUP_V3");
const MAX_BACKUP_CHARS = 20 * 1024 * 1024;
const MAX_TRADES = 100_000;
const MAX_EXECUTIONS = 500_000;
const MAX_DECIMAL_CHARS = 128;

type BackupEnvelope = {
  format: typeof FORMAT;
  version: 1 | 2 | 3;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  cipher: "AES-256-GCM";
  salt: string;
  nonce: string;
  ciphertext: string;
};

export type JournalBackup = { trades: JournalTrade[]; executions: TradeExecution[]; instrumentSpecs: ConfirmedInstrumentSpec[] };

function validateTrades(value: unknown): JournalTrade[] {
  if (!Array.isArray(value) || value.length > MAX_TRADES) throw new Error("Backup trade list is invalid or too large.");
  const seenIds = new Set<string>();
  return value.map((item, index) => {
    if (!item || typeof item !== "object") throw new Error(`Invalid trade at row ${index + 1}.`);
    const row = item as Record<string, unknown>;
    const decimal = (field: unknown): field is string =>
      typeof field === "string" && field.length <= MAX_DECIMAL_CHARS && /^(?=.*[1-9])\d+(\.\d+)?$/.test(field);
    if (typeof row.id !== "string" || !row.id || row.id.length > 200 || seenIds.has(row.id) ||
        typeof row.symbol !== "string" || !/^[A-Z0-9._:/ -]{1,32}$/.test(row.symbol) ||
        (row.side !== "Long" && row.side !== "Short") ||
        !decimal(row.entry) || !decimal(row.quantity) ||
        (row.exit !== "" && !decimal(row.exit)) ||
        typeof row.createdAt !== "string" || row.createdAt.length > 64 || !Number.isFinite(Date.parse(row.createdAt)) ||
        (row.closedAt !== undefined && (typeof row.closedAt !== "string" || row.closedAt.length > 64 || !Number.isFinite(Date.parse(row.closedAt))))) {
      throw new Error(`Invalid or duplicate trade data at row ${index + 1}; import was stopped.`);
    }
    const optionalText = (field: unknown, name: string, max: number): string | undefined => {
      if (field === undefined) return undefined;
      if (typeof field !== "string" || field.length > max) throw new Error("Invalid " + name + " in trade row " + (index + 1) + ".");
      return field;
    };
    const initialRiskAmount = optionalText(row.initialRiskAmount, "initial risk amount", MAX_DECIMAL_CHARS);
    const initialRiskCurrency = optionalText(row.initialRiskCurrency, "initial risk currency", 3);
    if ((initialRiskAmount === undefined) !== (initialRiskCurrency === undefined) ||
        (initialRiskAmount !== undefined && (!decimal(initialRiskAmount) || !/^[A-Z]{3}$/.test(initialRiskCurrency!)))) {
      throw new Error("Initial risk must be a positive decimal with a three-letter currency in trade row " + (index + 1) + ".");
    }
    const setup = optionalText(row.setup, "setup", 80);
    const emotion = optionalText(row.emotion, "emotion", 32);
    const notes = optionalText(row.notes, "review notes", 5000);
    const lesson = optionalText(row.lesson, "lesson", 2000);
    const maxFavorablePrice = optionalText(row.maxFavorablePrice, "maximum favorable price", MAX_DECIMAL_CHARS);
    const maxAdversePrice = optionalText(row.maxAdversePrice, "maximum adverse price", MAX_DECIMAL_CHARS);
    for (const [label, value] of [["maximum favorable price", maxFavorablePrice], ["maximum adverse price", maxAdversePrice]] as const) {
      if (value !== undefined && !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) throw new Error("Invalid " + label + " in trade row " + (index + 1) + ".");
    }
    const disciplineScore = row.disciplineScore;
    let screenshots: JournalTrade["screenshots"];
    if (row.screenshots !== undefined) {
      if (!Array.isArray(row.screenshots) || row.screenshots.length > 5) throw new Error("A trade may contain at most five screenshots.");
      screenshots = row.screenshots.map((value, screenshotIndex) => {
        if (!value || typeof value !== "object") throw new Error("Invalid screenshot in trade row " + (index + 1) + ".");
        const shot = value as Record<string, unknown>;
        if (typeof shot.id !== "string" || !shot.id || shot.id.length > 120 || typeof shot.name !== "string" || shot.name.length > 180 ||
            !["image/jpeg","image/png","image/webp"].includes(String(shot.mimeType)) || typeof shot.base64 !== "string" || shot.base64.length > 1_400_000 ||
            !/^[A-Za-z0-9+/]*={0,2}$/.test(shot.base64) || shot.base64.length % 4 !== 0 || typeof shot.addedAt !== "string" || !Number.isFinite(Date.parse(shot.addedAt))) {
          throw new Error("Invalid screenshot " + (screenshotIndex + 1) + " in trade row " + (index + 1) + ".");
        }
        return { id: shot.id, name: shot.name, mimeType: shot.mimeType as "image/jpeg"|"image/png"|"image/webp", base64: shot.base64, addedAt: shot.addedAt };
      });
    }
    if (disciplineScore !== undefined && (!Number.isInteger(disciplineScore) || Number(disciplineScore) < 1 || Number(disciplineScore) > 5)) {
      throw new Error("Discipline score must be an integer from 1 to 5 in trade row " + (index + 1) + ".");
    }
    let ruleViolations: string[] | undefined;
    if (row.ruleViolations !== undefined) {
      if (!Array.isArray(row.ruleViolations) || row.ruleViolations.length > 20 || row.ruleViolations.some(value => typeof value !== "string" || value.length > 80)) {
        throw new Error("Invalid rule violations in trade row " + (index + 1) + ".");
      }
      ruleViolations = row.ruleViolations as string[];
    }
    let confluences: string[] | undefined;
    if (row.confluences !== undefined) {
      if (!Array.isArray(row.confluences) || row.confluences.length > 20 ||
          row.confluences.some(value => typeof value !== "string" || value.length > 64)) {
        throw new Error("Invalid confluences in trade row " + (index + 1) + ".");
      }
      confluences = row.confluences as string[];
    }
    if (emotion !== undefined && !["neutral","calm","confident","anxious","impulsive","frustrated","disciplined"].includes(emotion)) {
      throw new Error("Unsupported emotion in trade row " + (index + 1) + ".");
    }
    let importMetadata: JournalTrade["importMetadata"];
    if (row.importMetadata !== undefined) {
      const meta = row.importMetadata as Record<string, unknown>;
      const headers = Array.isArray(meta?.headers) ? meta.headers : [];
      const rawRow = Array.isArray(meta?.rawRow) ? meta.rawRow : [];
      const mapping = meta?.mapping && typeof meta.mapping === "object" && !Array.isArray(meta.mapping) ? meta.mapping as Record<string, unknown> : {};
      if (!meta || typeof meta !== "object" || !["csv","tsv","semicolon-csv","xlsx"].includes(String(meta.sourceFormat)) ||
          headers.length < 1 || headers.length > 100 || rawRow.length !== headers.length ||
          headers.some(v => typeof v !== "string" || v.length > 256) ||
          rawRow.some(v => typeof v !== "string" || v.length > 4096) ||
          !meta.mapping || typeof meta.mapping !== "object" || Array.isArray(meta.mapping) ||
          (meta.sourceFileName !== undefined && (typeof meta.sourceFileName !== "string" || meta.sourceFileName.length > 256)) ||
          (meta.worksheetName !== undefined && (typeof meta.worksheetName !== "string" || meta.worksheetName.length > 128)) ||
          Object.keys(mapping).some(key => !["symbol","side","entry","exit","quantity","createdAt","closedAt","initialRiskAmount","initialRiskCurrency"].includes(key)) ||
          Object.values(mapping).some(v => v !== null && (!Number.isInteger(v) || (v as number) < 0 || (v as number) >= headers.length)) ||
          (headers as string[]).reduce((n,v)=>n+v.length,0)+(rawRow as string[]).reduce((n,v)=>n+v.length,0)>20_000) {
        throw new Error("Invalid preserved import source data in trade row " + (index + 1) + ".");
      }
      importMetadata = { sourceFormat: meta.sourceFormat as "csv"|"tsv"|"semicolon-csv"|"xlsx", headers: headers as string[], rawRow: rawRow as string[], mapping: mapping as Record<string,number|null>, ...(typeof meta.sourceFileName === "string" && meta.sourceFileName.length <= 256 ? { sourceFileName: meta.sourceFileName } : {}), ...(typeof meta.worksheetName === "string" && meta.worksheetName.length <= 128 ? { worksheetName: meta.worksheetName } : {}) };
    }
    seenIds.add(row.id);
    return {
      id: row.id, symbol: row.symbol, side: row.side as Side,
      entry: row.entry, exit: row.exit as string, quantity: row.quantity,
      createdAt: row.createdAt, ...(typeof row.closedAt === "string" ? { closedAt: row.closedAt } : {}), syncState: "pending",
      ...(initialRiskAmount !== undefined ? { initialRiskAmount, initialRiskCurrency: initialRiskCurrency! } : {}),
      ...(setup !== undefined ? { setup } : {}),
      ...(confluences !== undefined ? { confluences } : {}),
      ...(emotion !== undefined ? { emotion } : {}),
      ...(notes !== undefined ? { notes } : {}),
      ...(lesson !== undefined ? { lesson } : {}),
      ...(disciplineScore !== undefined ? { disciplineScore: Number(disciplineScore) } : {}),
      ...(ruleViolations !== undefined ? { ruleViolations } : {}),
      ...(maxFavorablePrice !== undefined ? { maxFavorablePrice } : {}),
      ...(maxAdversePrice !== undefined ? { maxAdversePrice } : {}),
      ...(screenshots !== undefined ? { screenshots } : {}),
      ...(importMetadata !== undefined ? { importMetadata } : {})
    };
  });
}

function validateExecutions(value: unknown, trades: JournalTrade[]): TradeExecution[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_EXECUTIONS) throw new Error("Backup execution list is invalid or too large.");
  const tradeIds = new Set(trades.map(trade => trade.id));
  const seen = new Set<string>();
  return value.map((item, index) => {
    if (!item || typeof item !== "object") throw new Error(`Invalid execution at row ${index + 1}.`);
    const execution = item as TradeExecution;
    if (typeof execution.id !== "string" || seen.has(execution.id) || !tradeIds.has(execution.tradeId)) {
      throw new Error(`Invalid, duplicate or orphaned execution at row ${index + 1}.`);
    }
    try { validateTradeExecution(execution); }
    catch (error) { throw new Error(`Invalid execution at row ${index + 1}: ${error instanceof Error ? error.message : "validation failed"}`); }
    seen.add(execution.id);
    return execution;
  });
}

export async function createEncryptedBackup(
  trades: JournalTrade[], passphrase: string, executions: TradeExecution[] = [], instrumentSpecs: ConfirmedInstrumentSpec[] = []
): Promise<string> {
  if (passphrase.length < 12) throw new Error("Use a backup passphrase with at least 12 characters.");
  if (trades.length > MAX_TRADES || executions.length > MAX_EXECUTIONS) throw new Error("Too many records for one backup.");
  const validatedTrades = validateTrades(trades);
  const validatedExecutions = validateExecutions(executions, validatedTrades);
  const validatedSpecs = validateInstrumentSpecs(instrumentSpecs);
  const salt = await getRandomBytesAsync(16);
  const nonce = await getRandomBytesAsync(12);
  const key = pbkdf2(sha256, utf8ToBytes(passphrase), salt, { c: ITERATIONS, dkLen: 32 });
  const plaintext = utf8ToBytes(JSON.stringify({
    app: "SamFXBook", version: VERSION, exportedAt: new Date().toISOString(),
    trades: validatedTrades, executions: validatedExecutions, instrumentSpecs: validatedSpecs
  }));
  const ciphertext = gcm(key, nonce, AAD_V3).encrypt(plaintext);
  const envelope: BackupEnvelope = {
    format: FORMAT, version: VERSION, kdf: "PBKDF2-SHA256", iterations: ITERATIONS,
    cipher: "AES-256-GCM", salt: bytesToHex(salt), nonce: bytesToHex(nonce),
    ciphertext: bytesToHex(ciphertext)
  };
  const output = JSON.stringify(envelope);
  if (output.length > MAX_BACKUP_CHARS) throw new Error("Encrypted backup exceeds the supported size.");
  return output;
}

export async function openEncryptedBackup(serialized: string, passphrase: string): Promise<JournalBackup> {
  if (serialized.length > MAX_BACKUP_CHARS) throw new Error("Backup file is too large.");
  if (passphrase.length < 1) throw new Error("Enter the backup passphrase.");
  let envelope: BackupEnvelope;
  try { envelope = JSON.parse(serialized) as BackupEnvelope; }
  catch { throw new Error("This is not a valid SamFXBook backup."); }
  if (!envelope || envelope.format !== FORMAT || ![1, 2, 3].includes(envelope.version) ||
      envelope.kdf !== "PBKDF2-SHA256" || envelope.cipher !== "AES-256-GCM" ||
      envelope.iterations !== ITERATIONS || typeof envelope.salt !== "string" ||
      typeof envelope.nonce !== "string" || typeof envelope.ciphertext !== "string" ||
      !/^[0-9a-f]+$/i.test(envelope.salt) || !/^[0-9a-f]+$/i.test(envelope.nonce) ||
      !/^[0-9a-f]+$/i.test(envelope.ciphertext)) {
    throw new Error("Unsupported or invalid backup format.");
  }
  try {
    const salt = hexToBytes(envelope.salt);
    const nonce = hexToBytes(envelope.nonce);
    const ciphertext = hexToBytes(envelope.ciphertext);
    if (salt.length !== 16 || nonce.length !== 12 || ciphertext.length < 16) throw new Error("Invalid envelope lengths.");
    const key = pbkdf2(sha256, utf8ToBytes(passphrase), salt, { c: ITERATIONS, dkLen: 32 });
    const aad = envelope.version === 1 ? AAD_V1 : envelope.version === 2 ? AAD_V2 : AAD_V3;
    const plaintext = gcm(key, nonce, aad).decrypt(ciphertext);
    const data = JSON.parse(new TextDecoder().decode(plaintext)) as {
      app?: unknown; version?: unknown; trades?: unknown; executions?: unknown; instrumentSpecs?: unknown
    };
    if (data.app !== "SamFXBook" || data.version !== envelope.version) throw new Error("Backup content version mismatch.");
    const restoredTrades = validateTrades(data.trades);
    const restoredExecutions = envelope.version === 1 ? [] : validateExecutions(data.executions, restoredTrades);
    const restoredSpecs = envelope.version < 3 ? [] : validateInstrumentSpecs(data.instrumentSpecs);
    return { trades: restoredTrades, executions: restoredExecutions, instrumentSpecs: restoredSpecs };
  } catch {
    throw new Error("Could not decrypt this backup. Check the passphrase or the file integrity.");
  }
}
