import { SchemaParseError } from '../core/errors/index.js'
import type { ColumnDefinition, SheetSchema } from '../core/types/index.js'

interface SchemaNames {
  typeName: string
  propertyName: string
}

/**
 * Check if a string is a valid TypeScript/JavaScript identifier.
 * Supports Unicode letters (e.g. Japanese) in addition to ASCII.
 */
function isValidIdentifier(name: string): boolean {
  return /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(name)
}

/**
 * Capitalize the first character of a word.
 * Already-capitalized words such as "OrderItems" keep their internal casing.
 */
function capitalizeWord(word: string): string {
  if (!word) {
    return word
  }

  if (word === word.toUpperCase()) {
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  }

  return word.charAt(0).toUpperCase() + word.slice(1)
}

/**
 * Convert sheet name to PascalCase interface name
 * Examples: "users" → "Users", "order_items" → "OrderItems", "2024/summary" → "Sheet2024Summary"
 */
function toPascalCase(name: string): string {
  const words = name.split(/[_\s-]+|[^\p{ID_Continue}$]+/u).filter((word) => word.length > 0)

  const pascal = words.map(capitalizeWord).join('')

  if (!pascal) {
    return 'Sheet'
  }

  return /^[\p{ID_Start}_$]/u.test(pascal) ? pascal : `Sheet${pascal}`
}

/**
 * Convert sheet name to camelCase property name
 * Examples: "Users" → "users", "order_items" → "orderItems", "2024/summary" → "sheet2024Summary"
 */
function toCamelCase(name: string): string {
  const pascal = toPascalCase(name)
  return pascal.charAt(0).toLowerCase() + pascal.slice(1)
}

/**
 * Format a column name as a TypeScript property name.
 * Names that are not valid identifiers are emitted as quoted strings.
 */
function formatPropertyName(name: string): string {
  return isValidIdentifier(name) ? name : JSON.stringify(name)
}

/**
 * Format a column name as an object literal key.
 * `__proto__` must use a computed key so it creates an own property.
 */
function formatManifestKey(name: string): string {
  return name === '__proto__' ? `[${JSON.stringify(name)}]` : formatPropertyName(name)
}

/**
 * Reject duplicate column names before generating TypeScript.
 * Headers such as "id" and "id:number" both parse to the property name "id".
 */
function assertUniqueColumnNames(schema: SheetSchema): void {
  const seen = new Map<string, string>()

  for (const column of schema.columns) {
    const existing = seen.get(column.name)
    if (existing !== undefined) {
      throw new SchemaParseError(
        `Duplicate column name "${column.name}" in sheet "${schema.sheetName}" (headers "${existing}" and "${column.header}")`,
        column.header
      )
    }
    seen.set(column.name, column.header)
  }
}

/**
 * Assign unique interface and schema property names to each sheet
 */
function buildSchemaNames(schemas: SheetSchema[]): SchemaNames[] {
  // Reserve generated/imported identifiers to avoid duplicate declarations
  const usedTypeNames = new Set<string>(['SheetORMSchema', 'TypedSchemaManifest'])
  const usedPropertyNames = new Set<string>()

  return schemas.map((schema) => ({
    typeName: makeUnique(toPascalCase(schema.sheetName), usedTypeNames),
    propertyName: makeUnique(toCamelCase(schema.sheetName), usedPropertyNames),
  }))
}

/**
 * Return a unique name by appending a numeric suffix when needed
 */
function makeUnique(base: string, used: Set<string>): string {
  let candidate = base
  let suffix = 2

  while (used.has(candidate)) {
    candidate = `${base}${suffix}`
    suffix += 1
  }

  used.add(candidate)
  return candidate
}

/**
 * Map ColumnType to TypeScript type string
 */
function mapTypeToTS(column: ColumnDefinition): string {
  const baseType = column.type
  return column.nullable ? `${baseType} | null` : baseType
}

/**
 * Generate TypeScript interface for a single sheet schema
 */
function generateInterface(schema: SheetSchema, typeName: string): string {
  const properties = schema.columns
    .map((column) => `  ${formatPropertyName(column.name)}: ${mapTypeToTS(column)};`)
    .join('\n')

  return `export interface ${typeName} {\n${properties}\n}`
}

/**
 * Generate the main schema type that maps sheet names to their types
 */
function generateSchemaType(names: SchemaNames[]): string {
  const properties = names
    .map(({ propertyName, typeName }) => `  ${propertyName}: ${typeName};`)
    .join('\n')

  return `export interface SheetORMSchema {\n${properties}\n}`
}

/**
 * Generate the runtime schema manifest consumed by createClient
 */
function generateManifest(schemas: SheetSchema[], names: SchemaNames[]): string {
  const entries = schemas
    .map((schema, index) => {
      const { propertyName } = names[index]
      const columns = schema.columns
        .map((column) => {
          const key = formatManifestKey(column.name)
          return `      ${key}: { header: ${JSON.stringify(column.header)}, type: ${JSON.stringify(column.type)}, nullable: ${column.nullable} },`
        })
        .join('\n')

      return `  ${propertyName}: {
    sheetName: ${JSON.stringify(schema.sheetName)},
    columns: {
${columns}
    },
  },`
    })
    .join('\n')

  return `export const schema = {\n${entries}\n} as const satisfies TypedSchemaManifest<SheetORMSchema>`
}

/**
 * Generate complete TypeScript type definition file content
 *
 * @param schemas - Array of sheet schemas to generate types for
 * @returns Complete TypeScript file content as string
 */
export function generateTypeDefinition(schemas: SheetSchema[]): string {
  for (const schema of schemas) {
    assertUniqueColumnNames(schema)
  }

  const header = `/**
 * Auto-generated by SheetORM
 * Do not edit this file manually
 */

import type { TypedSchemaManifest } from 'sheet-orm'

`

  if (schemas.length === 0) {
    return `${header}// No sheets found\nexport interface SheetORMSchema {}\n\nexport const schema = {} as const satisfies TypedSchemaManifest<SheetORMSchema>\n`
  }

  const names = buildSchemaNames(schemas)
  const interfaces = schemas
    .map((schema, index) => generateInterface(schema, names[index].typeName))
    .join('\n\n')
  const schemaType = generateSchemaType(names)
  const manifest = generateManifest(schemas, names)

  return `${header}${interfaces}\n\n${schemaType}\n\n${manifest}\n`
}

/**
 * Generate a single interface definition (for testing or partial generation)
 */
export function generateSingleInterface(schema: SheetSchema): string {
  assertUniqueColumnNames(schema)
  const [names] = buildSchemaNames([schema])
  return generateInterface(schema, names.typeName)
}
