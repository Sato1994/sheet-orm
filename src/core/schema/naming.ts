export interface SchemaNames {
  typeName: string
  propertyName: string
}

/**
 * Check if a string is a valid TypeScript/JavaScript identifier.
 * Supports Unicode letters (e.g. Japanese) in addition to ASCII.
 */
export function isValidIdentifier(name: string): boolean {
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
export function toPascalCase(name: string): string {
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
export function toCamelCase(name: string): string {
  const pascal = toPascalCase(name)
  return pascal.charAt(0).toLowerCase() + pascal.slice(1)
}

/**
 * Format a column name as a TypeScript property name.
 * Names that are not valid identifiers are emitted as quoted strings.
 */
export function formatPropertyName(name: string): string {
  return isValidIdentifier(name) ? name : JSON.stringify(name)
}

/**
 * Format a column name as an object literal key.
 * `__proto__` must use a computed key so it creates an own property.
 */
export function formatManifestKey(name: string): string {
  return name === '__proto__' ? `[${JSON.stringify(name)}]` : formatPropertyName(name)
}

/**
 * Return a unique name by appending a numeric suffix when needed
 */
export function makeUnique(base: string, used: Set<string>): string {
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
 * Assign unique interface and schema property names to each sheet
 */
export function buildSchemaNames(sheets: ReadonlyArray<{ sheetName: string }>): SchemaNames[] {
  // Reserve generated/imported identifiers to avoid duplicate declarations
  const usedTypeNames = new Set<string>(['SheetORMSchema', 'TypedSchemaManifest'])
  const usedPropertyNames = new Set<string>()

  return sheets.map((schema) => ({
    typeName: makeUnique(toPascalCase(schema.sheetName), usedTypeNames),
    propertyName: makeUnique(toCamelCase(schema.sheetName), usedPropertyNames),
  }))
}
