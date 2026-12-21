import { describe, expect, it } from 'vitest'
import { AuthenticationError } from '../../core/errors/index.js'
import { resolvePullAuth } from '../options.js'

describe('resolvePullAuth', () => {
  it('should use credentials when provided', () => {
    expect(resolvePullAuth({ credentials: './service-account.json' })).toEqual({
      credentials: './service-account.json',
    })
  })

  it('should use and trim an explicit API key', () => {
    expect(resolvePullAuth({ apiKey: '  test-api-key  ' })).toEqual({
      apiKey: 'test-api-key',
    })
  })

  it('should reject both credentials and API key', () => {
    expect(() =>
      resolvePullAuth({ credentials: './service-account.json', apiKey: 'test-api-key' })
    ).toThrowError(new AuthenticationError('Provide either --credentials or --api-key, not both'))
  })

  it('should reject an empty explicit API key', () => {
    expect(() => resolvePullAuth({ apiKey: '' })).toThrowError(
      new AuthenticationError('API key must not be empty')
    )
    expect(() => resolvePullAuth({ apiKey: '   ' })).toThrowError(
      new AuthenticationError('API key must not be empty')
    )
  })

  it('should fall back to SORM_API_KEY when no flags are provided', () => {
    expect(resolvePullAuth({ envApiKey: '  env-api-key  ' })).toEqual({
      apiKey: 'env-api-key',
    })
  })

  it('should treat an empty or whitespace SORM_API_KEY as unset', () => {
    expect(() => resolvePullAuth({ envApiKey: '' })).toThrow(AuthenticationError)
    expect(() => resolvePullAuth({ envApiKey: '   ' })).toThrow(AuthenticationError)
  })

  it('should prefer an explicit API key over SORM_API_KEY', () => {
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

  it('should reject when no authentication option is provided', () => {
    expect(() => resolvePullAuth({})).toThrow(AuthenticationError)
  })
})
