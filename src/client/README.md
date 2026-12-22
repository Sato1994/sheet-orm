# client/

Runtime library used by applications to query Google Sheets.

## Responsibility

- Provide a Prisma-like read-only query API (`findMany`, `findFirst`)
- Build and execute queries against Google Sheets
- Support service account and API key authentication
- Read unformatted cell values with `UNFORMATTED_VALUE`
- Convert raw cell values into typed values
- Manage Google Sheets API connections

API key authentication is intended for publicly shared spreadsheets. Write
operations (`create`, `update`, `delete`) are planned for a later phase.

## Structure

- `client.ts` - `createClient` and the internal client implementation
- `types.ts` - Schema manifest, client, and query types
- `gateway.ts` - `SheetDataSource` abstraction
- `google-sheets.ts` - Google Sheets data source
- `converter.ts` - Cell value conversion
- `query.ts` - `where`, `orderBy`, `limit`, and `offset`
- `operations/` - Reserved for future operation modules

Rows are fetched through `core/sheets.ts`, which requests `UNFORMATTED_VALUE`
so display formatting does not affect number or boolean conversion.

## Usage Example

```ts
import { createClient } from 'sheet-orm'
import { schema } from './generated/client'

const db = createClient(schema, {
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
```

`findFirst` accepts `FindFirstQuery`, which excludes `limit`.

## Dependencies

- `core/` - Error handling and shared types
- `google-spreadsheet` - Google Sheets API access
- `google-auth-library` - Service account authentication
