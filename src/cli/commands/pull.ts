import * as fs from 'node:fs'
import * as path from 'node:path'
import { JWT } from 'google-auth-library'
import { GoogleSpreadsheet } from 'google-spreadsheet'
import {
  AuthenticationError,
  CredentialsError,
  SpreadsheetNotFoundError,
} from '../../core/errors/index.js'
import { inferTypeWithNullability } from '../../core/schema/inferrer.js'
import { parseHeader } from '../../core/schema/parser.js'
import type { ColumnDefinition, PullOptions, SheetSchema } from '../../core/types/index.js'
import { generateTypeDefinition } from '../generator.js'

/**
 * Number of data rows to sample for type inference
 */
const SAMPLE_SIZE = 100

/**
 * Load and validate service account credentials
 */
function loadCredentials(credentialsPath: string): {
  client_email: string
  private_key: string
} {
  const absolutePath = path.resolve(credentialsPath)

  if (!fs.existsSync(absolutePath)) {
    throw new CredentialsError(credentialsPath)
  }

  try {
    const content = fs.readFileSync(absolutePath, 'utf-8')
    const credentials = JSON.parse(content) as {
      client_email?: string
      private_key?: string
    }

    if (!credentials.client_email || !credentials.private_key) {
      throw new CredentialsError(credentialsPath)
    }

    return credentials as { client_email: string; private_key: string }
  } catch (error) {
    if (error instanceof CredentialsError) {
      throw error
    }
    throw new CredentialsError(credentialsPath, error as Error)
  }
}

/**
 * Create authenticated JWT client for Google API
 */
function createAuthClient(credentials: {
  client_email: string
  private_key: string
}): JWT {
  return new JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  })
}

/**
 * Parse a column header with optional type inference from data
 */
function parseColumnWithInference(header: string, dataValues: string[]): ColumnDefinition {
  // First, parse the header for explicit type annotations
  const parsed = parseHeader(header)

  // If no explicit type was provided (default string) and we have data,
  // try to infer the type from the data
  const hasExplicitType = header.includes(':')

  if (!hasExplicitType && dataValues.length > 0) {
    const inferred = inferTypeWithNullability(dataValues, SAMPLE_SIZE)
    return {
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

    // Load header row and some data rows for inference
    try {
      await sheet.loadHeaderRow()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.log(`    ⚠️  Skipping (no header row): ${message}`)
      continue
    }

    const headers = sheet.headerValues ?? []

    if (headers.length === 0 || headers.every((header) => !header.trim())) {
      console.log('    ⚠️  Skipping (no headers found)')
      continue
    }

    // Load sample data rows for type inference
    let rows: Awaited<ReturnType<typeof sheet.getRows>>
    try {
      rows = await sheet.getRows({ limit: SAMPLE_SIZE })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.log(`    ⚠️  Skipping (failed to load rows): ${message}`)
      continue
    }

    // Parse each column
    const columns: ColumnDefinition[] = []
    for (let i = 0; i < headers.length; i++) {
      const header = headers[i]

      if (!header.trim()) {
        console.log('    ⚠️  Skipping empty column')
        continue
      }

      // Get values for this column from all rows
      const dataValues = rows.map((row) => {
        const cellValue = row.get(header)
        return cellValue !== undefined && cellValue !== null ? String(cellValue) : ''
      })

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
