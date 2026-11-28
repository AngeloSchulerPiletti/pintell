import type { SessionInfo } from '../shared/types'
import { execFileSync } from 'node:child_process'
import { mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { readJson, writeJson } from './fs-utils'
import { sessionsDir } from './paths'

export interface SessionRecord {
  id: string
  pid: number
  cwd: string
  title: string | null
  startedAt: string
  lastActive: string
  socket: string | null
  socketToken: string | null
  channel?: boolean
}

export function isAlive(pid: number) {
  if (!pid)
    return false
  try {
    process.kill(pid, 0)
    return true
  }
  catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * Finds the pid of the Claude Code process this process runs under.
 */
export function findClaudePid(): number {
  const fromEnv = Number(process.env.CLAUDE_PID)
  if (fromEnv)
    return fromEnv
  let pid = process.ppid
  for (let depth = 0; depth < 12 && pid > 1; depth++) {
    try {
      const line = execFileSync('ps', ['-o', 'ppid=,args=', '-p', String(pid)], { encoding: 'utf8' }).trim()
      const [parent, ...args] = line.split(/\s+/)
      if (args.slice(0, 2).some(part => /(?:^|[/\\])claude(?:\.exe|\.js|\.mjs)?$|claude-code[/\\]cli\.m?js$/.test(part)))
        return pid
      pid = Number(parent)
    }
    catch {
      break
    }
  }
  return process.ppid
}

/**
 * Tells whether the Claude Code process was started with the Pintell channel enabled.
 */
export function startedWithChannel(pid: number) {
  try {
    const args = execFileSync('ps', ['-o', 'args=', '-p', String(pid)], { encoding: 'utf8' })
    return /--(?:dangerously-load-development-)?channels\b/.test(args) && /pintell/.test(args)
  }
  catch {
    return false
  }
}

function recordFile(id: string) {
  return join(sessionsDir, `${id.replace(/[^\w-]/g, '')}.json`)
}

export async function readSession(id: string) {
  return readJson<SessionRecord | null>(recordFile(id), null)
}

export async function writeSession(record: SessionRecord) {
  await mkdir(sessionsDir, { recursive: true, mode: 0o700 })
  await writeJson(recordFile(record.id), record, 0o600)
}

export async function removeSession(id: string) {
  await rm(recordFile(id), { force: true })
}

/**
 * Lists the registered sessions whose Claude Code process is still running and removes the rest.
 */
export async function listSessions(): Promise<SessionRecord[]> {
  let files: string[] = []
  try {
    files = (await readdir(sessionsDir)).filter(file => file.endsWith('.json'))
  }
  catch {
    return []
  }
  const records = await Promise.all(files.map(file => readJson<SessionRecord | null>(join(sessionsDir, file), null)))
  const alive: SessionRecord[] = []
  for (const record of records) {
    if (!record)
      continue
    if (isAlive(record.pid))
      alive.push(record)
    else
      await removeSession(record.id)
  }
  const latestByPid = new Map<number, SessionRecord>()
  for (const record of alive) {
    const current = latestByPid.get(record.pid)
    if (!current || current.startedAt < record.startedAt)
      latestByPid.set(record.pid, record)
  }
  for (const record of alive) {
    if (latestByPid.get(record.pid) !== record)
      await removeSession(record.id)
  }
  return [...latestByPid.values()].sort((a, b) => b.lastActive.localeCompare(a.lastActive))
}

export function toSessionInfo(record: SessionRecord, channelConnected: boolean): SessionInfo {
  return {
    id: record.id,
    pid: record.pid,
    cwd: record.cwd,
    title: record.title,
    startedAt: record.startedAt,
    lastActive: record.lastActive,
    canWake: !!record.socket || channelConnected,
    channel: !!record.channel && channelConnected,
  }
}
