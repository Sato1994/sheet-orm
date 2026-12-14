# tests/

Integration and end-to-end tests.

## Responsibility

- E2E tests that verify complete workflows
- Integration tests across multiple modules
- Shared test fixtures and mock data

## Structure

- `e2e/` - End-to-end workflow tests
- `fixtures/` - Shared test data and mocks

## Note

Unit tests are co-located with source code in `__tests__/` directories.
This directory is only for tests that span multiple modules or test complete user workflows.
