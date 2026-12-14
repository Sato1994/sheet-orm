// Types
export type {
  CellValue,
  ColumnType,
  ColumnDefinition,
  ServiceAccountCredentials,
  SheetSchema,
  PullOptions,
  RawHeader,
} from './types/index.js'

// Authentication
export { READONLY_SCOPES, createAuthClient, loadCredentials } from './auth.js'

// Sheet value reading
export { readSheetData } from './sheets.js'
export type { RawSheetData, RawSheetRow, ReadSheetDataOptions } from './sheets.js'

// Schema utilities
export { parseHeader, parseHeaders } from './schema/parser.js'
export { inferType, hasNullValues, inferTypeWithNullability } from './schema/inferrer.js'

// Errors
export {
  SheetORMError,
  AuthenticationError,
  CellConversionError,
  CredentialsError,
  InvalidQueryError,
  SchemaMismatchError,
  SchemaParseError,
  SheetsApiError,
  SpreadsheetNotFoundError,
  SheetNotFoundError,
} from './errors/index.js'
