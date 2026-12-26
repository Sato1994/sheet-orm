import { describe, expect, it, vi } from 'vitest'
import {
  DuplicateRelationKeyError,
  ForeignKeyNotFoundError,
  InvalidWriteError,
  SchemaMismatchError,
  WriteNotSupportedError,
} from '../../core/errors/index.js'
import type { RawSheetRow } from '../../core/sheets.js'
import type { CellValue } from '../../core/types/index.js'
import { createClientInternal } from '../client.js'
import type { SheetData, SheetDataSource } from '../gateway.js'
import type { SchemaManifest } from '../types.js'

function row(rowNumber: number, values: Record<string, CellValue>): RawSheetRow {
  return { rowNumber, values }
}

function createSource(sheets: Record<string, SheetData>, writable = true) {
  const getSheet = vi.fn(async (sheetName: string) => {
    const sheet = sheets[sheetName]
    if (!sheet) {
      throw new Error(`missing sheet ${sheetName}`)
    }
    return sheet
  })
  const assertWritable = vi.fn(() => {
    if (!writable) {
      throw new WriteNotSupportedError()
    }
  })
  const appendRow = vi.fn(async () => {})
  const updateCells = vi.fn(async () => {})
  const dataSource: SheetDataSource = {
    async load() {},
    getSheet,
    assertWritable,
    appendRow,
    updateCells,
    async deleteRow() {},
  }
  return { dataSource, getSheet, appendRow, updateCells, assertWritable }
}

const schema = {
  users: {
    sheetName: 'users',
    columns: {
      id: { header: 'id:number', type: 'number', nullable: false },
      name: { header: 'name', type: 'string', nullable: false },
    },
    relations: {
      posts: {
        kind: 'one-to-many',
        targetSheet: 'posts',
        targetProperty: 'posts',
        localColumn: 'id',
        targetColumn: 'author_id',
      },
    },
  },
  posts: {
    sheetName: 'posts',
    columns: {
      id: { header: 'id:number', type: 'number', nullable: false },
      title: { header: 'title', type: 'string', nullable: false },
      author_id: { header: 'author_id:number', type: 'number', nullable: false },
    },
    relations: {
      author: {
        kind: 'many-to-one',
        targetSheet: 'users',
        targetProperty: 'users',
        localColumn: 'author_id',
        targetColumn: 'id',
      },
    },
  },
} as const satisfies SchemaManifest

function defaultSheets(): Record<string, SheetData> {
  return {
    users: {
      headers: ['id:number', 'name'],
      rows: [row(2, { 'id:number': 1, name: 'Alice' }), row(3, { 'id:number': 2, name: 'Bob' })],
    },
    posts: {
      headers: ['id:number', 'title', 'author_id:number'],
      rows: [row(2, { 'id:number': 1, title: 'Existing', 'author_id:number': 1 })],
    },
  }
}

