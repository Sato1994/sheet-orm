import type { GoogleSpreadsheetWorksheet } from 'google-spreadsheet'
import { describe, expect, it, vi } from 'vitest'
import { SchemaMismatchError } from '../errors/index.js'
import { readSheetData } from '../sheets.js'

interface FakeSheetOptions {
  title?: string
  headers?: string[]
  rows?: unknown[][]
  rowCount?: number
  lastColumnLetter?: string
}

function createFakeSheet(options: FakeSheetOptions = {}): GoogleSpreadsheetWorksheet {
  const headers = options.headers ?? ['id:number', 'name', 'active:boolean']
  const rows = options.rows ?? [
    [1, 'Alice', true],
    [2, 'Bob', false],
  ]

  return {
    title: options.title ?? 'users',
    headerValues: headers,
    rowCount: options.rowCount ?? rows.length + 1,
    lastColumnLetter: options.lastColumnLetter ?? String.fromCharCode(64 + headers.length),
    loadHeaderRow: vi.fn().mockResolvedValue(undefined),
    getCellsInRange: vi.fn().mockResolvedValue(rows),
  } as unknown as GoogleSpreadsheetWorksheet
}

describe('readSheetData', () => {
  it('should read unformatted values and map them to headers', async () => {
    const sheet = createFakeSheet()

    const data = await readSheetData(sheet)

    expect(sheet.getCellsInRange).toHaveBeenCalledWith('A2:C3', {
      valueRenderOption: 'UNFORMATTED_VALUE',
    })
    expect(data.headers).toEqual(['id:number', 'name', 'active:boolean'])
    expect(data.rows).toEqual([
      {
        rowNumber: 2,
        values: { 'id:number': 1, name: 'Alice', 'active:boolean': true },
      },
      {
        rowNumber: 3,
        values: { 'id:number': 2, name: 'Bob', 'active:boolean': false },
      },
    ])
  })

  it('should respect the limit option', async () => {
    const sheet = createFakeSheet()

    const data = await readSheetData(sheet, { limit: 1 })

    expect(sheet.getCellsInRange).toHaveBeenCalledWith('A2:C2', {
      valueRenderOption: 'UNFORMATTED_VALUE',
    })
    expect(data.rows).toHaveLength(2)
  })

  it('should skip rows where every cell is empty', async () => {
    const sheet = createFakeSheet({
      rows: [
        [1, 'Alice', true],
        ['', null, undefined],
        [2, 'Bob', false],
      ],
    })

    const data = await readSheetData(sheet)

    expect(data.rows.map((row) => row.rowNumber)).toEqual([2, 4])
  })

  it('should keep empty header columns out of row records', async () => {
    const sheet = createFakeSheet({
      headers: ['id:number', '', 'name'],
      rows: [[1, 'ignored', 'Alice']],
      lastColumnLetter: 'C',
    })

    const data = await readSheetData(sheet)

    expect(data.rows[0].values).toEqual({ 'id:number': 1, name: 'Alice' })
  })

  it('should handle __proto__ headers safely', async () => {
    const sheet = createFakeSheet({
      headers: ['__proto__'],
      rows: [['value']],
      lastColumnLetter: 'A',
    })

    const data = await readSheetData(sheet)

    expect(Object.hasOwn(data.rows[0].values, '__proto__')).toBe(true)
    expect(data.rows[0].values.__proto__).toBe('value')
  })

  it('should throw when the header row is missing', async () => {
    const sheet = createFakeSheet()
    ;(sheet.loadHeaderRow as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('No values in the header row')
    )

    await expect(readSheetData(sheet)).rejects.toThrow(SchemaMismatchError)
  })

  it('should throw when all header cells are blank during header loading', async () => {
    const sheet = createFakeSheet()
    ;(sheet.loadHeaderRow as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error(
        'All your header cells are blank - fill the first row with header values before trying to interact with rows'
      )
    )

    await expect(readSheetData(sheet)).rejects.toThrow(SchemaMismatchError)
  })

  it('should throw when duplicate headers are detected during header loading', async () => {
    const sheet = createFakeSheet()
    ;(sheet.loadHeaderRow as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error(
        'Duplicate header detected: "id". Please make sure all non-empty headers are unique'
      )
    )

    await expect(readSheetData(sheet)).rejects.toThrow(SchemaMismatchError)
  })

  it('should rethrow API errors raised while loading headers', async () => {
    const sheet = createFakeSheet()
    const apiError = Object.assign(new Error('forbidden'), { response: { status: 403 } })
    ;(sheet.loadHeaderRow as ReturnType<typeof vi.fn>).mockRejectedValue(apiError)

    await expect(readSheetData(sheet)).rejects.toBe(apiError)
  })

  it('should throw when all headers are empty', async () => {
    const sheet = createFakeSheet({ headers: ['', '  '] })

    await expect(readSheetData(sheet)).rejects.toThrow(SchemaMismatchError)
  })
})
