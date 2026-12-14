# core/

Shared foundation layer used by both the CLI and the runtime client.

## Responsibility

- Parse spreadsheet headers into column definitions
- Infer column types from data samples
- Define shared TypeScript types
- Provide custom error classes
- Load service account credentials and create authenticated clients

## Structure

- `schema/` - Schema parsing and type inference logic
- `types/` - Shared type definitions
- `errors/` - Custom error classes
- `auth.ts` - Credential loading and JWT creation
- `index.ts` - Core module exports

## Design Principles

- **Pure schema logic** - `schema/` modules perform no I/O
- **Highly testable** - Parsing and inference are deterministic
- **Single responsibility** - Each module has one clear purpose

## Key Types

```typescript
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
