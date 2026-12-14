import { cac } from 'cac'
import { SheetORMError } from '../core/errors/index.js'
import { pull } from './commands/pull.js'

/**
 * Package version. Keep in sync with package.json (verified by tests).
 */
export const VERSION = '0.1.0'

/**
 * Create and configure the CLI application
 */
export function createCli() {
  const cli = cac('sorm')

  cli
    .command('pull', 'Pull schema from Google Sheets and generate TypeScript types')
    .option('--sheet-id <id>', 'Google Spreadsheet ID (required)')
    .option('--credentials <path>', 'Path to service account JSON file (required)')
    .option('--output <dir>', 'Output directory for generated files', {
      default: './generated',
    })
    .action(async (options: { sheetId?: string; credentials?: string; output: string }) => {
      // Validate required options
      if (!options.sheetId) {
        console.error('❌ Error: --sheet-id is required')
        console.error('   Usage: sorm pull --sheet-id <id> --credentials <path>')
        process.exit(1)
      }

      if (!options.credentials) {
        console.error('❌ Error: --credentials is required')
        console.error('   Usage: sorm pull --sheet-id <id> --credentials <path>')
        process.exit(1)
      }

      try {
        await pull({
          sheetId: options.sheetId,
          credentials: options.credentials,
          output: options.output,
        })
      } catch (error) {
        if (error instanceof SheetORMError) {
          console.error(`❌ ${error.name}: ${error.message}`)
        } else if (error instanceof Error) {
          console.error(`❌ Error: ${error.message}`)
        } else {
          console.error('❌ An unexpected error occurred')
        }
        process.exit(1)
      }
    })

  cli.help()
  cli.version(VERSION)

  return cli
}

/**
 * Run the CLI with given arguments
 */
export function run(args: string[] = process.argv.slice(2)): void {
  const cli = createCli()

  try {
    cli.parse(['node', 'sorm', ...args], { run: true })
  } catch (error) {
    // cac throws on unknown commands/options
    if (error instanceof Error) {
      console.error(`❌ ${error.message}`)
    }
    process.exit(1)
  }
}
