import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const CLI = join(repo, 'claude-plugin', 'dist', 'pintell.mjs')
const exampleDir = join(repo, 'examples', process.argv[2] ?? 'showcase')
const home = mkdtempSync(join(tmpdir(), 'pintell-live-'))
const bridgePort = 47940
const appPort = 5198
const fakeClaude = spawn('sleep', ['7200'], { stdio: 'ignore' })
const { CLAUDE_CODE_MESSAGING_SOCKET, CLAUDE_CODE_MESSAGING_TOKEN, CLAUDE_CODE_SESSION_ID, ...cleanEnv } = process.env
const env = { ...cleanEnv, PINTELL_HOME: home, PINTELL_PORT: String(bridgePort), CLAUDE_PID: String(fakeClaude.pid) }
spawnSync('node', [CLI, 'hook', 'session-start'], { input: JSON.stringify({ session_id: 'live-1', cwd: exampleDir, session_title: 'Live test session' }), env })
spawn('npx', ['vite', '--port', String(appPort), '--strictPort'], { cwd: exampleDir, env, stdio: 'inherit' })
console.log(`sandbox: http://localhost:${appPort}  home=${home}  bridge=${bridgePort}`)
