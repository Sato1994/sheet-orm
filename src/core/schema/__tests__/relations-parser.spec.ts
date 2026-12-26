import { describe, expect, it } from 'vitest'
import { RelationParseError, SchemaParseError } from '../../errors/index.js'
import { parseHeader } from '../parser.js'

describe('parseHeader relation annotations', () => {
  it('parses a basic relation reference', () => {
    expect(parseHeader('author_id:ref(users.id)')).toEqual({
      header: 'author_id:ref(users.id)',
      name: 'author_id',
      type: 'string',
      nullable: false,
      relation: { targetSheet: 'users', targetColumn: 'id' },
    })
  })

  it('parses explicit relation names and nullable suffix', () => {
    expect(parseHeader('author_id:ref(users.id, author, posts)?')).toEqual({
      header: 'author_id:ref(users.id, author, posts)?',
      name: 'author_id',
      type: 'string',
      nullable: true,
      relation: {
        targetSheet: 'users',
        targetColumn: 'id',
        forwardName: 'author',
        inverseName: 'posts',
      },
    })
  })

  it('allows dots in target column names', () => {
    const parsed = parseHeader('user_id:ref(users.display.id)')
    expect(parsed.relation).toEqual({
      targetSheet: 'users',
      targetColumn: 'display.id',
    })
  })

  it('trims whitespace around relation arguments', () => {
    const parsed = parseHeader('child_id:ref( targets.id , parent , children )')
    expect(parsed.name).toBe('child_id')
    expect(parsed.relation).toEqual({
      targetSheet: 'targets',
      targetColumn: 'id',
      forwardName: 'parent',
      inverseName: 'children',
    })
  })

  it('rejects a missing closing parenthesis', () => {
    expect(() => parseHeader('author_id:ref(users.id')).toThrow(RelationParseError)
  })

  it('rejects an empty target, missing dot, and empty arguments', () => {
    expect(() => parseHeader('author_id:ref()')).toThrow(RelationParseError)
    expect(() => parseHeader('author_id:ref(users)')).toThrow(RelationParseError)
    expect(() => parseHeader('author_id:ref(users.id, )')).toThrow(RelationParseError)
    expect(() => parseHeader('author_id:ref(users.id, a, b, c)')).toThrow(RelationParseError)
  })

  it('rejects combining a type suffix with ref', () => {
    expect(() => parseHeader('author_id:number:ref(users.id)')).toThrow(RelationParseError)
  })

  it('rejects a nullable marker before ref', () => {
    expect(() => parseHeader('author_id?:ref(users.id, author)')).toThrow(RelationParseError)
  })

  it('rejects parentheses inside the reference', () => {
    expect(() => parseHeader('author_id:ref(users.id(foo))')).toThrow(RelationParseError)
  })

  it('does not add relation to plain headers and keeps existing parsing', () => {
    const parsed = parseHeader('age:number?')
    expect(parsed).toEqual({
      header: 'age:number?',
      name: 'age',
      type: 'number',
      nullable: true,
    })
    expect('relation' in parsed).toBe(false)
  })

  it('keeps existing invalid type suffix errors as SchemaParseError', () => {
    expect(() => parseHeader('age:invalid')).toThrow(SchemaParseError)
    try {
      parseHeader('age:invalid')
    } catch (error) {
      expect(error).not.toBeInstanceOf(RelationParseError)
    }
  })
})
