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
export interface RelationReference {
  /** Target sheet title (exact Google Sheets tab name) */
  targetSheet: string
  /** Target column property name (parsed, without type suffix) */
  targetColumn: string
  /** Optional forward relation name */
  forwardName?: string
  /** Optional inverse relation name */
  inverseName?: string
}

export interface ColumnDefinition {
  /** Original header string, including any type or nullability suffix */
  header: string
  /** Column name (without type suffix) */
  name: string
  /** Inferred or explicit TypeScript type */
  type: ColumnType
  /** Whether the column allows null values */
  nullable: boolean
  /** Relation annotation parsed from the header */
  relation?: RelationReference
}

export type RelationKind = 'many-to-one' | 'one-to-many'

export interface RelationManifest {
  kind: RelationKind
  /** Actual Google Sheets tab name used for data access */
  targetSheet: string
  /** Manifest property key of the target sheet used for type resolution */
  targetProperty: string
  /** Column property name on this sheet (FK column or parent key column) */
  localColumn: string
  /** Column property name on the target sheet (parent key or FK column) */
  targetColumn: string
}

export interface RelationDefinition extends RelationManifest {
  /** Relation name exposed through include */
  name: string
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
  /** Resolved relation definitions (both forward and inverse directions) */
  relations?: RelationDefinition[]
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
