# core/

Shared foundation layer used by both CLI and Client.

## Responsibility

- Parse spreadsheet headers into column definitions
- Infer column types from data samples
- Define shared TypeScript types
- Provide custom error classes

## Structure

- `schema/` - Schema parsing and type inference logic
- `types/` - Shared type definitions
- `errors/` - Custom error classes
- `index.ts` - Core module exports

## Design Principles

- **No external dependencies** - Pure logic only
- **Highly testable** - No I/O operations
- **Single responsibility** - Each module has one clear purpose

## Key Types

```typescript
interface ColumnDefinition {
  name: string;
  type: "string" | "number" | "boolean";
  nullable: boolean;
}

interface SheetSchema {
  sheetName: string;
  columns: ColumnDefinition[];
}
```
