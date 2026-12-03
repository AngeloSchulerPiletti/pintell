import type { ClientConfig } from '../shared/types'
import { resolve } from 'node:path'

/**
 * Builds a bookmarklet that loads the widget from the local bridge into the open page, for apps
 * that don't include Pintell. It carries the token, so treat it like the token.
 */
export function bookmarklet(options: { port: number, token: string, root?: string }) {
  const config: ClientConfig = { port: options.port, token: options.token }
  if (options.root)
    config.root = resolve(options.root)
  const code = [
    `if(document.querySelector('pintell-widget'))return;`,
    `import('http://127.0.0.1:${options.port}/web/client.js')`,
    `.then(m=>m.mount(${JSON.stringify(config)}))`,
    `.catch(()=>alert('Pintell: the bridge is not running on port ${options.port}. Run npx pintell start, or start a Claude Code session with the Pintell plugin.'))`,
  ].join('')
  return `javascript:${encodeURIComponent(`(()=>{${code}})()`)}`
}
