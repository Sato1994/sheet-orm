import type { JWT } from 'google-auth-library'
import { GoogleSpreadsheet } from 'google-spreadsheet'
import type { SheetsAuth } from '../core/auth.js'
import { SheetNotFoundError } from '../core/errors/index.js'
import { classifySheetsApiError } from '../core/sheets-api-error.js'
import { readSheetData } from '../core/sheets.js'
import type { SheetData, SheetDataSource } from './gateway.js'

function toGoogleAuth(auth: SheetsAuth): { apiKey: string } | JWT {
  return auth.type === 'apiKey' ? { apiKey: auth.apiKey } : auth.client
}

/**
 * Google Sheets implementation of SheetDataSource
 */
export class GoogleSheetsDataSource implements SheetDataSource {
  private readonly doc: GoogleSpreadsheet
  private loaded = false

  constructor(
    private readonly sheetId: string,
    private readonly auth: SheetsAuth
  ) {
    this.doc = new GoogleSpreadsheet(sheetId, toGoogleAuth(auth))
  }

  private classifyError(error: unknown, operation: 'load' | 'read', sheetName?: string) {
    const base = { operation, spreadsheetId: this.sheetId, sheetName }
    return this.auth.type === 'apiKey'
      ? classifySheetsApiError(error, {
          ...base,
          authType: 'apiKey',
          apiKey: this.auth.apiKey,
        })
      : classifySheetsApiError(error, { ...base, authType: 'serviceAccount' })
  }

  async load(): Promise<void> {
    if (this.loaded) {
      return
    }

    try {
      await this.doc.loadInfo()
    } catch (error) {
      throw this.classifyError(error, 'load')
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
      throw this.classifyError(error, 'read', sheetName)
    }
  }
}
