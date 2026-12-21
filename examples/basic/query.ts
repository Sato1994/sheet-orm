import { createClient } from 'sheet-orm'
import { schema } from './schema.js'

const sheetId = process.env.SHEET_ID
const apiKey = process.env.SORM_API_KEY

if (!sheetId || !apiKey) {
  console.error('Set SHEET_ID and SORM_API_KEY before running this example.')
  process.exit(1)
}

const db = createClient(schema, { sheetId, apiKey })

const activeUsers = await db.users.findMany({
  where: { active: true },
  orderBy: { name: 'asc' },
  limit: 10,
})

const userWithoutEmail = await db.users.findFirst({
  where: { email: null },
})

console.log('Active users:', activeUsers)
console.log('First user without email:', userWithoutEmail)
