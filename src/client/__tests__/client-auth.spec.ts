import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WRITE_SCOPES } from '../../core/auth.js'
import {
  AuthenticationError,
  CredentialsError,
  InvalidSpreadsheetIdError,
  WriteNotSupportedError,
} from '../../core/errors/index.js'
import type { SchemaManifest } from '../types.js'

const state = vi.hoisted(() => ({
  constructorSheetId: undefined as string | undefined,
  constructorAuth: undefined as unknown,
  loadInfo: vi.fn(),
}))

vi.mock('google-spreadsheet', () => {
  return {
    GoogleSpreadsheet: class MockGoogleSpreadsheet {
      constructor(spreadsheetId: string, auth: unknown) {
        state.constructorSheetId = spreadsheetId
        state.constructorAuth = auth
      }

      loadInfo() {
        return state.loadInfo()
      }
    },
  }
})

import { createClient } from '../client.js'

const schema = {
  users: {
    sheetName: 'users',
    columns: {
      id: { header: 'id:number', type: 'number', nullable: false },
    },
  },
} as const satisfies SchemaManifest

beforeEach(() => {
  state.constructorSheetId = undefined
  state.constructorAuth = undefined
  state.loadInfo.mockReset()
  state.loadInfo.mockResolvedValue(undefined)
})

describe('createClient authentication', () => {
  it('should create a client with an API key without loading credentials', () => {
    createClient(schema, { sheetId: 'sheet-id', apiKey: 'test-api-key' })

    expect(state.constructorSheetId).toBe('sheet-id')
    expect(state.constructorAuth).toEqual({ apiKey: 'test-api-key' })
  })

  it('should create a client with credentials', () => {
    createClient(schema, {
      sheetId: 'sheet-id',
      credentials: {
        client_email: 'test@example.com',
        private_key: 'fake-key',
      },
    })

    expect(state.constructorSheetId).toBe('sheet-id')
    expect(state.constructorAuth).toBeDefined()
    expect(state.constructorAuth).not.toEqual({ apiKey: expect.anything() })
    expect((state.constructorAuth as { scopes?: string[] }).scopes).toEqual([...WRITE_SCOPES])
  })

  it('should reject write operations with an API key before loading the spreadsheet', async () => {
    const db = createClient(schema, { sheetId: 'sheet-id', apiKey: 'test-api-key' })

    await expect(db.users.create({ data: { id: 1 } })).rejects.toThrow(WriteNotSupportedError)
    await expect(db.users.update({ where: { id: 1 }, data: { id: 2 } })).rejects.toThrow(
      WriteNotSupportedError
    )
    await expect(db.users.delete({ where: { id: 1 } })).rejects.toThrow(WriteNotSupportedError)
    expect(state.loadInfo).not.toHaveBeenCalled()
  })

  it('should reject both credentials and apiKey at runtime', () => {
    const options = {
      sheetId: 'sheet-id',
      credentials: {
        client_email: 'test@example.com',
        private_key: 'fake-key',
      },
      apiKey: 'test-api-key',
    } as never

    expect(() => createClient(schema, options)).toThrow(AuthenticationError)
  })

  it('should reject when neither credentials nor apiKey is provided at runtime', () => {
    const options = { sheetId: 'sheet-id' } as never

    expect(() => createClient(schema, options)).toThrow(AuthenticationError)
  })

  it('should throw CredentialsError for a missing credentials file', () => {
    expect(() =>
      createClient(schema, {
        sheetId: 'sheet-id',
        credentials: '/nonexistent/credentials.json',
      })
    ).toThrow(CredentialsError)
  })
})

