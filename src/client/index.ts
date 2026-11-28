import type { ClientConfig } from '../shared/types'
import { defineCustomElement } from 'vue'
import Widget from './Widget.ce.vue'

export type { ClientConfig, PintellComment, PintellElement, PintellSettings, SessionInfo, ShortcutOptions } from '../shared/types'

const TAG = 'pintell-widget'
let current: HTMLElement | null = null

/**
 * Adds the Pintell widget to the page. It stays hidden until you press ⌘ C then F (Ctrl on Windows and Linux), ⌥ + click an element, or Claude opens it.
 */
export function mount(config: ClientConfig) {
  if (typeof window === 'undefined' || !config?.token)
    return () => {}
  if (!customElements.get(TAG))
    customElements.define(TAG, defineCustomElement(Widget))
  current?.remove()
  const element = document.createElement(TAG) as HTMLElement & { config: ClientConfig }
  element.config = config
  document.body.appendChild(element)
  current = element
  return () => {
    element.remove()
    if (current === element)
      current = null
  }
}
