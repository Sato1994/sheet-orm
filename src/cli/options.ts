import { AuthenticationError } from '../core/errors/index.js'

export interface ResolvePullAuthOptions {
  credentials?: string
  apiKey?: string
  envApiKey?: string
}

export type PullAuthOptions = { credentials: string } | { apiKey: string }

/**
 * Resolve CLI authentication options into either credentials or an API key.
 *
 * Explicit flags take precedence over SORM_API_KEY. When --credentials is
 * provided, SORM_API_KEY is ignored.
 */
export function resolvePullAuth(options: ResolvePullAuthOptions): PullAuthOptions {
  const hasCredentials = options.credentials !== undefined
  const hasApiKey = options.apiKey !== undefined

  if (hasCredentials && hasApiKey) {
    throw new AuthenticationError('Provide either --credentials or --api-key, not both')
  }

  if (hasApiKey) {
    const apiKey = options.apiKey?.trim() ?? ''
    if (!apiKey) {
      throw new AuthenticationError('API key must not be empty')
    }
    return { apiKey }
  }

  if (hasCredentials) {
    return { credentials: options.credentials as string }
  }

  const envApiKey = options.envApiKey?.trim() ?? ''
  if (envApiKey) {
    return { apiKey: envApiKey }
  }

  throw new AuthenticationError('Provide either --credentials or --api-key (or set SORM_API_KEY)')
}
