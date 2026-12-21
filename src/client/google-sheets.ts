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
    return classifySheetsApiError(error, {
      authType: this.auth.type === 'apiKey' ? 'apiKey' : 'serviceAccount',
      operation,
      spreadsheetId: this.sheetId,
      sheetName,
      apiKey: this.auth.type === 'apiKey' ? this.auth.apiKey : undefined,
    })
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
