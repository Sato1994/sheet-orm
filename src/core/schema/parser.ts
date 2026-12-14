import { SchemaParseError } from '../errors/index.js'
import type { ColumnDefinition, ColumnType } from '../types/index.js'

/**
 * Pattern to match explicit type suffix in header
 * Examples: "age:number", "active:boolean", "name:string"
 */
const TYPE_SUFFIX_PATTERN = /^(.+):(\w+)$/

/**
 * Pattern to match nullable suffix
 * Examples: "note?", "description?"
 */
const NULLABLE_SUFFIX_PATTERN = /^(.+)\?$/

/**
 * Valid type suffixes that can be explicitly specified
 */
const VALID_TYPES: readonly ColumnType[] = ['string', 'number', 'boolean']

/**
 * Parse a single header string into a ColumnDefinition
 *
 * Parsing rules (in priority order):
 * 1. Explicit type suffix: "age:number" → { name: "age", type: "number", nullable: false }
 * 2. Nullable suffix: "note?" → { name: "note", type: "string", nullable: true }
 * 3. Combined: "age:number?" → { name: "age", type: "number", nullable: true }
 * 4. Plain header: "name" → { name: "name", type: "string", nullable: false }
 *
 * Header names do not have to be valid TypeScript identifiers. Names that
 * cannot be used as identifiers are quoted by the generator.
 *
 * @param header - Raw header string from spreadsheet
 * @returns Parsed column definition
 * @throws SchemaParseError if header is invalid
 */
export function parseHeader(header: string): ColumnDefinition {
  const trimmed = header.trim()

  if (!trimmed) {
    throw new SchemaParseError('Header cannot be empty', header)
  }

  let name = trimmed
  let type: ColumnType = 'string'
  let nullable = false

  // Check for nullable suffix first (can combine with type)
  const nullableMatch = NULLABLE_SUFFIX_PATTERN.exec(name)
  if (nullableMatch) {
    name = nullableMatch[1]
    nullable = true
  }

  // Check for explicit type suffix
  const typeMatch = TYPE_SUFFIX_PATTERN.exec(name)
  if (typeMatch) {
    name = typeMatch[1]
    const typeCandidate = typeMatch[2].toLowerCase()

    if (!isValidType(typeCandidate)) {
      throw new SchemaParseError(
        `Invalid type suffix: "${typeCandidate}". Valid types are: ${VALID_TYPES.join(', ')}`,
        header
      )
    }

    type = typeCandidate
  }

  // Validate final name
  if (!name) {
    throw new SchemaParseError('Column name cannot be empty after parsing', header)
  }

  return { header: trimmed, name, type, nullable }
}

/**
 * Parse multiple headers into column definitions
 *
 * @param headers - Array of raw header strings
 * @returns Array of parsed column definitions
 */
export function parseHeaders(headers: string[]): ColumnDefinition[] {
  return headers.map((header) => parseHeader(header))
}

/**
 * Type guard to check if a string is a valid ColumnType
 */
function isValidType(value: string): value is ColumnType {
  return VALID_TYPES.includes(value as ColumnType)
}
