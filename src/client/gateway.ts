import type { RawSheetData } from '../core/sheets.js'

/**
 * Raw data loaded from a sheet
 */
export type SheetData = RawSheetData

/**
 * Abstraction over Google Sheets access, used to keep the client testable
 */
export interface SheetDataSource {
  load(): Promise<void>
  getSheet(sheetName: string): Promise<SheetData>
}
