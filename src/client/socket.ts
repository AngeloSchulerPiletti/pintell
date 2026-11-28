import type { BridgeToBrowser, BrowserMessage } from '../shared/types'
import { DEFAULT_PORT } from '../shared/constants'

/**
 * Keeps a WebSocket open to the local bridge and reconnects when it drops.
 */
export function connectBridge(options: { port?: number, token: string, root?: string, onMessage: (message: BridgeToBrowser) => void, onStatus: (connected: boolean) => void, onOpen?: () => BrowserMessage | null }) {
  let socket: WebSocket | null = null
  let closed = false
  let delay = 500
  let timer: ReturnType<typeof setTimeout> | undefined
  const queue: BrowserMessage[] = []

  const open = () => {
    if (closed)
      return
    socket = new WebSocket(`ws://127.0.0.1:${options.port ?? DEFAULT_PORT}/ws?token=${encodeURIComponent(options.token)}`)
    socket.onopen = () => {
      delay = 500
      options.onStatus(true)
      socket!.send(JSON.stringify({ type: 'hello', role: 'browser', root: options.root }))
      const resume = options.onOpen?.()
      if (resume)
        socket!.send(JSON.stringify(resume))
      while (queue.length)
        socket!.send(JSON.stringify(queue.shift()))
    }
    socket.onmessage = event => options.onMessage(JSON.parse(event.data))
    socket.onclose = () => {
      options.onStatus(false)
      socket = null
      if (!closed) {
        timer = setTimeout(open, delay)
        delay = Math.min(delay * 2, 8000)
      }
    }
  }
  open()

  return {
    send(message: BrowserMessage) {
      if (socket?.readyState === WebSocket.OPEN)
        socket.send(JSON.stringify(message))
      else
        queue.push(message)
    },
    close() {
      closed = true
      clearTimeout(timer)
      socket?.close()
    },
  }
}
