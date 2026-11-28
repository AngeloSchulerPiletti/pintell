import type { NewComment, PintellComment, PintellSettings } from '../shared/types'
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson } from './fs-utils'
import { projectDataDir, screenshotsDir, sessionDataDir } from './paths'

export const defaultSettings: PintellSettings = {
  deleteOnSessionEnd: true,
  wakeOnSend: true,
  screenshots: true,
}

export const UNSENT = 'unsent'

const SHOT_NAME = /^[\w-]+-(?:element|viewport)\.png$/

function commentsFile(cwd: string, sessionId: string) {
  return join(sessionDataDir(cwd, sessionId), 'comments.json')
}

export function isScreenshotName(name: string) {
  return SHOT_NAME.test(name)
}

export async function readSettings(cwd: string): Promise<PintellSettings> {
  return { ...defaultSettings, ...await readJson<Partial<PintellSettings>>(join(projectDataDir(cwd), 'settings.json'), {}) }
}

export async function writeSettings(cwd: string, patch: Partial<PintellSettings>) {
  const next = { ...await readSettings(cwd) }
  for (const key of Object.keys(defaultSettings) as (keyof PintellSettings)[]) {
    if (typeof patch[key] === 'boolean')
      next[key] = patch[key]
  }
  await writeJson(join(projectDataDir(cwd), 'settings.json'), next)
  return next
}

export async function readComments(cwd: string, sessionId: string) {
  return readJson<PintellComment[]>(commentsFile(cwd, sessionId), [])
}

export async function writeComments(cwd: string, sessionId: string, comments: PintellComment[]) {
  await writeJson(commentsFile(cwd, sessionId), comments)
}

async function saveShot(cwd: string, sessionId: string, name: string, dataUrl: string | undefined) {
  const match = dataUrl?.match(/^data:image\/png;base64,(.+)$/)
  if (!match)
    return undefined
  const dir = screenshotsDir(cwd, sessionId)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, name), Buffer.from(match[1], 'base64'))
  return name
}

export async function addComment(cwd: string, sessionId: string, input: NewComment, shots: { element?: string, viewport?: string } = {}) {
  const id = randomUUID().slice(0, 8)
  const now = new Date().toISOString()
  const comment: PintellComment = {
    id,
    sessionId,
    createdAt: now,
    updatedAt: now,
    url: String(input.url ?? ''),
    path: String(input.path ?? '/'),
    pageTitle: String(input.pageTitle ?? '').slice(0, 200),
    viewport: input.viewport,
    colorScheme: input.colorScheme === 'dark' ? 'dark' : 'light',
    element: input.element,
    text: String(input.text ?? '').trim().slice(0, 5000),
    status: 'draft',
    reply: null,
    screenshots: {
      element: await saveShot(cwd, sessionId, `${id}-element.png`, shots.element),
      viewport: await saveShot(cwd, sessionId, `${id}-viewport.png`, shots.viewport),
    },
  }
  const comments = await readComments(cwd, sessionId)
  comments.push(comment)
  await writeComments(cwd, sessionId, comments)
  return comment
}

export async function updateComments(cwd: string, sessionId: string, change: (comments: PintellComment[]) => PintellComment[] | void) {
  const comments = await readComments(cwd, sessionId)
  const next = change(comments) ?? comments
  await writeComments(cwd, sessionId, next)
  return next
}

async function removeShots(cwd: string, sessionId: string, comment: PintellComment) {
  for (const name of Object.values(comment.screenshots)) {
    if (name && isScreenshotName(name))
      await rm(join(screenshotsDir(cwd, sessionId), name), { force: true })
  }
}

export async function deleteComment(cwd: string, sessionId: string, id: string) {
  const comments = await readComments(cwd, sessionId)
  const target = comments.find(comment => comment.id === id)
  if (target)
    await removeShots(cwd, sessionId, target)
  await writeComments(cwd, sessionId, comments.filter(comment => comment.id !== id))
}

/**
 * Moves the unsent comments, with their screenshots, from one session's folder to another's.
 */
export async function moveDrafts(fromCwd: string, from: string, toCwd: string, to: string) {
  const source = await readComments(fromCwd, from)
  const drafts = source.filter(comment => comment.status === 'draft')
  if (!drafts.length)
    return
  const targetDir = screenshotsDir(toCwd, to)
  await mkdir(targetDir, { recursive: true })
  for (const comment of drafts) {
    for (const name of Object.values(comment.screenshots)) {
      if (name && isScreenshotName(name))
        await rename(join(screenshotsDir(fromCwd, from), name), join(targetDir, name)).catch(() => {})
    }
    comment.sessionId = to
  }
  await writeComments(fromCwd, from, source.filter(comment => comment.status !== 'draft'))
  const target = await readComments(toCwd, to)
  await writeComments(toCwd, to, [...target, ...drafts])
}

/**
 * Keeps a session's unsent comments in the project's unsent folder, so the next session picks them up.
 */
export async function parkDrafts(cwd: string, sessionId: string) {
  await moveDrafts(cwd, sessionId, cwd, UNSENT)
}

/**
 * Moves comments left unsent by a closed session into this session.
 */
export async function adoptDrafts(cwd: string, sessionId: string) {
  await moveDrafts(cwd, UNSENT, cwd, sessionId)
}

export async function deleteSessionData(cwd: string, sessionId: string) {
  await rm(sessionDataDir(cwd, sessionId), { recursive: true, force: true })
}

export async function listSessionFolders(cwd: string) {
  try {
    const entries = await readdir(projectDataDir(cwd), { withFileTypes: true })
    return entries.filter(entry => entry.isDirectory() && entry.name !== UNSENT).map(entry => entry.name)
  }
  catch {
    return []
  }
}
