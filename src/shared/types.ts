export type CommentStatus = 'draft' | 'sent' | 'seen' | 'done'

export interface PintellRect {
  x: number
  y: number
  width: number
  height: number
}

export interface PintellElement {
  selector: string
  xpath: string
  tag: string
  text: string
  html: string
  components: string[]
  source: string | null
  rect: PintellRect
  offsetX: number
  offsetY: number
}

export interface PintellScreenshots {
  element?: string
  viewport?: string
}

export interface PintellComment {
  id: string
  sessionId: string
  createdAt: string
  updatedAt: string
  url: string
  path: string
  pageTitle: string
  viewport: { width: number, height: number, dpr: number }
  colorScheme: 'light' | 'dark'
  element: PintellElement
  text: string
  status: CommentStatus
  reply: string | null
  screenshots: PintellScreenshots
}

export interface PintellSettings {
  deleteOnSessionEnd: boolean
  wakeOnSend: boolean
  screenshots: boolean
}

export interface SessionInfo {
  id: string
  pid: number
  cwd: string
  title: string | null
  startedAt: string
  lastActive: string
  canWake: boolean
}

export interface ShortcutOptions {
  toggle?: boolean
  altClick?: boolean
  doubleC?: boolean
}

export interface ClientConfig {
  port?: number
  token: string
  root?: string
  accent?: string
  background?: string
  shortcuts?: ShortcutOptions
}

export type NewComment = Pick<PintellComment, 'url' | 'path' | 'pageTitle' | 'viewport' | 'colorScheme' | 'element' | 'text'>

export type BrowserMessage =
  | { type: 'hello', role: 'browser', root?: string }
  | { type: 'subscribe', sessionId: string }
  | { type: 'add', sessionId: string, comment: NewComment, shots?: { element?: string, viewport?: string } }
  | { type: 'update', sessionId: string, id: string, text: string }
  | { type: 'delete', sessionId: string, id: string }
  | { type: 'move', from: string, to: string }
  | { type: 'send', sessionId: string, wake: boolean }
  | { type: 'wake', sessionId: string }
  | { type: 'settings', sessionId: string, settings: Partial<PintellSettings> }

export type BridgeToBrowser =
  | { type: 'sessions', sessions: SessionInfo[] }
  | { type: 'comments', sessionId: string, comments: PintellComment[], settings: PintellSettings }
  | { type: 'open', sessionId: string | null }
  | { type: 'woken', sessionId: string, via: WakeVia }
  | { type: 'error', message: string }

export type WakeVia = 'socket' | 'channel' | 'none'
