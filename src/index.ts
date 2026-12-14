/**
 * SheetORM - A type-safe ORM for Google Sheets
 *
 * @packageDocumentation
 */

// Re-export core types and utilities
export type { ColumnType, ColumnDefinition, SheetSchema, PullOptions } from './core/types/index.js'

// Re-export errors for user handling
export {
  SheetORMError,
  AuthenticationError,
  CredentialsError,
  SchemaParseError,
  SpreadsheetNotFoundError,
  SheetNotFoundError,
} from './core/errors/index.js'
