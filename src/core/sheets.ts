import type { GoogleSpreadsheetWorksheet } from 'google-spreadsheet'
import { SchemaMismatchError } from './errors/index.js'
import type { CellValue } from './types/index.js'

/**
 * A single row loaded from a sheet
 */
export interface RawSheetRow {
  /** 1-based row number in the sheet */
  rowNumber: number
  /** Raw cell values keyed by header */
  values: Record<string, CellValue>
}

/**
 * Raw sheet data loaded with unformatted values
 */
export interface RawSheetData {
  headers: string[]
  rows: RawSheetRow[]
}

export interface ReadSheetDataOptions {
  /** Maximum number of data rows to read (excluding the header row) */
  limit?: number
}

function isEmptyValue(value: CellValue): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
}

function normalizeValue(value: unknown): CellValue {
  if (
    value === undefined ||
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value
  }

  return undefined
}

/**
 * Read headers and rows from a worksheet using unformatted values.
 *
 * Google Sheets returns display-formatted strings by default. Using
 * UNFORMATTED_VALUE is required for reliable number and boolean conversion.
 */
export async function readSheetData(
  sheet: GoogleSpreadsheetWorksheet,
  options: ReadSheetDataOptions = {}
): Promise<RawSheetData> {
  let headers: string[]
  try {
    await sheet.loadHeaderRow()
    headers = sheet.headerValues ?? []
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (
      message.includes('No values in the header row') ||
      message.includes('All your header cells are blank')
    ) {
      throw new SchemaMismatchError(sheet.title, [], `Sheet "${sheet.title}" has no header row`)
    }
    if (message.includes('Duplicate header detected')) {
      throw new SchemaMismatchError(sheet.title, [], `Sheet "${sheet.title}" has duplicate headers`)
    }
    throw error
  }

  if (headers.length === 0 || headers.every((header) => !header.trim())) {
    throw new SchemaMismatchError(sheet.title, [], `Sheet "${sheet.title}" has no headers`)
  }

  const lastRow =
    options.limit === undefined ? sheet.rowCount : Math.min(sheet.rowCount, options.limit + 1)

  if (lastRow < 2) {
    return { headers, rows: [] }
  }

  const range = `A2:${sheet.lastColumnLetter}${lastRow}`
  const values = await sheet.getCellsInRange(range, {
    valueRenderOption: 'UNFORMATTED_VALUE',
  })

  if (!Array.isArray(values)) {
    return { headers, rows: [] }
  }

  const rows: RawSheetRow[] = []

  for (let rowIndex = 0; rowIndex < values.length; rowIndex += 1) {
    const rawRow = values[rowIndex]
    if (!Array.isArray(rawRow)) {
      continue
    }

    const normalized = rawRow.map(normalizeValue)
    if (normalized.every(isEmptyValue)) {
      continue
    }

    const rowValues = Object.create(null) as Record<string, CellValue>
    for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
      const header = headers[columnIndex]
      if (!header.trim()) {
        continue
      }
      rowValues[header] = normalized[columnIndex]
    }

    rows.push({
      rowNumber: rowIndex + 2,
      values: rowValues,
    })
  }

  return { headers, rows }
}
