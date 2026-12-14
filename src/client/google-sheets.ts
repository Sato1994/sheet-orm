import type { JWT } from 'google-auth-library'
import { GoogleSpreadsheet } from 'google-spreadsheet'
import {
  AuthenticationError,
  SchemaMismatchError,
  SheetNotFoundError,
  SpreadsheetNotFoundError,
} from '../core/errors/index.js'
import type { SheetData, SheetDataSource } from './gateway.js'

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
      if (error instanceof Error && error.message.includes('not found')) {
        throw new SpreadsheetNotFoundError(this.sheetId)
      }

      throw new AuthenticationError(
        'Failed to access spreadsheet. Check your credentials and sheet permissions.',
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

    let headers: string[]
    try {
      await sheet.loadHeaderRow()
      headers = sheet.headerValues ?? []
    } catch {
      throw new SchemaMismatchError(sheetName, [], `Sheet "${sheetName}" has no header row`)
    }

    const rows = await sheet.getRows()

    return {
      headers,
      rows: rows.map((row) => {
        const record: Record<string, string | undefined> = {}
        for (const header of headers) {
          record[header] = row.get(header)
        }
        return record
      }),
    }
  }
}
