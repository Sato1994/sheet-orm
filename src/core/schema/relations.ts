import { RelationParseError } from '../errors/index.js'
import type { RelationDefinition, SheetSchema } from '../types/index.js'
import { buildSchemaNames, isValidIdentifier } from './naming.js'

const RESERVED_RELATION_NAMES = new Set([
  'AND',
  'OR',
  '__proto__',
  'constructor',
  'prototype',
  'toString',
])

function deriveForwardName(columnName: string): string | null {
  if (columnName.endsWith('_id')) {
    const derived = columnName.slice(0, -3)
    return derived.length > 0 ? derived : null
  }
  if (columnName.endsWith('Id')) {
    const derived = columnName.slice(0, -2)
    return derived.length > 0 ? derived : null
  }
  return null
}

function assertValidRelationName(name: string, context: string, header: string): void {
  if (!isValidIdentifier(name)) {
    throw new RelationParseError(`Invalid relation name "${name}" in ${context}`, header)
  }
  if (RESERVED_RELATION_NAMES.has(name)) {
    throw new RelationParseError(
      `Reserved name "${name}" cannot be used as a relation name in ${context}`,
      header
    )
  }
}

/**
 * Resolve relation annotations into forward and inverse relation definitions.
 *
 * This function is idempotent: it recomputes relations from column annotations
 * every time it is called, and does not mutate the input schemas.
 */
export function resolveRelations(schemas: SheetSchema[]): SheetSchema[] {
  const names = buildSchemaNames(schemas)
  const sheetIndex = new Map<string, number>()

  for (let index = 0; index < schemas.length; index += 1) {
    sheetIndex.set(schemas[index].sheetName, index)
  }

  const hasColumnAnnotations = schemas.some((schema) =>
    schema.columns.some((column) => column.relation !== undefined)
  )
  if (!hasColumnAnnotations) {
    return schemas.map((schema) => {
      const clone: SheetSchema = {
        sheetName: schema.sheetName,
        columns: schema.columns.map((column) => ({ ...column })),
      }
      if (schema.relations && schema.relations.length > 0) {
        clone.relations = schema.relations.map((relation) => ({ ...relation }))
      }
      return clone
    })
  }

  const columnNames = schemas.map((schema) => new Set(schema.columns.map((column) => column.name)))
  const relations: RelationDefinition[][] = schemas.map(() => [])
  const usedRelationNames: Set<string>[] = schemas.map(() => new Set())

  const addRelation = (
    schemaIndex: number,
    definition: RelationDefinition,
    header: string
  ): void => {
    assertValidRelationName(definition.name, `sheet "${schemas[schemaIndex].sheetName}"`, header)

    if (columnNames[schemaIndex].has(definition.name)) {
      throw new RelationParseError(
        `Relation name "${definition.name}" in sheet "${schemas[schemaIndex].sheetName}" collides with an existing column`,
        header
      )
    }

    if (usedRelationNames[schemaIndex].has(definition.name)) {
      throw new RelationParseError(
        `Relation name "${definition.name}" in sheet "${schemas[schemaIndex].sheetName}" collides with another relation`,
        header
      )
    }

    usedRelationNames[schemaIndex].add(definition.name)
    relations[schemaIndex].push(definition)
  }

  const resolvedSchemas: SheetSchema[] = schemas.map((schema) => ({
    sheetName: schema.sheetName,
    columns: schema.columns.map((column) => {
      if (!column.relation) {
        return { ...column }
      }

      const targetIndex = sheetIndex.get(column.relation.targetSheet)
      if (targetIndex === undefined) {
        throw new RelationParseError(
          `Unknown target sheet "${column.relation.targetSheet}" in relation annotation`,
          column.header
        )
      }

      const targetSchema = schemas[targetIndex]
      const targetColumn = targetSchema.columns.find(
        (candidate) => candidate.name === column.relation?.targetColumn
      )

      if (!targetColumn) {
        throw new RelationParseError(
          `Unknown target column "${column.relation.targetColumn}" in sheet "${targetSchema.sheetName}"`,
          column.header
        )
      }

      if (targetColumn.relation) {
        throw new RelationParseError(
          `Target column "${targetColumn.name}" in sheet "${targetSchema.sheetName}" cannot itself be a relation column`,
          column.header
        )
      }

      if (targetColumn.nullable) {
        throw new RelationParseError(
          `Target column "${targetColumn.name}" in sheet "${targetSchema.sheetName}" must not be nullable`,
          column.header
        )
      }

      if (targetColumn.type !== 'string' && targetColumn.type !== 'number') {
        throw new RelationParseError(
          `Target column "${targetColumn.name}" in sheet "${targetSchema.sheetName}" must be string or number`,
          column.header
        )
      }

      return {
        ...column,
        type: targetColumn.type,
      }
    }),
  }))

  for (let schemaIndex = 0; schemaIndex < schemas.length; schemaIndex += 1) {
    const schema = schemas[schemaIndex]

    for (const column of schema.columns) {
      if (!column.relation) {
        continue
      }

      const targetIndex = sheetIndex.get(column.relation.targetSheet)
      if (targetIndex === undefined) {
        // Already validated above; kept for type narrowing safety.
        continue
      }

      const targetSchema = schemas[targetIndex]
      const targetColumn = targetSchema.columns.find(
        (candidate) => candidate.name === column.relation?.targetColumn
      )
      if (!targetColumn) {
        continue
      }

      const forwardName = column.relation.forwardName ?? deriveForwardName(column.name)
      if (forwardName === null) {
        throw new RelationParseError(
          `Cannot derive a relation name from column "${column.name}"; specify a forward relation name explicitly`,
          column.header
        )
      }

      const inverseName = column.relation.inverseName ?? names[schemaIndex].propertyName

      if (targetIndex === schemaIndex && inverseName === names[targetIndex].propertyName) {
        throw new RelationParseError(
          `Self-referencing relation on sheet "${schema.sheetName}" must specify an inverse name different from the sheet property name "${names[targetIndex].propertyName}"`,
          column.header
        )
      }

      addRelation(
        schemaIndex,
        {
          name: forwardName,
          kind: 'many-to-one',
          targetSheet: targetSchema.sheetName,
          targetProperty: names[targetIndex].propertyName,
          localColumn: column.name,
          targetColumn: targetColumn.name,
        },
        column.header
      )

      addRelation(
        targetIndex,
        {
          name: inverseName,
          kind: 'one-to-many',
          targetSheet: schema.sheetName,
          targetProperty: names[schemaIndex].propertyName,
          localColumn: targetColumn.name,
          targetColumn: column.name,
        },
        column.header
      )
    }
  }

  return resolvedSchemas.map((schema, index) =>
    relations[index].length > 0 ? { ...schema, relations: relations[index] } : schema
  )
}
