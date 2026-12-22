import { describe, expect, it } from 'vitest'
import {
  InvalidQueryError,
  InvalidWriteError,
  SchemaMismatchError,
} from '../../core/errors/index.js'
import type { SheetManifest } from '../types.js'
import {
  buildCreateRowValues,
  buildUpdateCells,
  serializeWriteValue,
  validateCreateData,
  validateNonEmptyWhere,
  validateUpdateData,
} from '../write.js'

const manifest = {
  sheetName: 'users',
  columns: {
    id: { header: 'id:number', type: 'number', nullable: false },
    name: { header: 'name', type: 'string', nullable: false },
    email: { header: 'email?', type: 'string', nullable: true },
    active: { header: 'active:boolean', type: 'boolean', nullable: false },
    score: { header: 'score:number?', type: 'number', nullable: true },
  },
} as const satisfies SheetManifest

const allowedFields = Object.keys(manifest.columns)

describe('validateCreateData', () => {
  it('should normalize omitted nullable fields and empty nullable strings to null', () => {
    const data = validateCreateData({ id: 1, name: '', email: '', active: false }, manifest)

    expect(data).toEqual({
      id: 1,
      name: '',
      email: null,
      active: false,
      score: null,
    })
  })

  it('should treat whitespace-only strings as empty like reads', () => {
    const data = validateCreateData({ id: 1, name: '   ', email: '   ', active: false }, manifest)

    expect(data).toEqual({
      id: 1,
      name: '',
      email: null,
      active: false,
      score: null,
    })
  })

  it('should accept explicit null for nullable fields', () => {
    const data = validateCreateData(
      { id: 1, name: 'Alice', email: null, active: true, score: null },
      manifest
    )

    expect(data).toEqual({
      id: 1,
      name: 'Alice',
      email: null,
      active: true,
      score: null,
    })
  })

  it('should reject missing required fields', () => {
    expect(() => validateCreateData({ id: 1, active: true }, manifest)).toThrowError(
      new InvalidWriteError('Missing required field "name" in create data', 'name', 'users')
    )
  })

  it('should include field and sheet name on validation errors', () => {
    const error = (() => {
      try {
        validateCreateData({ id: 1, active: true }, manifest)
      } catch (caught) {
        return caught
      }
      return undefined
    })()

    expect(error).toMatchObject({
      name: 'InvalidWriteError',
      field: 'name',
      sheetName: 'users',
    })
  })

  it('should reject unknown fields', () => {
    expect(() =>
      validateCreateData({ id: 1, name: 'Alice', active: true, unknown: 'value' }, manifest)
    ).toThrowError(
      new InvalidWriteError('Unknown field "unknown" in write data', 'unknown', 'users')
    )
  })

  it('should reject non-object data', () => {
    expect(() => validateCreateData(null, manifest)).toThrow(InvalidWriteError)
    expect(() => validateCreateData([], manifest)).toThrow(InvalidWriteError)
  })

  it('should reject non-plain objects such as Date and Map', () => {
    const nullableOnlyManifest = {
      sheetName: 'notes',
      columns: {
        note: { header: 'note?', type: 'string', nullable: true },
      },
    } as const satisfies SheetManifest

    expect(() => validateCreateData(new Date(), nullableOnlyManifest)).toThrow(InvalidWriteError)
    expect(() => validateCreateData(new Map(), nullableOnlyManifest)).toThrow(InvalidWriteError)
    expect(() => validateUpdateData(new Date(), nullableOnlyManifest)).toThrow(InvalidWriteError)
  })

  it('should reject invalid value types without coercing them', () => {
    expect(() => validateCreateData({ id: '1', name: 'Alice', active: true }, manifest)).toThrow(
      InvalidWriteError
    )
    expect(() =>
      validateCreateData({ id: Number.NaN, name: 'Alice', active: true }, manifest)
    ).toThrow(InvalidWriteError)
    expect(() =>
      validateCreateData({ id: Number.POSITIVE_INFINITY, name: 'Alice', active: true }, manifest)
    ).toThrow(InvalidWriteError)
    expect(() => validateCreateData({ id: 1, name: 'Alice', active: 'true' }, manifest)).toThrow(
      InvalidWriteError
    )
    expect(() => validateCreateData({ id: 1, name: 123, active: true }, manifest)).toThrow(
      InvalidWriteError
    )
  })

  it('should reject null for non-nullable fields', () => {
    expect(() => validateCreateData({ id: null, name: 'Alice', active: true }, manifest)).toThrow(
      InvalidWriteError
    )
  })

  it('should reject invalid values for nullable fields', () => {
    expect(() =>
      validateCreateData({ id: 1, name: 'Alice', email: 123, active: true }, manifest)
    ).toThrow(InvalidWriteError)
    expect(() =>
      validateCreateData({ id: 1, name: 'Alice', active: true, score: '10' }, manifest)
    ).toThrow(InvalidWriteError)
  })
})

