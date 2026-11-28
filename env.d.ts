declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<any, any, any>
  export default component
}

declare module '*.webp' {
  const src: string
  export default src
}

declare module '#app' {
  export function defineNuxtPlugin(plugin: () => void): () => void
}

declare module 'virtual:pintell-entry' {}

declare module 'pintell' {
  import type { ClientConfig } from './src/shared/types'

  export function mount(config: ClientConfig): () => void
}
