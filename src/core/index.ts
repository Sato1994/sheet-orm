// Types
export type {
  CellValue,
  ColumnType,
  ColumnDefinition,
  RelationDefinition,
  RelationKind,
  RelationManifest,
  RelationReference,
  ServiceAccountCredentials,
  SheetSchema,
  PullOptions,
  RawHeader,
} from './types/index.js'

// Authentication
export {
  READONLY_SCOPES,
  WRITE_SCOPES,
  createAuthClient,
  createSheetsAuth,
  loadCredentials,
} from './auth.js'
export type { CreateSheetsAuthOptions, SheetsAuth, SheetsAuthOptions } from './auth.js'

// Sheet value reading
export { readSheetData } from './sheets.js'
export type { RawSheetData, RawSheetRow, ReadSheetDataOptions } from './sheets.js'

// Spreadsheet ID / URL resolution
export { resolveSpreadsheetId } from './spreadsheet-id.js'

// Google Sheets API error classification
export { classifySheetsApiError } from './sheets-api-error.js'

// Schema utilities
export { parseHeader, parseHeaders } from './schema/parser.js'
export { inferType, hasNullValues, inferTypeWithNullability } from './schema/inferrer.js'

// Errors
export {
  SheetORMError,
  AuthenticationError,
  CellConversionError,
  CredentialsError,
  DuplicateRelationKeyError,
  ForeignKeyNotFoundError,
  InvalidQueryError,
  InvalidSpreadsheetIdError,
  InvalidWriteError,
  MultipleRowsMatchedError,
  RelationIntegrityError,
  RelationParseError,
  RowNotFoundError,
  SchemaMismatchError,
  SchemaParseError,
  SheetsApiError,
  SpreadsheetNotFoundError,
  SheetNotFoundError,
  WriteNotSupportedError,
} from './errors/index.js'
