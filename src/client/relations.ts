import {
  DuplicateRelationKeyError,
  ForeignKeyNotFoundError,
  InvalidQueryError,
  RelationIntegrityError,
  SchemaMismatchError,
} from '../core/errors/index.js'
import type { RawSheetRow } from '../core/sheets.js'
import type { RelationManifest } from '../core/types/index.js'
import { convertCell } from './converter.js'
import type { SheetData, SheetDataSource } from './gateway.js'
import {
  applyLimitOffset,
  applyOrderBy,
  collectOrderByFields,
  collectWhereFields,
  matchesWhere,
  validateQuery,
} from './query.js'
import type {
  ColumnManifest,
  FindManyQuery,
  OrderBy,
  SchemaManifest,
  SheetManifest,
  Where,
} from './types.js'

type RelationKey = string | number
type RowRecord = Record<string, unknown>

export type IncludeQueryOptions = FindManyQuery<RowRecord>
export type NormalizedInclude = Record<string, true | IncludeQueryOptions>

export interface IncludeCandidate {
  row: RawSheetRow
  result: RowRecord
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export function createRecord<T = unknown>(): Record<string, T> {
  return Object.create(null) as Record<string, T>
}

function getSchemaManifest(schema: SchemaManifest, property: string): SheetManifest | undefined {
  return Object.hasOwn(schema, property) ? schema[property] : undefined
}

function getRelationTarget(schema: SchemaManifest, relation: RelationManifest): SheetManifest {
  const target = getSchemaManifest(schema, relation.targetProperty)
  if (!target) {
    throw new InvalidQueryError(
      `Relation targets unknown schema property "${relation.targetProperty}"`
    )
  }
  if (relation.targetSheet !== target.sheetName) {
    throw new SchemaMismatchError(
      relation.targetSheet,
      [],
      `Relation target sheet "${relation.targetSheet}" does not match schema sheetName "${target.sheetName}" for property "${relation.targetProperty}"`
    )
  }
  return target
}

function resolveIncludeTarget(
  schema: SchemaManifest,
  relation: RelationManifest,
  name: string
): SheetManifest {
  const target = getSchemaManifest(schema, relation.targetProperty)
  if (!target) {
    throw new InvalidQueryError(
      `Relation "${name}" targets unknown schema property "${relation.targetProperty}"`,
      name
    )
  }
  if (relation.targetSheet !== target.sheetName) {
    throw new SchemaMismatchError(
      relation.targetSheet,
      [],
      `Relation target sheet "${relation.targetSheet}" does not match schema sheetName "${target.sheetName}" for property "${relation.targetProperty}"`
    )
  }
  return target
}

export function validateHeaders(manifest: SheetManifest, headers: string[]): void {
  const missingHeaders = Object.values(manifest.columns)
    .map((column) => column.header)
    .filter((header) => !headers.includes(header))

  if (missingHeaders.length > 0) {
    throw new SchemaMismatchError(manifest.sheetName, missingHeaders)
  }
}

export function convertProjectedRow(
  row: RawSheetRow,
  columns: Record<string, ColumnManifest>,
  sheetName: string,
  fields: ReadonlySet<string>
): RowRecord {
  const record = createRecord()

  for (const property of fields) {
    if (!Object.hasOwn(columns, property)) {
      continue
    }

    const column = columns[property]
    record[property] = convertCell(
      row.values[column.header],
      column,
      sheetName,
      property,
      row.rowNumber
    )
  }

  return record
}

export function convertFullRow(row: RawSheetRow, manifest: SheetManifest): RowRecord {
  const allFields = new Set(Object.keys(manifest.columns))
  return convertProjectedRow(row, manifest.columns, manifest.sheetName, allFields)
}

/**
 * Per-operation sheet reader with caching so each sheet is loaded at most once.
 */
export interface OperationContext {
  load(): Promise<void>
  getSheet(property: string): Promise<{ manifest: SheetManifest; data: SheetData }>
}

export function createOperationContext(
  schema: SchemaManifest,
  dataSource: SheetDataSource
): OperationContext {
  const sheets = new Map<string, Promise<SheetData>>()
  let loaded = false

  const context: OperationContext = {
    async load(): Promise<void> {
      if (loaded) {
        return
      }
      await dataSource.load()
      loaded = true
    },

    async getSheet(property: string) {
      const manifest = getSchemaManifest(schema, property)
      if (!manifest) {
        throw new InvalidQueryError(`Unknown sheet property "${property}" in schema`)
      }

      await context.load()

      let pending = sheets.get(manifest.sheetName)
      if (!pending) {
        pending = dataSource.getSheet(manifest.sheetName).then((data) => {
          validateHeaders(manifest, data.headers)
          return data
        })
        sheets.set(manifest.sheetName, pending)
      }

      return { manifest, data: await pending }
    },
  }

  return context
}

export function isEmptyRelationKey(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '')
}

