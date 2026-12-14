import { describe, expect, it } from 'vitest'
import { CellConversionError } from '../../core/errors/index.js'
import { convertCell } from '../converter.js'
import type { ColumnManifest } from '../types.js'

const stringColumn: ColumnManifest = {
  header: 'name',
  type: 'string',
  nullable: false,
}

const nullableStringColumn: ColumnManifest = {
  header: 'note?',
  type: 'string',
  nullable: true,
}

const numberColumn: ColumnManifest = {
  header: 'score:number',
  type: 'number',
  nullable: false,
}

const nullableNumberColumn: ColumnManifest = {
  header: 'score:number?',
  type: 'number',
  nullable: true,
}

const booleanColumn: ColumnManifest = {
  header: 'active:boolean',
  type: 'boolean',
  nullable: false,
}

const nullableBooleanColumn: ColumnManifest = {
  header: 'active:boolean?',
  type: 'boolean',
  nullable: true,
}

describe('convertCell', () => {
  describe('string', () => {
    it('should return the raw string', () => {
      expect(convertCell('hello', stringColumn, 'users', 'name')).toBe('hello')
    })

    it('should return an empty string for a non-nullable empty cell', () => {
      expect(convertCell('', stringColumn, 'users', 'name')).toBe('')
    })

    it('should return null for a nullable empty cell', () => {
      expect(convertCell('', nullableStringColumn, 'users', 'note')).toBeNull()
      expect(convertCell(undefined, nullableStringColumn, 'users', 'note')).toBeNull()
    })

    it('should preserve surrounding whitespace for non-empty strings', () => {
      expect(convertCell('  hello  ', stringColumn, 'users', 'name')).toBe('  hello  ')
    })
  })

  describe('number', () => {
    it('should convert numeric strings', () => {
      expect(convertCell('42', numberColumn, 'users', 'score')).toBe(42)
      expect(convertCell('-1.5', numberColumn, 'users', 'score')).toBe(-1.5)
      expect(convertCell('1e3', numberColumn, 'users', 'score')).toBe(1000)
    })

    it('should return null for a nullable empty cell', () => {
      expect(convertCell('', nullableNumberColumn, 'users', 'score')).toBeNull()
    })

    it('should throw for a non-nullable empty cell', () => {
      expect(() => convertCell('', numberColumn, 'users', 'score')).toThrow(CellConversionError)
    })

    it('should throw for a non-numeric value', () => {
      expect(() => convertCell('abc', numberColumn, 'users', 'score')).toThrow(CellConversionError)
      expect(() => convertCell('Infinity', numberColumn, 'users', 'score')).toThrow(
        CellConversionError
      )
    })
  })

  describe('boolean', () => {
    it('should convert true and false case-insensitively', () => {
      expect(convertCell('true', booleanColumn, 'users', 'active')).toBe(true)
      expect(convertCell('FALSE', booleanColumn, 'users', 'active')).toBe(false)
      expect(convertCell(' True ', booleanColumn, 'users', 'active')).toBe(true)
    })

    it('should return null for a nullable empty cell', () => {
      expect(convertCell('', nullableBooleanColumn, 'users', 'active')).toBeNull()
    })

    it('should throw for a non-nullable empty cell', () => {
      expect(() => convertCell('', booleanColumn, 'users', 'active')).toThrow(CellConversionError)
    })

    it('should throw for an invalid boolean value', () => {
      expect(() => convertCell('yes', booleanColumn, 'users', 'active')).toThrow(
        CellConversionError
      )
      expect(() => convertCell('1', booleanColumn, 'users', 'active')).toThrow(CellConversionError)
    })
  })
})
