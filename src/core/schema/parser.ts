import { RelationParseError, SchemaParseError } from '../errors/index.js'
import type { ColumnDefinition, ColumnType, RelationReference } from '../types/index.js'

/**
 * Pattern to match explicit type suffix in header
 * Examples: "age:number", "active:boolean", "name:string"
 */
const TYPE_SUFFIX_PATTERN = /^(.+):(\w+)$/

/**
 * Pattern to match relation annotation suffix
 * Examples: "author_id:ref(users.id)", "author_id:ref(users.id, author)"
 */
const RELATION_SUFFIX_PATTERN = /^(.+):ref\(([^()]+)\)$/

/**
 * Pattern to match nullable suffix
 * Examples: "note?", "description?"
 */
const NULLABLE_SUFFIX_PATTERN = /^(.+)\?$/

/**
 * Valid type suffixes that can be explicitly specified
 */
const VALID_TYPES: readonly ColumnType[] = ['string', 'number', 'boolean']

function parseRelationReference(header: string, body: string): RelationReference {
  const args = body.split(',').map((part) => part.trim())

  if (args.length < 1 || args.length > 3) {
    throw new RelationParseError(
      'Relation annotation must be ref(<sheet>.<column>[, <forwardName>[, <inverseName>]])',
      header
    )
  }

  if (args.some((arg) => arg.length === 0)) {
    throw new RelationParseError('Relation annotation arguments cannot be empty', header)
  }

  const target = args[0]
  const dotIndex = target.indexOf('.')
  if (dotIndex <= 0 || dotIndex === target.length - 1) {
    throw new RelationParseError('Relation target must be in the form <sheet>.<column>', header)
  }

  const targetSheet = target.slice(0, dotIndex).trim()
  const targetColumn = target.slice(dotIndex + 1).trim()

  if (!targetSheet || !targetColumn) {
    throw new RelationParseError('Relation target must be in the form <sheet>.<column>', header)
  }

  const relation: RelationReference = { targetSheet, targetColumn }

  if (args[1] !== undefined) {
    relation.forwardName = args[1]
  }
  if (args[2] !== undefined) {
    relation.inverseName = args[2]
  }

  return relation
}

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

  // Detect relation annotations before checking plain type suffixes.
  // Any header containing ":ref(" is treated as a relation annotation; malformed
  // annotations are fatal instead of silently becoming a plain column name.
  if (name.includes(':ref(')) {
    const relationMatch = RELATION_SUFFIX_PATTERN.exec(name)
    if (!relationMatch) {
      throw new RelationParseError('Invalid relation annotation syntax', header)
    }

    const columnName = relationMatch[1].trim()
    if (!columnName) {
      throw new RelationParseError('Column name cannot be empty after parsing', header)
    }
    if (columnName.includes(':')) {
      throw new RelationParseError(
        'Relation columns cannot also declare a type suffix; the type is inferred from the target',
        header
      )
    }
    if (columnName.includes('?')) {
      throw new RelationParseError(
        'Nullable marker "?" must be placed at the end of the relation header',
        header
      )
    }

    return {
      header: trimmed,
      name: columnName,
      type,
      nullable,
      relation: parseRelationReference(header, relationMatch[2]),
    }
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
