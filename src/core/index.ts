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
export {
  READONLY_SCOPES,
  createAuthClient,
  createSheetsAuth,
  loadCredentials,
} from './auth.js'
export type { SheetsAuth, SheetsAuthOptions } from './auth.js'

// Sheet value reading
export { readSheetData } from './sheets.js'
export type { RawSheetData, RawSheetRow, ReadSheetDataOptions } from './sheets.js'

// Spreadsheet ID / URL resolution
export { resolveSpreadsheetId } from './spreadsheet-id.js'

// Google Sheets API error classification
export { classifySheetsApiError } from './sheets-api-error.js'
export type {
  ClassifySheetsApiErrorOptions,
  SheetsAuthType,
  SheetsOperation,
} from './sheets-api-error.js'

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
  InvalidSpreadsheetIdError,
  SchemaMismatchError,
  SchemaParseError,
  SheetsApiError,
  SpreadsheetNotFoundError,
  SheetNotFoundError,
} from './errors/index.js'
