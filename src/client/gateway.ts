import type { RawSheetData } from '../core/sheets.js'

/**
 * Raw data loaded from a sheet
 */
export type SheetData = RawSheetData

/**
 * Cell value serialized for writing to Google Sheets
 */
export type WriteCellValue = string | number | boolean

/**
 * A single cell update, addressed by 1-based row number and 0-based column index
 */
export interface CellUpdate {
  /** 1-based row number in the sheet */
  rowNumber: number
  /** 0-based column index in the sheet header row */
  columnIndex: number
  /** Value to write to the cell */
  value: WriteCellValue
}

/**
 * Abstraction over Google Sheets access, used to keep the client testable
 */
export interface SheetDataSource {
  load(): Promise<void>
  getSheet(sheetName: string): Promise<SheetData>
  /** Throw if this data source does not support write operations */
  assertWritable(): void
  appendRow(sheetName: string, values: readonly WriteCellValue[]): Promise<void>
  updateCells(sheetName: string, updates: readonly CellUpdate[]): Promise<void>
  deleteRow(sheetName: string, rowNumber: number): Promise<void>
}
