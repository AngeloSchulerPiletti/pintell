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
const exampleDir = join(repo, 'examples', 'dashboard')
const sessionId = 'readme-dashboard'
const home = mkdtempSync(join(tmpdir(), 'pintell-readme-'))
const bridgePort = 47920
const appPort = 5199
const fakeClaude = spawn('sleep', ['900'], { stdio: 'ignore' })
const { CLAUDE_CODE_MESSAGING_SOCKET, CLAUDE_CODE_MESSAGING_TOKEN, CLAUDE_CODE_SESSION_ID, ...cleanEnv } = process.env
const env = { ...cleanEnv, PINTELL_HOME: home, PINTELL_PORT: String(bridgePort), CLAUDE_PID: String(fakeClaude.pid) }
spawnSync('node', [CLI, 'hook', 'session-start'], { input: JSON.stringify({ session_id: sessionId, cwd: exampleDir, session_title: 'Polish the dashboard' }), env })
const dev = spawn('npx', ['vite', '--port', String(appPort), '--strictPort'], { cwd: exampleDir, env, stdio: 'ignore' })
const wait = ms => new Promise(r => setTimeout(r, ms))
const files = ['App.vue', 'StatCard.vue'].map(name => join(exampleDir, 'src', name))
const originals = files.map(file => readFileSync(file, 'utf8'))
const restore = () => files.forEach((file, index) => writeFileSync(file, originals[index]))

