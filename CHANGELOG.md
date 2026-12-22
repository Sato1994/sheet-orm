# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- API key authentication for publicly shared spreadsheets via `createClient({ apiKey })`, `sorm pull --api-key`, and the `SORM_API_KEY` environment variable.
- `sorm pull --sheet-id` now accepts Google Sheets URLs in addition to raw spreadsheet IDs.
- `createClient` now accepts Google Sheets URLs in addition to raw spreadsheet IDs for `sheetId`.
- `InvalidSpreadsheetIdError` for invalid spreadsheet IDs and unsupported URLs.
- Runnable API key example in `examples/basic` and Japanese documentation in `README.ja.md`.
- Single-row write operations `create`, `update`, and `delete` on `SheetClient`, with typed `CreateInput` / `UpdateInput` and argument types.
- `InvalidWriteError`, `RowNotFoundError`, `MultipleRowsMatchedError`, and `WriteNotSupportedError`.
- Runnable write example in `examples/write`.

### Changed

- `ClientOptions` and `PullOptions` are now mutually exclusive union types instead of interfaces. Object literal usage remains compatible, but extending these types with `interface` is no longer supported.
- `sorm pull` now fails on authentication, API, and network errors instead of skipping affected sheets. Empty sheets and sheets without headers are still skipped.
- Authentication errors now provide guidance specific to API key or service account authentication.
- `sorm pull` now uses `SORM_API_KEY` when neither `--credentials` nor `--api-key` is provided.
- `createClient` now resolves `sheetId` from a Google Sheets URL and validates the ID before authentication. Invalid IDs and URLs throw `InvalidSpreadsheetIdError`.
- `createClient` service account clients now request the write scope (`https://www.googleapis.com/auth/spreadsheets`). `sorm pull` keeps the read-only scope.
- `SheetClient` now includes `create`, `update`, and `delete`.

### Fixed

- `readSheetData` no longer converts all header-loading failures into `SchemaMismatchError`.
- `sorm pull` no longer skips sheets when reading fails due to authentication or API errors.

### Security

- API keys are redacted from error messages and attached causes.
- API key clients reject write operations with `WriteNotSupportedError`; writes require service account credentials with edit access.

## [0.1.0] - 2026-12-14

### Added

- `sorm pull` CLI to generate TypeScript interfaces and a runtime schema manifest from a Google Sheets spreadsheet.
- Type-safe `createClient` with `findMany` and `findFirst`.
- `where`, `orderBy`, `limit`, and `offset` query options.
- Support for `equals`, `not`, `in`, `notIn`, `lt`, `lte`, `gt`, `gte`, `contains`, `AND`, and `OR`.
- Service account authentication using the read-only Google Sheets scope.
- Support for non-ASCII, quoted, and multiline headers.
- Type inference from the first 100 rows and nullability checks across all rows.

### Changed

- Require Node.js 22 or later (Node.js 20 is end-of-life).

### Security

- Updated `google-auth-library` to 10.9.1 and `google-spreadsheet` to 5.3.0 to remove vulnerable production transitive dependencies.
- Updated development dependencies (`vitest`, `vite`, `tsx`, `@types/node`) so the full dependency audit reports no known vulnerabilities.
