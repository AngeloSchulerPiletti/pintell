import type { SessionRecord } from './registry'
import net from 'node:net'

export function wakeText(count: number) {
  const what = count === 1 ? '1 comment' : `${count} comments`
  return [
    `Pintell: the user just sent ${what} from their running app in the browser and wants you to work on them now.`,
    'Call the pintell_get_comments tool, look at each comment\'s screenshots with Read, make the change in the source file it points to, then call pintell_resolve with a one-sentence reply.',
  ].join(' ')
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
