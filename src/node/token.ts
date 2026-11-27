import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homeDir, tokenFile } from './paths'

/**
 * Returns the local Pintell token, creating it on first use.
 */
export function getToken() {
  try {
    const value = readFileSync(tokenFile, 'utf8').trim()
    if (value)
      return value
  }
  catch {}
  mkdirSync(homeDir, { recursive: true, mode: 0o700 })
  const value = randomBytes(24).toString('base64url')
  writeFileSync(tokenFile, value, { mode: 0o600 })
  chmodSync(tokenFile, 0o600)
  return value
}
