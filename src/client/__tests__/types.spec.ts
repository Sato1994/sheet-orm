import { describe, expect, expectTypeOf, it } from 'vitest'
import type { PullOptions } from '../../core/types/index.js'
import { createClientInternal } from '../client.js'
import type { SheetDataSource } from '../gateway.js'
import type {
  ClientOptions,
  CreateInput,
  SchemaManifest,
  TypedSchemaManifest,
  UpdateInput,
} from '../types.js'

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

const dataSource: SheetDataSource = {
  async load() {},
  assertWritable() {},
  async appendRow() {},
  async updateCells() {},
  async deleteRow() {},
  async getSheet() {
    return {
      headers: ['id:number', 'name', 'email?', 'active:boolean'],
      rows: [],
    }
  },
}

const db = createClientInternal(schema, dataSource)

type User = {
  id: number
  name: string
  email: string | null
  active: boolean
}

describe('client type inference', () => {
  it('should infer row types from the manifest', async () => {
    const rows = await db.users.findMany()
    const user = await db.users.findFirst()

    const typedRows: User[] = rows
    const typedUser: User | null = user
    const reverseRows: typeof rows = [] as User[]
    const reverseUser: typeof user = null as User | null

    expectTypeOf(rows).not.toBeNever()
    expectTypeOf(user).not.toBeNever()

    expect(typedRows).toEqual([])
    expect(typedUser).toBeNull()
    expect(reverseRows).toEqual([])
    expect(reverseUser).toBeNull()
  })

  it('should reject unknown fields', () => {
    function invalidQuery() {
      // @ts-expect-error unknown fields are not allowed
      return db.users.findMany({ where: { unknown: 1 } })
    }

    void invalidQuery
  })

  it('should reject contains on non-string fields', () => {
    function invalidContains() {
      // @ts-expect-error contains is only available for strings
      return db.users.findMany({ where: { id: { contains: '1' } } })
    }

    void invalidContains
  })

  it('should reject limit in findFirst', () => {
    function invalidFindFirst() {
      // @ts-expect-error limit is not allowed in findFirst
      return db.users.findFirst({ limit: 1 })
    }

    void invalidFindFirst
  })

  it('should infer non-ASCII and quoted property names', () => {
    const japaneseSchema = {
      日本語シート: {
        sheetName: '日本語シート',
        columns: {
          名前: { header: '名前', type: 'string', nullable: false },
          '括弧（テスト）': { header: '括弧（テスト）', type: 'number', nullable: true },
        },
      },
    } as const satisfies SchemaManifest

    const japaneseDb = createClientInternal(japaneseSchema, dataSource)

    type JapaneseRow = {
      名前: string
      '括弧（テスト）': number | null
    }

    function checkTypes() {
      const rows: JapaneseRow[] = [] as Awaited<ReturnType<typeof japaneseDb.日本語シート.findMany>>
      const reverse: Awaited<ReturnType<typeof japaneseDb.日本語シート.findMany>> =
        [] as JapaneseRow[]
      void rows
      void reverse
    }

    void checkTypes
  })
})

