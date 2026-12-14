# client/

Runtime library that users import into their applications.

## Responsibility

- Provide Prisma-like query API (`findMany`, `create`, `update`, `delete`)
- Build and execute queries against Google Sheets
- Handle data serialization/deserialization
- Manage Google Sheets API connections

## Structure

- `operations/` - CRUD operation implementations
- `query-builder.ts` - Query condition builder (where, orderBy, etc.)
- `index.ts` - Client initialization and exports

## Usage Example

```typescript
import { createClient } from "sheet-orm";
import type { DB } from "./generated/client";

const db = createClient<DB>({
  sheetId: "xxx",
  credentials: "./service-account.json",
});

const users = await db.user.findMany({
  where: { age: { gte: 20 } },
});
```

## Dependencies

- `core/` - Error handling and shared types
- `google-spreadsheet` - Google Sheets API access
