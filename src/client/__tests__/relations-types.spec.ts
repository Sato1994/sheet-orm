import { describe, expect, it } from 'vitest'
import { createClientInternal } from '../client.js'
import type { SheetDataSource } from '../gateway.js'
import type { SchemaManifest, SheetClient, TypedSchemaManifest } from '../types.js'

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
    },
  },
} as const satisfies SchemaManifest

const headersBySheet: Record<string, string[]> = {
  users: ['id:number', 'name'],
  posts: ['id:number', 'title', 'author_id:number', 'editor_id?'],
  comments: ['id:number', 'post_id:number', 'body'],
}

const dataSource: SheetDataSource = {
  async load() {},
  async getSheet(sheetName: string) {
    return { headers: headersBySheet[sheetName] ?? [], rows: [] }
  },
  assertWritable() {},
  async appendRow() {},
  async updateCells() {},
  async deleteRow() {},
}

const db = createClientInternal(schema, dataSource)

type User = { id: number; name: string }
type Post = {
  id: number
  title: string
  author_id: number
  editor_id: number | null
}
type Comment = { id: number; post_id: number; body: string }

describe('relation type inference', () => {
  it('types many-to-one includes according to FK nullability', async () => {
    const posts = await db.posts.findMany({ include: { author: true } })
    const expected: Array<Post & { author: User }> = posts
    const reverse: typeof posts = [] as Array<Post & { author: User }>

    const withEditor = await db.posts.findMany({ include: { editor: true } })
    const expectedEditor: Array<Post & { editor: User | null }> = withEditor
    const reverseEditor: typeof withEditor = [] as Array<Post & { editor: User | null }>

    expect(expected).toEqual(posts)
    expect(reverse).toEqual([])
    expect(expectedEditor).toEqual(withEditor)
    expect(reverseEditor).toEqual([])
  })

  it('types one-to-many includes with options', async () => {
    const users = await db.users.findMany({
      include: {
        posts: {
          where: { title: { contains: 'a' } },
          orderBy: { id: 'desc' },
          limit: 2,
          offset: 1,
        },
      },
    })
    const expected: Array<User & { posts: Post[] }> = users
    const reverse: typeof users = [] as Array<User & { posts: Post[] }>

    const posts = await db.posts.findMany({
      include: { comments: { orderBy: { id: 'asc' } } },
    })
    const expectedComments: Array<Post & { comments: Comment[] }> = posts
    const reverseComments: typeof posts = [] as Array<Post & { comments: Comment[] }>

    expect(expected).toEqual(users)
    expect(reverse).toEqual([])
    expect(expectedComments).toEqual(posts)
    expect(reverseComments).toEqual([])
  })

  it('supports findFirst with include types', async () => {
    const post = await db.posts.findFirst({ include: { author: true } })
    const expected: (Post & { author: User }) | null = post
    expect(expected).toBeNull()
  })

  it('keeps row types unchanged without include', async () => {
    const users = await db.users.findMany()
    const expected: User[] = users
    expect(expected).toEqual([])
  })

  it('does not add relation properties whose include value is undefined', async () => {
    const posts = await db.posts.findMany({ include: { author: undefined } })
    const expected: Post[] = posts
    expect(expected).toEqual([])

    function invalidAccess() {
      // @ts-expect-error author is not present when include value is undefined
      return posts[0].author.id
    }
    void invalidAccess
  })

  it('rejects invalid include usage at compile time', () => {
    function invalidUnknown() {
      // @ts-expect-error unknown relation
      return db.posts.findMany({ include: { missing: true } })
    }

    function invalidToOneOptions() {
      // @ts-expect-error many-to-one only accepts true
      return db.posts.findMany({ include: { author: { where: { id: 1 } } } })
    }

    function invalidNestedInclude() {
      return db.users.findMany({
        include: {
          posts: {
            // @ts-expect-error nested include is not allowed
            include: { author: true },
          },
        },
      })
    }

    function invalidChildField() {
      return db.users.findMany({
        include: {
          posts: {
            where: {
              // @ts-expect-error unknown child field
              missing: 1,
            },
          },
        },
      })
    }

    function invalidManyToOneOption() {
      // @ts-expect-error many-to-one has no where field
      return db.posts.findMany({ include: { author: true, editor: { where: { id: 1 } } } })
    }

    void invalidUnknown
    void invalidToOneOptions
    void invalidNestedInclude
    void invalidChildField
    void invalidManyToOneOption
  })

  it('keeps SheetClient<Row> backward compatible', () => {
    const legacy = null as unknown as SheetClient<User>
    async function check() {
      const rows = await legacy.findMany({ where: { id: 1 } })
      const typed: User[] = rows
      const first = await legacy.findFirst()
      const typedFirst: User | null = first
      void typed
      void typedFirst
    }
    void check
  })

  it('accepts relations metadata in TypedSchemaManifest', () => {
    type SimpleSchema = {
      users: { id: number }
      posts: { id: number; author_id: number }
    }

    const manifest = {
      users: {
        sheetName: 'users',
        columns: {
          id: { header: 'id:number', type: 'number', nullable: false },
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
          author_id: { header: 'author_id:number', type: 'number', nullable: false },
        },
      },
    } as const satisfies TypedSchemaManifest<SimpleSchema>

    void manifest
  })
})
