import { GoogleSpreadsheet, type GoogleSpreadsheetWorksheet } from 'google-spreadsheet'
import { type SheetsAuth, toGoogleAuth } from '../core/auth.js'
import {
  SheetNotFoundError,
  type SheetORMError,
  WriteNotSupportedError,
} from '../core/errors/index.js'
import { classifySheetsApiError } from '../core/sheets-api-error.js'
import { readSheetData } from '../core/sheets.js'
import type { CellUpdate, SheetData, SheetDataSource, WriteCellValue } from './gateway.js'

/**
 * Convert a 0-based column index into an A1 column letter.
 */
function columnIndexToLetter(index: number): string {
  let column = index + 1
  let letter = ''

  while (column > 0) {
    const remainder = (column - 1) % 26
    letter = String.fromCharCode(65 + remainder) + letter
    column = Math.floor((column - 1) / 26)
  }

  return letter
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

  assertWritable(): void {
    if (this.auth.type === 'apiKey') {
      throw new WriteNotSupportedError()
    }
  }

  private async getWorksheet(sheetName: string): Promise<GoogleSpreadsheetWorksheet> {
    await this.load()

    const sheet = this.doc.sheetsByTitle[sheetName]
    if (!sheet) {
      throw new SheetNotFoundError(sheetName)
    }

    return sheet
  }

  private classifyWriteError(error: unknown, sheetName: string): SheetORMError {
    return classifySheetsApiError(error, this.auth, {
      operation: 'write',
      spreadsheetId: this.sheetId,
      sheetName,
    })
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
    const sheet = await this.getWorksheet(sheetName)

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

  async appendRow(sheetName: string, values: readonly WriteCellValue[]): Promise<void> {
    this.assertWritable()
    const sheet = await this.getWorksheet(sheetName)

    try {
      const response = await this.doc.sheetsApi.post(
        `values/${encodeURIComponent(sheet.a1SheetName)}!A1:append`,
        {
          searchParams: {
            valueInputOption: 'RAW',
            insertDataOption: 'INSERT_ROWS',
          },
          json: {
            values: [[...values]],
          },
        }
      )
      await response.json()
    } catch (error) {
      throw this.classifyWriteError(error, sheetName)
    }
  }

  async updateCells(sheetName: string, updates: readonly CellUpdate[]): Promise<void> {
    this.assertWritable()

    if (updates.length === 0) {
      return
    }

    const sheet = await this.getWorksheet(sheetName)

    try {
      const data = updates.map((update) => ({
        range: `${sheet.a1SheetName}!${columnIndexToLetter(update.columnIndex)}${update.rowNumber}`,
        values: [[update.value]],
      }))

      const response = await this.doc.sheetsApi.post('values:batchUpdate', {
        json: {
          valueInputOption: 'RAW',
          data,
        },
      })
      await response.json()
    } catch (error) {
      throw this.classifyWriteError(error, sheetName)
    }
  }

  async deleteRow(sheetName: string, rowNumber: number): Promise<void> {
    this.assertWritable()
    const sheet = await this.getWorksheet(sheetName)

    try {
      await sheet.deleteRows(rowNumber - 1, rowNumber)
    } catch (error) {
      throw this.classifyWriteError(error, sheetName)
    }
  }
}
