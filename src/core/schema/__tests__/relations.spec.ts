import { describe, expect, it } from 'vitest'
import { RelationParseError } from '../../errors/index.js'
import type { SheetSchema } from '../../types/index.js'
import { resolveRelations } from '../relations.js'

function usersAndPosts(): SheetSchema[] {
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

describe('resolveRelations', () => {
  it('resolves forward and inverse relations with default names', () => {
    const resolved = resolveRelations(usersAndPosts())

    expect(resolved[1].columns[1].type).toBe('number')
    expect(resolved[1].relations).toEqual([
      {
        name: 'author',
        kind: 'many-to-one',
        targetSheet: 'users',
        targetProperty: 'users',
        localColumn: 'author_id',
        targetColumn: 'id',
      },
    ])
    expect(resolved[0].relations).toEqual([
      {
        name: 'posts',
        kind: 'one-to-many',
        targetSheet: 'posts',
        targetProperty: 'posts',
        localColumn: 'id',
        targetColumn: 'author_id',
      },
    ])
  })

  it('uses explicit names and supports multiple relations to the same sheet', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
      {
        sheetName: 'posts',
        columns: [
          { header: 'id:number', name: 'id', type: 'number', nullable: false },
          {
            header: 'author_id:ref(users.id, author, authoredPosts)',
            name: 'author_id',
            type: 'string',
            nullable: false,
            relation: {
              targetSheet: 'users',
              targetColumn: 'id',
              forwardName: 'author',
              inverseName: 'authoredPosts',
            },
          },
          {
            header: 'editor_id:ref(users.id, editor, editedPosts)?',
            name: 'editor_id',
            type: 'string',
            nullable: true,
            relation: {
              targetSheet: 'users',
              targetColumn: 'id',
              forwardName: 'editor',
              inverseName: 'editedPosts',
            },
          },
        ],
      },
    ]

    const resolved = resolveRelations(schemas)
    expect(resolved[1].relations?.map((relation) => relation.name)).toEqual(['author', 'editor'])
    expect(resolved[0].relations?.map((relation) => relation.name)).toEqual([
      'authoredPosts',
      'editedPosts',
    ])
  })

  it('resolves a self relation', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'categories',
        columns: [
          { header: 'id:number', name: 'id', type: 'number', nullable: false },
          {
            header: 'parent_id:ref(categories.id, parent, children)?',
            name: 'parent_id',
            type: 'string',
            nullable: true,
            relation: {
              targetSheet: 'categories',
              targetColumn: 'id',
              forwardName: 'parent',
              inverseName: 'children',
            },
          },
        ],
      },
    ]

    const resolved = resolveRelations(schemas)
    expect(resolved[0].relations).toEqual([
      {
        name: 'parent',
        kind: 'many-to-one',
        targetSheet: 'categories',
        targetProperty: 'categories',
        localColumn: 'parent_id',
        targetColumn: 'id',
      },
      {
        name: 'children',
        kind: 'one-to-many',
        targetSheet: 'categories',
        targetProperty: 'categories',
        localColumn: 'id',
        targetColumn: 'parent_id',
      },
    ])
  })

  it('requires an explicit inverse name for self relations', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'categories',
        columns: [
          { header: 'id:number', name: 'id', type: 'number', nullable: false },
          {
            header: 'parent_id:ref(categories.id, parent)',
            name: 'parent_id',
            type: 'string',
            nullable: false,
            relation: {
              targetSheet: 'categories',
              targetColumn: 'id',
              forwardName: 'parent',
            },
          },
        ],
      },
    ]
    expect(() => resolveRelations(schemas)).toThrow(RelationParseError)
  })

  it('preserves existing relations metadata when no column annotations are present', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
        relations: [
          {
            name: 'posts',
            kind: 'one-to-many',
            targetSheet: 'posts',
            targetProperty: 'posts',
            localColumn: 'id',
            targetColumn: 'author_id',
          },
        ],
      },
    ]
    const resolved = resolveRelations(schemas)
    expect(resolved[0].relations).toEqual(schemas[0].relations)
  })

  it('uses the schema property name for inverse defaults when the sheet needs renaming', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'order_items',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
      {
        sheetName: '2024/summary',
        columns: [
          {
            header: 'item_id:ref(order_items.id)',
            name: 'item_id',
            type: 'string',
            nullable: false,
            relation: { targetSheet: 'order_items', targetColumn: 'id' },
          },
        ],
      },
    ]

    const resolved = resolveRelations(schemas)
    expect(resolved[1].relations?.[0].targetProperty).toBe('orderItems')
    expect(resolved[0].relations?.[0].name).toBe('sheet2024Summary')
  })

  it('omits relations when there are no annotations', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
    ]
    const resolved = resolveRelations(schemas)
    expect(resolved[0].relations).toBeUndefined()
  })

  it('rejects unknown target sheet or column', () => {
    const unknownSheet: SheetSchema[] = [
      {
        sheetName: 'posts',
        columns: [
          {
            header: 'user_id:ref(users.id)',
            name: 'user_id',
            type: 'string',
            nullable: false,
            relation: { targetSheet: 'users', targetColumn: 'id' },
          },
        ],
      },
    ]
    expect(() => resolveRelations(unknownSheet)).toThrow(RelationParseError)

    const unknownColumn: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
      {
        sheetName: 'posts',
        columns: [
          {
            header: 'user_id:ref(users.missing)',
            name: 'user_id',
            type: 'string',
            nullable: false,
            relation: { targetSheet: 'users', targetColumn: 'missing' },
          },
        ],
      },
    ]
    expect(() => resolveRelations(unknownColumn)).toThrow(RelationParseError)
  })

  it('rejects nullable or boolean target keys', () => {
    const nullableTarget: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [{ header: 'id?', name: 'id', type: 'number', nullable: true }],
      },
      {
        sheetName: 'posts',
        columns: [
          {
            header: 'user_id:ref(users.id)',
            name: 'user_id',
            type: 'string',
            nullable: false,
            relation: { targetSheet: 'users', targetColumn: 'id' },
          },
        ],
      },
    ]
    expect(() => resolveRelations(nullableTarget)).toThrow(RelationParseError)

    const booleanTarget: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [{ header: 'id:boolean', name: 'id', type: 'boolean', nullable: false }],
      },
      {
        sheetName: 'posts',
        columns: [
          {
            header: 'user_id:ref(users.id)',
            name: 'user_id',
            type: 'string',
            nullable: false,
            relation: { targetSheet: 'users', targetColumn: 'id' },
          },
        ],
      },
    ]
    expect(() => resolveRelations(booleanTarget)).toThrow(RelationParseError)
  })

  it('rejects relation columns as target columns', () => {
    const schemas: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [
          {
            header: 'id:ref(users.id)',
            name: 'id',
            type: 'string',
            nullable: false,
            relation: { targetSheet: 'users', targetColumn: 'id' },
          },
        ],
      },
    ]
    expect(() => resolveRelations(schemas)).toThrow(RelationParseError)
  })

  it('requires explicit names when defaults collide or cannot be derived', () => {
    const noSuffix: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
      {
        sheetName: 'posts',
        columns: [
          {
            header: 'author:ref(users.id)',
            name: 'author',
            type: 'string',
            nullable: false,
            relation: { targetSheet: 'users', targetColumn: 'id' },
          },
        ],
      },
    ]
    expect(() => resolveRelations(noSuffix)).toThrow(RelationParseError)

    const duplicateNames: SheetSchema[] = [
      {
        sheetName: 'users',
        columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
      },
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
          {
            header: 'editor_id:ref(users.id, editor)',
            name: 'editor_id',
            type: 'string',
            nullable: false,
            relation: {
              targetSheet: 'users',
              targetColumn: 'id',
              forwardName: 'editor',
            },
          },
        ],
      },
    ]
    expect(() => resolveRelations(duplicateNames)).toThrow(RelationParseError)
  })

  it('rejects dangerous and reserved relation names', () => {
    for (const name of ['__proto__', 'constructor', 'AND', 'OR']) {
      const schemas: SheetSchema[] = [
        {
          sheetName: 'users',
          columns: [{ header: 'id:number', name: 'id', type: 'number', nullable: false }],
        },
        {
          sheetName: 'posts',
          columns: [
            {
              header: `user_id:ref(users.id, ${name})`,
              name: 'user_id',
              type: 'string',
              nullable: false,
              relation: {
                targetSheet: 'users',
                targetColumn: 'id',
                forwardName: name,
              },
            },
          ],
        },
      ]
      expect(() => resolveRelations(schemas)).toThrow(RelationParseError)
    }
  })

  it('is idempotent when called repeatedly', () => {
    const once = resolveRelations(usersAndPosts())
    const twice = resolveRelations(once)
    expect(twice).toEqual(once)
  })
})
