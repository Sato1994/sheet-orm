import type { JWT } from 'google-auth-library'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
}))

vi.mock('google-spreadsheet', () => {
  return {
    GoogleSpreadsheet: class MockGoogleSpreadsheet {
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

function createDataSource(): GoogleSheetsDataSource {
  return new GoogleSheetsDataSource('sheet-id', {} as JWT)
}

beforeEach(() => {
  state.loadInfo.mockReset()
  state.loadInfo.mockResolvedValue(undefined)
  state.sheetsByTitle = {}
})

describe('GoogleSheetsDataSource', () => {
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
