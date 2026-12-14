import { describe, expect, it } from 'vitest'
import { SchemaParseError } from '../../errors/index.js'
import { parseHeader, parseHeaders } from '../parser.js'

describe('parseHeader', () => {
  describe('plain headers (no suffix)', () => {
    it('should parse simple header as string type', () => {
      const result = parseHeader('name')
      expect(result).toEqual({
        header: 'name',
        name: 'name',
        type: 'string',
        nullable: false,
      })
    })

    it('should trim whitespace', () => {
      const result = parseHeader('  email  ')
      expect(result.name).toBe('email')
    })
  })

  describe('explicit type suffix', () => {
    it('should parse :number suffix', () => {
      const result = parseHeader('age:number')
      expect(result).toEqual({
        header: 'age:number',
        name: 'age',
        type: 'number',
        nullable: false,
      })
    })

    it('should parse :boolean suffix', () => {
      const result = parseHeader('active:boolean')
      expect(result).toEqual({
        header: 'active:boolean',
        name: 'active',
        type: 'boolean',
        nullable: false,
      })
    })

    it('should parse :string suffix', () => {
      const result = parseHeader('description:string')
      expect(result).toEqual({
        header: 'description:string',
        name: 'description',
        type: 'string',
        nullable: false,
      })
    })

    it('should be case-insensitive for type', () => {
      const result = parseHeader('count:NUMBER')
      expect(result.type).toBe('number')
    })
  })

  describe('nullable suffix', () => {
    it('should parse ? suffix as nullable string', () => {
      const result = parseHeader('note?')
      expect(result).toEqual({
        header: 'note?',
        name: 'note',
        type: 'string',
        nullable: true,
      })
    })

    it('should combine nullable with explicit type', () => {
      const result = parseHeader('age:number?')
      expect(result).toEqual({
        header: 'age:number?',
        name: 'age',
        type: 'number',
        nullable: true,
      })
    })

    it('should handle nullable boolean', () => {
      const result = parseHeader('isVerified:boolean?')
      expect(result).toEqual({
        header: 'isVerified:boolean?',
        name: 'isVerified',
        type: 'boolean',
        nullable: true,
      })
    })
  })

  describe('identifier validation', () => {
    it('should accept valid identifiers', () => {
      expect(parseHeader('userName').name).toBe('userName')
      expect(parseHeader('user_name').name).toBe('user_name')
      expect(parseHeader('$price').name).toBe('$price')
      expect(parseHeader('_private').name).toBe('_private')
      expect(parseHeader('item1').name).toBe('item1')
    })

    it('should allow names that require quoting in generated types', () => {
      expect(parseHeader('user name')).toEqual({
        header: 'user name',
        name: 'user name',
        type: 'string',
        nullable: false,
      })
      expect(parseHeader('123abc').name).toBe('123abc')
      expect(parseHeader('user-name').name).toBe('user-name')
    })

    it('should allow non-ASCII names', () => {
      expect(parseHeader('名前').name).toBe('名前')
      expect(parseHeader('括弧（テスト）').name).toBe('括弧（テスト）')
      expect(parseHeader('複数行\nヘッダー').name).toBe('複数行\nヘッダー')
    })
  })

  describe('error cases', () => {
    it('should throw on empty header', () => {
      expect(() => parseHeader('')).toThrow(SchemaParseError)
      expect(() => parseHeader('   ')).toThrow(SchemaParseError)
    })

    it('should throw on invalid type suffix', () => {
      expect(() => parseHeader('age:int')).toThrow(SchemaParseError)
      expect(() => parseHeader('name:text')).toThrow(SchemaParseError)
    })

    it('should include original header in error', () => {
      try {
        parseHeader('invalid:xyz')
      } catch (error) {
        expect(error).toBeInstanceOf(SchemaParseError)
        expect((error as SchemaParseError).header).toBe('invalid:xyz')
      }
    })
  })
})

describe('parseHeaders', () => {
  it('should parse multiple headers', () => {
    const headers = ['id:number', 'name', 'email?', 'active:boolean']
    const result = parseHeaders(headers)

    expect(result).toHaveLength(4)
    expect(result[0]).toEqual({
      header: 'id:number',
      name: 'id',
      type: 'number',
      nullable: false,
    })
    expect(result[1]).toEqual({
      header: 'name',
      name: 'name',
      type: 'string',
      nullable: false,
    })
    expect(result[2]).toEqual({
      header: 'email?',
      name: 'email',
      type: 'string',
      nullable: true,
    })
    expect(result[3]).toEqual({
      header: 'active:boolean',
      name: 'active',
      type: 'boolean',
      nullable: false,
    })
  })

  it('should return empty array for empty input', () => {
    expect(parseHeaders([])).toEqual([])
  })
})
