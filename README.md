# SheetORM

[![CI](https://github.com/Sato1994/sheet-orm/actions/workflows/ci.yml/badge.svg)](https://github.com/Sato1994/sheet-orm/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22-brightgreen)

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

- Node.js 22 or later
- A Google Cloud service account with the Google Sheets API enabled
- The target spreadsheet shared with the service account

## Installation

> **Note:** `sheet-orm` 0.1.0 is not yet published to npm. Once it is published, install it with:

```bash
pnpm add sheet-orm
```

Until then, use the CLI from a local checkout as described in [2. Generate types](#2-generate-types).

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

Once the package is installed, run the CLI from the local package:

```bash
pnpm exec sorm pull \
  --sheet-id "<SPREADSHEET_ID>" \
  --credentials "$HOME/.config/sheet-orm/service-account.json" \
  --output ./generated
```

Use `pnpm exec sorm` (or `npx --package sheet-orm sorm` for a one-off run) so the CLI from this package is used rather than an unrelated `sorm` package on npm.

From a local checkout:

```bash
pnpm install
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

- Without a type suffix, the type is inferred from the first 100 rows. Nullability is checked against all rows.
- Use `?` to mark a column as nullable.
- An explicit type without `?` is non-nullable, even if the sheet contains empty cells.
- Headers do not need to be valid TypeScript identifiers. Names containing spaces, parentheses, or newlines are emitted as quoted property names.
- Sheet names are converted to safe interface and property names.
- `AND` and `OR` are reserved query operator names and cannot be used as filter fields.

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
import type { TypedSchemaManifest } from 'sheet-orm'

export interface Users {
  id: number
  name: string
  email: string | null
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
    },
  },
} as const satisfies TypedSchemaManifest<SheetORMSchema>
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
- `AND` and `OR` are reserved logical operator keys.
- `null` can be used for equality checks on nullable columns.
- `null` values are always sorted last.
- String sorting uses code-unit order.
- `findFirst` accepts the same options as `findMany` except `limit`.

## Value conversion

Values are read with `UNFORMATTED_VALUE`, so display formatting (thousands separators, currency symbols, percentages) does not affect conversion.

| Type | Empty cell, nullable | Empty cell, non-nullable | Non-empty cell |
|------|----------------------|--------------------------|----------------|
| `string` | `null` | `''` | Original string |
| `number` | `null` | `CellConversionError` | Native number or numeric string; `NaN` and `Infinity` are rejected |
| `boolean` | `null` | `CellConversionError` | Native boolean or `true` / `false` string (case-insensitive) |

## Limitations

- The client is read-only. `create`, `update`, and `delete` are not implemented yet.
- Each query loads all rows from the sheet and filters/sorts in memory.
- Relations, joins, and transactions are not supported.
- Dates are not converted to `Date` objects. With unformatted reads, date-formatted cells may appear as numeric serial values.
- A generated manifest depends on the current sheet headers. If headers change, regenerate the schema.

## Development

Requires Node.js 22 or later and pnpm 10. CI runs on Node.js 22 and 24.

```bash
pnpm install
pnpm check
pnpm typecheck
pnpm typecheck:test
pnpm test:run
pnpm build
pnpm pack:check
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for development guidelines.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) before opening a pull request.

## Security

Please report vulnerabilities privately. See [SECURITY.md](./SECURITY.md) for details. Do not include service account keys, spreadsheet IDs, or sheet contents in public issues.

## License

MIT

SheetORM is an independent project and is not affiliated with or endorsed by Google.
