import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { DATA_DIR, DEFAULT_PORT } from '../shared/constants'

export const homeDir = process.env.PINTELL_HOME ?? join(homedir(), '.pintell')
export const sessionsDir = join(homeDir, 'sessions')
export const tokenFile = join(homeDir, 'token')
export const bridgeLog = join(homeDir, 'bridge.log')
export const port = Number(process.env.PINTELL_PORT) || DEFAULT_PORT

export function projectDataDir(cwd: string) {
  return join(cwd, DATA_DIR)
}

export function sessionDataDir(cwd: string, sessionId: string) {
  return join(projectDataDir(cwd), sessionId)
}

export function screenshotsDir(cwd: string, sessionId: string) {
  return join(sessionDataDir(cwd, sessionId), 'screenshots')
}
