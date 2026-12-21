import type { TypedSchemaManifest } from 'sheet-orm'

export interface Users {
  id: number
  name: string
  email: string | null
  active: boolean
}

export interface SheetORMSchema {
  users: Users
}

export const schema = {
  users: {
    sheetName: 'users',
    columns: {
      id: { header: 'id:number', type: 'number', nullable: false },
      name: { header: 'name', type: 'string', nullable: false },
      email: { header: 'email?', type: 'string', nullable: true },
      active: { header: 'active:boolean', type: 'boolean', nullable: false },
    },
  },
} as const satisfies TypedSchemaManifest<SheetORMSchema>
