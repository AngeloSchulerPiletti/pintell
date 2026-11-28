import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import puppeteer from 'puppeteer-core'

const out = resolve(process.argv[2] ?? 'docs/raw')
mkdirSync(out, { recursive: true })
const repo = resolve(import.meta.dirname, '..')
const CLI = join(repo, 'claude-plugin', 'dist', 'pintell.mjs')
const exampleDir = join(repo, 'examples', 'showcase')
const home = mkdtempSync(join(tmpdir(), 'pintell-showcase-'))
const bridgePort = 47960
const appPort = 5196
const fakeClaude = spawn('sleep', ['900'], { stdio: 'ignore' })
const { CLAUDE_CODE_MESSAGING_SOCKET, CLAUDE_CODE_MESSAGING_TOKEN, CLAUDE_CODE_SESSION_ID, ...cleanEnv } = process.env
const env = { ...cleanEnv, PINTELL_HOME: home, PINTELL_PORT: String(bridgePort), CLAUDE_PID: String(fakeClaude.pid) }
spawnSync('node', [CLI, 'hook', 'session-start'], { input: JSON.stringify({ session_id: 'f1e1d5a7-0c2b-4e1a-9b7e-3a1f2c9d8e01', cwd: exampleDir, session_title: 'Polish the Field Notes homepage' }), env })
const dev = spawn('npx', ['vite', '--port', String(appPort), '--strictPort'], { cwd: exampleDir, env, stdio: 'ignore' })
let restore = () => {}
const wait = ms => new Promise(r => setTimeout(r, ms))
const cleanup = () => {
  restore()
  dev.kill()
  fakeClaude.kill()
  spawnSync('sh', ['-c', `lsof -ti tcp:${bridgePort} -sTCP:LISTEN | xargs kill 2>/dev/null; lsof -ti tcp:${appPort} -sTCP:LISTEN | xargs kill 2>/dev/null; rm -rf ${exampleDir}/.pintell/f1e1d5a7-0c2b-4e1a-9b7e-3a1f2c9d8e01`])
}

try {
  for (let i = 0; i < 60; i++) {
    await wait(500)
    try { if ((await fetch(`http://localhost:${appPort}/`)).ok) break } catch {}
  }
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, defaultViewport: { width: 1600, height: 1000, deviceScaleFactor: 2 } })
  const page = await browser.newPage()
  await page.evaluateOnNewDocument(() => localStorage.setItem('pintell:dock', JSON.stringify({ x: 0, y: 0 })))
  await page.goto(`http://localhost:${appPort}/`, { waitUntil: 'load' })
  await page.waitForFunction(() => !!document.querySelector('pintell-widget'))
  await wait(1500)
  const shot = name => page.screenshot({ path: join(out, `${name}.png`) })
  const chord = async () => { await page.keyboard.down('Meta'); await page.keyboard.press('KeyC'); await page.keyboard.press('KeyF'); await page.keyboard.up('Meta') }
  const center = async (selector, fx = 0.5, fy = 0.5) => {
    const box = await (await page.$(selector)).boundingBox()
    return [box.x + box.width * fx, box.y + box.height * fy]
  }
  const comment = async (selector, text, fx, fy, name) => {
    const [x, y] = await center(selector, fx, fy)
    await page.mouse.move(x, y, { steps: 8 })
    await wait(500)
    if (name)
      await shot(`${name}-select`)
    await page.mouse.click(x, y)
    await wait(700)
    await page.keyboard.type(text, { delay: 8 })
    await wait(300)
    if (name)
      await shot(`${name}-write`)
    await page.keyboard.down('Meta'); await page.keyboard.press('Enter'); await page.keyboard.up('Meta')
    await wait(2200)
  }

  await chord()
  await wait(900)
  await comment('button.primary', 'Make this a pill and a touch bolder', 0.62, 0.5, '1')
  await comment('h1', 'Tighten the line height, it feels loose', 0.7, 0.3)
  await comment('.feature:nth-child(2)', 'Less padding here, align it with the hero text', 0.86, 0.22)
  await page.keyboard.press('Escape')
  await page.mouse.move(800, 40)
  await wait(900)
  await shot('2-ready')

  await page.evaluate(() => [...document.querySelector('pintell-widget').shadowRoot.querySelectorAll('button')].find(b => b.textContent.includes('Send to Claude'))?.click())
  await wait(800)
  const mcp = new Client({ name: 'showcase', version: '0' })
  await mcp.connect(new StdioClientTransport({ command: 'node', args: [CLI, 'mcp'], env, cwd: exampleDir }))
  await wait(600)
  const listed = JSON.parse((await mcp.callTool({ name: 'pintell_get_comments', arguments: {} })).content[0].text)
  const [first, second] = listed.comments
  const appFile = join(exampleDir, 'src', 'App.vue')
  const original = readFileSync(appFile, 'utf8')
  restore = () => writeFileSync(appFile, original)
  writeFileSync(appFile, original
    .replace('button { height: 48px; padding: 0 24px; border: 0; border-radius: 8px; font: 500 16px', 'button { height: 48px; padding: 0 24px; border: 0; border-radius: 999px; font: 500 16px')
    .replace('.primary { background: #1a1a1a; color: #fff; }', '.primary { background: #1a1a1a; color: #fff; font-weight: 600; }')
    .replace('h1 { margin: 0; font-size: 72px; line-height: 1.02;', 'h1 { margin: 0; font-size: 72px; line-height: 0.96;'))
  await wait(1200)
  await mcp.callTool({ name: 'pintell_resolve', arguments: { id: first.id, reply: 'Rounded the button fully and set it to 600 weight in App.vue.' } })
  await wait(400)
  await mcp.callTool({ name: 'pintell_resolve', arguments: { id: second.id, reply: 'Line height is now 0.96 on the hero title.' } })
  await wait(1400)
  await shot('3-done')
  await mcp.close()
  await browser.close()
  console.log('saved to', out)
}
catch (error) {
  console.error(error)
}
finally {
  cleanup()
  process.exit(0)
}
