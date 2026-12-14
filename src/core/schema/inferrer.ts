import type { ColumnType } from '../types/index.js'

/**
 * Default number of rows to sample for type inference
 */
const DEFAULT_SAMPLE_SIZE = 100

/**
 * Infer the TypeScript type from an array of cell values
 *
 * Inference rules:
 * 1. If all non-empty values are numeric → "number"
 * 2. If all non-empty values are "true" or "false" → "boolean"
 * 3. Otherwise → "string"
 *
 * @param values - Array of cell values (as strings from spreadsheet)
 * @param sampleSize - Maximum number of values to analyze
 * @returns Inferred column type
 */
export function inferType(values: string[], sampleSize: number = DEFAULT_SAMPLE_SIZE): ColumnType {
  // Take only the sample size
  const sample = values.slice(0, sampleSize)

  // Filter out empty values
  const nonEmpty = sample.filter((v) => v !== null && v !== undefined && v.trim() !== '')

  // If no values, default to string
  if (nonEmpty.length === 0) {
    return 'string'
  }

  // Check if all values are boolean
  if (nonEmpty.every(isBoolean)) {
    return 'boolean'
  }

  // Check if all values are numeric
  if (nonEmpty.every(isNumeric)) {
    return 'number'
  }

  // Default to string
  return 'string'
}

/**
 * Check if a column contains any null/empty values
 *
 * @param values - Array of cell values
 * @param sampleSize - Maximum number of values to analyze
 * @returns true if any value is empty/null
 */
export function hasNullValues(values: string[], sampleSize: number = DEFAULT_SAMPLE_SIZE): boolean {
  const sample = values.slice(0, sampleSize)
  return sample.some((v) => v === null || v === undefined || v.trim() === '')
}

/**
 * Infer type and nullability from values
 *
 * @param values - Array of cell values
 * @param sampleSize - Maximum number of values to analyze
 * @returns Object with inferred type and nullable flag
 */
export function inferTypeWithNullability(
  values: string[],
  sampleSize: number = DEFAULT_SAMPLE_SIZE
): { type: ColumnType; nullable: boolean } {
  return {
    type: inferType(values, sampleSize),
    nullable: hasNullValues(values, sampleSize),
  }
}

/**
 * Check if a string value represents a boolean
 */
function isBoolean(value: string): boolean {
  const normalized = value.trim().toLowerCase()
  return normalized === 'true' || normalized === 'false'
}

/**
 * Check if a string value represents a number
 */
function isNumeric(value: string): boolean {
  const trimmed = value.trim()

  // Empty string is not numeric
  if (trimmed === '') {
    return false
  }

  // Use Number to parse and check for NaN
  const num = Number(trimmed)
  return !Number.isNaN(num) && Number.isFinite(num)
}
