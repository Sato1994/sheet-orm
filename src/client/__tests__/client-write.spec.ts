import { describe, expect, it, vi } from 'vitest'
import {
  CellConversionError,
  InvalidQueryError,
  InvalidWriteError,
  MultipleRowsMatchedError,
  RowNotFoundError,
  SchemaMismatchError,
  SheetNotFoundError,
} from '../../core/errors/index.js'
import type { RawSheetRow } from '../../core/sheets.js'
import type { CellValue } from '../../core/types/index.js'
import { createClientInternal } from '../client.js'
import type { SheetDataSource } from '../gateway.js'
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

interface SheetState {
  headers: string[]
  rows: RawSheetRow[]
}

function row(rowNumber: number, values: Record<string, CellValue>): RawSheetRow {
  return { rowNumber, values }
}

function createUsersRows(): RawSheetRow[] {
  return [
    row(2, {
      'id:number': 1,
      name: 'Alice',
      'email?': 'alice@example.com',
      'active:boolean': true,
    }),
    row(3, { 'id:number': 2, name: 'Bob', 'email?': '', 'active:boolean': false }),
    row(5, {
      'id:number': 3,
      name: 'Carol',
      'email?': 'carol@example.com',
      'active:boolean': true,
    }),
  ]
}

function createWritableDataSource(initialSheets: Record<string, SheetState>) {
  const sheets: Record<string, SheetState> = {}
  for (const [sheetName, sheet] of Object.entries(initialSheets)) {
    sheets[sheetName] = {
      headers: [...sheet.headers],
      rows: sheet.rows.map((entry) => ({
        rowNumber: entry.rowNumber,
        values: { ...entry.values },
      })),
    }
  }

  const calls = {
    assertWritable: vi.fn(),
    load: vi.fn(),
    getSheet: vi.fn(),
    appendRow: vi.fn(),
    updateCells: vi.fn(),
    deleteRow: vi.fn(),
  }

  const dataSource: SheetDataSource = {
    assertWritable() {
      calls.assertWritable()
    },
    async load() {
      calls.load()
    },
    async getSheet(sheetName: string) {
      calls.getSheet(sheetName)
      const sheet = sheets[sheetName]
      if (!sheet) {
        throw new SheetNotFoundError(sheetName)
      }
      return {
        headers: [...sheet.headers],
        rows: sheet.rows.map((entry) => ({
          rowNumber: entry.rowNumber,
          values: { ...entry.values },
        })),
      }
    },
    async appendRow(sheetName: string, values: readonly (string | number | boolean)[]) {
      calls.appendRow(sheetName, [...values])
      const sheet = sheets[sheetName]
      if (!sheet) {
        throw new SheetNotFoundError(sheetName)
      }
      const maxRowNumber = sheet.rows.reduce((max, entry) => Math.max(max, entry.rowNumber), 1)
      const valuesByHeader: Record<string, CellValue> = {}
      sheet.headers.forEach((header, index) => {
        if (header.trim()) {
          valuesByHeader[header] = values[index] ?? ''
        }
      })
      sheet.rows.push({ rowNumber: maxRowNumber + 1, values: valuesByHeader })
    },
    async updateCells(
      sheetName: string,
      updates: readonly {
        rowNumber: number
        columnIndex: number
        value: string | number | boolean
      }[]
    ) {
      calls.updateCells(
        sheetName,
        updates.map((update) => ({ ...update }))
      )
      const sheet = sheets[sheetName]
      if (!sheet) {
        throw new SheetNotFoundError(sheetName)
      }
      for (const update of updates) {
        const target = sheet.rows.find((entry) => entry.rowNumber === update.rowNumber)
        if (!target) {
          continue
        }
        const header = sheet.headers[update.columnIndex]
        if (header) {
          target.values[header] = update.value
        }
      }
    },
    async deleteRow(sheetName: string, rowNumber: number) {
      calls.deleteRow(sheetName, rowNumber)
      const sheet = sheets[sheetName]
      if (!sheet) {
        throw new SheetNotFoundError(sheetName)
      }
      const index = sheet.rows.findIndex((entry) => entry.rowNumber === rowNumber)
      if (index === -1) {
        return
      }
      sheet.rows.splice(index, 1)
      for (const entry of sheet.rows) {
        if (entry.rowNumber > rowNumber) {
          entry.rowNumber -= 1
        }
      }
    },
  }

  return { dataSource, calls, sheets }
}

