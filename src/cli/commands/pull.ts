import * as fs from 'node:fs'
import * as path from 'node:path'
import { GoogleSpreadsheet } from 'google-spreadsheet'
import { createAuthClient, loadCredentials } from '../../core/auth.js'
import { AuthenticationError, SpreadsheetNotFoundError } from '../../core/errors/index.js'
import { inferTypeWithNullability } from '../../core/schema/inferrer.js'
import { parseHeader } from '../../core/schema/parser.js'
import { readSheetData } from '../../core/sheets.js'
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
 * 1. Load credentials
 * 2. Connect to Google Sheets
 * 3. Read all sheets and their headers
 * 4. Parse headers and optionally infer types from data
 * 5. Generate TypeScript type definitions
 * 6. Write to output file
 */
export async function pull(options: PullOptions): Promise<void> {
  console.log('🔄 Loading credentials...')
  const credentials = loadCredentials(options.credentials)

  console.log('🔗 Connecting to Google Sheets...')
  const auth = createAuthClient(credentials)
  const doc = new GoogleSpreadsheet(options.sheetId, auth)

  try {
    await doc.loadInfo()
  } catch (error) {
    if (error instanceof Error && error.message.includes('not found')) {
      throw new SpreadsheetNotFoundError(options.sheetId)
    }
    throw new AuthenticationError(
      'Failed to access spreadsheet. Check your credentials and sheet permissions.',
      error as Error
    )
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
      const message = error instanceof Error ? error.message : String(error)
      console.log(`    ⚠️  Skipping (failed to read sheet): ${message}`)
      continue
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
