# Basic example (API key + public sheet)

This example reads a publicly shared spreadsheet with an API key. It uses a
hand-written schema that matches what `sorm pull` generates. API key
authentication is read-only; see [examples/write](../write/README.md) for write
operations with a service account.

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

Share the spreadsheet with **Anyone with the link** as **Viewer**.

## 2. Prepare an API key

1. Enable the Google Sheets API in a Google Cloud project.
2. Create an API key.
3. Restrict the key to the Google Sheets API.
4. For CLI or server use, do not set an HTTP referrer restriction. Use an IP
   restriction if needed, or leave application restrictions unset for local
   testing.

## 3. Run the example

From the repository root:

```bash
pnpm install
pnpm build

export SHEET_ID="<SPREADSHEET_ID>"
export SORM_API_KEY="<API_KEY>"

pnpm exec tsx examples/basic/query.ts
```

Use the spreadsheet ID from the URL, not the URL itself:

```text
https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit
```

In your own application, run `sorm pull` and import the generated schema
instead of using `schema.ts` directly.
