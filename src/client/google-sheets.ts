import { GoogleSpreadsheet } from 'google-spreadsheet'
import { type SheetsAuth, toGoogleAuth } from '../core/auth.js'
import { SheetNotFoundError } from '../core/errors/index.js'
import { classifySheetsApiError } from '../core/sheets-api-error.js'
import { readSheetData } from '../core/sheets.js'
import type { SheetData, SheetDataSource } from './gateway.js'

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

  async load(): Promise<void> {
    if (this.loaded) {
      return
    }

    try {
      await this.doc.loadInfo()
    } catch (error) {
      throw classifySheetsApiError(error, this.auth, {
        operation: 'load',
        spreadsheetId: this.sheetId,
      })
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
      throw classifySheetsApiError(error, this.auth, {
        operation: 'read',
        spreadsheetId: this.sheetId,
        sheetName,
      })
    }
  }
}
