import { read, utils } from "xlsx";
import type { ImportAnalysis } from "./universal-import";
import { analyzeTradeImport } from "./universal-import";

export const MAX_WORKBOOK_BYTES = 10 * 1024 * 1024;

export type WorkbookAnalysis = {
  sheetNames: string[];
  analysis: ImportAnalysis;
  worksheetName: string;
};

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function encodeTsv(rows: string[][]): string {
  return rows.map(row => row.map(value =>
    /[\t\r\n"]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value
  ).join("\t")).join("\n");
}

/** Parse an XLSX entirely on-device. No formulas are evaluated and no network is used. */
export function analyzeTradeWorkbook(bytes: Uint8Array, worksheetName?: string): WorkbookAnalysis {
  if (bytes.byteLength === 0) throw new Error("The selected Excel workbook is empty.");
  if (bytes.byteLength > MAX_WORKBOOK_BYTES) throw new Error("Excel workbook exceeds the 10 MB import limit.");
  let workbook;
  try {
    workbook = read(bytes, { type: "array", cellDates: true, dense: false, bookVBA: false });
  } catch {
    throw new Error("Could not read this Excel workbook. Choose a valid .xlsx file.");
  }
  const sheetNames = workbook.SheetNames;
  if (!sheetNames.length) throw new Error("The Excel workbook contains no worksheets.");
  const name = worksheetName ?? sheetNames[0]!;
  const sheet = workbook.Sheets[name];
  if (!sheet) throw new Error("The selected worksheet is not present in this workbook.");
  const ref = sheet["!ref"];
  if (!ref) throw new Error("The selected worksheet is empty.");
  const range = utils.decode_range(ref);
  const rowCount = range.e.r - range.s.r + 1;
  const columnCount = range.e.c - range.s.c + 1;
  if (rowCount > 10_001) throw new Error("Excel worksheet exceeds the 10,000 data-row limit.");
  if (columnCount > 100) throw new Error("Excel worksheet exceeds the 100-column limit.");
  const rawRows = utils.sheet_to_json<unknown[]>(sheet, {
    header: 1, raw: true, defval: "", blankrows: false
  });
  const rows = rawRows.map(row => row.map(cellText));
  if (rows.length < 2) throw new Error("The selected worksheet needs a header and at least one trade row.");
  const analysis = analyzeTradeImport(encodeTsv(rows));
  const formulaCells = Object.keys(sheet).filter(key => !key.startsWith("!") && !!(sheet as Record<string, { f?: string }>)[key]?.f).length;
  const workbookWarnings = formulaCells
    ? [formulaCells + " formula cell(s) detected. SamFXBook imports cached displayed values only; formulas are never recalculated."]
    : [];
  return {
    sheetNames: [...sheetNames],
    worksheetName: name,
    analysis: {
      ...analysis,
      sourceFormat: "xlsx",
      worksheetName: name,
      workbookWarnings
    }
  };
}
