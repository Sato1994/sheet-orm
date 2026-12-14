// Types
export type {
  ColumnType,
  ColumnDefinition,
  ServiceAccountCredentials,
  SheetSchema,
  PullOptions,
  RawHeader,
} from './types/index.js'

// Authentication
export { READONLY_SCOPES, createAuthClient, loadCredentials } from './auth.js'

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
  SpreadsheetNotFoundError,
  SheetNotFoundError,
} from './errors/index.js'