describe('validateUpdateData', () => {
  it('should accept a partial update and normalize null values', () => {
    const data = validateUpdateData({ email: '', score: null, active: false }, manifest)

    expect(data).toEqual({
      email: null,
      score: null,
      active: false,
    })
  })

  it('should normalize whitespace-only nullable strings to null', () => {
    expect(validateUpdateData({ email: '   ', name: '  Alice  ' }, manifest)).toEqual({
      email: null,
      name: '  Alice  ',
    })
  })

  it('should treat undefined properties as omitted', () => {
    expect(validateUpdateData({ email: undefined, name: 'Alice' }, manifest)).toEqual({
      name: 'Alice',
    })
  })

  it('should reject an empty update', () => {
    expect(() => validateUpdateData({}, manifest)).toThrowError(
      new InvalidWriteError('Update data must include at least one field', 'data', 'users')
    )
    expect(() => validateUpdateData({ email: undefined }, manifest)).toThrowError(
      new InvalidWriteError('Update data must include at least one field', 'data', 'users')
    )
  })

  it('should reject unknown fields even when their value is undefined', () => {
    expect(() => validateUpdateData({ unknown: undefined }, manifest)).toThrowError(
      InvalidWriteError
    )
  })

  it('should reject null for non-nullable fields and invalid types', () => {
    expect(() => validateUpdateData({ name: null }, manifest)).toThrow(InvalidWriteError)
    expect(() => validateUpdateData({ id: '2' }, manifest)).toThrow(InvalidWriteError)
    expect(() => validateUpdateData({ active: 1 }, manifest)).toThrow(InvalidWriteError)
  })
})

