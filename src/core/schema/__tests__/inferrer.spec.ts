import { describe, expect, it } from 'vitest'
import { hasNullValues, inferType, inferTypeWithNullability } from '../inferrer.js'

describe('inferType', () => {
  describe('number inference', () => {
    it('should infer number for integer values', () => {
      expect(inferType(['1', '2', '3', '4', '5'])).toBe('number')
    })

    it('should infer number for decimal values', () => {
      expect(inferType(['1.5', '2.7', '3.14'])).toBe('number')
    })

    it('should infer number for negative values', () => {
      expect(inferType(['-1', '-2.5', '3'])).toBe('number')
    })

    it('should infer number for scientific notation', () => {
      expect(inferType(['1e10', '2.5e-3'])).toBe('number')
    })

    it('should infer number when some values are empty', () => {
      expect(inferType(['1', '', '2', '  ', '3'])).toBe('number')
    })

    it('should infer number from native numbers', () => {
      expect(inferType([1, 2.5, -3])).toBe('number')
    })
  })

  describe('boolean inference', () => {
    it('should infer boolean for true/false values', () => {
      expect(inferType(['true', 'false', 'true'])).toBe('boolean')
    })

    it('should be case-insensitive for boolean', () => {
      expect(inferType(['TRUE', 'FALSE', 'True', 'False'])).toBe('boolean')
    })

    it('should infer boolean when some values are empty', () => {
      expect(inferType(['true', '', 'false', '  '])).toBe('boolean')
    })

    it('should infer boolean from native booleans', () => {
      expect(inferType([true, false, true])).toBe('boolean')
    })
  })

  describe('string inference', () => {
    it('should infer string for text values', () => {
      expect(inferType(['hello', 'world'])).toBe('string')
    })

    it('should infer string for mixed values', () => {
      expect(inferType(['1', 'two', '3'])).toBe('string')
    })

    it('should infer string for boolean-like but mixed', () => {
      expect(inferType(['true', 'yes', 'false'])).toBe('string')
    })

    it('should default to string for empty array', () => {
      expect(inferType([])).toBe('string')
    })

    it('should default to string for all empty values', () => {
      expect(inferType(['', '  ', ''])).toBe('string')
    })
  })

  describe('sample size', () => {
    it('should only analyze up to sample size', () => {
      const values = Array(200).fill('1')
      values[150] = 'text' // This should be ignored with sample size 100
      expect(inferType(values, 100)).toBe('number')
    })

    it('should respect custom sample size', () => {
      const values = ['1', '2', 'text', '4', '5']
      expect(inferType(values, 2)).toBe('number') // Only looks at first 2
      expect(inferType(values, 3)).toBe('string') // Includes 'text'
    })
  })
})

describe('hasNullValues', () => {
  it('should return true if any value is empty string', () => {
    expect(hasNullValues(['a', '', 'b'])).toBe(true)
  })

  it('should return true if any value is whitespace only', () => {
    expect(hasNullValues(['a', '   ', 'b'])).toBe(true)
  })

  it('should return false if all values are non-empty', () => {
    expect(hasNullValues(['a', 'b', 'c'])).toBe(false)
  })

  it('should return false for empty array', () => {
    expect(hasNullValues([])).toBe(false)
  })

  it('should respect sample size', () => {
    const values = ['a', 'b', '', 'd'] // empty at index 2
    expect(hasNullValues(values, 2)).toBe(false) // Only checks first 2
    expect(hasNullValues(values, 3)).toBe(true) // Includes empty
  })
})

describe('inferTypeWithNullability', () => {
  it('should return both type and nullable flag', () => {
    const result = inferTypeWithNullability(['1', '2', '', '4'])
    expect(result).toEqual({
      type: 'number',
      nullable: true,
    })
  })

  it('should return non-nullable for complete data', () => {
    const result = inferTypeWithNullability(['true', 'false', 'true'])
    expect(result).toEqual({
      type: 'boolean',
      nullable: false,
    })
  })

  it('should detect nullability beyond the inference sample', () => {
    const values = [...Array(100).fill(1), '']
    const result = inferTypeWithNullability(values)

    expect(result).toEqual({
      type: 'number',
      nullable: true,
    })
  })
})
