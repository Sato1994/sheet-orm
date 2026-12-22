import type { SheetsAuth } from './auth.js'
import {
  AuthenticationError,
  SheetORMError,
  SheetsApiError,
  SpreadsheetNotFoundError,
} from './errors/index.js'

export interface ClassifySheetsApiErrorContext {
  operation: 'load' | 'read' | 'write'
  spreadsheetId: string
  sheetName?: string
}

const API_KEY_ERROR_PATTERN = /api[\s_-]?key|API_KEY_INVALID/i
const QUERY_KEY_PATTERN = /([?&]key=)[^&\s"'<>)]+/gi

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null) {
    const response = (error as { response?: { status?: unknown } }).response
    if (response && typeof response.status === 'number') {
      return response.status
    }

    const code = (error as { code?: unknown }).code
    if (typeof code === 'number') {
      return code
    }
  }

  return undefined
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === 'string') {
    return error
  }
  try {
    return String(error)
  } catch {
    return ''
  }
}

function redactSecrets(message: string, apiKey?: string): string {
  let sanitized = message.replace(QUERY_KEY_PATTERN, '$1[REDACTED]')

  if (apiKey) {
    const encodedKey = encodeURIComponent(apiKey)
    for (const secret of new Set([apiKey, encodedKey])) {
      if (secret) {
        sanitized = sanitized.split(secret).join('[REDACTED]')
      }
    }
  }

  return sanitized
}

function buildSanitizedCause(error: unknown, apiKey?: string): Error | undefined {
  if (!(error instanceof Error)) {
    return undefined
  }

  if (apiKey === undefined) {
    return error
  }

  const sanitized = new Error(redactSecrets(getErrorMessage(error), apiKey))
  sanitized.name = error.name
  return sanitized
}

function isAuthenticationFailure(
  status: number | undefined,
  message: string,
  authType: SheetsAuth['type']
): boolean {
  if (message.toLowerCase().includes('sheet is private')) {
    return true
  }

  if (status === 401 || status === 403) {
    return true
  }

  if (status === 400 && authType === 'apiKey') {
    return API_KEY_ERROR_PATTERN.test(message)
  }

  return false
}

function authenticationMessage(
  authType: SheetsAuth['type'],
  operation: ClassifySheetsApiErrorContext['operation']
): string {
  if (operation === 'write') {
    return authType === 'apiKey'
      ? 'Write operations require service account credentials; API key authentication is read-only.'
      : 'Failed to write to spreadsheet. Check that the service account has edit access.'
  }

  return authType === 'apiKey'
    ? 'Failed to access spreadsheet. Check your API key and that the sheet is shared with anyone with the link.'
    : 'Failed to access spreadsheet. Check your credentials and sheet permissions.'
}

/**
 * Classify a Google Sheets API or network error into a SheetORM error.
 *
 * When API key authentication is used, secret values are stripped from the
 * resulting error message and sanitized before being attached as a cause.
 */
export function classifySheetsApiError(
  error: unknown,
  auth: SheetsAuth,
  context: ClassifySheetsApiErrorContext
): SheetORMError {
  if (error instanceof SheetORMError) {
    return error
  }

  const status = getErrorStatus(error)
  const rawMessage = getErrorMessage(error)
  const apiKey = auth.type === 'apiKey' ? auth.apiKey : undefined
  const cause = buildSanitizedCause(error, apiKey)

  if (
    context.operation === 'load' &&
    (status === 404 || rawMessage.toLowerCase().includes('not found'))
  ) {
    return new SpreadsheetNotFoundError(context.spreadsheetId)
  }

  if (isAuthenticationFailure(status, rawMessage, auth.type)) {
    return new AuthenticationError(authenticationMessage(auth.type, context.operation), cause)
  }

  if (context.operation === 'read' || context.operation === 'write') {
    const sheetName = context.sheetName ?? ''
    const action = context.operation === 'read' ? 'read' : 'write'
    const message =
      status === undefined
        ? `Failed to ${action} sheet "${sheetName}"`
        : `Failed to ${action} sheet "${sheetName}" (status ${status})`
    return new SheetsApiError(message, status, cause)
  }

  const message =
    status === undefined
      ? 'Failed to access spreadsheet'
      : `Failed to access spreadsheet (status ${status})`
  return new SheetsApiError(message, status, cause)
}