function toRelationKey(
  converted: string | number | boolean | null,
  sheetName: string,
  columnName: string
): RelationKey | null {
  if (converted === null) {
    return null
  }
  if (typeof converted === 'boolean') {
    throw new InvalidQueryError(
      `Relation key column "${columnName}" in sheet "${sheetName}" must be string or number`
    )
  }
  if (isEmptyRelationKey(converted)) {
    return null
  }
  return converted
}

function getColumnManifest(manifest: SheetManifest, columnName: string): ColumnManifest {
  if (!Object.hasOwn(manifest.columns, columnName)) {
    throw new InvalidQueryError(
      `Unknown relation column "${columnName}" in sheet "${manifest.sheetName}"`
    )
  }
  return manifest.columns[columnName]
}

export function buildParentKeyIndex(
  manifest: SheetManifest,
  columnName: string,
  data: SheetData
): Map<RelationKey, RawSheetRow> {
  const column = getColumnManifest(manifest, columnName)
  const index = new Map<RelationKey, RawSheetRow>()

  for (const row of data.rows) {
    const converted = convertCell(
      row.values[column.header],
      column,
      manifest.sheetName,
      columnName,
      row.rowNumber
    )
    const key = toRelationKey(converted, manifest.sheetName, columnName)
    if (key === null) {
      continue
    }
    if (index.has(key)) {
      throw new DuplicateRelationKeyError(manifest.sheetName, columnName, key)
    }
    index.set(key, row)
  }

  return index
}

export function buildChildKeyIndex(
  manifest: SheetManifest,
  columnName: string,
  data: SheetData
): Map<RelationKey, RawSheetRow[]> {
  const column = getColumnManifest(manifest, columnName)
  const index = new Map<RelationKey, RawSheetRow[]>()

  for (const row of data.rows) {
    const converted = convertCell(
      row.values[column.header],
      column,
      manifest.sheetName,
      columnName,
      row.rowNumber
    )
    const key = toRelationKey(converted, manifest.sheetName, columnName)
    if (key === null) {
      continue
    }
    const existing = index.get(key)
    if (existing) {
      existing.push(row)
    } else {
      index.set(key, [row])
    }
  }

  return index
}

