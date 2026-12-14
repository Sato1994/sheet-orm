import type { JWT } from 'google-auth-library'
import { GoogleSpreadsheet } from 'google-spreadsheet'
import {
  AuthenticationError,
  SheetNotFoundError,
  SheetORMError,
  SheetsApiError,
  SpreadsheetNotFoundError,
} from '../core/errors/index.js'
import { readSheetData } from '../core/sheets.js'
import type { SheetData, SheetDataSource } from './gateway.js'

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null) {
    const response = (error as { response?: { status?: unknown } }).response
    if (response && typeof response.status === 'number') {
      return response.status
    }

    const code = (error as { code?: unknown }).code
    if (typeof code === 'number') {
      return code
    }
  }

  return undefined
}

function isNotFound(error: unknown): boolean {
  return (
    getErrorStatus(error) === 404 ||
    (error instanceof Error && error.message.toLowerCase().includes('not found'))
  )
}

/**
 * Google Sheets implementation of SheetDataSource
 */
export class GoogleSheetsDataSource implements SheetDataSource {
  private readonly doc: GoogleSpreadsheet
  private loaded = false

  constructor(
    private readonly sheetId: string,
    auth: JWT
  ) {
    this.doc = new GoogleSpreadsheet(sheetId, auth)
  }

  async load(): Promise<void> {
    if (this.loaded) {
      return
    }

    try {
      await this.doc.loadInfo()
    } catch (error) {
      if (isNotFound(error)) {
        throw new SpreadsheetNotFoundError(this.sheetId)
      }

      const status = getErrorStatus(error)
      if (status === 401 || status === 403) {
        throw new AuthenticationError(
          'Failed to access spreadsheet. Check your credentials and sheet permissions.',
          error as Error
        )
      }

      throw new SheetsApiError(
        status === undefined
          ? 'Failed to access spreadsheet'
          : `Failed to access spreadsheet (status ${status})`,
        status,
        error as Error
      )
    }

    this.loaded = true
  }

  async getSheet(sheetName: string): Promise<SheetData> {
    await this.load()

    const sheet = this.doc.sheetsByTitle[sheetName]
    if (!sheet) {
      throw new SheetNotFoundError(sheetName)
    }

    try {
      return await readSheetData(sheet)
    } catch (error) {
      if (error instanceof SheetORMError) {
        throw error
      }

      const status = getErrorStatus(error)
      throw new SheetsApiError(
        status === undefined
          ? `Failed to read sheet "${sheetName}"`
          : `Failed to read sheet "${sheetName}" (status ${status})`,
        status,
        error as Error
      )
    }
  }
}
