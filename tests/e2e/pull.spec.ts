import * as fs from 'node:fs'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Mock google-auth-library before importing anything that uses it
vi.mock('google-auth-library', () => {
  return {
    JWT: class MockJWT {
      constructor(public readonly options: { scopes?: string[] }) {}
    },
  }
})

const state = vi.hoisted(() => ({
  constructorCalls: [] as Array<{ spreadsheetId: string; auth: unknown }>,
  loadInfo: vi.fn(),
  getCellsInRangeUsers: vi.fn(),
  extraSheets: [] as Array<Record<string, unknown>>,
}))

// Mock google-spreadsheet module
vi.mock('google-spreadsheet', () => {
  return {
    GoogleSpreadsheet: class MockGoogleSpreadsheet {
      title = 'Test Spreadsheet'
      sheetCount = 6 + state.extraSheets.length
      sheetsByIndex = [
        ...state.extraSheets,
        {
          title: 'users',
          loadHeaderRow: vi.fn().mockResolvedValue(undefined),
          headerValues: ['id:number', 'name', 'email?', 'active:boolean'],
          rowCount: 3,
          lastColumnLetter: 'D',
          getCellsInRange: (...args: unknown[]) => state.getCellsInRangeUsers(...args),
        },
        {
          title: 'products',
          loadHeaderRow: vi.fn().mockResolvedValue(undefined),
          headerValues: ['id:number', 'title', 'price:number'],
          rowCount: 1,
          lastColumnLetter: 'C',
          getCellsInRange: vi.fn().mockResolvedValue([]),
        },
        {
          title: '日本語シート',
          loadHeaderRow: vi.fn().mockResolvedValue(undefined),
          headerValues: ['名前', '括弧（テスト）'],
          rowCount: 2,
          lastColumnLetter: 'B',
          getCellsInRange: vi.fn().mockResolvedValue([['sample', 1000]]),
        },
        {
          title: 'empty',
          loadHeaderRow: vi.fn().mockRejectedValue(new Error('No values in the header row')),
          headerValues: [],
          rowCount: 1,
          lastColumnLetter: 'A',
          getCellsInRange: vi.fn().mockResolvedValue([]),
        },
        {
          title: 'blank_headers',
          loadHeaderRow: vi
            .fn()
            .mockRejectedValue(
              new Error(
                'All your header cells are blank - fill the first row with header values before trying to interact with rows'
              )
            ),
          headerValues: [],
          rowCount: 1,
          lastColumnLetter: 'B',
          getCellsInRange: vi.fn().mockResolvedValue([]),
        },
        {
          title: 'duplicate_headers',
          loadHeaderRow: vi
            .fn()
            .mockRejectedValue(
              new Error(
                'Duplicate header detected: "id". Please make sure all non-empty headers are unique'
              )
            ),
          headerValues: ['id', 'id'],
          rowCount: 2,
          lastColumnLetter: 'B',
          getCellsInRange: vi.fn().mockResolvedValue([]),
        },
      ]

      constructor(spreadsheetId: string, auth: unknown) {
        state.constructorCalls.push({ spreadsheetId, auth })
      }

      loadInfo() {
        return state.loadInfo()
      }
    },
  }
})

// Import after mocks are set up
import { JWT } from 'google-auth-library'
import { pull } from '../../src/cli/commands/pull.js'
import { READONLY_SCOPES } from '../../src/core/auth.js'
import {
  AuthenticationError,
  CredentialsError,
  InvalidSpreadsheetIdError,
  RelationParseError,
  SheetsApiError,
  SpreadsheetNotFoundError,
} from '../../src/core/errors/index.js'
import type { PullOptions } from '../../src/core/types/index.js'

function createMockSheet(title: string, headers: string[], rows: unknown[][] = []) {
  return {
    title,
    loadHeaderRow: vi.fn().mockResolvedValue(undefined),
    headerValues: headers,
    rowCount: Math.max(1, rows.length + 1),
    lastColumnLetter: String.fromCharCode(64 + headers.length),
    getCellsInRange: vi.fn().mockResolvedValue(rows),
  }
}

