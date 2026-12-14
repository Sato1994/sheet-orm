import { InvalidQueryError } from '../core/errors/index.js'
import type { FindManyQuery, OrderBy, Where } from './types.js'

type RowRecord = Record<string, unknown>

const VALID_OPERATORS = new Set([
  'equals',
  'not',
  'in',
  'notIn',
  'lt',
  'lte',
  'gt',
  'gte',
  'contains',
])

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function compareNonNull(left: unknown, right: unknown, field?: string): number {
  if (typeof left === 'number' && typeof right === 'number') {
    return left - right
  }

  if (typeof left === 'string' && typeof right === 'string') {
    if (left < right) {
      return -1
    }
    if (left > right) {
      return 1
    }
    return 0
  }

  if (typeof left === 'boolean' && typeof right === 'boolean') {
    return Number(left) - Number(right)
  }

  throw new InvalidQueryError(
    `Cannot compare values with different types${field ? ` for field "${field}"` : ''}`,
    field
  )
}

function matchesCondition(value: unknown, condition: unknown, field: string): boolean {
  if (!isPlainObject(condition)) {
    return value === condition
  }

  for (const [operator, expected] of Object.entries(condition)) {
    switch (operator) {
      case 'equals':
        if (value !== expected) return false
        break

      case 'not':
        if (value === expected) return false
        break

      case 'in':
        if (!Array.isArray(expected) || !expected.includes(value)) return false
        break

      case 'notIn':
        if (!Array.isArray(expected) || expected.includes(value)) return false
        break

      case 'lt':
      case 'lte':
      case 'gt':
      case 'gte': {
        if (value === null || value === undefined) return false
        const comparison = compareNonNull(value, expected, field)
        if (operator === 'lt' && comparison >= 0) return false
        if (operator === 'lte' && comparison > 0) return false
        if (operator === 'gt' && comparison <= 0) return false
        if (operator === 'gte' && comparison < 0) return false
        break
      }

      case 'contains':
        if (typeof value !== 'string' || typeof expected !== 'string') return false
        if (!value.includes(expected)) return false
        break

      default:
        throw new InvalidQueryError(`Unknown operator "${operator}" for field "${field}"`, field)
    }
  }

  return true
}

/**
 * Check whether a row matches a where clause
 */
export function matchesWhere<Row extends object>(row: Row, where: Where<Row>): boolean {
  const record = row as RowRecord

  for (const [field, condition] of Object.entries(where)) {
    if (condition === undefined) {
      continue
    }

    if (field === 'AND') {
      if (!Array.isArray(condition)) {
        throw new InvalidQueryError('"AND" must be an array', field)
      }
      if (!condition.every((part) => matchesWhere(row, part as Where<Row>))) {
        return false
      }
      continue
    }

    if (field === 'OR') {
      if (!Array.isArray(condition)) {
        throw new InvalidQueryError('"OR" must be an array', field)
      }
      if (!condition.some((part) => matchesWhere(row, part as Where<Row>))) {
        return false
      }
      continue
    }

    if (!matchesCondition(record[field], condition, field)) {
      return false
    }
  }

  return true
}

/**
 * Filter rows with a where clause
 */
export function applyWhere<Row extends object>(rows: Row[], where: Where<Row> | undefined): Row[] {
  if (!where) {
    return rows
  }

  return rows.filter((row) => matchesWhere(row, where))
}

/**
 * Sort rows with an orderBy clause. Null values are always placed last.
 */
export function applyOrderBy<Row extends object>(
  rows: Row[],
  orderBy: OrderBy<Row> | undefined
): Row[] {
  if (!orderBy) {
    return rows
  }

  const items = Array.isArray(orderBy) ? orderBy : [orderBy]
  const entries: Array<[string, 'asc' | 'desc']> = []

  for (const item of items) {
    for (const [field, direction] of Object.entries(item)) {
      if (direction === undefined) {
        continue
      }
      if (direction !== 'asc' && direction !== 'desc') {
        throw new InvalidQueryError(`Invalid sort direction for field "${field}"`, field)
      }
      entries.push([field, direction])
    }
  }

  if (entries.length === 0) {
    return rows
  }

  return [...rows].sort((left, right) => {
    for (const [field, direction] of entries) {
      const leftValue = (left as RowRecord)[field]
      const rightValue = (right as RowRecord)[field]

      if (leftValue === null && rightValue === null) {
        continue
      }
      if (leftValue === null) {
        return 1
      }
      if (rightValue === null) {
        return -1
      }

      const comparison = compareNonNull(leftValue, rightValue, field)
      if (comparison !== 0) {
        return direction === 'asc' ? comparison : -comparison
      }
    }

    return 0
  })
}

/**
 * Apply offset and limit to a row array
 */
export function applyLimitOffset<Row>(
  rows: Row[],
  limit: number | undefined,
  offset: number | undefined
): Row[] {
  const start = offset ?? 0

  if (limit === undefined) {
    return rows.slice(start)
  }

  return rows.slice(start, start + limit)
}

function validateWhere(where: RowRecord, allowedFields: ReadonlySet<string>): void {
  for (const [field, condition] of Object.entries(where)) {
    if (condition === undefined) {
      continue
    }

    if (field === 'AND' || field === 'OR') {
      if (!Array.isArray(condition)) {
        throw new InvalidQueryError(`"${field}" must be an array`, field)
      }
      for (const part of condition) {
        if (!isPlainObject(part)) {
          throw new InvalidQueryError(`"${field}" must contain objects`, field)
        }
        validateWhere(part, allowedFields)
      }
      continue
    }

    if (!allowedFields.has(field)) {
      throw new InvalidQueryError(`Unknown field "${field}" in where clause`, field)
    }

    if (isPlainObject(condition)) {
      for (const operator of Object.keys(condition)) {
        if (!VALID_OPERATORS.has(operator)) {
          throw new InvalidQueryError(`Unknown operator "${operator}" for field "${field}"`, field)
        }
      }
    }
  }
}

function validateOrderBy(
  orderBy: OrderBy<Record<string, unknown>>,
  allowedFields: ReadonlySet<string>
): void {
  const items = Array.isArray(orderBy) ? orderBy : [orderBy]

  for (const item of items) {
    for (const [field, direction] of Object.entries(item)) {
      if (direction === undefined) {
        continue
      }
      if (!allowedFields.has(field)) {
        throw new InvalidQueryError(`Unknown field "${field}" in orderBy clause`, field)
      }
      if (direction !== 'asc' && direction !== 'desc') {
        throw new InvalidQueryError(`Invalid sort direction for field "${field}"`, field)
      }
    }
  }
}

/**
 * Validate a query before executing it
 */
export function validateQuery<Row>(
  query: FindManyQuery<Row>,
  allowedFields: readonly string[]
): void {
  if (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 0)) {
    throw new InvalidQueryError('limit must be a non-negative integer', 'limit')
  }

  if (query.offset !== undefined && (!Number.isInteger(query.offset) || query.offset < 0)) {
    throw new InvalidQueryError('offset must be a non-negative integer', 'offset')
  }

  const allowed = new Set(allowedFields)

  if (query.where) {
    validateWhere(query.where as RowRecord, allowed)
  }

  if (query.orderBy) {
    validateOrderBy(query.orderBy as OrderBy<Record<string, unknown>>, allowed)
  }
}
