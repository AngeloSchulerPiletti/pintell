import type { Plugin } from 'vite'
import type { ShortcutOptions } from '../shared/types'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { ensureBridge } from '../node/ensure-bridge'
import { port } from '../node/paths'
import { getToken } from '../node/token'
import { addJsxSourceAttrs, addVueSourceAttrs } from './source-attrs'

export interface PintellOptions {
  /** Accent color of the widget. Defaults to red #E5372F. */
  accent?: string
  /** Background color of the widget. Defaults to white #FFFFFF. */
  background?: string
  /** Turn individual shortcuts off. All are on by default. */
  shortcuts?: ShortcutOptions
  /** Add data-pintell-src="file:line:col" to elements so Claude gets exact source locations. Defaults to true. */
  sourceAttrs?: boolean
  /** Inject the widget into index.html. The Nuxt module turns this off and mounts it from a client plugin. */
  inject?: boolean
  /** Project root used for source paths and to pre-select the Claude Code session. Defaults to Vite's root. */
  root?: string
}

const ENTRY = 'virtual:pintell-entry'
const RESOLVED_ENTRY = `\0${ENTRY}`

/**
 * Vite plugin that adds the Pintell widget to your app in dev mode.
 */
export default function pintell(options: PintellOptions = {}): Plugin {
  let root = process.cwd()
  const cliPath = fileURLToPath(new URL('./cli.mjs', import.meta.url))

  return {
    name: 'pintell',
    apply: (_config, env) => env.command === 'serve' && env.mode !== 'test' && !process.env.VITEST,
    enforce: 'pre',
    configResolved(config) {
      root = options.root ?? config.root
    },
    configureServer() {
      ensureBridge(cliPath).catch(() => {})
    },
    resolveId(id) {
      if (id === ENTRY || id === `/@id/${ENTRY}`)
        return RESOLVED_ENTRY
    },
    load(id) {
      if (id !== RESOLVED_ENTRY)
        return
      const config = { port, token: getToken(), root, accent: options.accent, background: options.background, shortcuts: options.shortcuts }
      return `import { mount } from 'pintell'\nmount(${JSON.stringify(config)})\n`
    },
    transformIndexHtml() {
      if (options.inject === false)
        return
      return [{ tag: 'script', attrs: { type: 'module', src: `/@id/${ENTRY}` }, injectTo: 'body' }]
    },
    async transform(code, id) {
      if (options.sourceAttrs === false || id.includes('/node_modules/') || id.startsWith('\0'))
        return
      const file = id.split('?')[0]
      if (file.endsWith('.vue') && !id.includes('?'))
        return addVueSourceAttrs(code, file, root)
      if (/\.[jt]sx$/.test(file))
        return addJsxSourceAttrs(code, file, root)
    },
  }
}
