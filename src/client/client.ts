import { WRITE_SCOPES, createSheetsAuth } from '../core/auth.js'
import {
  MultipleRowsMatchedError,
  RowNotFoundError,
  SchemaMismatchError,
} from '../core/errors/index.js'
import type { RawSheetRow } from '../core/sheets.js'
import { resolveSpreadsheetId } from '../core/spreadsheet-id.js'
import { convertCell } from './converter.js'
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
import type {
  ClientOptions,
  ColumnManifest,
  CreateArgs,
  DeleteArgs,
  FindFirstQuery,
  FindManyQuery,
  OrderBy,
  RowOf,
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

/**
 * Create a row object with a null prototype so keys such as `__proto__` are safe.
 */
function createRecord(): Record<string, unknown> {
  return Object.create(null) as Record<string, unknown>
}

interface Candidate {
  row: RawSheetRow
  values: Record<string, unknown>
}

function validateHeaders<M extends SheetManifest>(manifest: M, headers: string[]): void {
  const missingHeaders = Object.values(manifest.columns)
    .map((column) => column.header)
    .filter((header) => !headers.includes(header))

  if (missingHeaders.length > 0) {
    throw new SchemaMismatchError(manifest.sheetName, missingHeaders)
  }
}

function convertProjectedRow(
  row: RawSheetRow,
  columns: Record<string, ColumnManifest>,
  sheetName: string,
  fields: ReadonlySet<string>
): Record<string, unknown> {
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

function convertFullRow<M extends SheetManifest>(
  row: RawSheetRow,
  manifest: M,
  allFields: ReadonlySet<string>
): RowOf<M> {
  const record = convertProjectedRow(row, manifest.columns, manifest.sheetName, allFields)
  return record as RowOf<M>
}

/**
 * Create a sheet client backed by a data source
 */
function createSheetClient<M extends SheetManifest>(
  manifest: M,
  dataSource: SheetDataSource
): SheetClient<RowOf<M>> {
  const allowedFields = Object.keys(manifest.columns)
  const allFields = new Set(allowedFields)

  const findMany = async (query: FindManyQuery<RowOf<M>> = {}): Promise<RowOf<M>[]> => {
    validateQuery(query, allowedFields)

    if (query.limit === 0) {
      return []
    }

    await dataSource.load()
    const data = await dataSource.getSheet(manifest.sheetName)
    validateHeaders(manifest, data.headers)

    const where = query.where as unknown as Where<Record<string, unknown>> | undefined
    const orderBy = query.orderBy as unknown as OrderBy<Record<string, unknown>> | undefined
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
    const selected = applyLimitOffset<Candidate>(sorted, query.limit, query.offset)

    return selected.map((candidate) => convertFullRow(candidate.row, manifest, allFields))
  }

  const findFirst = async (query: FindFirstQuery<RowOf<M>> = {}): Promise<RowOf<M> | null> => {
    const rows = await findMany({ ...query, limit: 1 })
    return rows[0] ?? null
  }

  const findSingleMatch = async (
    where: Where<RowOf<M>>
  ): Promise<{ match: Candidate; headers: string[] }> => {
    await dataSource.load()
    const data = await dataSource.getSheet(manifest.sheetName)
    validateHeaders(manifest, data.headers)

    const whereClause = where as unknown as Where<Record<string, unknown>>
    const whereFields = new Set(collectWhereFields(whereClause))
    const candidates: Candidate[] = data.rows.map((row) => ({
      row,
      values: convertProjectedRow(row, manifest.columns, manifest.sheetName, whereFields),
    }))
    const matches = candidates.filter((candidate) => matchesWhere(candidate.values, whereClause))

    if (matches.length === 0) {
      throw new RowNotFoundError(manifest.sheetName)
    }
    if (matches.length > 1) {
      throw new MultipleRowsMatchedError(manifest.sheetName, matches.length)
    }

    return { match: matches[0], headers: data.headers }
  }

  const create = async (args: CreateArgs<RowOf<M>>): Promise<RowOf<M>> => {
    dataSource.assertWritable()
    const normalized = validateCreateData(args?.data, manifest)

    await dataSource.load()
    const data = await dataSource.getSheet(manifest.sheetName)
    validateHeaders(manifest, data.headers)

    const values = buildCreateRowValues(data.headers, manifest, normalized)
    await dataSource.appendRow(manifest.sheetName, values)

    return normalized as unknown as RowOf<M>
  }

  const update = async (args: UpdateArgs<RowOf<M>>): Promise<RowOf<M>> => {
    dataSource.assertWritable()
    validateNonEmptyWhere(args?.where, allowedFields)
    const normalized = validateUpdateData(args?.data, manifest)

    const { match, headers } = await findSingleMatch(args.where)
    const existing = convertFullRow(match.row, manifest, allFields)
    const updates = buildUpdateCells(match.row.rowNumber, headers, manifest, normalized)

    await dataSource.updateCells(manifest.sheetName, updates)

    const merged = createRecord()
    const existingRecord = existing as Record<string, unknown>
    for (const property of allowedFields) {
      merged[property] = existingRecord[property]
    }
    for (const [property, value] of Object.entries(normalized)) {
      merged[property] = value
    }

    return merged as RowOf<M>
  }

  const deleteRow = async (args: DeleteArgs<RowOf<M>>): Promise<RowOf<M>> => {
    dataSource.assertWritable()
    validateNonEmptyWhere(args?.where, allowedFields)

    const { match } = await findSingleMatch(args.where)
    const existing = convertFullRow(match.row, manifest, allFields)

    await dataSource.deleteRow(manifest.sheetName, match.row.rowNumber)

    return existing
  }

  return { findMany, findFirst, create, update, delete: deleteRow }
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
    createSheetClient(manifest, dataSource),
  ])

  return Object.fromEntries(sheets) as SheetORMClient<M>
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