try {
  for (let i = 0; i < 60; i++) {
    await wait(500)
    try { if ((await fetch(`http://localhost:${appPort}/`)).ok) break } catch {}
  }
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 3 } })
  const page = await browser.newPage()
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }])
  await page.evaluateOnNewDocument(() => localStorage.removeItem('pintell:dock'))
  await page.goto(`http://localhost:${appPort}/`, { waitUntil: 'load' })
  await page.waitForFunction(() => !!document.querySelector('pintell-widget'))
  await wait(1200)
  const rects = {}
  const box = selector => page.evaluate((selector) => {
    const [host, inner] = selector.split(' >>> ')
    const element = inner ? document.querySelector(host).shadowRoot.querySelector(inner) : document.querySelector(host)
    const r = element?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null
  }, selector)
  const record = async (name, selectors) => {
    rects[name] = {}
    for (const [key, selector] of Object.entries(selectors))
      rects[name][key] = await box(selector)
  }
  const shot = name => page.screenshot({ path: join(out, `${name}.png`) })
  const point = async (selector, fx = 0.5, fy = 0.5) => {
    const box = await (await page.$(selector)).boundingBox()
    return [box.x + box.width * fx, box.y + box.height * fy]
  }
  const add = async (selector, text, fx, fy, capture) => {
    const [x, y] = await point(selector, fx, fy)
    await page.mouse.move(x, y, { steps: 10 })
    await wait(500)
    if (capture) {
      await shot('1-select')
      await record('1-select', { focus: '.stat:nth-child(3)', dock: 'pintell-widget >>> .pt-dock' })
    }
    await page.mouse.click(x, y)
    await wait(700)
    await page.keyboard.type(text, { delay: 6 })
    await wait(300)
    if (capture) {
      await shot('2-write')
      await record('2-write', { focus: 'pintell-widget >>> .pt-draft', target: '.stat:nth-child(3)', dock: 'pintell-widget >>> .pt-dock' })
    }
    await page.keyboard.down('Meta'); await page.keyboard.press('Enter'); await page.keyboard.up('Meta')
    await wait(2200)
  }

  await page.keyboard.down('Meta'); await page.keyboard.press('KeyC'); await page.keyboard.press('KeyF'); await page.keyboard.up('Meta')
  await wait(900)
  await add('.stat:nth-child(3) .delta', 'Show churn in red only when it goes up', 0.5, 0.5, true)
  await add('.bar-wrap:nth-child(9) .bar', 'Use our red accent for the bars', 0.5, 0.3)
  await add('.export', 'Make Export the primary button', 0.5, 0.5)
  await page.keyboard.press('Escape')
  await page.mouse.move(700, 60)
  await wait(900)
  await shot('3-ready')
  await record('3-ready', { focus: 'pintell-widget >>> .pt-stack' })

  const stack = await page.evaluate(() => {
    const root = document.querySelector('pintell-widget').shadowRoot
    const style = document.createElement('style')
    style.id = 'cover-style'
    style.textContent = '.pt-pin { display: none !important }'
    root.appendChild(style)
    const page = document.createElement('style')
    page.id = 'cover-page'
    page.textContent = 'html, body { background: transparent !important } #app { visibility: hidden }'
    document.head.appendChild(page)
    const box = root.querySelector('.pt-stack').getBoundingClientRect()
    return { x: box.x, y: box.y, width: box.width, height: box.height }
  })
  await wait(300)
  const pad = 64
  await page.screenshot({ path: join(out, 'cover-bar.png'), omitBackground: true, clip: { x: stack.x - pad, y: stack.y - pad, width: stack.width + pad * 2, height: stack.height + pad * 2 } })
  await page.evaluate(() => {
    document.querySelector('#cover-page')?.remove()
    document.querySelector('pintell-widget').shadowRoot.querySelector('#cover-style')?.remove()
  })

  await page.evaluate(() => [...document.querySelector('pintell-widget').shadowRoot.querySelectorAll('button')].find(b => b.textContent.includes('Send to Claude'))?.click())
  await wait(800)
  const mcp = new Client({ name: 'readme', version: '0' })
  await mcp.connect(new StdioClientTransport({ command: 'node', args: [CLI, 'mcp'], env, cwd: exampleDir }))
  await wait(600)
  const listed = JSON.parse((await mcp.callTool({ name: 'pintell_get_comments', arguments: {} })).content[0].text)
  const byText = text => listed.comments.find(comment => comment.text.startsWith(text))
  writeFileSync(files[1], originals[1].replace('.delta { margin: 0; color: #ff6b5e; font-size: 13px; }\n.delta.up { color: #5fd38d; }', '.delta { margin: 0; color: #5fd38d; font-size: 13px; }\n.delta:not(.up) { color: #ff6b5e; }'))
  writeFileSync(files[0], originals[0]
    .replace('background: linear-gradient(#f2f2f3, #6d6d73);', 'background: linear-gradient(#ff5a4f, #b3261e);')
    .replace('.export { height: 36px; padding: 0 16px; border: 1px solid #2a2a2e; border-radius: 10px; background: #161618; color: #f2f2f3;', '.export { height: 36px; padding: 0 16px; border: 0; border-radius: 10px; background: #f2f2f3; color: #0b0b0c;'))
  await wait(1500)
  await mcp.callTool({ name: 'pintell_resolve', arguments: { id: byText('Use our red').id, reply: 'Bars now use the red accent in App.vue.' } })
  await wait(300)
  await mcp.callTool({ name: 'pintell_resolve', arguments: { id: byText('Make Export').id, reply: 'Export is now the solid primary button.' } })
  await wait(800)
  await page.evaluate(() => document.querySelector('pintell-widget').shadowRoot.querySelector('.pt-reopen')?.click())
  await wait(1400)
  await page.mouse.move(700, 60)
  await shot('4-done')
  await record('4-done', { focus: 'pintell-widget >>> .pt-stack' })
  writeFileSync(join(out, 'rects.json'), JSON.stringify(rects, null, 2))
  await mcp.close()
  await browser.close()
  console.log('saved to', out)
}
catch (error) {
  console.error(error)
}
finally {
  restore()
  dev.kill()
  fakeClaude.kill()
  spawnSync('sh', ['-c', `lsof -ti tcp:${bridgePort} -sTCP:LISTEN | xargs kill 2>/dev/null; lsof -ti tcp:${appPort} -sTCP:LISTEN | xargs kill 2>/dev/null; rm -rf ${exampleDir}/.pintell`])
  process.exit(0)
}
