# Contributing

Thanks for your interest in improving SheetORM.

## Scope

SheetORM supports read queries and single-row writes (`create`, `update`, `delete`).
Batch writes, relations, and transactions are planned for later releases. Please open an issue before starting a large change so the design can be discussed first.

## Requirements

- Node.js 22 or later
- pnpm 10 (managed through corepack)
- A Google Cloud service account or API key for manual end-to-end testing

## Setup

```bash
corepack enable
pnpm install
```

`pnpm install` runs the `prepare` script and builds `dist/`.

## Checks

Run these before opening a pull request:

```bash
pnpm check
pnpm typecheck
pnpm typecheck:test
pnpm typecheck:examples
pnpm test:run
pnpm build
pnpm pack:check
```

`pnpm pack:check` removes `dist/`, builds the package, and verifies the published file list.

## Testing

The automated test suite mocks Google Sheets, so no credentials are required.

For manual end-to-end testing:

1. Create a service account or API key with the Google Sheets API enabled.
2. For a service account, share a test spreadsheet with the service account as a **Viewer** for reads or **Editor** for writes.
   For an API key, share a spreadsheet with **Anyone with the link** as **Viewer** (reads only).
3. Keep the service account JSON key and API key outside this repository.
4. Do not commit generated output, real sheet data, or credentials.

## Code style

- Formatting and linting are handled by [Biome](https://biomejs.dev/). Run `pnpm check:fix` to apply fixes.
- TypeScript strict mode is enabled. Avoid `any`.
- Use conventional commit messages such as `fix: ...`, `feat: ...`, `docs: ...`, and `test: ...`.

## Pull requests

- Keep each pull request focused on one change.
- Add or update tests for behavior changes.
- Update `README.md` and `CHANGELOG.md` when user-facing behavior changes.
- Do not include credentials, spreadsheet IDs, or personal data in code, tests, logs, or screenshots.
- Report security issues privately as described in [SECURITY.md](./SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under the MIT License.
