# SheetORM

[![CI](https://github.com/Sato1994/sheet-orm/actions/workflows/ci.yml/badge.svg)](https://github.com/Sato1994/sheet-orm/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/sheet-orm.svg)](https://www.npmjs.com/package/sheet-orm)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22-brightgreen)

English | [日本語](./README.ja.md)

A type-safe, Prisma-like client for Google Sheets.

> **Status: early development.** This README documents the `main` branch, which includes API key authentication and write operations planned for 0.2.0. The latest npm release is 0.1.0 (read-only), so these features may not be available from npm yet.

## Features

- Generate TypeScript types and runtime schema metadata from a spreadsheet
- Type-safe `findMany` and `findFirst`
- Type-safe single-row `create`, `update`, and `delete` (planned for 0.2.0; available on `main`)
- `where`, `orderBy`, `limit`, and `offset`
- API key authentication for publicly shared spreadsheets (read-only)
- Service account authentication for private spreadsheets
- Accepts spreadsheet IDs or Google Sheets URLs in `sorm pull`
- Supports non-ASCII headers and quoted property names
- No configuration file required

## Requirements

- Node.js 22 or later
- The Google Sheets API enabled in a Google Cloud project
- Either:
  - a publicly shared spreadsheet ("Anyone with the link" as **Viewer**) and a Google API key (read-only), or
  - a service account with access to the spreadsheet (**Editor** access is required for write operations)

## Installation

```bash
pnpm add sheet-orm
```

## Quick start: public sheet with an API key

No service account or JSON key file is required. Use this option for a
spreadsheet shared with **Anyone with the link** as **Viewer**.

### 1. Prepare an API key

1. Enable the Google Sheets API in a Google Cloud project.
2. Create an API key.
3. Restrict the key to the Google Sheets API.
4. For CLI or server use, do not set an HTTP referrer restriction. Use an IP
   restriction if needed, or leave application restrictions unset for local
   testing.

Share the spreadsheet with **Anyone with the link** as **Viewer**.

### 2. Generate types

You can find the spreadsheet ID in the spreadsheet URL:

```text
https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit
```

`--sheet-id` accepts either a raw spreadsheet ID or a Google Sheets URL; the CLI
extracts the ID from the URL.

Prefer the `SORM_API_KEY` environment variable so the key is not left in shell
history or visible in process listings:

```bash
export SHEET_ID="<SPREADSHEET_ID>"
export SORM_API_KEY="<API_KEY>"

pnpm exec sorm pull \
  --sheet-id "$SHEET_ID" \
  --output ./generated
```

You can also pass the full URL to `--sheet-id`:

```bash
pnpm exec sorm pull \
  --sheet-id "<SPREADSHEET_URL>" \
  --output ./generated
```

You can also pass the key explicitly with `--api-key`:

```bash
pnpm exec sorm pull \
  --sheet-id "<SPREADSHEET_ID_OR_URL>" \
  --api-key "<API_KEY>" \
  --output ./generated
```

`--credentials` and `--api-key` are mutually exclusive. When `--credentials` is
provided, `SORM_API_KEY` is ignored.

Use `pnpm exec sorm` (or `npx --package sheet-orm sorm` for a one-off run) so the CLI from this package is used rather than an unrelated `sorm` package on npm.

The output is written to `generated/client.ts`. Add `generated/` to `.gitignore` if you do not want to commit the generated file.

### 3. Query data

```ts
import { createClient } from 'sheet-orm'
import { schema } from './generated/client'

const db = createClient(schema, {
  sheetId: process.env.SHEET_ID!,
  apiKey: process.env.SORM_API_KEY!,
})

const activeUsers = await db.users.findMany({
  where: { active: true },
  orderBy: { name: 'asc' },
  limit: 10,
})

const userWithoutEmail = await db.users.findFirst({
  where: { email: null },
})
```

`createClient` expects a raw spreadsheet ID in `sheetId`, not a URL.

See [examples/basic](./examples/basic/README.md) for a runnable example with
synthetic sheet data.

## Authentication options

| Method | Spreadsheet sharing | Setup | Notes |
|--------|---------------------|-------|-------|
| API key | Anyone with the link (Viewer) | Google API key | Public sheets only; read-only (writes throw `WriteNotSupportedError`) |
| Service account | Share with the service account email (Viewer for reads, Editor for writes) | Service account JSON key | Works with private sheets |

## Service account authentication

Use a service account when the spreadsheet is not publicly shared.

1. Create a Google Cloud project.
2. Enable the Google Sheets API.
3. Create a service account and download a JSON key.
4. Copy the `client_email` from the JSON file.
5. Share the spreadsheet with that email address as a **Viewer** for read-only use, or **Editor** if you need write operations.
6. Keep the JSON file outside your repository.

```bash
mkdir -p ~/.config/sheet-orm
# Save the downloaded key as:
# ~/.config/sheet-orm/service-account.json

export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/sheet-orm/service-account.json"
```

Generate types with the credentials file:

```bash
pnpm exec sorm pull \
  --sheet-id "<SPREADSHEET_ID_OR_URL>" \
  --credentials "$GOOGLE_APPLICATION_CREDENTIALS" \
  --output ./generated
```

Query with `credentials` instead of `apiKey`:

```ts
const db = createClient(schema, {
  sheetId: process.env.SHEET_ID!,
  credentials: process.env.GOOGLE_APPLICATION_CREDENTIALS!,
})
```

Service account clients created by `createClient` request the write scope
(`https://www.googleapis.com/auth/spreadsheets`). The service account still
needs **Editor** access on the spreadsheet to write; sharing it as **Viewer**
keeps writes disabled at the spreadsheet permission level. `sorm pull` uses the
read-only scope.

From a local checkout, replace `pnpm exec sorm` with `pnpm exec tsx bin/sorm.ts`.

## Header syntax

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

## Query data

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

```ts
const users = await db.users.findMany({
  where: {
    age: { gte: 20, lt: 60 },
    name: { contains: 'a' },
  },
  orderBy: [{ age: 'desc' }, { name: 'asc' }],
  limit: 50,
})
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

## Write data

Write operations are available on `main` and planned for 0.2.0 (not yet
published to npm). They require a service account with **Editor** access;
API key authentication is read-only and throws `WriteNotSupportedError`.

```ts
const created = await db.users.create({
  data: { id: 4, name: 'Dave', active: true },
})

const updated = await db.users.update({
  where: { id: 4 },
  data: { email: 'dave@example.com', active: false },
})

const deleted = await db.users.delete({
  where: { id: 4 },
})
```

- `create` appends a row and returns the created row. Non-nullable fields are
  required; nullable fields are optional and default to `null`.
- `update` updates only the fields in `data` and returns the full updated row.
- `delete` removes the matching row and returns the deleted row.
- `update` and `delete` require a non-empty `where` clause that matches exactly
  one row. Zero matches throw `RowNotFoundError`; multiple matches throw
  `MultipleRowsMatchedError`.
- `where` accepts the same operators as queries. Include a unique column (such
  as `id`) in the sheet to identify a single row reliably.
- Only single-row operations are supported. Batch operations (`createMany`,
  `updateMany`, `deleteMany`) are planned for a later release.
- Writes use `RAW`, so strings are stored literally and formulas (strings
  starting with `=`) are not evaluated.
- `null` is written as an empty cell. Nullable string columns also accept
  `''`; nullable number and boolean columns accept `null` only. In nullable
  columns, `null` and empty cells read back as `null`. Whitespace-only strings
  are treated as empty cells (`null` for nullable columns, `''` for
  non-nullable strings).
- There are no transactions or locks. Google Sheets has no transactional
  writes, so concurrent edits follow last-write-wins semantics. `update`
  writes only the specified cells, while `delete` removes the matched row by
  position.
- Row numbers and stable row identifiers are not exposed. Rows are located by
  `where` when the operation runs.

See [examples/write](./examples/write/README.md) for a runnable write example
with a service account.

## Value conversion

Values are read with `UNFORMATTED_VALUE`, so display formatting (thousands separators, currency symbols, percentages) does not affect conversion.

| Type | Empty cell, nullable | Empty cell, non-nullable | Non-empty cell |
|------|----------------------|--------------------------|----------------|
| `string` | `null` | `''` | Original string |
| `number` | `null` | `CellConversionError` | Native number or numeric string; `NaN` and `Infinity` are rejected |
| `boolean` | `null` | `CellConversionError` | Native boolean or `true` / `false` string (case-insensitive) |

### Writing values

Write input is validated strictly at runtime and is not coerced. For example,
the string `"123"` is rejected for a `number` column, and `"true"` is rejected
for a `boolean` column.

| Input | Written value |
|-------|---------------|
| `string` | Stored as a string (non-blank strings preserve whitespace) |
| Finite `number` | Stored as a number |
| `boolean` | Stored as a boolean |
| `null` (nullable) | Empty cell (`''`); reads back as `null` |
| `''` or whitespace-only `string` | Empty cell (`''`); reads back as `null` for nullable columns or `''` for non-nullable strings |

## Limitations

- Write operations handle one row at a time. `createMany`, `updateMany`, and
  `deleteMany` are not implemented yet.
- `update` and `delete` require a non-empty `where` clause matching exactly one
  row. Broad filters that match multiple rows fail with `MultipleRowsMatchedError`.
- API key authentication is read-only. Writes require service account
  credentials and **Editor** access to the spreadsheet.
- There are no transactions, locks, or optimistic concurrency checks. Concurrent
  edits follow last-write-wins semantics.
- Rows are identified by position on the sheet; row numbers are not exposed.
  If an `update` makes every cell in a row empty, the row stays in the sheet but
  is skipped by queries.
- Each query loads all rows from the sheet and filters/sorts in memory.
- Relations and joins are not supported.
- Dates are not converted to `Date` objects. With unformatted reads, date-formatted cells may appear as numeric serial values.
- A generated manifest depends on the current sheet headers. If headers change, regenerate the schema.
- `sorm pull` accepts a spreadsheet URL, but `createClient` requires a raw spreadsheet ID. URL support for `createClient` is planned for a future release.

## Roadmap

- Batch write operations (`createMany`, `updateMany`, `deleteMany`)
- Accept spreadsheet URLs in `createClient`
- Relations and joins
- Caching and large-sheet performance improvements

## Troubleshooting

- **"Sheet is private" / permission errors with an API key**: Share the
  spreadsheet with **Anyone with the link** as **Viewer**.
- **`WriteNotSupportedError`**: API key authentication is read-only. Use service
  account credentials and share the spreadsheet with the service account as
  **Editor**.
- **Permission errors when writing**: Confirm that the spreadsheet is shared
  with the service account as **Editor**, not **Viewer**.
- **`RowNotFoundError` / `MultipleRowsMatchedError`**: `update` and `delete`
  require `where` to match exactly one row. Use a unique column such as `id`.
- **API key errors**: Confirm that the key is valid and restricted to the
  Google Sheets API. HTTP referrer restrictions do not work for CLI/server
  requests; use an IP restriction or no application restriction.
- **API not enabled**: Enable the Google Sheets API in the Google Cloud project
  that owns the API key or service account.
- **Published sheet URL is rejected**: URLs such as
  `https://docs.google.com/spreadsheets/d/e/.../pubhtml` (File → Share → Publish
  to web) cannot be used with the Sheets API. Use the normal spreadsheet URL.
- **`sorm pull` exits with an error**: Authentication, API, and network errors
  fail the command. Empty sheets are skipped with a warning.

## Development

Requires Node.js 22 or later and pnpm 10. CI runs on Node.js 22 and 24.

```bash
pnpm install
pnpm check
pnpm typecheck
pnpm typecheck:test
pnpm typecheck:examples
pnpm test:run
pnpm build
pnpm pack:check
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for development guidelines.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) before opening a pull request.

## Security

Please report vulnerabilities privately. See [SECURITY.md](./SECURITY.md) for details. Do not include service account keys, API keys, spreadsheet IDs, or sheet contents in public issues.

## License

MIT

SheetORM is an independent project and is not affiliated with or endorsed by Google.
