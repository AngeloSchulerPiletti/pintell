import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homeDir, tokenFile } from './paths'

function readToken() {
  try {
    return readFileSync(tokenFile, 'utf8').trim()
  }
  catch {
    return ''
  }
}

/**
 * Returns the local Pintell token, creating it on first use.
 */
export function getToken() {
  const existing = readToken()
  if (existing)
    return existing
  mkdirSync(homeDir, { recursive: true, mode: 0o700 })
  try {
    writeFileSync(tokenFile, randomBytes(24).toString('base64url'), { mode: 0o600, flag: 'wx' })
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST')
      throw error
  }
  for (let attempt = 0; attempt < 50; attempt++) {
    const value = readToken()
    if (value)
      return value
  }
  throw new Error('Could not read the Pintell token.')
}
