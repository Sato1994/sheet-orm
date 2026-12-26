import { describe, expect, it, vi } from 'vitest'
import {
  CellConversionError,
  DuplicateRelationKeyError,
  InvalidQueryError,
  RelationIntegrityError,
  SchemaMismatchError,
  SheetNotFoundError,
} from '../../core/errors/index.js'
import type { RawSheetRow } from '../../core/sheets.js'
import type { CellValue } from '../../core/types/index.js'
import { createClientInternal } from '../client.js'
import type { SheetData, SheetDataSource } from '../gateway.js'
import type { SchemaManifest } from '../types.js'

function row(rowNumber: number, values: Record<string, CellValue>): RawSheetRow {
  return { rowNumber, values }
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
      editor_id: { header: 'editor_id?', type: 'number', nullable: true },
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
      comments: {
        kind: 'one-to-many',
        targetSheet: 'comments',
        targetProperty: 'comments',
        localColumn: 'id',
        targetColumn: 'post_id',
      },
    },
  },
  comments: {
    sheetName: 'comments',
    columns: {
      id: { header: 'id:number', type: 'number', nullable: false },
      post_id: { header: 'post_id:number', type: 'number', nullable: false },
      body: { header: 'body', type: 'string', nullable: false },
      approved: { header: 'approved:boolean', type: 'boolean', nullable: false },
    },
    relations: {
      post: {
        kind: 'many-to-one',
        targetSheet: 'posts',
        targetProperty: 'posts',
        localColumn: 'post_id',
        targetColumn: 'id',
      },
    },
  },
} as const satisfies SchemaManifest

function defaultSheets(): Record<string, SheetData> {
  return {
    users: {
      headers: ['id:number', 'name'],
      rows: [
        row(2, { 'id:number': 1, name: 'Alice' }),
        row(3, { 'id:number': 2, name: 'Bob' }),
        row(4, { 'id:number': 3, name: 'Carol' }),
      ],
    },
    posts: {
      headers: ['id:number', 'title', 'author_id:number', 'editor_id?'],
      rows: [
        row(2, { 'id:number': 1, title: 'First', 'author_id:number': 1, 'editor_id?': '' }),
        row(3, { 'id:number': 2, title: 'Second', 'author_id:number': 1, 'editor_id?': 2 }),
        row(4, { 'id:number': 3, title: 'Third', 'author_id:number': 2, 'editor_id?': 1 }),
      ],
    },
    comments: {
      headers: ['id:number', 'post_id:number', 'body', 'approved:boolean'],
      rows: [
        row(2, {
          'id:number': 1,
          'post_id:number': 1,
          body: 'old',
          'approved:boolean': true,
        }),
        row(3, {
          'id:number': 2,
          'post_id:number': 1,
          body: 'hidden',
          'approved:boolean': false,
        }),
        row(4, {
          'id:number': 3,
          'post_id:number': 1,
          body: 'new',
          'approved:boolean': true,
        }),
        row(5, {
          'id:number': 4,
          'post_id:number': 2,
          body: 'other',
          'approved:boolean': true,
        }),
      ],
    },
  }
}

function createSource(sheets: Record<string, SheetData> = defaultSheets()) {
  const getSheet = vi.fn(async (sheetName: string) => {
    const sheet = sheets[sheetName]
    if (!sheet) {
      throw new SheetNotFoundError(sheetName)
    }
    return sheet
  })
  const load = vi.fn(async () => {})
  const dataSource: SheetDataSource = {
    load,
    getSheet,
    assertWritable() {},
    async appendRow() {},
    async updateCells() {},
    async deleteRow() {},
  }
  return { dataSource, getSheet, load, sheets }
}

