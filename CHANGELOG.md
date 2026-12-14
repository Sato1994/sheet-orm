# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