describe('create', () => {
  it('should append a row in header order and return the created row', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: [] },
    })
    const db = createClientInternal(schema, dataSource)

    const created = await db.users.create({
      data: { id: 1, name: 'Alice', active: true },
    })

    expect(created).toEqual({ id: 1, name: 'Alice', email: null, active: true })
    expect(calls.appendRow).toHaveBeenCalledWith('users', [1, 'Alice', '', true])
  })

  it('should preserve extra and reordered sheet columns when appending', async () => {
    const reorderedHeaders = ['extra', 'email?', 'active:boolean', 'id:number', 'name']
    const { dataSource, calls } = createWritableDataSource({
      users: { headers: reorderedHeaders, rows: [] },
    })
    const db = createClientInternal(schema, dataSource)

    await db.users.create({
      data: { id: 4, name: 'Dave', email: 'dave@example.com', active: false },
    })

    expect(calls.appendRow).toHaveBeenCalledWith('users', [
      '',
      'dave@example.com',
      false,
      4,
      'Dave',
    ])
  })

  it('should normalize an empty nullable string to null', async () => {
    const { dataSource } = createWritableDataSource({
      users: { headers, rows: [] },
    })
    const db = createClientInternal(schema, dataSource)

    const created = await db.users.create({
      data: { id: 1, name: 'Alice', email: '', active: true },
    })

    expect(created.email).toBeNull()
  })

  it('should reject invalid data before loading the sheet', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: [] },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.create({ data: { id: 1, name: 'Alice' } as never })).rejects.toThrow(
      InvalidWriteError
    )
    expect(calls.load).not.toHaveBeenCalled()
    expect(calls.appendRow).not.toHaveBeenCalled()
  })

  it('should validate headers before appending', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers: ['id:number', 'name', 'active:boolean'], rows: [] },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.create({ data: { id: 1, name: 'Alice', active: true } })).rejects.toThrow(
      SchemaMismatchError
    )
    expect(calls.appendRow).not.toHaveBeenCalled()
  })
})

describe('update', () => {
  it('should update only the specified cells and return the merged row', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    const updated = await db.users.update({
      where: { id: 2 },
      data: { email: 'bob@example.com', active: true },
    })

    expect(updated).toEqual({
      id: 2,
      name: 'Bob',
      email: 'bob@example.com',
      active: true,
    })
    expect(calls.updateCells).toHaveBeenCalledWith('users', [
      { rowNumber: 3, columnIndex: 2, value: 'bob@example.com' },
      { rowNumber: 3, columnIndex: 3, value: true },
    ])
  })

  it('should use the original row number when blank rows exist', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    await db.users.update({ where: { id: 3 }, data: { name: 'Caroline' } })

    expect(calls.updateCells).toHaveBeenCalledWith('users', [
      { rowNumber: 5, columnIndex: 1, value: 'Caroline' },
    ])
  })

  it('should normalize nullable empty strings and null values', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    const updated = await db.users.update({
      where: { id: 1 },
      data: { email: '' },
    })

    expect(updated.email).toBeNull()
    expect(calls.updateCells).toHaveBeenCalledWith('users', [
      { rowNumber: 2, columnIndex: 2, value: '' },
    ])
  })

  it('should reject missing or empty where clauses before loading', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.update({ where: {}, data: { name: 'Alice' } })).rejects.toThrow(
      InvalidQueryError
    )
    await expect(db.users.update({ data: { name: 'Alice' } } as never)).rejects.toThrow(
      InvalidQueryError
    )
    expect(calls.load).not.toHaveBeenCalled()
  })

  it('should reject empty update data before loading', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.update({ where: { id: 1 }, data: {} })).rejects.toThrow(InvalidWriteError)
    expect(calls.load).not.toHaveBeenCalled()
  })

  it('should fail without writing when no row matches', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.update({ where: { id: 999 }, data: { name: 'Nobody' } })).rejects.toThrow(
      RowNotFoundError
    )
    expect(calls.updateCells).not.toHaveBeenCalled()
  })

  it('should fail without writing when multiple rows match', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    const error = await db.users
      .update({ where: { active: true }, data: { name: 'Many' } })
      .catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(MultipleRowsMatchedError)
    expect(error).toMatchObject({ sheetName: 'users', matchCount: 2 })
    expect(calls.updateCells).not.toHaveBeenCalled()
  })

  it('should not write when converting the untouched row fields fails', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: {
        headers,
        rows: [
          row(2, {
            'id:number': 1,
            name: 'Alice',
            'email?': '',
            'active:boolean': 'not-a-boolean',
          }),
        ],
      },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.update({ where: { id: 1 }, data: { name: 'Alicia' } })).rejects.toThrow(
      CellConversionError
    )
    expect(calls.updateCells).not.toHaveBeenCalled()
  })
})

