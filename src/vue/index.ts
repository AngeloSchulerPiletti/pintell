import type { ClientConfig } from '../shared/types'

/**
 * Vue plugin for apps that do not use Vite. With Vite, prefer `pintell/vite`.
 */
export default {
  install(_app: unknown, config: ClientConfig) {
    if (typeof window === 'undefined' || !config?.token)
      return
    // @ts-ignore resolved at build time
    import('./client.js').then(({ mount }) => mount(config))
  },
}
