import { WRITE_SCOPES, createSheetsAuth } from '../core/auth.js'
import {
  InvalidQueryError,
  MultipleRowsMatchedError,
  RowNotFoundError,
} from '../core/errors/index.js'
import type { RawSheetRow } from '../core/sheets.js'
import { resolveSpreadsheetId } from '../core/spreadsheet-id.js'
import type { SheetDataSource } from './gateway.js'
import { GoogleSheetsDataSource } from './google-sheets.js'
import {
  applyLimitOffset,
  applyOrderBy,
  collectOrderByFields,
  collectWhereFields,
  matchesWhere,
  validateQuery,
} from './query.js'
import {
  type OperationContext,
  applyIncludes,
  assertForeignKeysExist,
  convertFullRow,
  convertProjectedRow,
  createOperationContext,
  createRecord,
  isPlainObject,
  validateInclude,
} from './relations.js'
import type {
  ClientOptions,
  CreateArgs,
  DeleteArgs,
  FindFirstQuery,
  FindManyQuery,
  OrderBy,
  RelationMap,
  SchemaManifest,
  SheetClient,
  SheetManifest,
  SheetORMClient,
  UpdateArgs,
  Where,
} from './types.js'
import {
  buildCreateRowValues,
  buildUpdateCells,
  validateCreateData,
  validateNonEmptyWhere,
  validateUpdateData,
} from './write.js'

interface Candidate {
  row: RawSheetRow
  values: Record<string, unknown>
}

type RowRecord = Record<string, unknown>

/**
 * Create a sheet client backed by a data source
 */
