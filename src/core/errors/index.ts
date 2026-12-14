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
    cause?: Error
  ) {
    super(`Failed to load credentials from: ${filePath}`)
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