describe('write operation types', () => {
  type User = {
    id: number
    name: string
    email: string | null
    active: boolean
  }

  it('should require non-nullable fields in create input', () => {
    function valid() {
      const input: CreateInput<User> = { id: 1, name: 'Alice', active: true }
      return db.users.create({ data: input })
    }

    function invalidMissing() {
      // @ts-expect-error name is required
      return db.users.create({ data: { id: 1, active: true } })
    }

    function invalidType() {
      // @ts-expect-error id must be a number
      return db.users.create({ data: { id: '1', name: 'Alice', active: true } })
    }

    function invalidNull() {
      // @ts-expect-error name is non-nullable
      return db.users.create({ data: { id: 1, name: null, active: true } })
    }

    void valid
    void invalidMissing
    void invalidType
    void invalidNull
  })

  it('should allow nullable fields to be omitted or null in create input', () => {
    function valid() {
      const first: CreateInput<User> = { id: 1, name: 'Alice', active: true }
      const second: CreateInput<User> = {
        id: 2,
        name: 'Bob',
        email: null,
        active: false,
      }
      return [first, second]
    }

    function invalidUnknown() {
      // @ts-expect-error unknown field
      return db.users.create({ data: { id: 1, name: 'Alice', active: true, unknown: 1 } })
    }

    void valid
    void invalidUnknown
  })

  it('should allow partial updates including null for nullable fields', () => {
    function valid() {
      const input: UpdateInput<User> = { email: null }
      return db.users.update({ where: { id: 1 }, data: input })
    }

    function invalidType() {
      // @ts-expect-error email must be string or null
      return db.users.update({ where: { id: 1 }, data: { email: 123 } })
    }

    function invalidUnknown() {
      // @ts-expect-error unknown field
      return db.users.update({ where: { id: 1 }, data: { unknown: 1 } })
    }

    function invalidNull() {
      // @ts-expect-error name is non-nullable
      return db.users.update({ where: { id: 1 }, data: { name: null } })
    }

    function missingWhere() {
      // @ts-expect-error where is required
      return db.users.update({ data: { name: 'Alice' } })
    }

    void valid
    void invalidType
    void invalidUnknown
    void invalidNull
    void missingWhere
  })

  it('should require where and return Row types for all write operations', () => {
    function valid() {
      const created: Promise<User> = db.users.create({
        data: { id: 1, name: 'Alice', active: true },
      })
      const updated: Promise<User> = db.users.update({
        where: { id: 1 },
        data: { name: 'Alicia' },
      })
      const deleted: Promise<User> = db.users.delete({ where: { id: 1 } })
      return { created, updated, deleted }
    }

    function invalidDelete() {
      // @ts-expect-error where is required
      return db.users.delete({})
    }

    void valid
    void invalidDelete
  })
})

describe('authentication option types', () => {
  it('should reject both credentials and apiKey in ClientOptions', () => {
    function invalidBoth() {
      // @ts-expect-error credentials and apiKey are mutually exclusive
      const options: ClientOptions = { sheetId: 'id', credentials: 'path', apiKey: 'key' }
      return options
    }

    void invalidBoth
  })

  it('should reject missing authentication in ClientOptions', () => {
    function invalidNeither() {
      // @ts-expect-error credentials or apiKey is required
      const options: ClientOptions = { sheetId: 'id' }
      return options
    }

    void invalidNeither
  })

  it('should reject both credentials and apiKey in PullOptions', () => {
    function invalidBoth() {
      // @ts-expect-error credentials and apiKey are mutually exclusive
      const options: PullOptions = {
        sheetId: 'id',
        output: 'generated',
        credentials: 'path',
        apiKey: 'key',
      }
      return options
    }

    void invalidBoth
  })

  it('should reject missing authentication in PullOptions', () => {
    function invalidNeither() {
      // @ts-expect-error credentials or apiKey is required
      const options: PullOptions = { sheetId: 'id', output: 'generated' }
      return options
    }

    void invalidNeither
  })
})

describe('TypedSchemaManifest', () => {
  type SimpleSchema = {
    users: {
      id: number
      email: string | null
    }
  }

  it('should reject a wrong column type', () => {
    const manifest: TypedSchemaManifest<SimpleSchema> = {
      users: {
        sheetName: 'users',
        columns: {
          // @ts-expect-error id is number, not string
          id: { header: 'id', type: 'string', nullable: false },
          email: { header: 'email?', type: 'string', nullable: true },
        },
      },
    }

    void manifest
  })

  it('should reject a wrong nullable flag', () => {
    const manifest: TypedSchemaManifest<SimpleSchema> = {
      users: {
        sheetName: 'users',
        columns: {
          id: { header: 'id', type: 'number', nullable: false },
          // @ts-expect-error email is nullable
          email: { header: 'email?', type: 'string', nullable: false },
        },
      },
    }

    void manifest
  })
})
