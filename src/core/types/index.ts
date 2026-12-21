/**
 * Supported column types in SheetORM
 */
export type ColumnType = 'string' | 'number' | 'boolean'

/**
 * Raw value returned by the Google Sheets API
 */
export type CellValue = string | number | boolean | null | undefined

/**
 * Definition of a single column parsed from spreadsheet header
 */
export interface ColumnDefinition {
  /** Original header string, including any type or nullability suffix */
  header: string
  /** Column name (without type suffix) */
  name: string
  /** Inferred or explicit TypeScript type */
  type: ColumnType
  /** Whether the column allows null values */
  nullable: boolean
}

/**
 * Google service account credentials
 */
export interface ServiceAccountCredentials {
  client_email: string
  private_key: string
}

/**
 * Schema definition for a single sheet
 */
export interface SheetSchema {
  /** Sheet name (used as interface name) */
  sheetName: string
  /** Column definitions parsed from header row */
  columns: ColumnDefinition[]
}

/**
 * Options for the pull command
 */
export type PullOptions = {
  /** Google Spreadsheet ID or URL */
  sheetId: string
  /** Output directory for generated files */
  output: string
} & (
  | {
      /** Path to service account credentials JSON file */
      credentials: string
      apiKey?: never
    }
  | {
      /** Google API key for a publicly shared spreadsheet */
      apiKey: string
      credentials?: never
    }
)

/**
 * Raw header information before parsing
 */
export interface RawHeader {
  /** Original header string from spreadsheet */
  original: string
  /** Column index (0-based) */
  index: number
}
