import * as fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { VERSION } from '../index.js'

describe('CLI version', () => {
  it('matches the package.json version', () => {
    const packageJson = JSON.parse(
      fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf-8')
    ) as { version: string }

    expect(VERSION).toBe(packageJson.version)
  })
})
