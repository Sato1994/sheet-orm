import { CellConversionError } from '../core/errors/index.js'
import type { CellValue } from '../core/types/index.js'
import type { ColumnManifest } from './types.js'

/**
 * Check whether a raw cell value is empty
 */
export function isEmptyCell(raw: CellValue): boolean {
  return raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')
}

/**
 * Convert a raw Google Sheets cell value to the column's TypeScript type
 *
 * Rules:
 * - nullable + empty -> null
 * - string + empty -> ''
 * - number / boolean + empty -> CellConversionError
 * - number must be finite
 * - boolean accepts true/false (case-insensitive)
 *
 * @param raw - Raw cell value
 * @param column - Column metadata
 * @param sheetName - Sheet name used for error context
 * @param property - Property name used for error context
 * @param rowNumber - Optional 1-based sheet row number used for error context
 * @returns Converted value
 * @throws CellConversionError if the value cannot be converted
 */
export function convertCell(
  raw: CellValue,
  column: ColumnManifest,
  sheetName: string,
  property: string,
  rowNumber?: number
): string | number | boolean | null {
  if (isEmptyCell(raw)) {
    if (column.nullable) {
      return null
    }

    if (column.type === 'string') {
      return ''
    }

    throw new CellConversionError(sheetName, property, column.type, rowNumber)
  }

  switch (column.type) {
    case 'string':
      if (typeof raw === 'string') {
        return raw
      }
      if (typeof raw === 'number' || typeof raw === 'boolean') {
        return String(raw)
      }
      throw new CellConversionError(sheetName, property, column.type, rowNumber)

    case 'number': {
      const parsed =
        typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : Number.NaN
      if (!Number.isFinite(parsed)) {
        throw new CellConversionError(sheetName, property, column.type, rowNumber)
      }
      return parsed
    }

    case 'boolean': {
      if (typeof raw === 'boolean') {
        return raw
      }
      if (typeof raw !== 'string') {
        throw new CellConversionError(sheetName, property, column.type, rowNumber)
      }

      const normalized = raw.trim().toLowerCase()
      if (normalized === 'true') {
        return true
      }
      if (normalized === 'false') {
        return false
      }
      throw new CellConversionError(sheetName, property, column.type, rowNumber)
    }
  }
}
