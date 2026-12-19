import type { JournalTrade, Side } from "./storage.types";

const MAX_CSV_CHARS = 2 * 1024 * 1024;
const MAX_ROWS = 10_000;
const DECIMAL = /^(?=.*[1-9])\d+(\.\d+)?$/;

function recordsFromCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let quoteClosed = false;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; quoteClosed = true; }
      } else field += char;
      continue;
    }

    if (quoteClosed && char !== "," && char !== "\n" && char !== "\r") {
      throw new Error("CSV contains unexpected characters after a closing quote.");
    }
    if (char === '"') {
      if (field.length !== 0 || quoteClosed) throw new Error("CSV contains a quote in an invalid position.");
      quoted = true;
    } else if (char === ",") {
      row.push(field); field = ""; quoteClosed = false;
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(field); field = ""; quoteClosed = false;
      if (row.some(value => value.trim() !== "")) rows.push(row);
      row = [];
    } else field += char;
  }

  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(field);
  if (row.some(value => value.trim() !== "")) rows.push(row);
  return rows;
}

/**
 * Import the documented journal CSV shape only. This deliberately does not
 * guess broker-specific formats, account currency, fees, fills, or P&L.
 */
export function parseTradeCsv(
  input: string,
  idFactory: () => string,
  now: () => string = () => new Date().toISOString()
): JournalTrade[] {
  if (input.length > MAX_CSV_CHARS) throw new Error("CSV exceeds the 2 MB import limit.");
  const rows = recordsFromCsv(input);
  if (rows.length < 2) throw new Error("CSV needs a header and at least one trade row.");
  if (rows.length - 1 > MAX_ROWS) throw new Error("CSV exceeds the 10,000 trade import limit.");
  const headerRow = rows[0];
  if (!headerRow) throw new Error("CSV header row is missing.");
  const headers = headerRow.map((value, index) => (index === 0 ? value.replace(/^\\uFEFF/, "") : value).trim().toLowerCase());
  const required = ["symbol", "side", "entry", "exit", "quantity"];
  for (const name of required) {
    if (!headers.includes(name)) throw new Error(`CSV is missing the required "${name}" column.`);
  }
  if (new Set(headers).size !== headers.length) throw new Error("CSV contains duplicate column names.");
  const index = (name: string) => headers.indexOf(name);
  const trades: JournalTrade[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    if (!cells) throw new Error(`CSV row ${i + 1} is missing.`);
    if (cells.length !== headers.length) throw new Error(`CSV row ${i + 1} has ${cells.length} fields; expected ${headers.length}.`);
    const value = (name: string) => cells[index(name)]?.trim() ?? "";
    const symbol = value("symbol").toUpperCase();
    const rawSide = value("side").toLowerCase();
    const side: Side | null = rawSide === "long" ? "Long" : rawSide === "short" ? "Short" : null;
    const entry = value("entry");
    const exit = value("exit");
    const quantity = value("quantity");
    const rawDate = index("createdat") >= 0 ? value("createdat") : "";
    const createdAt = rawDate || now();
    if (!/^[A-Z0-9._:/ -]{1,32}$/.test(symbol) || !side ||
        !DECIMAL.test(entry) || !DECIMAL.test(quantity) ||
        (exit !== "" && !DECIMAL.test(exit)) ||
        !Number.isFinite(Date.parse(createdAt))) {
      throw new Error(`CSV row ${i + 1} contains an invalid symbol, side, price, quantity, or date.`);
    }
    trades.push({
      id: "trade-" + idFactory(), symbol, side, entry, exit, quantity,
      createdAt, syncState: "pending"
    });
  }
  return trades;
}
