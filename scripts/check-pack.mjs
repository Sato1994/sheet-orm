import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tempDir = mkdtempSync(join(tmpdir(), 'sheet-orm-pack-'))

const requiredEntries = [
  'package/dist/src/index.js',
  'package/dist/src/index.d.ts',
  'package/dist/bin/sorm.js',
]

try {
  // Start from a clean state so prepare/prepack must create dist
  rmSync(join(repoRoot, 'dist'), { recursive: true, force: true })

  const output = execFileSync('npm', ['pack', '--json', '--pack-destination', tempDir], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const parsed = JSON.parse(output)
  const filename = parsed[0]?.filename
  if (!filename) {
    throw new Error('npm pack did not return a filename')
  }

  const tarball = join(tempDir, filename)
  const entries = new Set(
    execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' }).split('\n').filter(Boolean)
  )

  const missing = requiredEntries.filter((entry) => !entries.has(entry))
  if (missing.length > 0) {
    throw new Error(`Packed tarball is missing:\n${missing.join('\n')}`)
  }

  const packageJson = JSON.parse(
    execFileSync('tar', ['-xOzf', tarball, 'package/package.json'], {
      encoding: 'utf8',
    })
  )

  if (!packageJson.main || !entries.has(`package/${packageJson.main.replace(/^\.\//, '')}`)) {
    throw new Error('package.json main does not point to a packed file')
  }
  if (!packageJson.types || !entries.has(`package/${packageJson.types.replace(/^\.\//, '')}`)) {
    throw new Error('package.json types does not point to a packed file')
  }
  if (
    !packageJson.bin?.sorm ||
    !entries.has(`package/${packageJson.bin.sorm.replace(/^\.\//, '')}`)
  ) {
    throw new Error('package.json bin does not point to a packed file')
  }

  // Ensure the packed package does not contain real credentials or generated data.
  const forbiddenPatterns = [
    /(^|\/)service-account.*\.json$/,
    /(^|\/)credentials.*\.json$/,
    /(^|\/)generated\//,
  ]
  for (const entry of entries) {
    if (forbiddenPatterns.some((pattern) => pattern.test(entry))) {
      throw new Error(`Packed tarball contains a forbidden file: ${entry}`)
    }
  }

  console.log(`Pack check passed: ${filename}`)
  console.log(requiredEntries.map((entry) => `  - ${entry}`).join('\n'))
} finally {
  rmSync(tempDir, { recursive: true, force: true })
}
