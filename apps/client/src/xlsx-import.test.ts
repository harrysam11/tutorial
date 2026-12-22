import { describe, expect, it } from "vitest";
import { utils, write } from "xlsx";
import { analyzeTradeWorkbook } from "./xlsx-import";
import { mapImportedTrades, diagnoseImportedRows } from "./universal-import";

function workbookBytes(): Uint8Array {
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([
    ["Instrument","Direction","Open Price","Close Price","Volume","Open Time"],
    ["XAUUSD","buy",2000,2010,0.1,new Date("2026-12-01T10:00:00.000Z")]
  ]), "Trades");
  utils.book_append_sheet(book, utils.aoa_to_sheet([
    ["Symbol","Side","Entry","Qty"],
    ["EURUSD","sell",1.1,2]
  ]), "Other");
  return new Uint8Array(write(book, { bookType:"xlsx", type:"array", cellDates:true }) as ArrayBuffer);
}

describe("local XLSX workbook import", () => {
  it("reads first worksheet, suggests known columns and preserves workbook metadata", () => {
    const result = analyzeTradeWorkbook(workbookBytes());
    expect(result.sheetNames).toEqual(["Trades","Other"]);
    expect(result.analysis.suggested).toMatchObject({symbol:0,side:1,entry:2,exit:3,quantity:4,createdAt:5});
    expect(result.analysis.sourceFormat).toBe("xlsx");
    expect(result.analysis.worksheetName).toBe("Trades");
    expect(result.analysis.rows[0]?.[0]).toBe("XAUUSD");
  });
  it("allows an explicit worksheet selection", () => {
    const result = analyzeTradeWorkbook(workbookBytes(), "Other");
    expect(result.worksheetName).toBe("Other");
    expect(result.analysis.suggested).toMatchObject({symbol:0,side:1,entry:2,quantity:3});
  });
  it("preserves XLSX filename, worksheet and source cells in import metadata", () => {
    const result = analyzeTradeWorkbook(workbookBytes(), "Trades");
    const analysis = { ...result.analysis, sourceFileName: "trades.xlsx" };
    const mapped = mapImportedTrades(analysis, analysis.suggested, () => "new-id");
    expect(mapped.trades[0]?.importMetadata).toMatchObject({
      sourceFormat:"xlsx", sourceFileName:"trades.xlsx", worksheetName:"Trades",
      headers:["Instrument","Direction","Open Price","Close Price","Volume","Open Time"],
      rawRow:["XAUUSD","buy","2000","2010","0.1","2026-12-01T10:00:00.000Z"]
    });
  });
  it("rejects empty, oversized and invalid workbooks", () => {
    expect(() => analyzeTradeWorkbook(new Uint8Array())).toThrow(/empty/);
    expect(() => analyzeTradeWorkbook(new Uint8Array(10*1024*1024+1))).toThrow(/10 MB/);
    expect(() => analyzeTradeWorkbook(new Uint8Array([1,2,3,4]))).toThrow(/valid .xlsx/);
  });
});
