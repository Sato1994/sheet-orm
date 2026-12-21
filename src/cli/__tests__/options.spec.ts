import { describe, expect, it } from 'vitest'
import { resolvePullAuth } from '../options.js'

describe('resolvePullAuth', () => {
  it('should use credentials when provided', () => {
    expect(resolvePullAuth({ credentials: './service-account.json' })).toEqual({
      credentials: './service-account.json',
    })
  })

  it('should use an explicit API key and prefer it over SORM_API_KEY', () => {
    expect(resolvePullAuth({ apiKey: 'flag-key', envApiKey: 'env-key' })).toEqual({
      apiKey: 'flag-key',
    })
  })

  it('should ignore SORM_API_KEY when credentials are provided', () => {
    expect(
      resolvePullAuth({ credentials: './service-account.json', envApiKey: 'env-key' })
    ).toEqual({
      credentials: './service-account.json',
    })
  })

  it('should pass through both explicit options so createSheetsAuth rejects them', () => {
    expect(resolvePullAuth({ credentials: './service-account.json', apiKey: 'flag-key' })).toEqual({
      credentials: './service-account.json',
      apiKey: 'flag-key',
    })
  })

  it('should fall back to a trimmed SORM_API_KEY when no flags are provided', () => {
    expect(resolvePullAuth({ envApiKey: '  env-api-key  ' })).toEqual({
      apiKey: 'env-api-key',
    })
  })

  it('should treat an empty or whitespace SORM_API_KEY as unset', () => {
    expect(resolvePullAuth({ envApiKey: '' })).toEqual({})
    expect(resolvePullAuth({ envApiKey: '   ' })).toEqual({})
    expect(resolvePullAuth({})).toEqual({})
  })
})
