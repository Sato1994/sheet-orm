/**
 * Raw data loaded from a sheet
 */
export interface SheetData {
  headers: string[]
  rows: Array<Record<string, string | undefined>>
}

/**
 * Abstraction over Google Sheets access, used to keep the client testable
 */
export interface SheetDataSource {
  load(): Promise<void>
  getSheet(sheetName: string): Promise<SheetData>
}
