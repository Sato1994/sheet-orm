import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WRITE_SCOPES } from '../../core/auth.js'
import {
  AuthenticationError,
  CredentialsError,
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
