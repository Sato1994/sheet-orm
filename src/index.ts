/**
 * SheetORM - A type-safe ORM for Google Sheets
 *
 * @packageDocumentation
 */

// Runtime client
export { createClient } from './client/index.js'

// Re-export client types
export type {
  ClientOptions,
  ColumnManifest,
  ColumnValue,
  CreateArgs,
  CreateInput,
  DeleteArgs,
  FindFirstQuery,
  FindManyQuery,
  OrderBy,
  OrderByItem,
  RowOf,
  SchemaManifest,
  SheetClient,
  SheetManifest,
  SheetORMClient,
  TypedSchemaManifest,
  UpdateArgs,
  UpdateInput,
  Where,
  WhereValue,
} from './client/index.js'

// Re-export core types and utilities
export type {
  CellValue,
  ColumnType,
  ColumnDefinition,
  ServiceAccountCredentials,
  SheetSchema,
  PullOptions,
} from './core/types/index.js'

// Re-export errors for user handling
export {
  SheetORMError,
  AuthenticationError,
  CellConversionError,
  CredentialsError,
  InvalidQueryError,
  InvalidSpreadsheetIdError,
  InvalidWriteError,
  MultipleRowsMatchedError,
  RowNotFoundError,
  SchemaMismatchError,
  SchemaParseError,
  SheetsApiError,
  SpreadsheetNotFoundError,
  SheetNotFoundError,
  WriteNotSupportedError,
} from './core/errors/index.js'
