# cli/

Development-time command-line tools for SheetORM.

## Responsibility

- Execute CLI commands (`sorm pull`, `sorm generate`)
- Fetch schema from Google Sheets API
- Generate TypeScript type definitions
- Output generated files to user's project

## Structure

- `commands/` - Individual CLI command implementations
- `templates/` - Code generation templates
- `index.ts` - CLI entry point (commander/cac setup)

## Dependencies

- `core/` - Schema parsing and type inference
- `google-spreadsheet` - Google Sheets API access
- `commander` or `cac` - CLI framework
