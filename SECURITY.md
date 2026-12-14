# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 0.1.x   | Yes       |

## Reporting a vulnerability

Please report security issues privately through GitHub's vulnerability reporting:

<https://github.com/Sato1994/sheet-orm/security/advisories/new>

Do not open a public issue for a suspected vulnerability.

Include as much detail as possible:

- Affected version
- Steps to reproduce
- Impact and attack scenario
- Suggested fix, if known

Do not include service account keys, spreadsheet IDs, or sheet contents. If a key may have been exposed, revoke it in Google Cloud before reporting.

## Response

This is a small, maintainer-led project. Reports are handled on a best-effort basis, normally with an initial response within 7 days. Please allow time for a fix and a coordinated disclosure before publishing details.

## Credentials

- Use a dedicated service account with **Viewer** access to the smallest possible set of spreadsheets.
- Keep the JSON key outside the repository and never commit it.
- Rotate the key immediately if it is exposed.
