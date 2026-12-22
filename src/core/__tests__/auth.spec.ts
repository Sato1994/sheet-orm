import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { JWT } from 'google-auth-library'
import { afterEach, describe, expect, it } from 'vitest'
import {
  READONLY_SCOPES,
  WRITE_SCOPES,
  createAuthClient,
  createSheetsAuth,
  loadCredentials,
} from '../auth.js'
import { AuthenticationError, CredentialsError } from '../errors/index.js'

const tempDirs: string[] = []

function createTempCredentials(content: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheet-orm-auth-'))
  tempDirs.push(dir)
  const file = path.join(dir, 'service-account.json')
  fs.writeFileSync(file, content)
  return file
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('loadCredentials', () => {
  it('should load a valid credentials file', () => {
    const file = createTempCredentials(
      JSON.stringify({
        client_email: 'test@example.com',
        private_key: 'fake-key',
      })
    )

    expect(loadCredentials(file)).toEqual({
      client_email: 'test@example.com',
      private_key: 'fake-key',
    })
  })

  it('should accept a credentials object', () => {
    const credentials = {
      client_email: 'test@example.com',
      private_key: 'fake-key',
    }

    expect(loadCredentials(credentials)).toBe(credentials)
  })

  it('should throw for a missing file', () => {
    expect(() => loadCredentials('/nonexistent/service-account.json')).toThrow(CredentialsError)
  })

  it('should throw for invalid JSON', () => {
    const file = createTempCredentials('{ invalid json')
    expect(() => loadCredentials(file)).toThrow(CredentialsError)
  })

  it('should throw when required fields are missing', () => {
    const file = createTempCredentials(JSON.stringify({ client_email: 'test@example.com' }))
    expect(() => loadCredentials(file)).toThrow(CredentialsError)
  })

  it('should throw when an object is missing required fields', () => {
    expect(() => loadCredentials({ client_email: '', private_key: '' })).toThrow(CredentialsError)
  })

  it('should not include the private key in error messages', () => {
    try {
      loadCredentials({ client_email: '', private_key: 'super-secret-key' })
    } catch (error) {
      expect(error).toBeInstanceOf(CredentialsError)
      expect((error as Error).message).not.toContain('super-secret-key')
      expect((error as Error).message).toBe('Invalid credentials object')
    }
  })
})

describe('createAuthClient', () => {
  it('should use read-only scopes by default', () => {
    const client = createAuthClient({
      client_email: 'test@example.com',
      private_key: 'fake-key',
    })

    expect(client).toBeInstanceOf(JWT)
    expect(client.scopes).toEqual([...READONLY_SCOPES])
  })
})

describe('createSheetsAuth', () => {
  const credentials = {
    client_email: 'test@example.com',
    private_key: 'fake-key',
  }

  it('should resolve service account credentials', () => {
    const auth = createSheetsAuth({ credentials })

    expect(auth.type).toBe('serviceAccount')
    if (auth.type === 'serviceAccount') {
      expect(auth.client).toBeInstanceOf(JWT)
    }
  })

  it('should use read-only scopes by default', () => {
    const auth = createSheetsAuth({ credentials })

    expect(auth.type).toBe('serviceAccount')
    if (auth.type === 'serviceAccount') {
      expect(auth.client.scopes).toEqual([...READONLY_SCOPES])
    }
  })

  it('should use the requested scopes for service account authentication', () => {
    const auth = createSheetsAuth({ credentials }, { scopes: WRITE_SCOPES })

    expect(auth.type).toBe('serviceAccount')
    if (auth.type === 'serviceAccount') {
      expect(auth.client).toBeInstanceOf(JWT)
      expect(auth.client.scopes).toEqual([...WRITE_SCOPES])
    }
  })

  it('should not require scopes for API key authentication', () => {
    expect(createSheetsAuth({ apiKey: 'test-api-key' }, { scopes: WRITE_SCOPES })).toEqual({
      type: 'apiKey',
      apiKey: 'test-api-key',
    })
  })

  it('should load service account credentials from a file', () => {
    const file = createTempCredentials(
      JSON.stringify({
        client_email: 'test@example.com',
        private_key: 'fake-key',
      })
    )

    const auth = createSheetsAuth({ credentials: file })

    expect(auth.type).toBe('serviceAccount')
  })

  it('should resolve and trim an API key', () => {
    expect(createSheetsAuth({ apiKey: '  test-api-key  ' })).toEqual({
      type: 'apiKey',
      apiKey: 'test-api-key',
    })
  })

  it('should reject when both credentials and apiKey are provided', () => {
    expect(() => createSheetsAuth({ credentials, apiKey: 'super-secret-api-key' })).toThrowError(
      new AuthenticationError('Provide either credentials or apiKey, not both')
    )
  })

  it('should reject when neither credentials nor apiKey is provided', () => {
    expect(() => createSheetsAuth({})).toThrowError(
      new AuthenticationError('Provide either credentials or apiKey')
    )
  })

  it('should reject an empty or whitespace API key', () => {
    expect(() => createSheetsAuth({ apiKey: '' })).toThrowError(
      new AuthenticationError('API key must not be empty')
    )
    expect(() => createSheetsAuth({ apiKey: '   ' })).toThrowError(
      new AuthenticationError('API key must not be empty')
    )
  })

  it('should reject an empty credentials path', () => {
    expect(() => createSheetsAuth({ credentials: '' })).toThrowError(CredentialsError)
    expect(() => createSheetsAuth({ credentials: '   ' })).toThrowError(CredentialsError)
  })

  it('should not include secrets in error messages', () => {
    try {
      createSheetsAuth({ credentials, apiKey: 'super-secret-api-key' })
    } catch (error) {
      expect(error).toBeInstanceOf(AuthenticationError)
      expect((error as Error).message).not.toContain('super-secret-api-key')
      expect((error as Error).message).not.toContain('fake-key')
    }
  })
})
