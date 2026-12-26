function secureCrypto(): Crypto {
  if (typeof crypto === "undefined" || !crypto.getRandomValues) {
    throw new Error("A secure browser context is required for cryptographic operations.");
  }
  return crypto;
}
export function randomUUID(): string {
  const source = secureCrypto();
  if (typeof source.randomUUID !== "function") throw new Error("Secure UUID generation is unavailable.");
  return source.randomUUID();
}
export async function getRandomBytesAsync(byteCount: number): Promise<Uint8Array> {
  if (!Number.isSafeInteger(byteCount) || byteCount < 0 || byteCount > 16 * 1024 * 1024) {
    throw new Error("Requested random byte count is invalid.");
  }
  const source = secureCrypto();
  const output = new Uint8Array(byteCount);
  for (let offset = 0; offset < byteCount; offset += 65_536) {
    source.getRandomValues(output.subarray(offset, Math.min(offset + 65_536, byteCount)));
  }
  return output;
}
