import { InvalidQueryError, InvalidWriteError, SchemaMismatchError } from '../core/errors/index.js'
import type { CellUpdate, WriteCellValue } from './gateway.js'
import { validateQuery } from './query.js'
import type { ColumnManifest, SheetManifest, Where } from './types.js'

type NormalizedValue = string | number | boolean | null

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function createRecord<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>
}

function normalizeFieldValue(
  property: string,
  value: unknown,
  column: ColumnManifest,
  sheetName: string
): NormalizedValue {
  if (value === null) {
    if (!column.nullable) {
      throw new InvalidWriteError(`Field "${property}" does not allow null`, property, sheetName)
    }
    return null
  }

  const nullableSuffix = column.nullable ? ' or null' : ''

  switch (column.type) {
    case 'string':
      if (typeof value !== 'string') {
        throw new InvalidWriteError(
          `Field "${property}" must be a string${nullableSuffix}`,
          property,
          sheetName
        )
      }
      // Reads treat blank or whitespace-only cells as empty. Normalize the same way
      // so returned rows match subsequent reads.
      if (value.trim() === '') {
        return column.nullable ? null : ''
      }
      return value

    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new InvalidWriteError(
          `Field "${property}" must be a finite number${nullableSuffix}`,
          property,
          sheetName
        )
      }
      return value

    case 'boolean':
      if (typeof value !== 'boolean') {
        throw new InvalidWriteError(
          `Field "${property}" must be a boolean${nullableSuffix}`,
          property,
          sheetName
        )
      }
      return value
  }
}

function validateUnknownFields(data: Record<string, unknown>, manifest: SheetManifest): void {
  for (const key of Object.keys(data)) {
    if (!Object.hasOwn(manifest.columns, key)) {
      throw new InvalidWriteError(`Unknown field "${key}" in write data`, key, manifest.sheetName)
    }
  }
}

/**
 * Validate and normalize create input.
 *
 * - Non-nullable fields are required.
 * - Nullable fields default to null when omitted.
 * - Empty and whitespace-only strings are normalized to match read semantics.
 */
export function validateCreateData(
  data: unknown,
  manifest: SheetManifest
): Record<string, NormalizedValue> {
  if (!isPlainObject(data)) {
    throw new InvalidWriteError('data must be an object', 'data', manifest.sheetName)
  }

  validateUnknownFields(data, manifest)

  const normalized = createRecord<NormalizedValue>()

  for (const [property, column] of Object.entries(manifest.columns)) {
    const value = Object.hasOwn(data, property) ? data[property] : undefined

    if (value === undefined) {
      if (column.nullable) {
        normalized[property] = null
        continue
      }
      throw new InvalidWriteError(
        `Missing required field "${property}" in create data`,
        property,
        manifest.sheetName
      )
    }

    normalized[property] = normalizeFieldValue(property, value, column, manifest.sheetName)
  }

  return normalized
}

/**
 * Validate and normalize update input.
 *
 * Undefined properties are treated as omitted. At least one field must be provided.
 */
export function validateUpdateData(
  data: unknown,
  manifest: SheetManifest
): Record<string, NormalizedValue> {
  if (!isPlainObject(data)) {
    throw new InvalidWriteError('data must be an object', 'data', manifest.sheetName)
  }

  validateUnknownFields(data, manifest)

  const normalized = createRecord<NormalizedValue>()
  let fieldCount = 0

  for (const [property, value] of Object.entries(data)) {
    if (value === undefined) {
      continue
    }

    const column = manifest.columns[property]
    if (!column) {
      continue
    }

    normalized[property] = normalizeFieldValue(property, value, column, manifest.sheetName)
    fieldCount += 1
  }

  if (fieldCount === 0) {
    throw new InvalidWriteError(
      'Update data must include at least one field',
      'data',
      manifest.sheetName
    )
  }

  return normalized
}

function countWherePredicates(where: Record<string, unknown>): number {
  let count = 0

  for (const [field, condition] of Object.entries(where)) {
    if (condition === undefined) {
      continue
    }

    if (field === 'AND' || field === 'OR') {
      if (!Array.isArray(condition)) {
        continue
      }

      if (condition.length === 0) {
        throw new InvalidQueryError(`"${field}" must contain at least one condition`, field)
      }

      for (const part of condition) {
        const partCount = countWherePredicates(part as Record<string, unknown>)
        if (partCount === 0) {
          throw new InvalidQueryError(`"${field}" must contain at least one condition`, field)
        }
        count += partCount
      }
      continue
    }

    if (isPlainObject(condition)) {
      const definedOperators = Object.entries(condition).filter(([, value]) => value !== undefined)
      if (definedOperators.length === 0) {
        throw new InvalidQueryError(`Condition for field "${field}" must not be empty`, field)
      }
    }

    count += 1
  }

  return count
}

/**
 * Validate a where clause for update or delete.
 *
 * `where` is required and must contain at least one effective condition,
 * including inside nested AND / OR groups.
 */
export function validateNonEmptyWhere<Row>(
  where: Where<Row> | undefined,
  allowedFields: readonly string[]
): void {
  if (where === undefined) {
    throw new InvalidQueryError('where is required for update and delete', 'where')
  }

  validateQuery({ where }, allowedFields)

  const whereObject = where as unknown as Record<string, unknown>
  if (countWherePredicates(whereObject) === 0) {
    throw new InvalidQueryError('where must contain at least one condition', 'where')
  }
}

/**
 * Serialize a normalized typed value for the Google Sheets API.
 */
export function serializeWriteValue(value: NormalizedValue): WriteCellValue {
  return value === null ? '' : value
}

/**
 * Build a row array ordered to match the sheet's header row.
 */
export function buildCreateRowValues(
  headers: readonly string[],
  manifest: SheetManifest,
  data: Record<string, NormalizedValue>
): WriteCellValue[] {
  const values = Array.from({ length: headers.length }, () => '') as WriteCellValue[]

  for (const [property, value] of Object.entries(data)) {
    const column = manifest.columns[property]
    if (!column) {
      continue
    }

    const columnIndex = headers.indexOf(column.header)
    if (columnIndex === -1) {
      throw new SchemaMismatchError(manifest.sheetName, [column.header])
    }

    values[columnIndex] = serializeWriteValue(value)
  }

  return values
}

/**
 * Build cell updates for the specified fields, using the sheet header order.
 */
export function buildUpdateCells(
  rowNumber: number,
  headers: readonly string[],
  manifest: SheetManifest,
  data: Record<string, NormalizedValue>
): CellUpdate[] {
  const updates: CellUpdate[] = []

  for (const [property, value] of Object.entries(data)) {
    const column = manifest.columns[property]
    if (!column) {
      continue
    }

    const columnIndex = headers.indexOf(column.header)
    if (columnIndex === -1) {
      throw new SchemaMismatchError(manifest.sheetName, [column.header])
    }

    updates.push({
      rowNumber,
      columnIndex,
      value: serializeWriteValue(value),
    })
  }

  return updates
}
