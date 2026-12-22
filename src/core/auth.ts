import * as fs from 'node:fs'
import * as path from 'node:path'
import { JWT } from 'google-auth-library'
import { AuthenticationError, CredentialsError } from './errors/index.js'
import type { ServiceAccountCredentials } from './types/index.js'

/**
 * Read-only scope used by the CLI and as the default for createSheetsAuth
 */
export const READONLY_SCOPES = ['https://www.googleapis.com/auth/spreadsheets.readonly'] as const

/**
 * Read/write scope used by the runtime client so it can perform write operations
 */
export const WRITE_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const

/**
 * Resolved authentication for Google Sheets access
 */
export type SheetsAuth =
  | { type: 'serviceAccount'; client: JWT }
  | { type: 'apiKey'; apiKey: string }

/**
 * Authentication options accepted by createSheetsAuth
 */
export interface SheetsAuthOptions {
  credentials?: string | ServiceAccountCredentials
  apiKey?: string
}

/**
 * Additional options for resolving authentication
 */
export interface CreateSheetsAuthOptions {
  /** OAuth scopes requested for service account authentication */
  scopes?: readonly string[]
}

/**
 * Load and validate service account credentials.
 *
 * Accepts either a path to a JSON file or an already parsed object.
 *
 * @param source - Credentials file path or service account credentials object
 * @returns Validated service account credentials
 * @throws CredentialsError if the file is missing, invalid, or incomplete
 */
export function loadCredentials(
  source: string | ServiceAccountCredentials
): ServiceAccountCredentials {
  if (typeof source !== 'string') {
    if (
      typeof source.client_email !== 'string' ||
      source.client_email.length === 0 ||
      typeof source.private_key !== 'string' ||
      source.private_key.length === 0
    ) {
      throw new CredentialsError('credentials object', undefined, 'Invalid credentials object')
    }
    return source
  }

  const absolutePath = path.resolve(source)

  if (!fs.existsSync(absolutePath)) {
    throw new CredentialsError(source)
  }

  try {
    const content = fs.readFileSync(absolutePath, 'utf-8')
    const parsed = JSON.parse(content) as Partial<ServiceAccountCredentials>

    if (
      typeof parsed.client_email !== 'string' ||
      parsed.client_email.length === 0 ||
      typeof parsed.private_key !== 'string' ||
      parsed.private_key.length === 0
    ) {
      throw new CredentialsError(source)
    }

    return {
      client_email: parsed.client_email,
      private_key: parsed.private_key,
    }
  } catch (error) {
    if (error instanceof CredentialsError) {
      throw error
    }
    throw new CredentialsError(source, error as Error)
  }
}

/**
 * Create an authenticated JWT client for Google APIs
 *
 * @param credentials - Service account credentials
 * @param scopes - OAuth scopes to request
 * @returns Authenticated JWT client
 */
export function createAuthClient(
  credentials: ServiceAccountCredentials,
  scopes: readonly string[] = READONLY_SCOPES
): JWT {
  return new JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: [...scopes],
  })
}

/**
 * Convert resolved authentication into the shape accepted by google-spreadsheet.
 */
export function toGoogleAuth(auth: SheetsAuth): { apiKey: string } | JWT {
  return auth.type === 'apiKey' ? { apiKey: auth.apiKey } : auth.client
}

/**
 * Resolve either service account credentials or an API key into a
 * discriminated authentication value.
 *
 * @param options - Service account credentials or API key
 * @returns Resolved authentication
 * @throws AuthenticationError if neither or both are provided, or the API key is empty
 * @throws CredentialsError if the credentials are invalid
 */
export function createSheetsAuth(
  options: SheetsAuthOptions,
  resolveOptions: CreateSheetsAuthOptions = {}
): SheetsAuth {
  const hasCredentials = options.credentials !== undefined
  const hasApiKey = options.apiKey !== undefined

  if (hasCredentials && hasApiKey) {
    throw new AuthenticationError('Provide either credentials or apiKey, not both')
  }

  if (!hasCredentials && !hasApiKey) {
    throw new AuthenticationError('Provide either credentials or apiKey')
  }

  if (hasApiKey) {
    const apiKey = options.apiKey?.trim() ?? ''
    if (!apiKey) {
      throw new AuthenticationError('API key must not be empty')
    }
    return { type: 'apiKey', apiKey }
  }

  const credentials = options.credentials
  if (typeof credentials === 'string' && credentials.trim() === '') {
    throw new CredentialsError('credentials', undefined, 'Credentials path must not be empty')
  }

  return {
    type: 'serviceAccount',
    client: createAuthClient(
      loadCredentials(credentials as string | ServiceAccountCredentials),
      resolveOptions.scopes ?? READONLY_SCOPES
    ),
  }
}