describe('foreign key validation on write', () => {
  it('allows create when the referenced parent exists', async () => {
    const source = createSource(defaultSheets())
    const db = createClientInternal(schema, source.dataSource)

    const created = await db.posts.create({
      data: { id: 2, title: 'New', author_id: 2 },
    })

    expect(created).toEqual({ id: 2, title: 'New', author_id: 2 })
    expect(source.appendRow).toHaveBeenCalledWith('posts', [2, 'New', 2])
    expect(source.getSheet).toHaveBeenCalledTimes(2)
    expect(source.getSheet).toHaveBeenCalledWith('users')
  })

  it('rejects create when the referenced parent does not exist', async () => {
    const source = createSource(defaultSheets())
    const db = createClientInternal(schema, source.dataSource)

    await expect(
      db.posts.create({ data: { id: 2, title: 'New', author_id: 999 } })
    ).rejects.toMatchObject({
      name: 'ForeignKeyNotFoundError',
      sheetName: 'posts',
      field: 'author_id',
      value: 999,
      targetSheet: 'users',
      targetColumn: 'id',
    })
    expect(source.appendRow).not.toHaveBeenCalled()
  })

  it('rejects update when the new FK does not exist and does not write', async () => {
    const source = createSource(defaultSheets())
    const db = createClientInternal(schema, source.dataSource)

    await expect(db.posts.update({ where: { id: 1 }, data: { author_id: 999 } })).rejects.toThrow(
      ForeignKeyNotFoundError
    )
    expect(source.updateCells).not.toHaveBeenCalled()
  })

  it('allows update when the new FK exists', async () => {
    const source = createSource(defaultSheets())
    const db = createClientInternal(schema, source.dataSource)

    const updated = await db.posts.update({
      where: { id: 1 },
      data: { author_id: 2 },
    })

    expect(updated.author_id).toBe(2)
    expect(source.updateCells).toHaveBeenCalledOnce()
  })

  it('does not read target sheets when updating non-FK fields', async () => {
    const source = createSource(defaultSheets())
    const db = createClientInternal(schema, source.dataSource)

    const updated = await db.posts.update({
      where: { id: 1 },
      data: { title: 'Renamed' },
    })

    expect(updated.title).toBe('Renamed')
    expect(source.getSheet).toHaveBeenCalledTimes(1)
    expect(source.getSheet).toHaveBeenCalledWith('posts')
    expect(source.updateCells).toHaveBeenCalledOnce()
  })

  it('skips nullable null and omitted FKs on update', async () => {
    const nullableSchema = {
      users: {
        sheetName: 'users',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
        },
      },
      posts: {
        sheetName: 'posts',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
          editor_id: { header: 'editor_id?', type: 'number', nullable: true },
        },
        relations: {
          editor: {
            kind: 'many-to-one',
            targetSheet: 'users',
            targetProperty: 'users',
            localColumn: 'editor_id',
            targetColumn: 'id',
          },
        },
      },
    } as const satisfies SchemaManifest

    const sheets: Record<string, SheetData> = {
      users: {
        headers: ['id:number'],
        rows: [row(2, { 'id:number': 1 })],
      },
      posts: {
        headers: ['id:number', 'editor_id?'],
        rows: [row(2, { 'id:number': 1, 'editor_id?': 1 })],
      },
    }

    const source = createSource(sheets)
    const db = createClientInternal(nullableSchema, source.dataSource)

    await db.posts.update({ where: { id: 1 }, data: { editor_id: null } })
    expect(source.getSheet).toHaveBeenCalledTimes(1)

    source.getSheet.mockClear()
    await db.posts.create({ data: { id: 2 } })
    expect(source.getSheet).toHaveBeenCalledTimes(1)
    expect(source.getSheet).toHaveBeenCalledWith('posts')
  })

  it('reads a shared target sheet once for multiple FKs', async () => {
    const multiSchema = {
      users: {
        sheetName: 'users',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
        },
      },
      posts: {
        sheetName: 'posts',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
          author_id: { header: 'author_id:number', type: 'number', nullable: false },
          editor_id: { header: 'editor_id:number', type: 'number', nullable: false },
        },
        relations: {
          author: {
            kind: 'many-to-one',
            targetSheet: 'users',
            targetProperty: 'users',
            localColumn: 'author_id',
            targetColumn: 'id',
          },
          editor: {
            kind: 'many-to-one',
            targetSheet: 'users',
            targetProperty: 'users',
            localColumn: 'editor_id',
            targetColumn: 'id',
          },
        },
      },
    } as const satisfies SchemaManifest

    const source = createSource({
      users: {
        headers: ['id:number'],
        rows: [row(2, { 'id:number': 1 }), row(3, { 'id:number': 2 })],
      },
      posts: {
        headers: ['id:number', 'author_id:number', 'editor_id:number'],
        rows: [],
      },
    })
    const db = createClientInternal(multiSchema, source.dataSource)

    await db.posts.create({
      data: { id: 1, author_id: 1, editor_id: 2 },
    })
    expect(source.getSheet).toHaveBeenCalledTimes(2)
    expect(source.getSheet.mock.calls.map((call) => call[0])).toEqual(['posts', 'users'])
  })

  it('shares the sheet read for self-referencing FKs', async () => {
    const selfSchema = {
      categories: {
        sheetName: 'categories',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
          parent_id: { header: 'parent_id?', type: 'number', nullable: true },
        },
        relations: {
          parent: {
            kind: 'many-to-one',
            targetSheet: 'categories',
            targetProperty: 'categories',
            localColumn: 'parent_id',
            targetColumn: 'id',
          },
          children: {
            kind: 'one-to-many',
            targetSheet: 'categories',
            targetProperty: 'categories',
            localColumn: 'id',
            targetColumn: 'parent_id',
          },
        },
      },
    } as const satisfies SchemaManifest

    const source = createSource({
      categories: {
        headers: ['id:number', 'parent_id?'],
        rows: [
          row(2, { 'id:number': 1, 'parent_id?': '' }),
          row(3, { 'id:number': 2, 'parent_id?': 1 }),
        ],
      },
    })
    const db = createClientInternal(selfSchema, source.dataSource)

    await db.categories.create({ data: { id: 3, parent_id: 1 } })
    expect(source.getSheet).toHaveBeenCalledTimes(1)

    source.getSheet.mockClear()
    await db.categories.update({ where: { id: 2 }, data: { parent_id: 1 } })
    expect(source.getSheet).toHaveBeenCalledTimes(1)

    await expect(db.categories.create({ data: { id: 4, parent_id: 4 } })).rejects.toThrow(
      ForeignKeyNotFoundError
    )
  })

  it('reads each distinct target sheet once for multiple FKs', async () => {
    const multiTargetSchema = {
      users: {
        sheetName: 'users',
        columns: { id: { header: 'id:number', type: 'number', nullable: false } },
      },
      categories: {
        sheetName: 'categories',
        columns: { id: { header: 'id:number', type: 'number', nullable: false } },
      },
      posts: {
        sheetName: 'posts',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
          author_id: { header: 'author_id:number', type: 'number', nullable: false },
          category_id: {
            header: 'category_id:number',
            type: 'number',
            nullable: false,
          },
        },
        relations: {
          author: {
            kind: 'many-to-one',
            targetSheet: 'users',
            targetProperty: 'users',
            localColumn: 'author_id',
            targetColumn: 'id',
          },
          category: {
            kind: 'many-to-one',
            targetSheet: 'categories',
            targetProperty: 'categories',
            localColumn: 'category_id',
            targetColumn: 'id',
          },
        },
      },
    } as const satisfies SchemaManifest

    const source = createSource({
      users: {
        headers: ['id:number'],
        rows: [row(2, { 'id:number': 1 })],
      },
      categories: {
        headers: ['id:number'],
        rows: [row(2, { 'id:number': 1 })],
      },
      posts: {
        headers: ['id:number', 'author_id:number', 'category_id:number'],
        rows: [],
      },
    })
    const db = createClientInternal(multiTargetSchema, source.dataSource)

    await db.posts.create({
      data: { id: 1, author_id: 1, category_id: 1 },
    })

    expect(source.getSheet.mock.calls.map((call) => call[0])).toEqual([
      'posts',
      'users',
      'categories',
    ])
  })

  it('rejects relation properties from include results passed as update data', async () => {
    const source = createSource(defaultSheets())
    const db = createClientInternal(schema, source.dataSource)

    const row = await db.posts.findFirst({
      where: { id: 1 },
      include: { author: true },
    })
    await expect(db.posts.update({ where: { id: 1 }, data: row as never })).rejects.toThrow(
      InvalidWriteError
    )
    expect(source.updateCells).not.toHaveBeenCalled()
  })

  it('treats an empty string non-null FK as not found', async () => {
    const stringSchema = {
      users: {
        sheetName: 'users',
        columns: {
          code: { header: 'code', type: 'string', nullable: false },
        },
      },
      posts: {
        sheetName: 'posts',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
          user_code: { header: 'user_code', type: 'string', nullable: false },
        },
        relations: {
          author: {
            kind: 'many-to-one',
            targetSheet: 'users',
            targetProperty: 'users',
            localColumn: 'user_code',
            targetColumn: 'code',
          },
        },
      },
    } as const satisfies SchemaManifest

    const source = createSource({
      users: {
        headers: ['code'],
        rows: [row(2, { code: 'a' })],
      },
      posts: {
        headers: ['id:number', 'user_code'],
        rows: [],
      },
    })
    const db = createClientInternal(stringSchema, source.dataSource)

    await expect(db.posts.create({ data: { id: 1, user_code: '' } })).rejects.toThrow(
      ForeignKeyNotFoundError
    )
    expect(source.appendRow).not.toHaveBeenCalled()
  })

  it('reports duplicate target keys consistently', async () => {
    const sheets = defaultSheets()
    sheets.users.rows.push(row(4, { 'id:number': 1, name: 'Duplicate' }))
    const source = createSource(sheets)
    const db = createClientInternal(schema, source.dataSource)

    await expect(db.posts.create({ data: { id: 2, title: 'New', author_id: 1 } })).rejects.toThrow(
      DuplicateRelationKeyError
    )
    expect(source.appendRow).not.toHaveBeenCalled()
  })

  it('validates full target headers before checking FKs', async () => {
    const sheets = defaultSheets()
    sheets.users.headers = ['id:number']
    const source = createSource(sheets)
    const db = createClientInternal(schema, source.dataSource)

    await expect(db.posts.create({ data: { id: 2, title: 'New', author_id: 1 } })).rejects.toThrow(
      SchemaMismatchError
    )
    expect(source.appendRow).not.toHaveBeenCalled()
  })

  it('checks writability before loading sheets or validating FKs', async () => {
    const source = createSource(defaultSheets(), false)
    const db = createClientInternal(schema, source.dataSource)

    await expect(
      db.posts.create({ data: { id: 2, title: 'New', author_id: 999 } })
    ).rejects.toThrow(WriteNotSupportedError)
    expect(source.assertWritable).toHaveBeenCalledOnce()
    expect(source.getSheet).not.toHaveBeenCalled()
  })
})
