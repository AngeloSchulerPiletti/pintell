import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { VERSION } from '../shared/constants'
import { bookmarklet } from './bookmarklet'
import { startBridge } from './bridge'
import { bridgeHealth, ensureBridge } from './ensure-bridge'
import { runHook } from './hooks'
import { startMcp } from './mcp'
import { port } from './paths'
import { listSessions } from './registry'
import { getToken } from './token'

const cliPath = fileURLToPath(import.meta.url)
const [command, ...rest] = process.argv.slice(2)

const help = `pintell ${VERSION}

Usage:
  pintell bridge           run the local bridge in the foreground
  pintell start            start the bridge in the background if it is not running
  pintell status           show the bridge and the registered Claude Code sessions
  pintell token            print the token browser widgets use to reach the bridge
  pintell bookmarklet [--root <dir>]
                           print a bookmarklet that adds the widget to any local page,
                           for apps that don't include Pintell
  pintell mcp              run the MCP server (started by the Claude Code plugin)
  pintell hook <name>      run a Claude Code hook: session-start, prompt, session-end
`

async function main() {
  switch (command) {
    case 'bridge':
      await startBridge()
      break
    case 'start':
      process.stdout.write(await ensureBridge(cliPath) ? `bridge running on 127.0.0.1:${port}\n` : 'could not start the bridge\n')
      break
    case 'status': {
      const health = await bridgeHealth()
      process.stdout.write(health ? `bridge: running on 127.0.0.1:${port}\n` : 'bridge: not running\n')
      for (const session of await listSessions())
        process.stdout.write(`- ${session.title ?? '(untitled)'}  ${session.cwd}  ${session.id}${session.socket ? '' : '  (no wake socket)'}\n`)
      break
    }
    case 'token':
      process.stdout.write(`${getToken()}\n`)
      break
    case 'bookmarklet': {
      const at = rest.indexOf('--root')
      const root = at === -1 ? undefined : rest[at + 1]
      if (at !== -1 && !root)
        throw new Error('--root needs a folder')
      process.stdout.write(`${bookmarklet({ port, token: getToken(), root })}\n`)
      process.stderr.write([
        '',
        'Add the line above as a bookmark\'s URL, then click the bookmark on your app\'s local page (localhost, 127.0.0.1, *.localhost, *.local or *.test).',
        'It contains your Pintell token: keep it to yourself, and make a new one after you change the token.',
        '',
      ].join('\n'))
      break
    }
    case 'mcp':
      await startMcp(cliPath)
      break
    case 'hook':
      await runHook(rest[0] ?? '', cliPath)
      break
    default:
      process.stdout.write(help)
  }
}

main().catch((error) => {
  process.stderr.write(`[pintell] ${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(command === 'hook' ? 0 : 1)
})
