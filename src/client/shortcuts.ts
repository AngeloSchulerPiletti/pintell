import type { ShortcutOptions } from '../shared/types'

export function isEditable(target: EventTarget | null) {
  const element = target as HTMLElement | null
  if (!element?.tagName)
    return false
  return element.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(element.tagName)
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

export const toggleLabel = isMac ? '⌘⇧.' : 'Ctrl+Shift+.'
export const altClickLabel = isMac ? '⌥ + click' : 'Alt + click'

/**
 * Listens for the Pintell keyboard shortcuts: toggle the widget, and press C twice to start picking.
 */
export function listenShortcuts(options: ShortcutOptions, handlers: { toggle: () => void, pick: () => void, escape: () => void }) {
  let lastC = 0
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      handlers.escape()
      return
    }
    if (options.toggle !== false && (event.metaKey || event.ctrlKey) && event.shiftKey && event.code === 'Period') {
      event.preventDefault()
      handlers.toggle()
      return
    }
    if (options.doubleC !== false && event.code === 'KeyC' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && !isEditable(event.composedPath()[0] ?? event.target)) {
      const now = Date.now()
      if (now - lastC < 400) {
        lastC = 0
        handlers.pick()
      }
      else {
        lastC = now
      }
    }
  }
  window.addEventListener('keydown', onKey, true)
  return () => window.removeEventListener('keydown', onKey, true)
}
