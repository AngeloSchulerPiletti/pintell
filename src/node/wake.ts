import type { PintellComment } from '../shared/types'
import type { SessionRecord } from './registry'
import net from 'node:net'

/**
 * Builds the message that starts Claude's turn: what the user asked, where, and what to do next.
 */
export function wakeText(comments: PintellComment[]) {
  const count = Math.max(comments.length, 1)
  const lines = comments.slice(0, 12).map((comment, index) => {
    const line = (value: string, max: number) => value.replace(/\s+/g, ' ').trim().slice(0, max)
    const where = line(comment.element.source ?? comment.element.components[0] ?? comment.element.tag, 200)
    return `${index + 1}. "${line(comment.text, 200)}" on ${where} (${line(comment.path, 200)})`
  })
  return [
    `Pintell: the user pinned ${count === 1 ? '1 comment' : `${count} comments`} on their running app in the browser and wants you to work on them now.`,
    ...lines,
    'Call pintell_get_comments for the full details, look at the screenshots with Read when there are any, make each change in the source file, then call pintell_resolve with a one-sentence reply for each.',
  ].join('\n')
}

/**
 * Starts a turn in an idle Claude Code session by writing a user message to its messaging socket.
 */
export function wakeViaSocket(record: SessionRecord, text: string): Promise<boolean> {
  if (!record.socket)
    return Promise.resolve(false)
  return new Promise((resolve) => {
    const socket = net.createConnection(record.socket!)
    const done = (ok: boolean) => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(2000, () => done(false))
    socket.on('error', () => done(false))
    socket.on('connect', () => {
      if (record.socketToken)
        socket.write(`${JSON.stringify({ type: 'auth', token: record.socketToken })}\n`)
      socket.end(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`, () => setTimeout(() => done(true), 50))
    })
  })
}
