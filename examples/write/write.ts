import { createClient } from 'sheet-orm'
import { schema } from './schema.js'

const sheetId = process.env.SHEET_ID
const credentials = process.env.GOOGLE_APPLICATION_CREDENTIALS

if (!sheetId || !credentials) {
  console.error('Set SHEET_ID and GOOGLE_APPLICATION_CREDENTIALS before running this example.')
  process.exit(1)
}

const db = createClient(schema, { sheetId, credentials })

const created = await db.users.create({
  data: { id: 4, name: 'Dave', active: true },
})
console.log('Created:', created)

const updated = await db.users.update({
  where: { id: 4 },
  data: { email: 'dave@example.com', active: false },
})
console.log('Updated:', updated)

const deleted = await db.users.delete({ where: { id: 4 } })
console.log('Deleted:', deleted)
