import { JWT } from 'google-auth-library'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SheetsAuth } from '../../core/auth.js'
import { READONLY_SCOPES } from '../../core/auth.js'
import {
  AuthenticationError,
  SchemaMismatchError,
  SheetNotFoundError,
  SheetsApiError,
  SpreadsheetNotFoundError,
} from '../../core/errors/index.js'

const state = vi.hoisted(() => ({
  loadInfo: vi.fn(),
  sheetsByTitle: {} as Record<string, unknown>,
  constructorSheetId: undefined as string | undefined,
  constructorAuth: undefined as unknown,
}))

vi.mock('google-spreadsheet', () => {
  return {
    GoogleSpreadsheet: class MockGoogleSpreadsheet {
      constructor(spreadsheetId: string, auth: unknown) {
        state.constructorSheetId = spreadsheetId
        state.constructorAuth = auth
      }

      get sheetsByTitle() {
        return state.sheetsByTitle
      }

      loadInfo() {
        return state.loadInfo()
      }
    },
  }
})

import { GoogleSheetsDataSource } from '../google-sheets.js'

function createFakeSheet() {
  return {
    title: 'users',
    headerValues: ['id:number', 'name'],
    rowCount: 2,
    lastColumnLetter: 'B',
    loadHeaderRow: vi.fn().mockResolvedValue(undefined),
    getCellsInRange: vi.fn().mockResolvedValue([[1, 'Alice']]),
  }
}

function createJwt(): JWT {
  return new JWT({
    email: 'test@example.com',
    key: 'fake-key',
    scopes: [...READONLY_SCOPES],
  })
}

function createDataSource(
  auth: SheetsAuth = { type: 'serviceAccount', client: createJwt() }
): GoogleSheetsDataSource {
  return new GoogleSheetsDataSource('sheet-id', auth)
}

beforeEach(() => {
  state.loadInfo.mockReset()
  state.loadInfo.mockResolvedValue(undefined)
  state.sheetsByTitle = {}
  state.constructorSheetId = undefined
  state.constructorAuth = undefined
})

describe('GoogleSheetsDataSource', () => {
  it('should pass API key authentication to GoogleSpreadsheet', () => {
    createDataSource({ type: 'apiKey', apiKey: 'test-api-key' })

    expect(state.constructorSheetId).toBe('sheet-id')
    expect(state.constructorAuth).toEqual({ apiKey: 'test-api-key' })
  })

  it('should pass a service account client to GoogleSpreadsheet', () => {
    const client = createJwt()
    createDataSource({ type: 'serviceAccount', client })

    expect(state.constructorSheetId).toBe('sheet-id')
    expect(state.constructorAuth).toBe(client)
    expect(state.constructorAuth).toBeInstanceOf(JWT)
  })

  it('should classify a 404 as SpreadsheetNotFoundError', async () => {
    state.loadInfo.mockRejectedValue(
      Object.assign(new Error('not found'), { response: { status: 404 } })
    )

    await expect(createDataSource().load()).rejects.toThrow(SpreadsheetNotFoundError)
  })

  it('should classify a 403 as AuthenticationError', async () => {
    state.loadInfo.mockRejectedValue(
      Object.assign(new Error('forbidden'), { response: { status: 403 } })
    )

    await expect(createDataSource().load()).rejects.toThrow(AuthenticationError)
  })

  it('should classify an API key 400 as AuthenticationError', async () => {
    state.loadInfo.mockRejectedValue(
      Object.assign(new Error('Google API error - [400] API key not valid.'), {
        response: { status: 400 },
      })
    )

    const error = await createDataSource({ type: 'apiKey', apiKey: 'test-api-key' })
      .load()
      .catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(AuthenticationError)
    expect((error as Error).message).toContain('Check your API key')
  })

  it('should classify a 429 as SheetsApiError with status', async () => {
    state.loadInfo.mockRejectedValue(
      Object.assign(new Error('rate limited'), { response: { status: 429 } })
    )

    await expect(createDataSource().load()).rejects.toMatchObject({
      name: 'SheetsApiError',
      status: 429,
    })
    await expect(createDataSource().load()).rejects.toBeInstanceOf(SheetsApiError)
  })

  it('should classify a network error as SheetsApiError', async () => {
    state.loadInfo.mockRejectedValue(new Error('network unavailable'))

    await expect(createDataSource().load()).rejects.toMatchObject({
      name: 'SheetsApiError',
      status: undefined,
    })
  })

  it('should not leak an API key in errors or causes', async () => {
    const apiKey = 'SECRET_API_KEY'
    state.loadInfo.mockRejectedValue(
      Object.assign(
        new Error(
          `Request failed: GET https://sheets.googleapis.com/v4/spreadsheets/id?key=${apiKey}`
        ),
        { response: { status: 429 } }
      )
    )

    const error = await createDataSource({ type: 'apiKey', apiKey })
      .load()
      .catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(SheetsApiError)
    expect((error as Error).message).not.toContain(apiKey)
    expect(((error as Error).cause as Error | undefined)?.message).not.toContain(apiKey)
  })

  it('should throw SheetNotFoundError for an unknown sheet', async () => {
    await expect(createDataSource().getSheet('missing')).rejects.toThrow(SheetNotFoundError)
  })

  it('should load sheet data with unformatted values', async () => {
    const sheet = createFakeSheet()
    state.sheetsByTitle = { users: sheet }

    const data = await createDataSource().getSheet('users')

    expect(sheet.getCellsInRange).toHaveBeenCalledWith('A2:B2', {
      valueRenderOption: 'UNFORMATTED_VALUE',
    })
    expect(data.rows).toEqual([{ rowNumber: 2, values: { 'id:number': 1, name: 'Alice' } }])
  })

  it('should only call loadInfo once', async () => {
    state.sheetsByTitle = { users: createFakeSheet() }
    const dataSource = createDataSource()

    await dataSource.getSheet('users')
    await dataSource.getSheet('users')

    expect(state.loadInfo).toHaveBeenCalledOnce()
  })

  it('should convert a missing header row to SchemaMismatchError', async () => {
    const sheet = createFakeSheet()
    sheet.loadHeaderRow.mockRejectedValue(new Error('No values in the header row'))
    state.sheetsByTitle = { users: sheet }

    await expect(createDataSource().getSheet('users')).rejects.toThrow(SchemaMismatchError)
  })

  it('should wrap sheet read failures in SheetsApiError', async () => {
    const sheet = createFakeSheet()
    sheet.getCellsInRange.mockRejectedValue(
      Object.assign(new Error('rate limited'), { response: { status: 429 } })
    )
    state.sheetsByTitle = { users: sheet }

    await expect(createDataSource().getSheet('users')).rejects.toMatchObject({
      name: 'SheetsApiError',
      status: 429,
    })
  })
})
