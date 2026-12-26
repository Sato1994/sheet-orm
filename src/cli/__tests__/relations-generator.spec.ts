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

function compileGenerated(schemas: SheetSchema[], consumer?: string): void {
  const tempDir = mkdtempSync(join(tmpdir(), 'sheet-orm-relations-generated-'))

  try {
    writeFileSync(join(tempDir, 'client.ts'), generateTypeDefinition(schemas))
    if (consumer) {
      writeFileSync(join(tempDir, 'consumer.ts'), consumer)
    }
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
        include: consumer ? ['client.ts', 'consumer.ts'] : ['client.ts'],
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

function schemasWithRelation(): SheetSchema[] {
  return [
    {
      sheetName: 'users',
      columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
    },
    {
      sheetName: 'posts',
      columns: [
        { header: 'id:number', name: 'id', type: 'number', nullable: false },
        {
          header: 'author_id:ref(users.id)',
          name: 'author_id',
          type: 'string',
          nullable: false,
          relation: { targetSheet: 'users', targetColumn: 'id' },
        },
      ],
    },
  ]
}

describe('relation manifest generation', () => {
  it('does not emit relations for schemas without annotations', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
    ]
    const result = generateTypeDefinition(schemas)
    expect(result).not.toContain('relations:')
  })

  it('emits forward and inverse relation metadata', () => {
    const result = generateTypeDefinition(schemasWithRelation())

    expect(result).toContain(
      'author: { kind: "many-to-one", targetSheet: "users", targetProperty: "users", localColumn: "author_id", targetColumn: "id" },'
    )
    expect(result).toContain(
      'posts: { kind: "one-to-many", targetSheet: "posts", targetProperty: "posts", localColumn: "id", targetColumn: "author_id" },'
    )
  })

  it('emits inverse-only relations on a parent sheet without annotations', () => {
    const result = generateTypeDefinition(schemasWithRelation())
    const usersBlock = result.slice(
      result.indexOf('  users: {\n    sheetName'),
      result.indexOf('  posts: {\n    sheetName')
    )
    expect(usersBlock).toContain('relations: {')
    expect(usersBlock).toContain('posts: { kind: "one-to-many"')
  })

  it('compiles generated relation schemas and typed includes', () => {
    const consumer = `
import { createClient } from 'sheet-orm'
import { schema } from './client.js'

const db = createClient(schema, { sheetId: 'id', apiKey: 'key' })

async function check() {
  const posts = await db.posts.findMany({ include: { author: true } })
  const authorId: number = posts[0].author.id
  const users = await db.users.findMany({ include: { posts: { orderBy: { id: 'asc' } } } })
  const firstPostId: number = users[0].posts[0].id
  // @ts-expect-error unknown relation
  await db.posts.findMany({ include: { missing: true } })
  return { authorId, firstPostId }
}

void check
`
    expect(() => compileGenerated(schemasWithRelation(), consumer)).not.toThrow()
  })

  it('rejects unresolved relation errors at generation time', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'posts',
        columns: [
          {
            header: 'author_id:ref(users.id)',
            name: 'author_id',
            type: 'string',
            nullable: false,
            relation: { targetSheet: 'users', targetColumn: 'id' },
          },
        ],
      },
    ]
    expect(() => generateTypeDefinition(schemas)).toThrow(SchemaParseError)
  })
})