export function validateInclude(
  schema: SchemaManifest,
  manifest: SheetManifest,
  include: unknown
): NormalizedInclude | undefined {
  if (include === undefined) {
    return undefined
  }
  if (!isPlainObject(include)) {
    throw new InvalidQueryError('include must be an object', 'include')
  }

  const normalized = createRecord<true | IncludeQueryOptions>()

  for (const [name, spec] of Object.entries(include)) {
    if (spec === undefined) {
      continue
    }

    const relations = manifest.relations
    if (!relations || !Object.hasOwn(relations, name)) {
      throw new InvalidQueryError(`Unknown relation "${name}" in include`, name)
    }

    const relation = relations[name]
    const target = resolveIncludeTarget(schema, relation, name)

    if (relation.kind === 'many-to-one') {
      if (spec !== true) {
        throw new InvalidQueryError(
          `Relation "${name}" is many-to-one and only accepts true in include`,
          name
        )
      }
      normalized[name] = true
      continue
    }

    if (spec === true) {
      normalized[name] = true
      continue
    }

    if (!isPlainObject(spec)) {
      throw new InvalidQueryError(`Invalid include value for relation "${name}"`, name)
    }

    if (Object.hasOwn(spec, 'include')) {
      throw new InvalidQueryError(
        `Nested include is not supported for relation "${name}"`,
        'include'
      )
    }

    validateQuery(spec as FindManyQuery<RowRecord>, Object.keys(target.columns))
    normalized[name] = spec as IncludeQueryOptions
  }

  return normalized
}

function resolveRelation(manifest: SheetManifest, name: string): RelationManifest {
  const relations = manifest.relations
  if (!relations || !Object.hasOwn(relations, name)) {
    throw new InvalidQueryError(`Unknown relation "${name}" in include`, name)
  }
  return relations[name]
}

export async function applyIncludes(
  schema: SchemaManifest,
  sourceManifest: SheetManifest,
  sourceData: SheetData,
  include: NormalizedInclude,
  candidates: IncludeCandidate[],
  context: OperationContext
): Promise<void> {
  const parentIndexCache = new Map<string, Map<RelationKey, RawSheetRow>>()
  const sourceParentIndexCache = new Map<string, Map<RelationKey, RawSheetRow>>()
  const childIndexCache = new Map<string, Map<RelationKey, RawSheetRow[]>>()

  for (const [name, spec] of Object.entries(include)) {
    const relation = resolveRelation(sourceManifest, name)
    const target = resolveIncludeTarget(schema, relation, name)

    if (candidates.length === 0) {
      continue
    }

    if (relation.kind === 'many-to-one') {
      const localColumn = getColumnManifest(sourceManifest, relation.localColumn)
      const prepared = candidates.map((candidate) => {
        const converted = convertCell(
          candidate.row.values[localColumn.header],
          localColumn,
          sourceManifest.sheetName,
          relation.localColumn,
          candidate.row.rowNumber
        )
        const key =
          converted === null
            ? null
            : toRelationKey(converted, sourceManifest.sheetName, relation.localColumn)

        if (converted !== null && key === null) {
          throw new RelationIntegrityError(
            sourceManifest.sheetName,
            relation.localColumn,
            converted,
            target.sheetName,
            relation.targetColumn
          )
        }

        return { candidate, converted, key }
      })

      if (prepared.every((entry) => entry.converted === null)) {
        for (const entry of prepared) {
          entry.candidate.result[name] = null
        }
        continue
      }

      const { manifest: targetManifest, data: targetData } = await context.getSheet(
        relation.targetProperty
      )
      const cacheKey = `${relation.targetProperty}\u0000${relation.targetColumn}`
      let targetIndex = parentIndexCache.get(cacheKey)
      if (!targetIndex) {
        targetIndex = buildParentKeyIndex(targetManifest, relation.targetColumn, targetData)
        parentIndexCache.set(cacheKey, targetIndex)
      }

      for (const entry of prepared) {
        if (entry.converted === null) {
          entry.candidate.result[name] = null
          continue
        }

        const targetRow = entry.key === null ? undefined : targetIndex.get(entry.key)
        if (!targetRow) {
          throw new RelationIntegrityError(
            sourceManifest.sheetName,
            relation.localColumn,
            entry.converted,
            targetManifest.sheetName,
            relation.targetColumn
          )
        }

        entry.candidate.result[name] = convertFullRow(targetRow, targetManifest)
      }
      continue
    }

    const localColumn = getColumnManifest(sourceManifest, relation.localColumn)

    // Validate parent key uniqueness across all rows of the parent sheet.
    const sourceCacheKey = `${sourceManifest.sheetName}\u0000${relation.localColumn}`
    if (!sourceParentIndexCache.has(sourceCacheKey)) {
      sourceParentIndexCache.set(
        sourceCacheKey,
        buildParentKeyIndex(sourceManifest, relation.localColumn, sourceData)
      )
    }

    const options: IncludeQueryOptions = spec === true ? {} : spec
    if (options.limit === 0) {
      for (const candidate of candidates) {
        candidate.result[name] = []
      }
      continue
    }

    const { manifest: targetManifest, data: targetData } = await context.getSheet(
      relation.targetProperty
    )
    const childCacheKey = `${relation.targetProperty}\u0000${relation.targetColumn}`
    let childIndex = childIndexCache.get(childCacheKey)
    if (!childIndex) {
      childIndex = buildChildKeyIndex(targetManifest, relation.targetColumn, targetData)
      childIndexCache.set(childCacheKey, childIndex)
    }

    const childQueryFields = new Set([
      ...collectWhereFields(options.where as Where<RowRecord> | undefined),
      ...collectOrderByFields(options.orderBy as OrderBy<RowRecord> | undefined),
    ])

    for (const candidate of candidates) {
      const rawValue = candidate.row.values[localColumn.header]
      const converted = convertCell(
        rawValue,
        localColumn,
        sourceManifest.sheetName,
        relation.localColumn,
        candidate.row.rowNumber
      )
      const key = toRelationKey(converted, sourceManifest.sheetName, relation.localColumn)
      const relatedRows = key === null ? [] : (childIndex.get(key) ?? [])
      const childCandidates = relatedRows.map((row) => ({
        row,
        values: convertProjectedRow(
          row,
          targetManifest.columns,
          targetManifest.sheetName,
          childQueryFields
        ),
      }))
      const filtered = options.where
        ? childCandidates.filter((child) =>
            matchesWhere(child.values, options.where as Where<RowRecord>)
          )
        : childCandidates
      const sorted = options.orderBy
        ? applyOrderBy(
            filtered,
            options.orderBy as OrderBy<(typeof childCandidates)[number]>,
            (child, field) => child.values[field]
          )
        : filtered
      const selected = applyLimitOffset(sorted, options.limit, options.offset)

      candidate.result[name] = selected.map((child) => convertFullRow(child.row, targetManifest))
    }
  }
}

