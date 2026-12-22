import { describe, expect, it, vi } from 'vitest'
import {
  CellConversionError,
  InvalidQueryError,
  SchemaMismatchError,
  SheetNotFoundError,
} from '../../core/errors/index.js'
import type { RawSheetRow } from '../../core/sheets.js'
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

const headers = ['id:number', 'name', 'email?', 'active:boolean']

function row(rowNumber: number, values: Record<string, string | number | boolean>): RawSheetRow {
  return { rowNumber, values }
}

function createUsersDataSource(): SheetDataSource {
  return {
    async load() {
      // no-op for tests
    },
    assertWritable() {},
    async appendRow() {},
    async updateCells() {},
    async deleteRow() {},
    async getSheet() {
      return {
        headers,
        rows: [
          row(2, {
            'id:number': 1,
            name: 'Alice',
            'email?': 'alice@example.com',
            'active:boolean': true,
          }),
          row(3, {
            'id:number': 2,
            name: 'Bob',
            'email?': '',
            'active:boolean': false,
          }),
          row(4, {
            'id:number': 3,
            name: 'Carol',
            'email?': 'carol@example.com',
            'active:boolean': true,
          }),
        ],
      }
    },
  }
}

function createDataSource(sheets: Record<string, SheetData>): SheetDataSource {
  return {
    async load() {
      // no-op for tests
    },
    assertWritable() {},
    async appendRow() {},
    async updateCells() {},
    async deleteRow() {},
    async getSheet(sheetName: string) {
      const sheet = sheets[sheetName]
      if (!sheet) {
        throw new SheetNotFoundError(sheetName)
      }
      return sheet
    },
  }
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

  it('should support orderBy and offset in findFirst', async () => {
    const db = createClientInternal(schema, createUsersDataSource())

    const user = await db.users.findFirst({ orderBy: { name: 'asc' }, offset: 1 })

    expect(user?.name).toBe('Bob')
  })

  it('should call load before reading a sheet', async () => {
    const load = vi.fn(async () => {})
    const getSheet = vi.fn(async () => ({ headers, rows: [] }))
    const db = createClientInternal(schema, {
      load,
      getSheet,
      assertWritable() {},
      async appendRow() {},
      async updateCells() {},
      async deleteRow() {},
    })

    await db.users.findMany()

    expect(load).toHaveBeenCalledOnce()
    expect(getSheet).toHaveBeenCalledOnce()
  })

  it('should avoid reading or converting rows when limit is zero', async () => {
    const getSheet = vi.fn(async () => ({
      headers,
      rows: [
        row(2, {
          'id:number': 'not-a-number',
          name: 'Alice',
          'email?': '',
          'active:boolean': true,
        }),
      ],
    }))
    const db = createClientInternal(schema, {
      load: vi.fn(async () => {}),
      getSheet,
      assertWritable() {},
      async appendRow() {},
      async updateCells() {},
      async deleteRow() {},
    })

    await expect(db.users.findMany({ limit: 0 })).resolves.toEqual([])
    expect(getSheet).not.toHaveBeenCalled()
  })

  it('should not convert later rows for findFirst', async () => {
    const dataSource = createDataSource({
      users: {
        headers,
        rows: [
          row(2, {
            'id:number': 1,
            name: 'Alice',
            'email?': '',
            'active:boolean': true,
          }),
          row(3, {
            'id:number': 'not-a-number',
            name: 'Bob',
            'email?': '',
            'active:boolean': false,
          }),
        ],
      },
    })
    const db = createClientInternal(schema, dataSource)

    const user = await db.users.findFirst()

    expect(user?.name).toBe('Alice')
  })

  it('should not convert fields unused by where for filtered-out rows', async () => {
    const dataSource = createDataSource({
      users: {
        headers,
        rows: [
          row(2, {
            'id:number': 1,
            name: 'Alice',
            'email?': '',
            'active:boolean': true,
          }),
          row(3, {
            'id:number': 2,
            name: 'Bob',
            'email?': '',
            'active:boolean': 'not-a-boolean',
          }),
        ],
      },
    })
    const db = createClientInternal(schema, dataSource)

    const rows = await db.users.findMany({ where: { id: 1 } })

    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('Alice')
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

  it('should include the row number in conversion errors', async () => {
    const dataSource = createDataSource({
      users: {
        headers,
        rows: [
          row(7, {
            'id:number': 'not-a-number',
            name: 'Alice',
            'email?': '',
            'active:boolean': true,
          }),
        ],
      },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.findMany()).rejects.toThrow(/row 7/)
    await expect(db.users.findMany()).rejects.toBeInstanceOf(CellConversionError)
  })

  it('should reject unknown query fields at runtime', async () => {
    const db = createClientInternal(schema, createUsersDataSource())

    await expect(db.users.findMany({ where: { unknown: 1 } as never })).rejects.toThrow(
      InvalidQueryError
    )
  })
})
