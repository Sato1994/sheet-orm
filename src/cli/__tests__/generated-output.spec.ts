import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SchemaParseError } from '../../core/errors/index.js'
import type { SheetSchema } from '../../core/types/index.js'
import { generateTypeDefinition } from '../generator.js'

const repoRoot = process.cwd()
const tscBin = join(repoRoot, 'node_modules/typescript/bin/tsc')

function compileGenerated(schemas: SheetSchema[]): void {
  const tempDir = mkdtempSync(join(tmpdir(), 'sheet-orm-generated-'))

  try {
    writeFileSync(join(tempDir, 'client.ts'), generateTypeDefinition(schemas))
    writeFileSync(join(tempDir, 'package.json'), JSON.stringify({ type: 'module' }))
    writeFileSync(
      join(tempDir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          skipLibCheck: true,
          noEmit: true,
          baseUrl: '.',
          paths: {
            'sheet-orm': [join(repoRoot, 'src/index.ts')],
          },
        },
        include: ['client.ts'],
      })
    )

    execFileSync(process.execPath, [tscBin, '--noEmit', '-p', 'tsconfig.json'], {
      cwd: tempDir,
      encoding: 'utf8',
      stdio: 'pipe',
    })
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}

describe('generated output compilation', () => {
  it('should compile edge-case sheet and header names', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [
          { header: 'id:number', name: 'id', type: 'number', nullable: false },
          { header: 'email?', name: 'email', type: 'string', nullable: true },
        ],
      },
      {
        sheetName: 'typed_schema_manifest',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
      {
        sheetName: 'SheetORMSchema',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
      {
        sheetName: '2024/summary',
        columns: [
          { header: '名前', name: '名前', type: 'string', nullable: false },
          { header: '括弧（テスト）', name: '括弧（テスト）', type: 'number', nullable: true },
          { header: '複数行\nヘッダー', name: '複数行\nヘッダー', type: 'string', nullable: false },
          { header: 'quote"', name: 'quote"', type: 'string', nullable: false },
          { header: 'back\\slash', name: 'back\\slash', type: 'string', nullable: false },
          { header: '__proto__', name: '__proto__', type: 'string', nullable: false },
          { header: 'constructor', name: 'constructor', type: 'string', nullable: false },
          { header: 'AND', name: 'AND', type: 'string', nullable: false },
          { header: 'OR', name: 'OR', type: 'string', nullable: false },
        ],
      },
      {
        sheetName: '😀',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
      {
        sheetName: '123',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
    ]

    expect(() => compileGenerated(schemas)).not.toThrow()
  })

  it('should compile an empty schema', () => {
    expect(() => compileGenerated([])).not.toThrow()
  })

  it('should reject duplicate parsed column names', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [
          { header: 'id', name: 'id', type: 'string', nullable: false },
          { header: 'id:number', name: 'id', type: 'number', nullable: false },
        ],
      },
    ]

    expect(() => generateTypeDefinition(schemas)).toThrow(SchemaParseError)
  })
})