export async function assertForeignKeysExist(
  schema: SchemaManifest,
  manifest: SheetManifest,
  data: Record<string, unknown>,
  context: OperationContext
): Promise<void> {
  const relations = Object.values(manifest.relations ?? {}).filter(
    (relation) => relation.kind === 'many-to-one'
  )
  if (relations.length === 0) {
    return
  }

  const indexCache = new Map<string, Map<RelationKey, RawSheetRow>>()

  for (const relation of relations) {
    if (!Object.hasOwn(data, relation.localColumn)) {
      continue
    }

    const value = data[relation.localColumn]
    if (value === undefined || value === null) {
      continue
    }

    getRelationTarget(schema, relation)

    const { manifest: targetManifest, data: targetData } = await context.getSheet(
      relation.targetProperty
    )
    const cacheKey = `${relation.targetProperty}\u0000${relation.targetColumn}`
    let index = indexCache.get(cacheKey)
    if (!index) {
      index = buildParentKeyIndex(targetManifest, relation.targetColumn, targetData)
      indexCache.set(cacheKey, index)
    }

    const key: RelationKey | null =
      typeof value === 'string' || typeof value === 'number'
        ? isEmptyRelationKey(value)
          ? null
          : value
        : null

    if (key === null || !index.has(key)) {
      throw new ForeignKeyNotFoundError(
        manifest.sheetName,
        relation.localColumn,
        value,
        targetManifest.sheetName,
        relation.targetColumn
      )
    }
  }
}
