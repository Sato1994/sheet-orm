# cli/

Development-time command-line tools for SheetORM.

## Responsibility

- Execute the `sorm pull` command
- Accept service account credentials, API keys, or `SORM_API_KEY`
- Accept spreadsheet IDs or Google Sheets URLs
- Fetch schemas from the Google Sheets API
- Generate TypeScript interfaces and the runtime schema manifest (including relation metadata)
- Write generated files to the user's project

## Structure

- `commands/` - Individual CLI command implementations
- `options.ts` - Pure authentication option resolution
- `generator.ts` - TypeScript and manifest generation
- `templates/` - Reserved for future code generation templates
- `index.ts` - CLI entry point (cac setup)

## Dependencies

- `core/` - Schema parsing, type inference, and authentication
- `google-spreadsheet` - Google Sheets API access
- `cac` - CLI framework