describe('validateNonEmptyWhere', () => {
  it('should require where', () => {
    expect(() => validateNonEmptyWhere(undefined, allowedFields)).toThrowError(
      new InvalidQueryError('where is required for update and delete', 'where')
    )
  })

  it('should reject empty where clauses', () => {
    expect(() => validateNonEmptyWhere({}, allowedFields)).toThrow(InvalidQueryError)
    expect(() => validateNonEmptyWhere({ name: undefined }, allowedFields)).toThrow(
      InvalidQueryError
    )
    expect(() => validateNonEmptyWhere({ name: {} }, allowedFields)).toThrow(InvalidQueryError)
    expect(() => validateNonEmptyWhere({ name: { equals: undefined } }, allowedFields)).toThrow(
      InvalidQueryError
    )
  })

  it('should reject empty logical groups and empty nested clauses', () => {
    expect(() => validateNonEmptyWhere({ AND: [] }, allowedFields)).toThrow(InvalidQueryError)
    expect(() => validateNonEmptyWhere({ OR: [] }, allowedFields)).toThrow(InvalidQueryError)
    expect(() => validateNonEmptyWhere({ name: 'Alice', OR: [] }, allowedFields)).toThrow(
      InvalidQueryError
    )
    expect(() => validateNonEmptyWhere({ name: 'Alice', AND: [] }, allowedFields)).toThrow(
      InvalidQueryError
    )
    expect(() => validateNonEmptyWhere({ OR: [{}] }, allowedFields)).toThrow(InvalidQueryError)
    expect(() => validateNonEmptyWhere({ OR: [{ name: 'Alice' }, {}] }, allowedFields)).toThrow(
      InvalidQueryError
    )
    expect(() => validateNonEmptyWhere({ AND: [{ OR: [{}] }] }, allowedFields)).toThrow(
      InvalidQueryError
    )
  })

  it('should accept valid where clauses including nested groups', () => {
    expect(() =>
      validateNonEmptyWhere({ name: 'Alice', active: true }, allowedFields)
    ).not.toThrow()
    expect(() =>
      validateNonEmptyWhere(
        { AND: [{ name: { contains: 'A' } }, { OR: [{ id: 1 }, { id: 2 }] }] },
        allowedFields
      )
    ).not.toThrow()
  })

  it('should reject unknown fields and invalid operators', () => {
    expect(() => validateNonEmptyWhere({ unknown: 1 }, allowedFields)).toThrow(InvalidQueryError)
    expect(() => validateNonEmptyWhere({ name: { unknownOperator: 1 } }, allowedFields)).toThrow(
      InvalidQueryError
    )
  })
})

describe('serialization and cell mapping', () => {
  it('should serialize null as an empty string and preserve other values', () => {
    expect(serializeWriteValue(null)).toBe('')
    expect(serializeWriteValue('')).toBe('')
    expect(serializeWriteValue('Alice')).toBe('Alice')
    expect(serializeWriteValue(0)).toBe(0)
    expect(serializeWriteValue(false)).toBe(false)
  })

  it('should build create rows in sheet header order, including extra columns', () => {
    const headers = ['extra', 'email?', 'active:boolean', 'id:number', 'name', 'score:number?']
    const data = validateCreateData({ id: 4, name: 'Dave', active: true }, manifest)

    expect(buildCreateRowValues(headers, manifest, data)).toEqual(['', '', true, 4, 'Dave', ''])
  })

  it('should build update cells using sheet header indexes', () => {
    const headers = ['extra', 'email?', 'active:boolean', 'id:number', 'name', 'score:number?']
    const data = validateUpdateData({ email: null, active: false }, manifest)

    expect(buildUpdateCells(7, headers, manifest, data)).toEqual([
      { rowNumber: 7, columnIndex: 1, value: '' },
      { rowNumber: 7, columnIndex: 2, value: false },
    ])
  })

  it('should throw SchemaMismatchError when a header is missing', () => {
    const headers = ['id:number', 'name']

    expect(() =>
      buildCreateRowValues(headers, manifest, {
        id: 1,
        name: 'Alice',
        email: null,
        active: true,
        score: null,
      })
    ).toThrow(SchemaMismatchError)
    expect(() =>
      buildUpdateCells(2, headers, manifest, {
        active: true,
      })
    ).toThrow(SchemaMismatchError)
  })

  it('should map non-ASCII and quoted headers', () => {
    const specialSchema = {
      sheetName: '日本語シート',
      columns: {
        名前: { header: '名前', type: 'string', nullable: false },
        'a(b)': { header: 'a(b):number?', type: 'number', nullable: true },
      },
    } satisfies SheetManifest
    const headers = ['a(b):number?', '名前']
    const data = validateCreateData({ 名前: '太郎' }, specialSchema)

    expect(buildCreateRowValues(headers, specialSchema, data)).toEqual(['', '太郎'])
    expect(buildUpdateCells(3, headers, specialSchema, { 'a(b)': 5 })).toEqual([
      { rowNumber: 3, columnIndex: 0, value: 5 },
    ])
  })
})