describe('relation include runtime', () => {
  it('resolves many-to-one relations including nullable FKs', async () => {
    const db = createClientInternal(schema, createSource().dataSource)

    const posts = await db.posts.findMany({
      include: { author: true, editor: true },
    })

    expect(posts).toEqual([
      {
        id: 1,
        title: 'First',
        author_id: 1,
        editor_id: null,
        author: { id: 1, name: 'Alice' },
        editor: null,
      },
      {
        id: 2,
        title: 'Second',
        author_id: 1,
        editor_id: 2,
        author: { id: 1, name: 'Alice' },
        editor: { id: 2, name: 'Bob' },
      },
      {
        id: 3,
        title: 'Third',
        author_id: 2,
        editor_id: 1,
        author: { id: 2, name: 'Bob' },
        editor: { id: 1, name: 'Alice' },
      },
    ])
  })

  it('resolves one-to-many relations in sheet order', async () => {
    const db = createClientInternal(schema, createSource().dataSource)

    const users = await db.users.findMany({ include: { posts: true } })

    expect(
      users.map((user) => ({ id: user.id, posts: user.posts.map((post) => post.id) }))
    ).toEqual([
      { id: 1, posts: [1, 2] },
      { id: 2, posts: [3] },
      { id: 3, posts: [] },
    ])
  })

  it('applies child where, orderBy, limit, and offset per parent', async () => {
    const db = createClientInternal(schema, createSource().dataSource)

    const posts = await db.posts.findMany({
      where: { id: 1 },
      include: {
        comments: {
          where: { approved: true },
          orderBy: { body: 'desc' },
          limit: 1,
          offset: 1,
        },
      },
    })

    expect(posts[0].comments).toEqual([{ id: 3, post_id: 1, body: 'new', approved: true }])
  })

  it('supports findFirst with include', async () => {
    const db = createClientInternal(schema, createSource().dataSource)
    const post = await db.posts.findFirst({
      where: { id: 2 },
      include: { author: true },
    })
    expect(post?.author).toEqual({ id: 1, name: 'Alice' })
  })

  it('supports self relations', async () => {
    const selfSchema = {
      categories: {
        sheetName: 'categories',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
          name: { header: 'name', type: 'string', nullable: false },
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
        headers: ['id:number', 'name', 'parent_id?'],
        rows: [
          row(2, { 'id:number': 1, name: 'root', 'parent_id?': '' }),
          row(3, { 'id:number': 2, name: 'a', 'parent_id?': 1 }),
          row(4, { 'id:number': 3, name: 'b', 'parent_id?': 1 }),
        ],
      },
    })
    const db = createClientInternal(selfSchema, source.dataSource)

    const children = await db.categories.findMany({
      where: { parent_id: 1 },
      include: { parent: true },
    })
    expect(children.map((category) => category.parent?.name)).toEqual(['root', 'root'])
    expect(source.getSheet).toHaveBeenCalledTimes(1)
    expect(source.getSheet).toHaveBeenCalledWith('categories')

    source.getSheet.mockClear()
    const root = await db.categories.findFirst({
      where: { id: 1 },
      include: { children: true },
    })
    expect(root?.children.map((child) => child.name)).toEqual(['a', 'b'])
    expect(source.getSheet).toHaveBeenCalledTimes(1)
  })

  it('throws RelationIntegrityError for dangling non-null FKs even when nullable', async () => {
    const sheets = defaultSheets()
    sheets.posts.rows[0].values['editor_id?'] = 999
    const db = createClientInternal(schema, createSource(sheets).dataSource)

    await expect(
      db.posts.findFirst({ where: { id: 1 }, include: { editor: true } })
    ).rejects.toMatchObject({
      name: 'RelationIntegrityError',
      sheetName: 'posts',
      field: 'editor_id',
      value: 999,
      targetSheet: 'users',
      targetColumn: 'id',
    })
  })

  it('throws RelationIntegrityError for empty string non-null string FKs', async () => {
    const stringSchema = {
      users: {
        sheetName: 'users',
        columns: {
          code: { header: 'code', type: 'string', nullable: false },
          name: { header: 'name', type: 'string', nullable: false },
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
        headers: ['code', 'name'],
        rows: [row(2, { code: 'a', name: 'Alice' })],
      },
      posts: {
        headers: ['id:number', 'user_code'],
        rows: [row(2, { 'id:number': 1, user_code: '' })],
      },
    })
    const db = createClientInternal(stringSchema, source.dataSource)

    await expect(db.posts.findFirst({ include: { author: true } })).rejects.toThrow(
      RelationIntegrityError
    )
  })

  it('throws DuplicateRelationKeyError for duplicate parent keys on any row', async () => {
    const sheets = defaultSheets()
    sheets.users.rows.push(row(5, { 'id:number': 3, name: 'Duplicate' }))
    const db = createClientInternal(schema, createSource(sheets).dataSource)

    await expect(
      db.posts.findFirst({ where: { id: 1 }, include: { author: true } })
    ).rejects.toMatchObject({
      name: 'DuplicateRelationKeyError',
      sheetName: 'users',
      column: 'id',
      value: 3,
    })
  })

  it('throws DuplicateRelationKeyError for duplicate parent keys on one-to-many include', async () => {
    const sheets = defaultSheets()
    sheets.users.rows.push(row(5, { 'id:number': 1, name: 'Duplicate' }))
    const db = createClientInternal(schema, createSource(sheets).dataSource)

    await expect(db.users.findMany({ include: { posts: true } })).rejects.toThrow(
      DuplicateRelationKeyError
    )
  })

  it('allows duplicate child foreign keys', async () => {
    const db = createClientInternal(schema, createSource().dataSource)
    const users = await db.users.findMany({
      where: { id: 1 },
      include: { posts: true },
    })
    expect(users[0].posts).toHaveLength(2)
  })

  it('validates include shapes and child query fields', async () => {
    const source = createSource()
    const db = createClientInternal(schema, source.dataSource)

    await expect(db.posts.findMany({ include: { missing: true } } as never)).rejects.toThrow(
      InvalidQueryError
    )

    await expect(
      db.posts.findMany({ include: { author: { where: { id: 1 } } } } as never)
    ).rejects.toThrow(InvalidQueryError)

    await expect(
      db.posts.findMany({
        include: { comments: { where: { unknown: 1 } } },
      } as never)
    ).rejects.toThrow(InvalidQueryError)

    await expect(
      db.posts.findMany({
        include: { comments: { include: { author: true } } },
      } as never)
    ).rejects.toThrow(InvalidQueryError)

    await expect(db.posts.findMany({ include: 'author' } as never)).rejects.toThrow(
      InvalidQueryError
    )

    expect(source.getSheet).not.toHaveBeenCalled()
  })

  it('validates include before returning early for limit zero', async () => {
    const source = createSource()
    const db = createClientInternal(schema, source.dataSource)

    await expect(
      db.posts.findMany({ limit: 0, include: { unknown: true } } as never)
    ).rejects.toThrow(InvalidQueryError)
    await expect(db.posts.findMany({ limit: 0, include: { author: true } })).resolves.toEqual([])
    expect(source.getSheet).not.toHaveBeenCalled()
    expect(source.load).not.toHaveBeenCalled()
  })

  it('caches target sheet reads per operation', async () => {
    const source = createSource()
    const db = createClientInternal(schema, source.dataSource)

    await db.posts.findMany({ include: { author: true } })
    expect(source.getSheet).toHaveBeenCalledTimes(2)
    expect(source.getSheet).toHaveBeenCalledWith('posts')
    expect(source.getSheet).toHaveBeenCalledWith('users')
    expect(source.load).toHaveBeenCalledTimes(1)

    source.getSheet.mockClear()
    await db.posts.findMany({ include: { author: true, editor: true } })
    expect(source.getSheet).toHaveBeenCalledTimes(2)
  })

  it('validates target headers against the full target manifest', async () => {
    const sheets = defaultSheets()
    sheets.users.headers = ['id:number']
    const db = createClientInternal(schema, createSource(sheets).dataSource)

    await expect(db.posts.findFirst({ include: { author: true } })).rejects.toThrow(
      SchemaMismatchError
    )
  })

  it('reads target sheets by real title while resolving types by property name', async () => {
    const renamedSchema = {
      orderItems: {
        sheetName: 'order_items',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
          name: { header: 'name', type: 'string', nullable: false },
        },
      },
      rows: {
        sheetName: 'rows',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
          item_id: { header: 'item_id:number', type: 'number', nullable: false },
        },
        relations: {
          item: {
            kind: 'many-to-one',
            targetSheet: 'order_items',
            targetProperty: 'orderItems',
            localColumn: 'item_id',
            targetColumn: 'id',
          },
        },
      },
    } as const satisfies SchemaManifest

    const source = createSource({
      order_items: {
        headers: ['id:number', 'name'],
        rows: [row(2, { 'id:number': 1, name: 'Item' })],
      },
      rows: {
        headers: ['id:number', 'item_id:number'],
        rows: [row(2, { 'id:number': 1, 'item_id:number': 1 })],
      },
    })
    const db = createClientInternal(renamedSchema, source.dataSource)

    const result = await db.rows.findMany({ include: { item: true } })
    expect(result[0].item).toEqual({ id: 1, name: 'Item' })
    expect(source.getSheet).toHaveBeenCalledWith('order_items')
  })

  it('does not read targets for include: {} and supports undefined include keys', async () => {
    const source = createSource()
    const db = createClientInternal(schema, source.dataSource)

    await db.posts.findMany({ include: {} })
    expect(source.getSheet).toHaveBeenCalledTimes(1)

    source.getSheet.mockClear()
    await db.posts.findMany({
      include: { author: undefined, editor: true },
    } as never)
    expect(source.getSheet).toHaveBeenCalledTimes(2)
  })

  it('does not read target sheets when all included FKs are null', async () => {
    const sheets = defaultSheets()
    for (const post of sheets.posts.rows) {
      post.values['editor_id?'] = ''
    }
    sheets.users.headers = []
    const source = createSource(sheets)
    const db = createClientInternal(schema, source.dataSource)

    const posts = await db.posts.findMany({ include: { editor: true } })

    expect(posts.map((post) => post.editor)).toEqual([null, null, null])
    expect(source.getSheet).toHaveBeenCalledTimes(1)
    expect(source.getSheet).toHaveBeenCalledWith('posts')
  })

  it('does not read target sheets when no parent rows match', async () => {
    const source = createSource()
    const db = createClientInternal(schema, source.dataSource)

    const post = await db.posts.findFirst({
      where: { id: 999 },
      include: { author: true },
    })

    expect(post).toBeNull()
    expect(source.getSheet).toHaveBeenCalledTimes(1)
    expect(source.getSheet).toHaveBeenCalledWith('posts')
  })

  it('skips child conversion and target reads when child limit is zero', async () => {
    const sheets = defaultSheets()
    sheets.comments.rows[0].values['approved:boolean'] = 'not-a-boolean'
    const source = createSource(sheets)
    const db = createClientInternal(schema, source.dataSource)

    const posts = await db.posts.findMany({
      where: { id: 1 },
      include: {
        comments: { where: { approved: true }, limit: 0 },
      },
    })

    expect(posts[0].comments).toEqual([])
    expect(source.getSheet).toHaveBeenCalledTimes(1)
    expect(source.getSheet).toHaveBeenCalledWith('posts')
  })

  it('supports offset without limit and empty child results', async () => {
    const db = createClientInternal(schema, createSource().dataSource)

    const posts = await db.posts.findMany({
      where: { id: 1 },
      include: {
        comments: { where: { approved: true }, offset: 1 },
      },
    })
    expect(posts[0].comments.map((comment) => comment.id)).toEqual([3])

    const empty = await db.posts.findFirst({
      where: { id: 1 },
      include: { comments: { where: { body: 'missing' } } },
    })
    expect(empty?.comments).toEqual([])
  })

  it('surfaces missing target sheets and broken key cells', async () => {
    const baseSheets = defaultSheets()
    const missingTarget: Record<string, SheetData> = {
      posts: baseSheets.posts,
      comments: baseSheets.comments,
    }
    const missingDb = createClientInternal(schema, createSource(missingTarget).dataSource)
    await expect(
      missingDb.posts.findFirst({ where: { id: 1 }, include: { author: true } })
    ).rejects.toThrow(SheetNotFoundError)

    const brokenKeys = defaultSheets()
    brokenKeys.users.rows[0].values['id:number'] = 'not-a-number'
    const brokenDb = createClientInternal(schema, createSource(brokenKeys).dataSource)
    await expect(
      brokenDb.posts.findFirst({ where: { id: 1 }, include: { author: true } })
    ).rejects.toThrow(CellConversionError)
  })

  it('keeps included rows prototype-safe', async () => {
    const db = createClientInternal(schema, createSource().dataSource)
    const posts = await db.posts.findMany({ include: { author: true } })

    expect(Object.getPrototypeOf(posts[0])).toBeNull()
    expect(Object.getPrototypeOf(posts[0].author)).toBeNull()
  })

  it('rejects a relation whose targetSheet does not match the target schema property', async () => {
    const mismatchSchema = {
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
        },
        relations: {
          author: {
            kind: 'many-to-one',
            targetSheet: 'wrong_sheet',
            targetProperty: 'users',
            localColumn: 'id',
            targetColumn: 'id',
          },
        },
      },
    } as const satisfies SchemaManifest
    const db = createClientInternal(mismatchSchema, createSource().dataSource)

    await expect(db.posts.findMany({ include: { author: true } })).rejects.toThrow(
      SchemaMismatchError
    )
  })
})
