import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { JWT } from 'google-auth-library'
import { afterEach, describe, expect, it } from 'vitest'
import { READONLY_SCOPES, createAuthClient, loadCredentials } from '../auth.js'
import { CredentialsError } from '../errors/index.js'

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
