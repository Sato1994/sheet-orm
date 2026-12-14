# SheetORM

A type-safe, Prisma-like client for Google Sheets.

> **Status: early development.** The read-only query API is implemented. Write operations are planned for a later release.

## Features

- Generate TypeScript types and runtime schema metadata from a spreadsheet
- Type-safe `findMany` and `findFirst`
- `where`, `orderBy`, `limit`, and `offset`
- Service account authentication
- Supports non-ASCII headers and quoted property names
- No configuration file required

## Requirements

- Node.js 20 or later
- A Google Cloud service account with the Google Sheets API enabled
- The target spreadsheet shared with the service account

## Installation

```bash
pnpm add sheet-orm
```

Until the package is published, install it from the repository:

```bash
pnpm add github:Sato1994/sheet-orm
```

## 1. Prepare a service account

1. Create a Google Cloud project.
2. Enable the Google Sheets API.
3. Create a service account and download a JSON key.
4. Copy the `client_email` from the JSON file.
5. Share the spreadsheet with that email address as a **Viewer**.
6. Keep the JSON file outside your repository.

```bash
mkdir -p ~/.config/sheet-orm
# Save the downloaded key as:
# ~/.config/sheet-orm/service-account.json
```

## 2. Generate types

Extract the spreadsheet ID from the URL:

```text
https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit
```

Once the package is published, run the CLI:

```bash
npx sorm pull \
  --sheet-id "<SPREADSHEET_ID>" \
  --credentials "$HOME/.config/sheet-orm/service-account.json" \
  --output ./generated
```

From a local checkout:

```bash
pnpm exec tsx bin/sorm.ts pull \
  --sheet-id "<SPREADSHEET_ID>" \
  --credentials "$HOME/.config/sheet-orm/service-account.json" \
  --output ./generated
```

The output is written to `generated/client.ts`. Add `generated/` to `.gitignore` if you do not want to commit the generated file.

### Header syntax

The first row must contain the column headers.

| Header | Generated type |
|--------|----------------|
| `name` | Inferred from the first 100 rows |
| `id:number` | `number` |
| `active:boolean` | `boolean` |
| `note?` | `string \| null` |
| `score:number?` | `number \| null` |

- Without a type suffix, the type is inferred from the sampled data.
- Use `?` to mark a column as nullable.
- Headers do not need to be valid TypeScript identifiers. Names containing spaces, parentheses, or newlines are emitted as quoted property names.
- Sheet names are converted to safe interface and property names.

## 3. Query data

```ts
import { createClient } from 'sheet-orm'
import { schema } from './generated/client'

const db = createClient(schema, {
  sheetId: process.env.SHEET_ID!,
  credentials: process.env.GOOGLE_APPLICATION_CREDENTIALS!,
})

const users = await db.users.findMany({
  where: {
    age: { gte: 20, lt: 60 },
    name: { contains: 'a' },
  },
  orderBy: [{ age: 'desc' }, { name: 'asc' }],
  limit: 50,
})

const first = await db.users.findFirst({
  where: { email: null },
})
```

The generated file contains both the row interfaces and the runtime schema manifest used by `createClient`.

```ts
export interface Users {
  id: number
  name: string
  email: string | null
}

export const schema = {
  users: {
    sheetName: 'users',
    columns: {
      id: { header: 'id:number', type: 'number', nullable: false },
      name: { header: 'name', type: 'string', nullable: false },
      email: { header: 'email?', type: 'string', nullable: true },
    },
  },
} as const
```

## Query operators

| Operator | Supported types |
|----------|-----------------|
| `equals`, `not` | All |
| `in`, `notIn` | All |
| `lt`, `lte`, `gt`, `gte` | `number`, `string` |
| `contains` | `string` |
| `AND`, `OR` | Where clauses |

- Multiple fields are combined with AND.
- `null` can be used for equality checks on nullable columns.
- `null` values are always sorted last.
- String sorting uses code-unit order.

## Value conversion

| Type | Empty cell, nullable | Empty cell, non-nullable | Non-empty cell |
|------|----------------------|--------------------------|----------------|
| `string` | `null` | `''` | Original string |
| `number` | `null` | `CellConversionError` | `Number(value)`; `NaN` and `Infinity` are rejected |
| `boolean` | `null` | `CellConversionError` | `true` / `false` (case-insensitive) |

Numbers with thousands separators, currency symbols, or units are not parsed automatically. Format the sheet as numeric data or use a `string` column.

## Limitations

- The client is read-only. `create`, `update`, and `delete` are not implemented yet.
- Each query loads all rows from the sheet and filters/sorts in memory.
- Relations, joins, and transactions are not supported.
- Dates are treated as strings.
- A generated manifest depends on the current sheet headers. If headers change, regenerate the schema.

## Development

```bash
pnpm install
pnpm check
pnpm typecheck
pnpm typecheck:test
pnpm test:run
pnpm build
```

## License

MIT
