# core/

Shared foundation layer used by both the CLI and the runtime client.

## Responsibility

- Parse spreadsheet headers into column definitions, including relation annotations
- Resolve and validate relation definitions across sheets
- Infer column types from data samples
- Define shared TypeScript types
- Provide custom error classes
- Resolve service account credentials or API keys for authentication
- Select read-only or read/write OAuth scopes for service account authentication
- Resolve spreadsheet IDs and Google Sheets URLs
- Classify Google Sheets API errors (load, read, and write) and redact API keys
- Read sheet values using `UNFORMATTED_VALUE`

## Structure

- `schema/` - Schema parsing, naming, relation resolution, and type inference logic
- `types/` - Shared type definitions
- `errors/` - Custom error classes
- `auth.ts` - Credential loading, JWT creation, scope selection, and API key resolution
- `spreadsheet-id.ts` - Spreadsheet ID / URL normalization
- `sheets-api-error.ts` - Google Sheets API error classification and redaction
- `sheets.ts` - Raw value reading with `UNFORMATTED_VALUE`
- `index.ts` - Core module exports

`READONLY_SCOPES` is used by `sorm pull` and as the default for
`createSheetsAuth`. `createClient` passes `WRITE_SCOPES` so service account
clients can perform write operations.

## Design Principles

- **Pure schema logic** - `schema/` modules perform no I/O
- **Highly testable** - Parsing and inference are deterministic
- **Single responsibility** - Each module has one clear purpose

## Key Types

```typescript
type CellValue = string | number | boolean | null | undefined;

interface ColumnDefinition {
  header: string;
  name: string;
  type: "string" | "number" | "boolean";
  nullable: boolean;
}

interface SheetSchema {
  sheetName: string;
  columns: ColumnDefinition[];
}
```
