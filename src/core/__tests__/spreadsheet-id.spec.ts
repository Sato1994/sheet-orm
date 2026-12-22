import { describe, expect, it } from 'vitest'
import { InvalidSpreadsheetIdError } from '../errors/index.js'
import { resolveSpreadsheetId } from '../spreadsheet-id.js'

describe('resolveSpreadsheetId', () => {
  it('should return a raw spreadsheet ID', () => {
    expect(resolveSpreadsheetId('1Abc_def-123')).toBe('1Abc_def-123')
  })

  it('should trim surrounding whitespace', () => {
    expect(resolveSpreadsheetId('  1Abc_def-123  ')).toBe('1Abc_def-123')
  })

  it('should extract an ID from a standard URL', () => {
    expect(resolveSpreadsheetId('https://docs.google.com/spreadsheets/d/1Abc_def-123/edit')).toBe(
      '1Abc_def-123'
    )
  })

  it('should extract an ID from a user-scoped URL', () => {
    expect(
      resolveSpreadsheetId('https://docs.google.com/spreadsheets/u/0/d/1Abc_def-123/edit')
    ).toBe('1Abc_def-123')
  })

  it('should ignore query strings, hashes, and trailing paths', () => {
    expect(
      resolveSpreadsheetId('https://docs.google.com/spreadsheets/d/1Abc_def-123/edit?gid=0#gid=0')
    ).toBe('1Abc_def-123')
    expect(resolveSpreadsheetId('https://docs.google.com/spreadsheets/d/1Abc_def-123/')).toBe(
      '1Abc_def-123'
    )
  })

  it('should accept a URL without a scheme', () => {
    expect(resolveSpreadsheetId('docs.google.com/spreadsheets/d/1Abc_def-123/edit')).toBe(
      '1Abc_def-123'
    )
  })

  it('should reject empty or invalid raw IDs', () => {
    expect(() => resolveSpreadsheetId('')).toThrow(InvalidSpreadsheetIdError)
    expect(() => resolveSpreadsheetId('   ')).toThrow(InvalidSpreadsheetIdError)
    expect(() => resolveSpreadsheetId('not a valid id')).toThrow(InvalidSpreadsheetIdError)
  })

  it('should reject non-string input', () => {
    expect(() => resolveSpreadsheetId(undefined as never)).toThrow(InvalidSpreadsheetIdError)
    expect(() => resolveSpreadsheetId(null as never)).toThrow(InvalidSpreadsheetIdError)
  })

  it('should reject URLs from other hosts', () => {
    expect(() =>
      resolveSpreadsheetId('https://example.com/spreadsheets/d/1Abc_def-123/edit')
    ).toThrow(InvalidSpreadsheetIdError)
  })

  it('should reject published sheet URLs', () => {
    expect(() =>
      resolveSpreadsheetId('https://docs.google.com/spreadsheets/d/e/2PACX-1vSomething/pubhtml')
    ).toThrow(InvalidSpreadsheetIdError)
    expect(() =>
      resolveSpreadsheetId('https://docs.google.com/spreadsheets/u/0/d/e/2PACX-1vSomething/pubhtml')
    ).toThrow(InvalidSpreadsheetIdError)
  })

  it('should not echo the input in error messages', () => {
    const input = 'https://example.com/secret-token'
    try {
      resolveSpreadsheetId(input)
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidSpreadsheetIdError)
      expect((error as Error).message).not.toContain('secret-token')
    }
  })
})