function createSheetClient(
  schema: SchemaManifest,
  sheetKey: string,
  manifest: SheetManifest,
  dataSource: SheetDataSource
): SheetClient<RowRecord, RelationMap> {
  const allowedFields = Object.keys(manifest.columns)
  const allFields = new Set(allowedFields)

  const findMany = async (
    query: (FindManyQuery<RowRecord> & { include?: unknown }) | undefined = {}
  ): Promise<RowRecord[]> => {
    const queryObject: unknown = query
    if (!isPlainObject(queryObject)) {
      throw new InvalidQueryError('query must be an object')
    }

    const { include, ...queryOptions } = queryObject
    validateQuery(queryOptions as FindManyQuery<RowRecord>, allowedFields)
    const includeMap = validateInclude(schema, manifest, include)

    const typedQuery = queryOptions as FindManyQuery<RowRecord>
    if (typedQuery.limit === 0) {
      return []
    }

    const context = createOperationContext(schema, dataSource)
    const { data } = await context.getSheet(sheetKey)

    const where = typedQuery.where
    const orderBy = typedQuery.orderBy
    const queryFields = new Set([...collectWhereFields(where), ...collectOrderByFields(orderBy)])

    const candidates: Candidate[] = data.rows.map((row) => ({
      row,
      values: convertProjectedRow(row, manifest.columns, manifest.sheetName, queryFields),
    }))

    const filtered = where
      ? candidates.filter((candidate) => matchesWhere(candidate.values, where))
      : candidates
    const sorted = orderBy
      ? applyOrderBy<Candidate>(
          filtered,
          orderBy as unknown as OrderBy<Candidate>,
          (candidate, field) => candidate.values[field]
        )
      : filtered
    const selected = applyLimitOffset(sorted, typedQuery.limit, typedQuery.offset)
    const results = selected.map((candidate) => convertFullRow(candidate.row, manifest))

    if (includeMap && Object.keys(includeMap).length > 0) {
      await applyIncludes(
        schema,
        manifest,
        data,
        includeMap,
        selected.map((candidate, index) => ({
          row: candidate.row,
          result: results[index],
        })),
        context
      )
    }

    return results
  }

  const findFirst = async (
    query: (FindFirstQuery<RowRecord> & { include?: unknown }) | undefined = {}
  ): Promise<RowRecord | null> => {
    const rows = await findMany({
      ...query,
      limit: 1,
    } as FindManyQuery<RowRecord> & { include?: unknown })
    return rows[0] ?? null
  }

  const findSingleMatch = async (
    where: Where<RowRecord>,
    context: OperationContext
  ): Promise<{ match: Candidate; headers: string[] }> => {
    const { data } = await context.getSheet(sheetKey)
    const whereFields = new Set(collectWhereFields(where))
    const candidates: Candidate[] = data.rows.map((row) => ({
      row,
      values: convertProjectedRow(row, manifest.columns, manifest.sheetName, whereFields),
    }))
    const matches = candidates.filter((candidate) => matchesWhere(candidate.values, where))

    if (matches.length === 0) {
      throw new RowNotFoundError(manifest.sheetName)
    }
    if (matches.length > 1) {
      throw new MultipleRowsMatchedError(manifest.sheetName, matches.length)
    }

    return { match: matches[0], headers: data.headers }
  }

  const create = async (args: CreateArgs<RowRecord>): Promise<RowRecord> => {
    dataSource.assertWritable()
    const normalized = validateCreateData(args?.data, manifest)

    const context = createOperationContext(schema, dataSource)
    const { data } = await context.getSheet(sheetKey)
    const values = buildCreateRowValues(data.headers, manifest, normalized)

    await assertForeignKeysExist(schema, manifest, normalized as Record<string, unknown>, context)
    await dataSource.appendRow(manifest.sheetName, values)

    return normalized as unknown as RowRecord
  }

  const update = async (args: UpdateArgs<RowRecord>): Promise<RowRecord> => {
    dataSource.assertWritable()
    validateNonEmptyWhere(args?.where, allowedFields)
    const normalized = validateUpdateData(args?.data, manifest)

    const context = createOperationContext(schema, dataSource)
    const { match, headers } = await findSingleMatch(args.where, context)
    const existing = convertFullRow(match.row, manifest)
    const updates = buildUpdateCells(match.row.rowNumber, headers, manifest, normalized)

    await assertForeignKeysExist(schema, manifest, normalized as Record<string, unknown>, context)
    await dataSource.updateCells(manifest.sheetName, updates)

    const merged = createRecord()
    for (const property of allFields) {
      merged[property] = existing[property]
    }
    for (const [property, value] of Object.entries(normalized)) {
      merged[property] = value
    }

    return merged
  }

  const deleteRow = async (args: DeleteArgs<RowRecord>): Promise<RowRecord> => {
    dataSource.assertWritable()
    validateNonEmptyWhere(args?.where, allowedFields)

    const context = createOperationContext(schema, dataSource)
    const { match } = await findSingleMatch(args.where, context)
    const existing = convertFullRow(match.row, manifest)

    await dataSource.deleteRow(manifest.sheetName, match.row.rowNumber)

    return existing
  }

  return {
    findMany,
    findFirst,
    create,
    update,
    delete: deleteRow,
  } as unknown as SheetClient<RowRecord, RelationMap>
}

/**
 * Create a client from an existing data source.
 *
 * @internal Exported for tests; use createClient in application code.
 */
export function createClientInternal<M extends SchemaManifest>(
  schema: M,
  dataSource: SheetDataSource
): SheetORMClient<M> {
  const sheets = Object.entries(schema).map(([property, manifest]) => [
    property,
    createSheetClient(schema, property, manifest, dataSource),
  ])

  return Object.fromEntries(sheets) as unknown as SheetORMClient<M>
}

/**
 * Create a SheetORM client
 *
 * @param schema - Runtime schema generated by `sorm pull`
 * @param options - Spreadsheet ID or URL and service account credentials or API key
 * @returns A typed client with one property per sheet
 */
export function createClient<M extends SchemaManifest>(
  schema: M,
  options: ClientOptions
): SheetORMClient<M> {
  const sheetId = resolveSpreadsheetId(options.sheetId)
  const auth = createSheetsAuth(options, { scopes: WRITE_SCOPES })
  const dataSource = new GoogleSheetsDataSource(sheetId, auth)

  return createClientInternal(schema, dataSource)
}
