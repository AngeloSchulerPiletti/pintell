import { spawn } from 'node:child_process'
import { mkdirSync, openSync } from 'node:fs'
import process from 'node:process'
import { PROTOCOL } from '../shared/constants'
import { bridgeLog, homeDir, port } from './paths'

export async function bridgeHealth(timeout = 400): Promise<{ protocol: number } | null> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(timeout) })
    const body = await response.json() as { name?: string, protocol: number }
    return body.name === 'pintell' ? body : null
  }
  catch {
    return null
  }
}

/**
 * Makes sure the local Pintell bridge is running, starting it in the background when it is not.
 */
export async function ensureBridge(cliPath: string) {
  const health = await bridgeHealth()
  if (health) {
    if (health.protocol !== PROTOCOL)
      process.stderr.write(`[pintell] bridge on port ${port} speaks protocol ${health.protocol}, expected ${PROTOCOL}. Update pintell and the Claude Code plugin to the same version.\n`)
    return true
  }
  mkdirSync(homeDir, { recursive: true, mode: 0o700 })
  const log = openSync(bridgeLog, 'a')
  const child = spawn(process.execPath, [cliPath, 'bridge'], { detached: true, stdio: ['ignore', log, log], env: process.env })
  child.unref()
  for (let attempt = 0; attempt < 30; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 100))
    if (await bridgeHealth(200))
      return true
  }
  return false
}

export async function notifyBridge(token: string) {
  try {
    await fetch(`http://127.0.0.1:${port}/refresh`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(300) })
  }
  catch {}
}
