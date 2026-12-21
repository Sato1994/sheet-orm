import { cac } from 'cac'
import { AuthenticationError, SheetORMError } from '../core/errors/index.js'
import { pull } from './commands/pull.js'
import { resolvePullAuth } from './options.js'

/**
 * Package version. Keep in sync with package.json (verified by tests).
 */
export const VERSION = '0.1.0'

function printPullUsage(): void {
  console.error('   Usage: sorm pull --sheet-id <id|url> --credentials <path>')
  console.error('          sorm pull --sheet-id <id|url> --api-key <key>')
  console.error('          SORM_API_KEY=<key> sorm pull --sheet-id <id|url>')
}

/**
 * Create and configure the CLI application
 */
export function createCli() {
  const cli = cac('sorm')

  cli
    .command('pull', 'Pull schema from Google Sheets and generate TypeScript types')
    .option('--sheet-id <id>', 'Google Spreadsheet ID or URL (required)')
    .option('--credentials <path>', 'Path to service account JSON file')
    .option('--api-key <key>', 'Google API key for a publicly shared spreadsheet')
    .option('--output <dir>', 'Output directory for generated files', {
      default: './generated',
    })
    .action(
      async (options: {
        sheetId?: string
        credentials?: string
        apiKey?: string
        output: string
      }) => {
        // Validate required options
        if (!options.sheetId) {
          console.error('❌ Error: --sheet-id is required')
          printPullUsage()
          process.exit(1)
        }

        try {
          const auth = resolvePullAuth({
            credentials: options.credentials,
            apiKey: options.apiKey,
            envApiKey: process.env.SORM_API_KEY,
          })

          await pull(
            'apiKey' in auth
              ? { sheetId: options.sheetId, output: options.output, apiKey: auth.apiKey }
              : {
                  sheetId: options.sheetId,
                  output: options.output,
                  credentials: auth.credentials,
                }
          )
        } catch (error) {
          if (error instanceof SheetORMError) {
            console.error(`❌ ${error.name}: ${error.message}`)
            if (error instanceof AuthenticationError) {
              printPullUsage()
            }
          } else if (error instanceof Error) {
            console.error(`❌ Error: ${error.message}`)
          } else {
            console.error('❌ An unexpected error occurred')
          }
          process.exit(1)
        }
      }
    )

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
