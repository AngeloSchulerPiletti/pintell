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
    if (options.toggle === false || event.repeat)
      return
    const command = isMac ? event.metaKey : event.ctrlKey
    if (event.code === 'KeyC' && command && !event.altKey && !event.shiftKey) {
      armedAt = Date.now()
      return
    }
    if (event.code === 'KeyF' && armedAt && Date.now() - armedAt < CHORD_MS && !event.altKey && !event.shiftKey) {
      if (!command && isEditable(event.composedPath()[0] ?? event.target))
        return
      armedAt = 0
      event.preventDefault()
      event.stopPropagation()
      handlers.toggle()
      return
    }
    if (!['Meta', 'Control', 'Shift', 'Alt'].includes(event.key))
      armedAt = 0
  }
  window.addEventListener('keydown', onKey, true)
  return () => window.removeEventListener('keydown', onKey, true)
}

export function isEditable(target: EventTarget | null) {
  const element = target as HTMLElement | null
  if (!element?.tagName)
    return false
  return element.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(element.tagName)
}
