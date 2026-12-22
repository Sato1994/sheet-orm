import { InvalidSpreadsheetIdError } from './errors/index.js'

/**
 * Google Sheets spreadsheet IDs contain letters, digits, hyphens, and underscores.
 */
const RAW_ID_PATTERN = /^[A-Za-z0-9_-]+$/

/**
 * Extract an ID from paths such as:
 * - /spreadsheets/d/<ID>/edit
 * - /spreadsheets/u/0/d/<ID>/edit
 */
const URL_PATH_PATTERN = /^\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/.*)?$/

/**
 * Published sheet URLs use /spreadsheets/d/e/<token>/pubhtml and cannot be
 * used as spreadsheet IDs with the Sheets API.
 */
const PUBLISHED_URL_PATTERN = /^\/spreadsheets\/(?:u\/\d+\/)?d\/e(?:\/|$)/

/**
 * Normalize a spreadsheet ID or Google Sheets URL to a spreadsheet ID.
 *
 * @param input - Raw spreadsheet ID or Google Sheets URL
 * @returns Spreadsheet ID suitable for the Google Sheets API
 * @throws InvalidSpreadsheetIdError if the input is empty, malformed, or unsupported
 */
export function resolveSpreadsheetId(input: string): string {
  if (typeof input !== 'string') {
    throw new InvalidSpreadsheetIdError()
  }

  const trimmed = input.trim()

  if (!trimmed) {
    throw new InvalidSpreadsheetIdError()
  }

  if (!trimmed.includes('/') && !trimmed.includes(':')) {
    if (RAW_ID_PATTERN.test(trimmed)) {
      return trimmed
    }
    throw new InvalidSpreadsheetIdError()
  }

  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
  } catch {
    throw new InvalidSpreadsheetIdError()
  }

  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.hostname !== 'docs.google.com'
  ) {
    throw new InvalidSpreadsheetIdError()
  }

  if (PUBLISHED_URL_PATTERN.test(url.pathname)) {
    throw new InvalidSpreadsheetIdError()
  }

  const match = URL_PATH_PATTERN.exec(url.pathname)
  if (!match) {
    throw new InvalidSpreadsheetIdError()
  }

  return match[1]
}
