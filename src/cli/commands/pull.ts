import * as fs from 'node:fs'
import * as path from 'node:path'
import { GoogleSpreadsheet } from 'google-spreadsheet'
import { createSheetsAuth } from '../../core/auth.js'
import { SchemaMismatchError, type SheetORMError } from '../../core/errors/index.js'
import { inferTypeWithNullability } from '../../core/schema/inferrer.js'
import { parseHeader } from '../../core/schema/parser.js'
import { classifySheetsApiError } from '../../core/sheets-api-error.js'
import { readSheetData } from '../../core/sheets.js'
import { resolveSpreadsheetId } from '../../core/spreadsheet-id.js'
import type {
  CellValue,
  ColumnDefinition,
  PullOptions,
  SheetSchema,
} from '../../core/types/index.js'
import { generateTypeDefinition } from '../generator.js'

/**
 * Number of data rows to sample for type inference
 */
const SAMPLE_SIZE = 100

/**
 * Parse a column header with optional type inference from data
 */
function parseColumnWithInference(header: string, dataValues: CellValue[]): ColumnDefinition {
  // First, parse the header for explicit type annotations
  const parsed = parseHeader(header)

  // If no explicit type was provided (default string) and we have data,
  // try to infer the type from the data
  const hasExplicitType = header.includes(':')

  if (!hasExplicitType && dataValues.length > 0) {
    const inferred = inferTypeWithNullability(dataValues, SAMPLE_SIZE)
    return {
      header: parsed.header,
      name: parsed.name,
      type: inferred.type,
      nullable: parsed.nullable || inferred.nullable,
    }
  }

  return parsed
}

/**
 * Execute the pull command
 *
 * 1. Resolve the spreadsheet ID or URL
 * 2. Resolve authentication (service account or API key)
 * 3. Connect to Google Sheets
 * 4. Read all sheets and their headers
 * 5. Parse headers and optionally infer types from data
 * 6. Generate TypeScript type definitions
 * 7. Write to output file
 */
export async function pull(options: PullOptions): Promise<void> {
  const sheetId = resolveSpreadsheetId(options.sheetId)
  const auth = createSheetsAuth(options)
  const googleAuth = auth.type === 'apiKey' ? { apiKey: auth.apiKey } : auth.client
  const classifyError = (
    error: unknown,
    operation: 'load' | 'read',
    sheetName?: string
  ): SheetORMError => {
    const base = { operation, spreadsheetId: sheetId, sheetName }
    return auth.type === 'apiKey'
      ? classifySheetsApiError(error, {
          ...base,
          authType: 'apiKey',
          apiKey: auth.apiKey,
        })
      : classifySheetsApiError(error, { ...base, authType: 'serviceAccount' })
  }

  console.log('🔄 Authenticating...')
  console.log('🔗 Connecting to Google Sheets...')
  const doc = new GoogleSpreadsheet(sheetId, googleAuth)

  try {
    await doc.loadInfo()
  } catch (error) {
    throw classifyError(error, 'load')
  }

  console.log(`📊 Found spreadsheet: ${doc.title}`)
  console.log(`📑 Processing ${doc.sheetCount} sheet(s)...`)

  const schemas: SheetSchema[] = []

  for (const sheet of doc.sheetsByIndex) {
    console.log(`  → Processing sheet: ${sheet.title}`)

    // Load headers and all rows using unformatted values
    let data: Awaited<ReturnType<typeof readSheetData>>
    try {
      data = await readSheetData(sheet)
    } catch (error) {
      if (error instanceof SchemaMismatchError) {
        console.log(`    ⚠️  Skipping (${error.message})`)
        continue
      }
      throw classifyError(error, 'read', sheet.title)
    }

    const headers = data.headers.filter((header) => header.trim())
    if (headers.length === 0) {
      console.log('    ⚠️  Skipping (no headers found)')
      continue
    }

    // Parse each column
    const columns: ColumnDefinition[] = []
    for (const header of headers) {
      const dataValues = data.rows.map((row) => row.values[header])

      try {
        const column = parseColumnWithInference(header, dataValues)
        columns.push(column)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.log(`    ⚠️  Skipping invalid column "${header}": ${message}`)
      }
    }

    if (columns.length > 0) {
      schemas.push({
        sheetName: sheet.title,
        columns,
      })
    }
  }

  if (schemas.length === 0) {
    console.log('⚠️  No valid sheets found. No output generated.')
    return
  }

  // Generate type definitions
  console.log('📝 Generating type definitions...')
  const typeDefinition = generateTypeDefinition(schemas)

  // Ensure output directory exists
  const outputDir = path.resolve(options.output)
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true })
  }

  // Write output file
  const outputPath = path.join(outputDir, 'client.ts')
  fs.writeFileSync(outputPath, typeDefinition, 'utf-8')

  console.log(`✅ Generated: ${outputPath}`)
  console.log(`   ${schemas.length} interface(s) created`)
}
