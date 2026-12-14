import { describe, expect, it } from 'vitest'
import {
  CellConversionError,
  InvalidQueryError,
  SchemaMismatchError,
  SheetNotFoundError,
} from '../../core/errors/index.js'
import { createClientInternal } from '../client.js'
import type { SheetData, SheetDataSource } from '../gateway.js'
import type { SchemaManifest } from '../types.js'

const schema = {
  users: {
    sheetName: 'users',
    columns: {
      id: { header: 'id:number', type: 'number', nullable: false },
      name: { header: 'name', type: 'string', nullable: false },
      email: { header: 'email?', type: 'string', nullable: true },
      active: { header: 'active:boolean', type: 'boolean', nullable: false },
    },
  },
} as const satisfies SchemaManifest

function createDataSource(sheets: Record<string, SheetData>): SheetDataSource {
  return {
    async load() {
      // no-op for tests
    },
    async getSheet(sheetName: string) {
      const sheet = sheets[sheetName]
      if (!sheet) {
        throw new SheetNotFoundError(sheetName)
      }
      return sheet
    },
  }
}

function createUsersDataSource(): SheetDataSource {
  return createDataSource({
    users: {
      headers: ['id:number', 'name', 'email?', 'active:boolean'],
      rows: [
        {
          'id:number': '1',
          name: 'Alice',
          'email?': 'alice@example.com',
          'active:boolean': 'true',
        },
        {
          'id:number': '2',
          name: 'Bob',
          'email?': '',
          'active:boolean': 'false',
        },
        {
          'id:number': '3',
          name: 'Carol',
          'email?': 'carol@example.com',
          'active:boolean': 'true',
        },
      ],
    },
  })
}

describe('createClientInternal', () => {
  it('should convert rows to typed objects', async () => {
    const db = createClientInternal(schema, createUsersDataSource())

    const rows = await db.users.findMany()

    expect(rows).toEqual([
      { id: 1, name: 'Alice', email: 'alice@example.com', active: true },
      { id: 2, name: 'Bob', email: null, active: false },
      { id: 3, name: 'Carol', email: 'carol@example.com', active: true },
    ])
  })

  it('should filter, sort, and paginate', async () => {
    const db = createClientInternal(schema, createUsersDataSource())

    const rows = await db.users.findMany({
      where: { active: true },
      orderBy: { name: 'desc' },
      limit: 1,
      offset: 1,
    })

    expect(rows).toEqual([{ id: 1, name: 'Alice', email: 'alice@example.com', active: true }])
  })

  it('should return the first matching row', async () => {
    const db = createClientInternal(schema, createUsersDataSource())

    const user = await db.users.findFirst({ where: { email: null } })

    expect(user).toEqual({ id: 2, name: 'Bob', email: null, active: false })
  })

  it('should return null when findFirst has no match', async () => {
    const db = createClientInternal(schema, createUsersDataSource())

    const user = await db.users.findFirst({ where: { id: 999 } })

    expect(user).toBeNull()
  })

  it('should throw when a required header is missing', async () => {
    const dataSource = createDataSource({
      users: {
        headers: ['id:number', 'name', 'active:boolean'],
        rows: [],
      },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.findMany()).rejects.toThrow(SchemaMismatchError)
  })

  it('should throw when a cell cannot be converted', async () => {
    const dataSource = createDataSource({
      users: {
        headers: ['id:number', 'name', 'email?', 'active:boolean'],
        rows: [
          {
            'id:number': 'not-a-number',
            name: 'Alice',
            'email?': '',
            'active:boolean': 'true',
          },
        ],
      },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.findMany()).rejects.toThrow(CellConversionError)
  })

  it('should reject unknown query fields at runtime', async () => {
    const db = createClientInternal(schema, createUsersDataSource())

    await expect(db.users.findMany({ where: { unknown: 1 } as never })).rejects.toThrow(
      InvalidQueryError
    )
  })
})
