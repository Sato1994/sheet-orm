import type { JWT } from 'google-auth-library'
import { describe, expect, it } from 'vitest'
import type { SheetsAuth } from '../auth.js'
import {
  AuthenticationError,
  SheetNotFoundError,
  SheetsApiError,
  SpreadsheetNotFoundError,
} from '../errors/index.js'
import { classifySheetsApiError } from '../sheets-api-error.js'

const serviceAccountAuth: SheetsAuth = { type: 'serviceAccount', client: {} as JWT }

function apiKeyAuth(apiKey = 'SECRET'): SheetsAuth {
  return { type: 'apiKey', apiKey }
}

function createHttpError(message: string, status?: number): Error {
  const error = new Error(message) as Error & {
    response?: { status: number }
    code?: number
  }
  if (status !== undefined) {
    error.response = { status }
    error.code = status
  }
  return error
}

describe('classifySheetsApiError', () => {
  it('should return existing SheetORM errors unchanged', () => {
    const existing = new SheetNotFoundError('missing')

    expect(
      classifySheetsApiError(existing, serviceAccountAuth, {
        operation: 'read',
        spreadsheetId: 'sheet-id',
        sheetName: 'missing',
      })
    ).toBe(existing)
  })

  it('should classify 404 during load as SpreadsheetNotFoundError', () => {
    const error = classifySheetsApiError(createHttpError('not found', 404), serviceAccountAuth, {
      operation: 'load',
      spreadsheetId: 'sheet-id',
    })

    expect(error).toBeInstanceOf(SpreadsheetNotFoundError)
  })

  it('should classify a not found message during load', () => {
    const error = classifySheetsApiError(new Error('Spreadsheet not found'), apiKeyAuth(), {
      operation: 'load',
      spreadsheetId: 'sheet-id',
    })

    expect(error).toBeInstanceOf(SpreadsheetNotFoundError)
  })

  it('should read a numeric status from code when response status is absent', () => {
    const error = classifySheetsApiError(
      Object.assign(new Error('forbidden'), { code: 403 }),
      serviceAccountAuth,
      {
        operation: 'load',
        spreadsheetId: 'sheet-id',
      }
    )

    expect(error).toBeInstanceOf(AuthenticationError)
  })

  it('should classify 401 and 403 as AuthenticationError', () => {
    expect(
      classifySheetsApiError(createHttpError('unauthorized', 401), apiKeyAuth(), {
        operation: 'load',
        spreadsheetId: 'sheet-id',
      })
    ).toBeInstanceOf(AuthenticationError)

    expect(
      classifySheetsApiError(createHttpError('forbidden', 403), serviceAccountAuth, {
        operation: 'load',
        spreadsheetId: 'sheet-id',
      })
    ).toBeInstanceOf(AuthenticationError)
  })

  it('should classify a private sheet message without status as AuthenticationError', () => {
    const error = classifySheetsApiError(
      new Error('Sheet is private. Use authentication or make public.'),
      apiKeyAuth(),
      {
        operation: 'load',
        spreadsheetId: 'sheet-id',
      }
    )

    expect(error).toBeInstanceOf(AuthenticationError)
    expect(error.message).toContain('Check your API key')
  })

  it('should classify API key related 400 errors as AuthenticationError', () => {
    const error = classifySheetsApiError(
      createHttpError(
        'Google API error - [400] API key not valid. Please pass a valid API key.',
        400
      ),
      apiKeyAuth(),
      {
        operation: 'load',
        spreadsheetId: 'sheet-id',
      }
    )

    expect(error).toBeInstanceOf(AuthenticationError)
    expect(error.message).toContain('Check your API key')
  })

  it('should keep non-API-key 400 errors as SheetsApiError', () => {
    const error = classifySheetsApiError(createHttpError('Invalid request', 400), apiKeyAuth(), {
      operation: 'read',
      spreadsheetId: 'sheet-id',
      sheetName: 'users',
    })

    expect(error).toBeInstanceOf(SheetsApiError)
    expect(error).toMatchObject({ status: 400 })
  })

  it('should classify 429 and network errors as SheetsApiError', () => {
    expect(
      classifySheetsApiError(createHttpError('rate limited', 429), serviceAccountAuth, {
        operation: 'read',
        spreadsheetId: 'sheet-id',
        sheetName: 'users',
      })
    ).toMatchObject({ name: 'SheetsApiError', status: 429 })

    expect(
      classifySheetsApiError(new Error('network unavailable'), serviceAccountAuth, {
        operation: 'load',
        spreadsheetId: 'sheet-id',
      })
    ).toMatchObject({ name: 'SheetsApiError', status: undefined })
  })

  it('should classify write 403 errors with edit access guidance', () => {
    const error = classifySheetsApiError(createHttpError('forbidden', 403), serviceAccountAuth, {
      operation: 'write',
      spreadsheetId: 'sheet-id',
      sheetName: 'users',
    })

    expect(error).toBeInstanceOf(AuthenticationError)
    expect(error.message).toBe(
      'Failed to write to spreadsheet. Check that the service account has edit access.'
    )
  })

  it('should classify write API failures as SheetsApiError with the sheet name', () => {
    const withStatus = classifySheetsApiError(
      createHttpError('rate limited', 429),
      serviceAccountAuth,
      {
        operation: 'write',
        spreadsheetId: 'sheet-id',
        sheetName: 'users',
      }
    )
    const withoutStatus = classifySheetsApiError(
      new Error('network unavailable'),
      serviceAccountAuth,
      {
        operation: 'write',
        spreadsheetId: 'sheet-id',
        sheetName: 'users',
      }
    )

    expect(withStatus).toBeInstanceOf(SheetsApiError)
    expect(withStatus.message).toBe('Failed to write sheet "users" (status 429)')
    expect(withStatus).toMatchObject({ status: 429 })
    expect(withoutStatus).toBeInstanceOf(SheetsApiError)
    expect(withoutStatus.message).toBe('Failed to write sheet "users"')
    expect(withoutStatus).toMatchObject({ status: undefined })
  })

  it('should not leak API keys from messages or causes', () => {
    const apiKey = 'SECRET_API_KEY_123'
    const statusError = createHttpError(
      `Request failed: GET https://sheets.googleapis.com/v4/spreadsheets/id?key=${apiKey}`,
      403
    )
    const error = classifySheetsApiError(statusError, apiKeyAuth(apiKey), {
      operation: 'load',
      spreadsheetId: 'sheet-id',
    })

    expect(error).toBeInstanceOf(AuthenticationError)
    expect(error.message).not.toContain(apiKey)
    const cause = (error as Error).cause as Error | undefined
    expect(cause?.message).not.toContain(apiKey)
    expect(cause?.message).toContain('key=[REDACTED]')
  })

  it('should redact URL-encoded API keys', () => {
    const apiKey = 'SECRET+KEY/123'
    const encodedKey = encodeURIComponent(apiKey)
    const statusError = createHttpError(
      `Request failed: GET https://sheets.googleapis.com/v4/spreadsheets/id?key=${encodedKey}`,
      429
    )
    const error = classifySheetsApiError(statusError, apiKeyAuth(apiKey), {
      operation: 'read',
      spreadsheetId: 'sheet-id',
      sheetName: 'users',
    })

    expect(error).toBeInstanceOf(SheetsApiError)
    const cause = (error as Error).cause as Error | undefined
    expect(cause?.message).not.toContain(apiKey)
    expect(cause?.message).not.toContain(encodedKey)
  })

  it('should redact API keys in SheetsApiError causes', () => {
    const apiKey = 'SECRET_API_KEY_123'
    const statusError = createHttpError(
      `Request failed: GET https://sheets.googleapis.com/v4/spreadsheets/id?key=${apiKey}`,
      429
    )
    const error = classifySheetsApiError(statusError, apiKeyAuth(apiKey), {
      operation: 'read',
      spreadsheetId: 'sheet-id',
      sheetName: 'users',
    })

    expect(error).toBeInstanceOf(SheetsApiError)
    expect(error.message).not.toContain(apiKey)
    expect(((error as Error).cause as Error | undefined)?.message).not.toContain(apiKey)
  })
})