async function suppressLogs<T>(fn: () => Promise<T>): Promise<{ result: T; logs: string[] }> {
  const logs: string[] = []
  const originalLog = console.log
  const originalError = console.error
  console.log = vi.fn((...args: unknown[]) => {
    logs.push(args.map(String).join(' '))
  })
  console.error = vi.fn((...args: unknown[]) => {
    logs.push(args.map(String).join(' '))
  })

  try {
    const result = await fn()
    return { result, logs }
  } finally {
    console.log = originalLog
    console.error = originalError
  }
}

describe('sorm pull E2E', () => {
  const testOutputDir = '/tmp/sorm-test-output'
  const credentialsPath = path.resolve('tests/fixtures/sample-credentials.json')

  beforeEach(() => {
    state.constructorCalls = []
    state.extraSheets = []
    state.loadInfo.mockReset()
    state.loadInfo.mockResolvedValue(undefined)
    state.getCellsInRangeUsers.mockReset()
    state.getCellsInRangeUsers.mockResolvedValue([
      [1, 'John', 'john@example.com', true],
      [2, 'Jane', '', false],
    ])

    // Clean up test output directory
    if (fs.existsSync(testOutputDir)) {
      fs.rmSync(testOutputDir, { recursive: true })
    }
  })

  afterEach(() => {
    // Clean up after tests
    if (fs.existsSync(testOutputDir)) {
      fs.rmSync(testOutputDir, { recursive: true })
    }
  })

  it('should generate type definitions from mocked spreadsheet', async () => {
    const options: PullOptions = {
      sheetId: 'test-spreadsheet-id',
      credentials: credentialsPath,
      output: testOutputDir,
    }

    await suppressLogs(() => pull(options))

    expect(state.constructorCalls).toHaveLength(1)
    expect(state.constructorCalls[0].spreadsheetId).toBe('test-spreadsheet-id')
    expect(state.constructorCalls[0].auth).toBeInstanceOf(JWT)
    expect(
      (state.constructorCalls[0].auth as { options?: { scopes?: string[] } }).options?.scopes
    ).toEqual([...READONLY_SCOPES])

    // Verify output file was created
    const outputPath = path.join(testOutputDir, 'client.ts')
    expect(fs.existsSync(outputPath)).toBe(true)

    // Read and verify content
    const content = fs.readFileSync(outputPath, 'utf-8')

    // Check for auto-generated header
    expect(content).toContain('Auto-generated by SheetORM')

    // Check for Users interface
    expect(content).toContain('export interface Users {')
    expect(content).toContain('id: number;')
    expect(content).toContain('name: string;')
    expect(content).toContain('email: string | null;')
    expect(content).toContain('active: boolean;')

    // Check for Products interface
    expect(content).toContain('export interface Products {')
    expect(content).toContain('title: string;')
    expect(content).toContain('price: number;')

    // Check for Japanese headers and quoted property names
    expect(content).toContain('export interface 日本語シート {')
    expect(content).toContain('  名前: string;')
    expect(content).toContain('  "括弧（テスト）": number;')
    expect(content).toContain('  日本語シート: 日本語シート;')

    // Empty and invalid-header sheets are skipped without aborting the whole pull
    expect(content).not.toContain('export interface Empty {')
    expect(content).not.toContain('BlankHeaders')
    expect(content).not.toContain('DuplicateHeaders')

    // Check for SheetORMSchema
    expect(content).toContain('export interface SheetORMSchema {')
    expect(content).toContain('users: Users;')
    expect(content).toContain('products: Products;')

    // Check for the runtime schema manifest
    expect(content).toContain('export const schema = {')
    expect(content).toContain('sheetName: "日本語シート"')
    expect(content).toContain('header: "括弧（テスト）"')
    expect(content).toContain('} as const satisfies TypedSchemaManifest<SheetORMSchema>')
  })

  it('should generate relation metadata without inferring types from relation cell data', async () => {
    state.extraSheets = [
      createMockSheet(
        'posts',
        ['id:number', 'author_id:ref(users.id)'],
        [
          [1, ''],
          [2, ''],
        ]
      ),
    ]

    const options: PullOptions = {
      sheetId: 'test-spreadsheet-id',
      credentials: credentialsPath,
      output: testOutputDir,
    }

    await suppressLogs(() => pull(options))

    const content = fs.readFileSync(path.join(testOutputDir, 'client.ts'), 'utf-8')
    expect(content).toContain('export interface Posts {')
    expect(content).toContain('  id: number;')
    expect(content).toContain('  author_id: number;')
    expect(content).not.toContain('author_id: number | null;')
    expect(content).toContain(
      'author: { kind: "many-to-one", targetSheet: "users", targetProperty: "users", localColumn: "author_id", targetColumn: "id" },'
    )
    expect(content).toContain(
      'posts: { kind: "one-to-many", targetSheet: "posts", targetProperty: "posts", localColumn: "id", targetColumn: "author_id" },'
    )
    expect(content).toContain('header: "author_id:ref(users.id)"')
  })

  it('should fail on invalid relation headers without overwriting existing output', async () => {
    state.extraSheets = [createMockSheet('posts', ['id:number', 'author_id:ref(users.id'])]
    fs.mkdirSync(testOutputDir, { recursive: true })
    const outputPath = path.join(testOutputDir, 'client.ts')
    fs.writeFileSync(outputPath, 'existing output', 'utf-8')

    const options: PullOptions = {
      sheetId: 'test-spreadsheet-id',
      credentials: credentialsPath,
      output: testOutputDir,
    }

    await expect(suppressLogs(() => pull(options))).rejects.toThrow(RelationParseError)
    expect(fs.readFileSync(outputPath, 'utf-8')).toBe('existing output')
  })

  it('should fail when a relation target sheet is skipped as invalid', async () => {
    state.extraSheets = [
      createMockSheet('posts', ['id:number', 'author_id:ref(duplicate_headers.id)']),
    ]

    const options: PullOptions = {
      sheetId: 'test-spreadsheet-id',
      credentials: credentialsPath,
      output: testOutputDir,
    }

    await expect(suppressLogs(() => pull(options))).rejects.toThrow(RelationParseError)
    expect(fs.existsSync(path.join(testOutputDir, 'client.ts'))).toBe(false)
  })

  it('should fail when credentials file does not exist', async () => {
    const options: PullOptions = {
      sheetId: 'test-id',
      credentials: '/nonexistent/path.json',
      output: testOutputDir,
    }

    await expect(pull(options)).rejects.toThrow(CredentialsError)
  })

  it('should create output directory if it does not exist', async () => {
    const nestedOutputDir = path.join(testOutputDir, 'nested', 'dir')

    const options: PullOptions = {
      sheetId: 'test-spreadsheet-id',
      credentials: credentialsPath,
      output: nestedOutputDir,
    }

    await suppressLogs(() => pull(options))

    expect(fs.existsSync(nestedOutputDir)).toBe(true)
    expect(fs.existsSync(path.join(nestedOutputDir, 'client.ts'))).toBe(true)
  })

  it('should support API key authentication without credentials', async () => {
    const options: PullOptions = {
      sheetId: 'test-spreadsheet-id',
      apiKey: 'test-api-key',
      output: testOutputDir,
    }

    await suppressLogs(() => pull(options))

    expect(state.constructorCalls).toHaveLength(1)
    expect(state.constructorCalls[0]).toEqual({
      spreadsheetId: 'test-spreadsheet-id',
      auth: { apiKey: 'test-api-key' },
    })
    expect(fs.existsSync(path.join(testOutputDir, 'client.ts'))).toBe(true)
  })

  it('should resolve spreadsheet ID from a URL', async () => {
    const options: PullOptions = {
      sheetId: 'https://docs.google.com/spreadsheets/d/test-spreadsheet-id/edit?gid=0#gid=0',
      apiKey: 'test-api-key',
      output: testOutputDir,
    }

    await suppressLogs(() => pull(options))

    expect(state.constructorCalls[0].spreadsheetId).toBe('test-spreadsheet-id')
  })

  it('should reject an invalid spreadsheet ID or URL', async () => {
    const options: PullOptions = {
      sheetId: 'https://example.com/spreadsheets/d/test-id/edit',
      apiKey: 'test-api-key',
      output: testOutputDir,
    }

    await expect(pull(options)).rejects.toThrow(InvalidSpreadsheetIdError)
  })

  it('should reject when both credentials and apiKey are provided at runtime', async () => {
    const options = {
      sheetId: 'test-id',
      credentials: credentialsPath,
      apiKey: 'test-api-key',
      output: testOutputDir,
    } as unknown as PullOptions

    await expect(pull(options)).rejects.toThrow(AuthenticationError)
  })

  it('should classify a 404 load failure as SpreadsheetNotFoundError', async () => {
    state.loadInfo.mockRejectedValue(
      Object.assign(new Error('not found'), { response: { status: 404 } })
    )

    const options: PullOptions = {
      sheetId: 'test-id',
      apiKey: 'test-api-key',
      output: testOutputDir,
    }

    await expect(pull(options)).rejects.toThrow(SpreadsheetNotFoundError)
  })

  it('should classify an API key 400 failure as AuthenticationError', async () => {
    state.loadInfo.mockRejectedValue(
      Object.assign(new Error('Google API error - [400] API key not valid.'), {
        response: { status: 400 },
      })
    )

    const options: PullOptions = {
      sheetId: 'test-id',
      apiKey: 'SECRET_API_KEY',
      output: testOutputDir,
    }

    const error = await pull(options).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(AuthenticationError)
    expect((error as Error).message).toContain('Check your API key')
    expect((error as Error).message).not.toContain('SECRET_API_KEY')
  })

  it('should not leak an API key from a load failure', async () => {
    const apiKey = 'SECRET_API_KEY'
    state.loadInfo.mockRejectedValue(
      Object.assign(
        new Error(
          `Request failed: GET https://sheets.googleapis.com/v4/spreadsheets/id?key=${apiKey}`
        ),
        { response: { status: 429 } }
      )
    )

    const options: PullOptions = {
      sheetId: 'test-id',
      apiKey,
      output: testOutputDir,
    }

    const { logs } = await suppressLogs(async () => {
      const error = await pull(options).catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(SheetsApiError)
      expect((error as Error).message).not.toContain(apiKey)
      expect(((error as Error).cause as Error | undefined)?.message).not.toContain(apiKey)
    })

    expect(logs.join('\n')).not.toContain(apiKey)
  })

  it('should classify an API key 403 load failure as AuthenticationError', async () => {
    state.loadInfo.mockRejectedValue(
      Object.assign(new Error('forbidden'), { response: { status: 403 } })
    )

    const options: PullOptions = {
      sheetId: 'test-id',
      apiKey: 'SECRET_API_KEY',
      output: testOutputDir,
    }

    const error = await pull(options).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(AuthenticationError)
    expect((error as Error).message).toContain('Check your API key')
  })

  it('should classify a 401 load failure as AuthenticationError', async () => {
    state.loadInfo.mockRejectedValue(
      Object.assign(new Error('unauthorized'), { response: { status: 401 } })
    )

    const options: PullOptions = {
      sheetId: 'test-id',
      apiKey: 'test-api-key',
      output: testOutputDir,
    }

    await expect(pull(options)).rejects.toThrow(AuthenticationError)
  })

  it('should fail when reading a sheet fails with an authentication error', async () => {
    state.getCellsInRangeUsers.mockRejectedValue(
      Object.assign(new Error('forbidden'), { response: { status: 403 } })
    )

    const options: PullOptions = {
      sheetId: 'test-id',
      apiKey: 'SECRET_API_KEY',
      output: testOutputDir,
    }

    const { logs } = await suppressLogs(async () => {
      const error = await pull(options).catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(AuthenticationError)
    })

    expect(logs.join('\n')).not.toContain('SECRET_API_KEY')
  })

  it('should fail when reading a sheet fails with a non-auth API error', async () => {
    const apiKey = 'SECRET_API_KEY'
    state.getCellsInRangeUsers.mockRejectedValue(
      Object.assign(
        new Error(`Request failed: GET https://sheets.googleapis.com/v4/values?key=${apiKey}`),
        { response: { status: 429 } }
      )
    )

    const options: PullOptions = {
      sheetId: 'test-id',
      apiKey,
      output: testOutputDir,
    }

    let error: unknown
    const { logs } = await suppressLogs(async () => {
      error = await pull(options).catch((caught: unknown) => caught)
    })

    expect(error).toBeInstanceOf(SheetsApiError)
    expect((error as Error).message).not.toContain(apiKey)
    expect(((error as Error).cause as Error | undefined)?.message).not.toContain(apiKey)
    expect(logs.join('\n')).not.toContain(apiKey)
  })
})
