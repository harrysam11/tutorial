import { gcm } from "@noble/ciphers/aes";
import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils";
import { getRandomBytesAsync } from "expo-crypto";
import type { JournalTrade, Side } from "./storage.types";

const FORMAT = "SAMFXBOOK-ENCRYPTED-BACKUP";
const VERSION = 1;
const ITERATIONS = 600_000;
const AAD = utf8ToBytes("SAMFXBOOK_BACKUP_V1");
const MAX_BACKUP_CHARS = 20 * 1024 * 1024;
const MAX_TRADES = 100_000;
const MAX_DECIMAL_CHARS = 128;

type BackupEnvelope = {
  format: typeof FORMAT;
  version: typeof VERSION;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  cipher: "AES-256-GCM";
  salt: string;
  nonce: string;
  ciphertext: string;
};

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
        typeof row.createdAt !== "string" || row.createdAt.length > 64 || !Number.isFinite(Date.parse(row.createdAt))) {
      throw new Error(`Invalid or duplicate trade data at row ${index + 1}; import was stopped.`);
    }
    seenIds.add(row.id);
    return {
      id: row.id, symbol: row.symbol, side: row.side as Side,
      entry: row.entry, exit: row.exit as string, quantity: row.quantity,
      createdAt: row.createdAt, syncState: "pending"
    };
  });
}

export async function createEncryptedBackup(trades: JournalTrade[], passphrase: string): Promise<string> {
  if (passphrase.length < 12) throw new Error("Use a backup passphrase with at least 12 characters.");
  if (trades.length > MAX_TRADES) throw new Error("Too many trades for one backup.");
  const validatedTrades = validateTrades(trades);
  const salt = await getRandomBytesAsync(16);
  const nonce = await getRandomBytesAsync(12);
  const key = pbkdf2(sha256, utf8ToBytes(passphrase), salt, { c: ITERATIONS, dkLen: 32 });
  const plaintext = utf8ToBytes(JSON.stringify({
    app: "SamFXBook", version: VERSION, exportedAt: new Date().toISOString(), trades: validatedTrades
  }));
  const ciphertext = gcm(key, nonce, AAD).encrypt(plaintext);
  const envelope: BackupEnvelope = {
    format: FORMAT, version: VERSION, kdf: "PBKDF2-SHA256", iterations: ITERATIONS,
    cipher: "AES-256-GCM", salt: bytesToHex(salt), nonce: bytesToHex(nonce),
    ciphertext: bytesToHex(ciphertext)
  };
  const output = JSON.stringify(envelope);
  if (output.length > MAX_BACKUP_CHARS) throw new Error("Encrypted backup exceeds the supported size.");
  return output;
}

export async function openEncryptedBackup(serialized: string, passphrase: string): Promise<JournalTrade[]> {
  if (serialized.length > MAX_BACKUP_CHARS) throw new Error("Backup file is too large.");
  if (passphrase.length < 1) throw new Error("Enter the backup passphrase.");
  let envelope: BackupEnvelope;
  try { envelope = JSON.parse(serialized) as BackupEnvelope; }
  catch { throw new Error("This is not a valid SamFXBook backup."); }
  if (!envelope || envelope.format !== FORMAT || envelope.version !== VERSION ||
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
    const plaintext = gcm(key, nonce, AAD).decrypt(ciphertext);
    const data = JSON.parse(new TextDecoder().decode(plaintext)) as { app?: unknown; version?: unknown; trades?: unknown };
    if (data.app !== "SamFXBook" || data.version !== VERSION) throw new Error("Backup content version mismatch.");
    return validateTrades(data.trades);
  } catch {
    throw new Error("Could not decrypt this backup. Check the passphrase or the file integrity.");
  }
}
