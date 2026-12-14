import { describe, expect, it } from 'vitest'
import { InvalidQueryError } from '../../core/errors/index.js'
import {
  applyLimitOffset,
  applyOrderBy,
  applyWhere,
  matchesWhere,
  validateQuery,
} from '../query.js'
import type { FindManyQuery, Where } from '../types.js'

interface Row {
  id: number
  name: string
  score: number | null
  active: boolean
  note: string | null
}

const rows: Row[] = [
  { id: 1, name: 'alpha', score: 10, active: true, note: null },
  { id: 2, name: 'beta', score: 20, active: false, note: 'x' },
  { id: 3, name: 'gamma', score: null, active: true, note: null },
]

describe('matchesWhere', () => {
  it('should match equality conditions', () => {
    expect(matchesWhere(rows[0], { id: 1 })).toBe(true)
    expect(matchesWhere(rows[0], { id: 2 })).toBe(false)
  })

  it('should match null conditions', () => {
    expect(matchesWhere(rows[0], { note: null })).toBe(true)
    expect(matchesWhere(rows[1], { note: null })).toBe(false)
  })

  it('should match not, in, and notIn', () => {
    expect(matchesWhere(rows[0], { id: { not: 2 } })).toBe(true)
    expect(matchesWhere(rows[0], { id: { in: [1, 2] } })).toBe(true)
    expect(matchesWhere(rows[0], { id: { notIn: [1, 2] } })).toBe(false)
  })

  it('should match range conditions and exclude null', () => {
    expect(matchesWhere(rows[1], { score: { gte: 20 } })).toBe(true)
    expect(matchesWhere(rows[2], { score: { gte: 10 } })).toBe(false)
    expect(matchesWhere(rows[2], { score: { lt: 100 } })).toBe(false)
  })

  it('should match contains for strings', () => {
    expect(matchesWhere(rows[2], { name: { contains: 'mm' } })).toBe(true)
    expect(matchesWhere(rows[0], { name: { contains: 'mm' } })).toBe(false)
  })

  it('should combine operators with AND', () => {
    expect(matchesWhere(rows[1], { score: { gte: 10, lt: 30 } })).toBe(true)
    expect(matchesWhere(rows[1], { score: { gt: 20, lt: 30 } })).toBe(false)
  })

  it('should support AND and OR clauses', () => {
    const where: Where<Row> = {
      OR: [{ id: 1 }, { id: 3 }],
      AND: [{ active: true }],
    }

    expect(matchesWhere(rows[0], where)).toBe(true)
    expect(matchesWhere(rows[1], where)).toBe(false)
    expect(matchesWhere(rows[2], where)).toBe(true)
  })

  it('should throw for an invalid AND clause', () => {
    const where = { AND: 'invalid' } as unknown as Where<Row>
    expect(() => matchesWhere(rows[0], where)).toThrow(InvalidQueryError)
  })
})

describe('applyWhere', () => {
  it('should filter rows', () => {
    expect(applyWhere(rows, { active: true }).map((row) => row.id)).toEqual([1, 3])
  })

  it('should return the original rows when where is undefined', () => {
    expect(applyWhere(rows, undefined)).toBe(rows)
  })
})

describe('applyOrderBy', () => {
  it('should sort by a single field', () => {
    const sorted = applyOrderBy(rows, { score: 'desc' })
    expect(sorted.map((row) => row.id)).toEqual([2, 1, 3])
  })

  it('should always place null last', () => {
    expect(applyOrderBy(rows, { score: 'asc' }).map((row) => row.id)).toEqual([1, 2, 3])
    expect(applyOrderBy(rows, { score: 'desc' }).map((row) => row.id)).toEqual([2, 1, 3])
  })

  it('should support multiple sort keys', () => {
    const sorted = applyOrderBy(rows, [{ active: 'desc' }, { name: 'desc' }])
    expect(sorted.map((row) => row.id)).toEqual([3, 1, 2])
  })
})

describe('applyLimitOffset', () => {
  it('should apply offset and limit', () => {
    expect(applyLimitOffset(rows, 1, 1).map((row) => row.id)).toEqual([2])
  })

  it('should apply offset without limit', () => {
    expect(applyLimitOffset(rows, undefined, 1).map((row) => row.id)).toEqual([2, 3])
  })
})

describe('validateQuery', () => {
  const allowedFields = ['id', 'name', 'score', 'active', 'note']

  it('should accept a valid query', () => {
    const query: FindManyQuery<Row> = {
      where: { id: { in: [1, 2] }, OR: [{ active: true }] },
      orderBy: [{ score: 'desc' }],
      limit: 10,
      offset: 0,
    }

    expect(() => validateQuery(query, allowedFields)).not.toThrow()
  })

  it('should reject an unknown field', () => {
    expect(() => validateQuery({ where: { unknown: 1 } as never }, allowedFields)).toThrow(
      InvalidQueryError
    )
  })

  it('should reject an unknown operator', () => {
    expect(() =>
      validateQuery({ where: { id: { unknown: 1 } } as unknown as Where<Row> }, allowedFields)
    ).toThrow(InvalidQueryError)
  })

  it('should reject invalid limit and offset', () => {
    expect(() => validateQuery({ limit: -1 }, allowedFields)).toThrow(InvalidQueryError)
    expect(() => validateQuery({ offset: 1.5 }, allowedFields)).toThrow(InvalidQueryError)
  })

  it('should reject an unknown orderBy field', () => {
    expect(() => validateQuery({ orderBy: { unknown: 'asc' } as never }, allowedFields)).toThrow(
      InvalidQueryError
    )
  })

  it('should reject invalid operator operands', () => {
    expect(() =>
      validateQuery({ where: { id: { in: 5 } } as unknown as Where<Row> }, allowedFields)
    ).toThrow(InvalidQueryError)
    expect(() =>
      validateQuery({ where: { name: { contains: 5 } } as unknown as Where<Row> }, allowedFields)
    ).toThrow(InvalidQueryError)
    expect(() =>
      validateQuery({ where: { score: { gte: true } } as unknown as Where<Row> }, allowedFields)
    ).toThrow(InvalidQueryError)
  })

  it('should reject non-object where and orderBy values', () => {
    expect(() => validateQuery({ where: 'invalid' as never }, allowedFields)).toThrow(
      InvalidQueryError
    )
    expect(() => validateQuery({ orderBy: 'invalid' as never }, allowedFields)).toThrow(
      InvalidQueryError
    )
  })

  it('should reject direct arrays instead of in/notIn', () => {
    expect(() =>
      validateQuery({ where: { id: [1, 2] } as unknown as Where<Row> }, allowedFields)
    ).toThrow(InvalidQueryError)
  })

  it('should reject unknown query options', () => {
    expect(() => validateQuery({ unknown: true } as never, allowedFields)).toThrow(
      InvalidQueryError
    )
  })
})
