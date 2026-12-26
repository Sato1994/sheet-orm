/**
 * Base error class for all SheetORM errors
 */
export class SheetORMError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SheetORMError'
    Error.captureStackTrace(this, this.constructor)
  }
}

/**
 * Error thrown when authentication fails
 */
export class AuthenticationError extends SheetORMError {
  constructor(
    message: string,
    public readonly cause?: Error
  ) {
    super(message)
    this.name = 'AuthenticationError'
  }
}

/**
 * Error thrown when credentials file is not found or invalid
 */
export class CredentialsError extends SheetORMError {
  constructor(
    public readonly filePath: string,
    cause?: Error,
    message?: string
  ) {
    super(message ?? `Failed to load credentials from: ${filePath}`)
    this.name = 'CredentialsError'
    if (cause) {
      this.cause = cause
    }
  }
}

/**
 * Error thrown when schema parsing fails
 */
export class SchemaParseError extends SheetORMError {
  constructor(
    message: string,
    public readonly header?: string
  ) {
    super(message)
    this.name = 'SchemaParseError'
  }
}

/**
 * Error thrown when a relation header annotation is invalid
 */
export class RelationParseError extends SchemaParseError {
  constructor(message: string, header?: string) {
    super(message, header)
    this.name = 'RelationParseError'
  }
}

/**
 * Error thrown when a foreign key value has no matching row in the target sheet
 */
export class ForeignKeyNotFoundError extends SheetORMError {
  constructor(
    public readonly sheetName: string,
    public readonly field: string,
    public readonly value: unknown,
    public readonly targetSheet: string,
    public readonly targetColumn: string
  ) {
    super(
      `Foreign key violation in sheet "${sheetName}": field "${field}" value ${JSON.stringify(value)} not found in "${targetSheet}"."${targetColumn}"`
    )
    this.name = 'ForeignKeyNotFoundError'
  }
}

/**
 * Error thrown when a relation reference cannot be resolved while loading related rows
 */
export class RelationIntegrityError extends SheetORMError {
  constructor(
    public readonly sheetName: string,
    public readonly field: string,
    public readonly value: unknown,
    public readonly targetSheet: string,
    public readonly targetColumn: string
  ) {
    super(
      `Relation integrity error in sheet "${sheetName}": field "${field}" value ${JSON.stringify(value)} has no matching row in "${targetSheet}"."${targetColumn}"`
    )
    this.name = 'RelationIntegrityError'
  }
}

/**
 * Error thrown when a relation target key is duplicated
 */
export class DuplicateRelationKeyError extends SheetORMError {
  constructor(
    public readonly sheetName: string,
    public readonly column: string,
    public readonly value: unknown
  ) {
    super(
      `Duplicate relation key ${JSON.stringify(value)} in sheet "${sheetName}" column "${column}"; relation keys must be unique`
    )
    this.name = 'DuplicateRelationKeyError'
  }
}

/**
 * Error thrown when spreadsheet is not found or inaccessible
 */
export class SpreadsheetNotFoundError extends SheetORMError {
  constructor(public readonly sheetId: string) {
    super(`Spreadsheet not found or not accessible: ${sheetId}`)
    this.name = 'SpreadsheetNotFoundError'
  }
}

/**
 * Error thrown when a sheet within the spreadsheet is not found
 */
export class SheetNotFoundError extends SheetORMError {
  constructor(public readonly sheetName: string) {
    super(`Sheet not found: ${sheetName}`)
    this.name = 'SheetNotFoundError'
  }
}

/**
 * Error thrown when a spreadsheet ID or URL cannot be parsed
 */
export class InvalidSpreadsheetIdError extends SheetORMError {
  constructor() {
    super(
      'Invalid spreadsheet ID or URL. Provide a Google Spreadsheet ID or a URL like https://docs.google.com/spreadsheets/d/<ID>/edit'
    )
    this.name = 'InvalidSpreadsheetIdError'
  }
}

/**
 * Error thrown when a query is invalid
 */
export class InvalidQueryError extends SheetORMError {
  constructor(
    message: string,
    public readonly field?: string
  ) {
    super(message)
    this.name = 'InvalidQueryError'
  }
}

/**
 * Error thrown when a sheet does not match the generated schema
 */
export class SchemaMismatchError extends SheetORMError {
  constructor(
    public readonly sheetName: string,
    public readonly missingHeaders: string[],
    message?: string
  ) {
    super(message ?? `Sheet "${sheetName}" is missing headers: ${missingHeaders.join(', ')}`)
    this.name = 'SchemaMismatchError'
  }
}

/**
 * Error thrown when the Google Sheets API request fails
 */
export class SheetsApiError extends SheetORMError {
  constructor(
    message: string,
    public readonly status?: number,
    cause?: Error
  ) {
    super(message)
    this.name = 'SheetsApiError'
    if (cause) {
      this.cause = cause
    }
  }
}

/**
 * Error thrown when write input data is invalid
 */
export class InvalidWriteError extends SheetORMError {
  constructor(
    message: string,
    public readonly field?: string,
    public readonly sheetName?: string
  ) {
    super(message)
    this.name = 'InvalidWriteError'
  }
}

/**
 * Error thrown when update or delete cannot find a matching row
 */
export class RowNotFoundError extends SheetORMError {
  constructor(public readonly sheetName: string) {
    super(`No row matched in sheet "${sheetName}"`)
    this.name = 'RowNotFoundError'
  }
}

/**
 * Error thrown when update or delete matches more than one row
 */
export class MultipleRowsMatchedError extends SheetORMError {
  constructor(
    public readonly sheetName: string,
    public readonly matchCount: number
  ) {
    super(
      `Multiple rows matched in sheet "${sheetName}" (${matchCount} matches); update and delete require exactly one matching row`
    )
    this.name = 'MultipleRowsMatchedError'
  }
}

/**
 * Error thrown when write operations are attempted with API key authentication
 */
export class WriteNotSupportedError extends SheetORMError {
  constructor() {
    super(
      'Write operations require service account credentials with edit access; API key authentication is read-only'
    )
    this.name = 'WriteNotSupportedError'
  }
}

/**
 * Error thrown when a cell value cannot be converted to its schema type
 */
export class CellConversionError extends SheetORMError {
  constructor(
    public readonly sheetName: string,
    public readonly column: string,
    public readonly expectedType: string,
    public readonly rowNumber?: number
  ) {
    super(
      rowNumber === undefined
        ? `Failed to convert "${column}" in "${sheetName}" to ${expectedType}`
        : `Failed to convert "${column}" in "${sheetName}" at row ${rowNumber} to ${expectedType}`
    )
    this.name = 'CellConversionError'
  }
}
