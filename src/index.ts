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
  ClientRelations,
  ColumnManifest,
  ColumnValue,
  CreateArgs,
  CreateInput,
  DeleteArgs,
  FindFirstQuery,
  FindManyQuery,
  IncludeInput,
  Included,
  OrderBy,
  OrderByItem,
  RelationInfo,
  RelationMap,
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
  RelationDefinition,
  RelationKind,
  RelationManifest,
  RelationReference,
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
} from './core/errors/index.js'