describe('delete', () => {
  it('should delete the matching row and return the deleted row', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    const deleted = await db.users.delete({ where: { id: 3 } })

    expect(deleted).toEqual({
      id: 3,
      name: 'Carol',
      email: 'carol@example.com',
      active: true,
    })
    expect(calls.deleteRow).toHaveBeenCalledWith('users', 5)
  })

  it('should fail without deleting when no row matches', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.delete({ where: { id: 999 } })).rejects.toThrow(RowNotFoundError)
    expect(calls.deleteRow).not.toHaveBeenCalled()
  })

  it('should fail without deleting when multiple rows match', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.delete({ where: { active: true } })).rejects.toThrow(
      MultipleRowsMatchedError
    )
    expect(calls.deleteRow).not.toHaveBeenCalled()
  })

  it('should reject missing or empty where clauses', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: { headers, rows: createUsersRows() },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.delete({ where: {} })).rejects.toThrow(InvalidQueryError)
    await expect(db.users.delete({} as never)).rejects.toThrow(InvalidQueryError)
    expect(calls.load).not.toHaveBeenCalled()
  })

  it('should not delete when converting the row fails', async () => {
    const { dataSource, calls } = createWritableDataSource({
      users: {
        headers,
        rows: [
          row(2, {
            'id:number': 1,
            name: 'Alice',
            'email?': '',
            'active:boolean': 'not-a-boolean',
          }),
        ],
      },
    })
    const db = createClientInternal(schema, dataSource)

    await expect(db.users.delete({ where: { id: 1 } })).rejects.toThrow(CellConversionError)
    expect(calls.deleteRow).not.toHaveBeenCalled()
  })
})

describe('write workflow', () => {
  it('should normalize whitespace-only strings consistently with reads', async () => {
    const { dataSource } = createWritableDataSource({
      users: { headers, rows: [] },
    })
    const db = createClientInternal(schema, dataSource)

    const created = await db.users.create({
      data: { id: 1, name: '   ', email: '   ', active: true },
    })

    expect(created).toEqual({ id: 1, name: '', email: null, active: true })
    expect(await db.users.findFirst({ where: { id: 1 } })).toEqual(created)
  })

  it('should create, read, update, and delete through the same client', async () => {
    const { dataSource } = createWritableDataSource({
      users: { headers, rows: [] },
    })
    const db = createClientInternal(schema, dataSource)

    const created = await db.users.create({
      data: { id: 1, name: 'Alice', active: true },
    })
    expect(await db.users.findMany()).toEqual([created])

    const updated = await db.users.update({
      where: { id: 1 },
      data: { name: 'Alicia', email: 'alicia@example.com' },
    })
    expect(updated).toEqual({
      id: 1,
      name: 'Alicia',
      email: 'alicia@example.com',
      active: true,
    })
    expect(await db.users.findFirst({ where: { id: 1 } })).toEqual(updated)

    const deleted = await db.users.delete({ where: { id: 1 } })
    expect(deleted).toEqual(updated)
    expect(await db.users.findMany()).toEqual([])
  })
})
