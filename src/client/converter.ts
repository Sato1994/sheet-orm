import { CellConversionError } from '../core/errors/index.js'
import type { ColumnManifest } from './types.js'

/**
 * Check whether a raw cell value is empty
 */
export function isEmptyCell(raw: string | undefined): boolean {
  return raw === undefined || raw.trim() === ''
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
 * @returns Converted value
 * @throws CellConversionError if the value cannot be converted
 */
export function convertCell(
  raw: string | undefined,
  column: ColumnManifest,
  sheetName: string,
  property: string
): string | number | boolean | null {
  if (isEmptyCell(raw)) {
    if (column.nullable) {
      return null
    }

    if (column.type === 'string') {
      return ''
    }

    throw new CellConversionError(sheetName, property, column.type)
  }

  const value = raw as string

  switch (column.type) {
    case 'string':
      return value

    case 'number': {
      const parsed = Number(value)
      if (!Number.isFinite(parsed)) {
        throw new CellConversionError(sheetName, property, column.type)
      }
      return parsed
    }

    case 'boolean': {
      const normalized = value.trim().toLowerCase()
      if (normalized === 'true') {
        return true
      }
      if (normalized === 'false') {
        return false
      }
      throw new CellConversionError(sheetName, property, column.type)
    }
  }
}
