# Write example (service account + edits)

This example uses the write API (`create`, `update`, `delete`) with a service
account on a private spreadsheet. It uses a hand-written schema that matches
what `sorm pull` generates.

> **Note:** The write API is available on `main` and planned for 0.2.0; it is
> not yet published to npm. Run this example from the repository checkout after
> `pnpm build`.

## 1. Create a synthetic spreadsheet

Create a spreadsheet with a tab named `users` and the following first row:

| Cell | Header |
|------|--------|
| A1 | `id:number` |
| B1 | `name` |
| C1 | `email?` |
| D1 | `active:boolean` |

Add a few synthetic rows, for example:

| id | name | email | active |
|----|------|-------|--------|
| 1 | Alice | `alice@example.com` | `TRUE` |
| 2 | Bob | *(blank)* | `FALSE` |
| 3 | Carol | `carol@example.com` | `TRUE` |

The example appends, updates, and deletes a row with `id` 4.

## 2. Prepare a service account

1. Enable the Google Sheets API in a Google Cloud project.
2. Create a service account and download a JSON key.
3. Copy `client_email` from the JSON file.
4. Share the spreadsheet with that email address as **Editor**. Write
   operations require edit access; **Viewer** only allows reads.
5. Keep the JSON file outside the repository.

## 3. Run the example

From the repository root:

```bash
pnpm install
pnpm build

export SHEET_ID="<SPREADSHEET_ID>"
export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/sheet-orm/service-account.json"

pnpm exec tsx examples/write/write.ts
```

Use the spreadsheet ID from the URL, not the URL itself:

```text
https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit
```

API key authentication cannot be used for writes; calling a write method with
an API key throws `WriteNotSupportedError`.
