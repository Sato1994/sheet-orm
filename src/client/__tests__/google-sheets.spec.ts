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
  WriteNotSupportedError,
} from '../../core/errors/index.js'

const state = vi.hoisted(() => ({
  loadInfo: vi.fn(),
  sheetsApiPost: vi.fn(),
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

      get sheetsApi() {
        return { post: state.sheetsApiPost }
      }

      loadInfo() {
        return state.loadInfo()
      }
    },
  }
})

import { createClient } from '../client.js'
import { GoogleSheetsDataSource } from '../google-sheets.js'
import type { SchemaManifest } from '../types.js'

const e2eSchema = {
  users: {
    sheetName: 'users',
    columns: {
      id: { header: 'id:number', type: 'number', nullable: false },
      name: { header: 'name', type: 'string', nullable: false },
    },
  },
} as const satisfies SchemaManifest

function createFakeSheet() {
  return {
    title: 'users',
    a1SheetName: "'users'",
    headerValues: ['id:number', 'name'],
    rowCount: 2,
    lastColumnLetter: 'B',
    loadHeaderRow: vi.fn().mockResolvedValue(undefined),
    getCellsInRange: vi.fn().mockResolvedValue([[1, 'Alice']]),
    deleteRows: vi.fn().mockResolvedValue(undefined),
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
  state.sheetsApiPost.mockReset()
  state.sheetsApiPost.mockResolvedValue({ json: vi.fn().mockResolvedValue({}) })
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

  describe('write operations', () => {
    it('should append a row in RAW mode with INSERT_ROWS', async () => {
      const sheet = createFakeSheet()
      state.sheetsByTitle = { users: sheet }

      await createDataSource().appendRow('users', [4, 'Dave'])

      expect(state.sheetsApiPost).toHaveBeenCalledWith("values/'users'!A1:append", {
        searchParams: {
          valueInputOption: 'RAW',
          insertDataOption: 'INSERT_ROWS',
        },
        json: { values: [[4, 'Dave']] },
      })
    })

    it('should append rows to sheets whose names contain a colon', async () => {
      const sheet = createFakeSheet()
      sheet.title = 'sales:2026'
      sheet.a1SheetName = "'sales:2026'"
      state.sheetsByTitle = { users: sheet }

      await createDataSource().appendRow('users', [4, 'Dave'])

      expect(state.sheetsApiPost).toHaveBeenCalledWith("values/'sales%3A2026'!A1:append", {
        searchParams: {
          valueInputOption: 'RAW',
          insertDataOption: 'INSERT_ROWS',
        },
        json: { values: [[4, 'Dave']] },
      })
    })

    it('should update only the specified cells with RAW values', async () => {
      const sheet = createFakeSheet()
      sheet.title = "user's"
      sheet.a1SheetName = "'user''s'"
      state.sheetsByTitle = { users: sheet }

      await createDataSource().updateCells('users', [
        { rowNumber: 3, columnIndex: 0, value: 4 },
        { rowNumber: 3, columnIndex: 2, value: 'Dave' },
      ])

      expect(state.sheetsApiPost).toHaveBeenCalledWith('values:batchUpdate', {
        json: {
          valueInputOption: 'RAW',
          data: [
            { range: "'user''s'!A3", values: [[4]] },
            { range: "'user''s'!C3", values: [['Dave']] },
          ],
        },
      })
    })

    it('should convert column indexes beyond Z to multi-letter A1 columns', async () => {
      const sheet = createFakeSheet()
      state.sheetsByTitle = { users: sheet }

      await createDataSource().updateCells('users', [
        { rowNumber: 2, columnIndex: 26, value: 'AA' },
        { rowNumber: 2, columnIndex: 27, value: 'AB' },
      ])

      expect(state.sheetsApiPost).toHaveBeenCalledWith('values:batchUpdate', {
        json: {
          valueInputOption: 'RAW',
          data: [
            { range: "'users'!AA2", values: [['AA']] },
            { range: "'users'!AB2", values: [['AB']] },
          ],
        },
      })
    })

    it('should not call the API when updateCells receives no updates', async () => {
      const sheet = createFakeSheet()
      state.sheetsByTitle = { users: sheet }

      await createDataSource().updateCells('users', [])

      expect(state.loadInfo).not.toHaveBeenCalled()
      expect(state.sheetsApiPost).not.toHaveBeenCalled()
    })

    it('should delete a row by its 1-based row number', async () => {
      const sheet = createFakeSheet()
      state.sheetsByTitle = { users: sheet }

      await createDataSource().deleteRow('users', 5)

      expect(sheet.deleteRows).toHaveBeenCalledWith(4, 5)
    })

    it('should reject write operations with API key authentication', async () => {
      const dataSource = createDataSource({ type: 'apiKey', apiKey: 'test-api-key' })

      await expect(dataSource.appendRow('users', [])).rejects.toThrow(WriteNotSupportedError)
      await expect(dataSource.updateCells('users', [])).rejects.toThrow(WriteNotSupportedError)
      await expect(dataSource.deleteRow('users', 2)).rejects.toThrow(WriteNotSupportedError)

      expect(state.loadInfo).not.toHaveBeenCalled()
      expect(state.sheetsApiPost).not.toHaveBeenCalled()
    })

    it('should throw SheetNotFoundError for write operations on an unknown sheet', async () => {
      await expect(createDataSource().appendRow('missing', [1])).rejects.toThrow(SheetNotFoundError)
      await expect(
        createDataSource().updateCells('missing', [{ rowNumber: 2, columnIndex: 0, value: 1 }])
      ).rejects.toThrow(SheetNotFoundError)
      await expect(createDataSource().deleteRow('missing', 2)).rejects.toThrow(SheetNotFoundError)
    })

    it('should classify write 403 errors with edit access guidance', async () => {
      const sheet = createFakeSheet()
      state.sheetsByTitle = { users: sheet }
      state.sheetsApiPost.mockRejectedValue(
        Object.assign(new Error('forbidden'), { response: { status: 403 } })
      )

      const error = await createDataSource()
        .appendRow('users', [4, 'Dave'])
        .catch((caught: unknown) => caught)

      expect(error).toBeInstanceOf(AuthenticationError)
      expect((error as Error).message).toContain('edit access')
    })

    it('should wrap write failures in SheetsApiError', async () => {
      const sheet = createFakeSheet()
      sheet.deleteRows.mockRejectedValue(
        Object.assign(new Error('rate limited'), { response: { status: 429 } })
      )
      state.sheetsByTitle = { users: sheet }

      await expect(createDataSource().deleteRow('users', 2)).rejects.toMatchObject({
        name: 'SheetsApiError',
        message: 'Failed to write sheet "users" (status 429)',
        status: 429,
      })
    })
  })

  describe('createClient write workflow', () => {
    it('should run create, update, and delete through the mocked Sheets API', async () => {
      const backingRows: Array<Array<string | number | boolean>> = [[1, 'Alice']]
      const sheet = {
        title: 'users',
        a1SheetName: "'users'",
        headerValues: ['id:number', 'name'],
        rowCount: 10,
        lastColumnLetter: 'B',
        loadHeaderRow: vi.fn().mockResolvedValue(undefined),
        getCellsInRange: vi.fn(async () => backingRows.map((row) => [row[0] ?? '', row[1] ?? ''])),
        deleteRows: vi.fn(async (startIndex: number, endIndex: number) => {
          backingRows.splice(startIndex - 1, endIndex - startIndex)
        }),
      }
      state.sheetsByTitle = { users: sheet }

      const response = { json: async () => ({}) }
      state.sheetsApiPost.mockImplementation(
        async (
          path: string,
          options: {
            json?: {
              values?: Array<Array<string | number | boolean>>
              data?: Array<{ range: string; values: Array<Array<string | number | boolean>> }>
            }
          }
        ) => {
          if (path === 'values:batchUpdate') {
            for (const update of options.json?.data ?? []) {
              const match = /!([A-Z]+)(\d+)$/.exec(update.range)
              if (!match) {
                throw new Error(`Unexpected range: ${update.range}`)
              }
              const columnIndex = match[1] === 'A' ? 0 : 1
              const rowNumber = Number(match[2])
              const target = backingRows[rowNumber - 2]
              if (target) {
                target[columnIndex] = update.values[0][0]
              }
            }
            return response
          }

          if (path.includes('!A1:append')) {
            const values = options.json?.values?.[0]
            if (values) {
              backingRows.push(values)
            }
            return response
          }

          throw new Error(`Unexpected POST path: ${path}`)
        }
      )

      const db = createClient(e2eSchema, {
        sheetId: 'sheet-id',
        credentials: {
          client_email: 'test@example.com',
          private_key: 'fake-key',
        },
      })

      const created = await db.users.create({ data: { id: 2, name: 'Bob' } })
      expect(created).toEqual({ id: 2, name: 'Bob' })
      expect(await db.users.findMany()).toEqual([
        { id: 1, name: 'Alice' },
        { id: 2, name: 'Bob' },
      ])

      const updated = await db.users.update({ where: { id: 2 }, data: { name: 'Bobby' } })
      expect(updated).toEqual({ id: 2, name: 'Bobby' })
      expect(await db.users.findFirst({ where: { id: 2 } })).toEqual(updated)

      const deleted = await db.users.delete({ where: { id: 2 } })
      expect(deleted).toEqual(updated)
      expect(await db.users.findMany()).toEqual([{ id: 1, name: 'Alice' }])
    })
  })
})
