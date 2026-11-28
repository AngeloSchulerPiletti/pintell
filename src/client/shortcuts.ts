import type { ShortcutOptions } from '../shared/types'

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

export const toggleKeys = isMac ? ['⌘', 'C', 'F'] : ['Ctrl', 'C', 'F']
export const altClickKeys = isMac ? ['⌥', 'click'] : ['Alt', 'click']

const CHORD_MS = 900

/**
 * Listens for ⌘ + C then F (Ctrl on Windows and Linux) to toggle Pintell, and Escape.
 */
export function listenShortcuts(options: ShortcutOptions, handlers: { toggle: () => void, escape: () => void }) {
  let armedAt = 0
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      handlers.escape()
      return
    }
    if (options.toggle === false)
      return
    const command = isMac ? event.metaKey : event.ctrlKey
    if (!command || event.altKey || event.shiftKey) {
      armedAt = 0
      return
    }
    if (event.code === 'KeyC') {
      armedAt = Date.now()
      return
    }
    if (event.code === 'KeyF' && armedAt && Date.now() - armedAt < CHORD_MS) {
      armedAt = 0
      event.preventDefault()
      event.stopPropagation()
      handlers.toggle()
    }
  }
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === 'Meta' || event.key === 'Control')
      armedAt = 0
  }
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('keyup', onKeyUp, true)
  return () => {
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('keyup', onKeyUp, true)
  }
}
