import { describe, expect, expectTypeOf, it } from 'vitest'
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

const dataSource: SheetDataSource = {
  async load() {},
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
})