describe('createClient spreadsheet ID resolution', () => {
  it('should extract the spreadsheet ID from an edit URL', () => {
    createClient(schema, {
      sheetId: 'https://docs.google.com/spreadsheets/d/url-sheet-id/edit',
      apiKey: 'test-api-key',
    })

    expect(state.constructorSheetId).toBe('url-sheet-id')
  })

  it('should extract the spreadsheet ID from a user-scoped URL', () => {
    createClient(schema, {
      sheetId: 'https://docs.google.com/spreadsheets/u/0/d/user-sheet-id/edit',
      apiKey: 'test-api-key',
    })

    expect(state.constructorSheetId).toBe('user-sheet-id')
  })

  it('should ignore query strings and fragments when extracting the ID', () => {
    createClient(schema, {
      sheetId: 'https://docs.google.com/spreadsheets/d/query-sheet-id/edit?gid=0#gid=0',
      apiKey: 'test-api-key',
    })

    expect(state.constructorSheetId).toBe('query-sheet-id')
  })

  it('should accept a URL without a scheme and a URL with a trailing slash', () => {
    createClient(schema, {
      sheetId: 'docs.google.com/spreadsheets/d/schemeless-sheet-id/edit',
      apiKey: 'test-api-key',
    })
    expect(state.constructorSheetId).toBe('schemeless-sheet-id')

    createClient(schema, {
      sheetId: 'https://docs.google.com/spreadsheets/d/trailing-sheet-id/',
      apiKey: 'test-api-key',
    })
    expect(state.constructorSheetId).toBe('trailing-sheet-id')
  })

  it('should trim surrounding whitespace from a URL or raw ID', () => {
    createClient(schema, {
      sheetId: '  https://docs.google.com/spreadsheets/d/trimmed-url-id/edit  ',
      apiKey: 'test-api-key',
    })
    expect(state.constructorSheetId).toBe('trimmed-url-id')

    createClient(schema, { sheetId: '  trimmed-id  ', apiKey: 'test-api-key' })
    expect(state.constructorSheetId).toBe('trimmed-id')
  })

  it('should accept a URL with credentials authentication', () => {
    createClient(schema, {
      sheetId: 'https://docs.google.com/spreadsheets/d/credentials-url-id/edit',
      credentials: {
        client_email: 'test@example.com',
        private_key: 'fake-key',
      },
    })

    expect(state.constructorSheetId).toBe('credentials-url-id')
    expect(state.constructorAuth).toBeDefined()
  })

  it('should reject an empty sheetId before authenticating', () => {
    expect(() =>
      createClient(schema, {
        sheetId: '   ',
        credentials: '/nonexistent/credentials.json',
      })
    ).toThrow(InvalidSpreadsheetIdError)
    expect(state.constructorSheetId).toBeUndefined()
  })

  it('should reject a raw ID with invalid characters', () => {
    expect(() => createClient(schema, { sheetId: 'invalid id!', apiKey: 'test-api-key' })).toThrow(
      InvalidSpreadsheetIdError
    )
    expect(state.constructorSheetId).toBeUndefined()
  })

  it('should reject a URL from another host', () => {
    expect(() =>
      createClient(schema, {
        sheetId: 'https://example.com/spreadsheets/d/sheet-id/edit',
        apiKey: 'test-api-key',
      })
    ).toThrow(InvalidSpreadsheetIdError)
    expect(state.constructorSheetId).toBeUndefined()
  })

  it('should reject an invalid URL path shape', () => {
    expect(() =>
      createClient(schema, {
        sheetId: 'https://docs.google.com/spreadsheets/foo',
        apiKey: 'test-api-key',
      })
    ).toThrow(InvalidSpreadsheetIdError)
    expect(state.constructorSheetId).toBeUndefined()
  })

  it('should reject a published-to-web URL', () => {
    expect(() =>
      createClient(schema, {
        sheetId: 'https://docs.google.com/spreadsheets/d/e/token/pubhtml',
        apiKey: 'test-api-key',
      })
    ).toThrow(InvalidSpreadsheetIdError)
    expect(state.constructorSheetId).toBeUndefined()
  })

  it('should reject a user-scoped published-to-web URL', () => {
    expect(() =>
      createClient(schema, {
        sheetId: 'https://docs.google.com/spreadsheets/u/0/d/e/token/pubhtml',
        apiKey: 'test-api-key',
      })
    ).toThrow(InvalidSpreadsheetIdError)
    expect(state.constructorSheetId).toBeUndefined()
  })

  it('should report InvalidSpreadsheetIdError before authentication errors', () => {
    expect(() =>
      createClient(schema, {
        sheetId: 'https://example.com/spreadsheets/d/sheet-id/edit',
        credentials: {
          client_email: 'test@example.com',
          private_key: 'fake-key',
        },
        apiKey: 'test-api-key',
      } as never)
    ).toThrow(InvalidSpreadsheetIdError)

    expect(() => createClient(schema, { sheetId: '' } as never)).toThrow(InvalidSpreadsheetIdError)
    expect(state.constructorSheetId).toBeUndefined()
  })

  it('should reject a missing sheetId at runtime', () => {
    expect(() => createClient(schema, { apiKey: 'test-api-key' } as never)).toThrow(
      InvalidSpreadsheetIdError
    )
    expect(state.constructorSheetId).toBeUndefined()
  })
})
