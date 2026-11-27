import type { PintellOptions } from '../vite'
import { fileURLToPath } from 'node:url'
import pintell from '../vite'

export type { PintellOptions }

/**
 * Nuxt module that adds the Pintell widget in dev mode. Configure it with the `pintell` key in nuxt.config.
 */
export default function pintellModule(inlineOptions: PintellOptions, nuxt: any) {
  if (!nuxt.options.dev)
    return
  const options: PintellOptions = { root: nuxt.options.rootDir, ...nuxt.options.pintell, ...inlineOptions, inject: false }
  nuxt.hook('vite:extendConfig', (config: any) => {
    config.plugins ??= []
    config.plugins.push(pintell(options))
  })
  nuxt.options.plugins.push({ src: fileURLToPath(new URL('./nuxt-plugin.mjs', import.meta.url)), mode: 'client' })
}

pintellModule.meta = { name: 'pintell', configKey: 'pintell' }
