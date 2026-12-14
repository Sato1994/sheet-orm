import * as fs from 'node:fs'
import * as path from 'node:path'
import { JWT } from 'google-auth-library'
import { CredentialsError } from './errors/index.js'
import type { ServiceAccountCredentials } from './types/index.js'

/**
 * Read-only scope used by the CLI and the runtime client
 */
export const READONLY_SCOPES = ['https://www.googleapis.com/auth/spreadsheets.readonly'] as const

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
    if (!source.client_email || !source.private_key) {
      throw new CredentialsError('<object>')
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

    if (!parsed.client_email || !parsed.private_key) {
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
