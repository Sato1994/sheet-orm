# client/

Runtime library used by applications to query Google Sheets.

## Responsibility

- Provide a Prisma-like query API (`findMany`, `findFirst`) with typed relation `include`
- Provide single-row write operations (`create`, `update`, `delete`) with FK existence checks
- Build and execute queries and writes against Google Sheets
- Support service account and API key authentication
- Read unformatted cell values with `UNFORMATTED_VALUE`
- Convert raw cell values into typed values
- Validate and serialize typed write input
- Manage Google Sheets API connections

API key authentication is intended for publicly shared spreadsheets and is
read-only. Write operations require service account credentials with the write
scope (`https://www.googleapis.com/auth/spreadsheets`) and Editor access to the
spreadsheet. API key clients throw `WriteNotSupportedError` for write calls.

## Structure

- `client.ts` - `createClient` and the internal client implementation
- `types.ts` - Schema manifest, client, query, and write input types
- `gateway.ts` - `SheetDataSource` abstraction, including write methods
- `google-sheets.ts` - Google Sheets data source
- `converter.ts` - Cell value conversion for reads
- `query.ts` - `where`, `orderBy`, `limit`, and `offset`
- `relations.ts` - Relation include validation, joins, key indexes, operation caching, and FK checks
- `write.ts` - Write input validation, normalization, serialization, and cell mapping
- `operations/` - Reserved for future operation modules

Rows are fetched through `core/sheets.ts`, which requests `UNFORMATTED_VALUE`
so display formatting does not affect number or boolean conversion. Writes use
`valueInputOption: 'RAW'`, so strings are stored literally and formulas are not
evaluated.

## Usage Example

```ts
import { createClient } from 'sheet-orm'
import { schema } from './generated/client'

const db = createClient(schema, {
  // Accepts a raw spreadsheet ID or a Google Sheets URL
  sheetId: process.env.SHEET_ID!,
  credentials: process.env.GOOGLE_APPLICATION_CREDENTIALS!,
})

const users = await db.users.findMany({
  where: { age: { gte: 20 } },
  orderBy: { name: 'asc' },
  limit: 20,
})

const first = await db.users.findFirst({
  where: { email: null },
})

const created = await db.users.create({
  data: { id: 4, name: 'Dave', active: true },
})

const updated = await db.users.update({
  where: { id: 4 },
  data: { email: 'dave@example.com' },
})

const deleted = await db.users.delete({
  where: { id: 4 },
})
```

`createClient` normalizes and validates `sheetId`, so it accepts either a raw
spreadsheet ID or a Google Sheets URL. Invalid IDs and unsupported URLs (such as
published-to-web URLs) throw `InvalidSpreadsheetIdError` before authentication
runs.

`findFirst` accepts `FindFirstQuery`, which excludes `limit`. `update` and
`delete` require a non-empty `where` matching exactly one row. Write operations
have no transactions or locks and follow last-write-wins semantics.

## Dependencies

- `core/` - Error handling and shared types
- `google-spreadsheet` - Google Sheets API access
- `google-auth-library` - Service account authentication
