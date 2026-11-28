import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import puppeteer from 'puppeteer-core'

const example = process.argv[2] ?? 'vite-vue'
const out = process.argv[3] ?? tmpdir()
const repo = resolve(import.meta.dirname, '..')
const CLI = join(repo, 'claude-plugin', 'dist', 'pintell.mjs')
const home = mkdtempSync(join(tmpdir(), 'pintell-home-'))
const exampleDir = join(repo, 'examples', example)
const bridgePort = 47970
const appPort = 5190
const wakeSocket = join(home, 'wake.sock')
const wakeLines = []
const wakeServer = net.createServer(c => c.on('data', d => wakeLines.push(...String(d).split('\n').filter(Boolean))))
await new Promise(r => wakeServer.listen(wakeSocket, r))
const fakeClaude = spawn('sleep', ['600'], { stdio: 'ignore' })
const env = { ...process.env, PINTELL_HOME: home, PINTELL_PORT: String(bridgePort), CLAUDE_PID: String(fakeClaude.pid), CLAUDE_CODE_MESSAGING_SOCKET: wakeSocket, CLAUDE_CODE_MESSAGING_TOKEN: 't' }
spawnSync('node', [CLI, 'hook', 'session-start'], { input: JSON.stringify({ session_id: 'browser-check', cwd: exampleDir, session_title: 'Fix the pricing page' }), env })

const dev = spawn(example === 'nuxt' ? 'npx' : 'npx', example === 'nuxt' ? ['nuxt', 'dev', '--port', String(appPort)] : ['vite', '--port', String(appPort), '--strictPort'], { cwd: exampleDir, env, stdio: ['ignore', 'pipe', 'pipe'] })
let devLog = ''
dev.stdout.on('data', d => (devLog += d))
dev.stderr.on('data', d => (devLog += d))
const errors = []
const cleanup = () => {
  dev.kill()
  fakeClaude.kill()
  wakeServer.close()
  spawnSync('sh', ['-c', `lsof -ti tcp:${bridgePort} -sTCP:LISTEN | xargs kill 2>/dev/null; lsof -ti tcp:${appPort} -sTCP:LISTEN | xargs kill 2>/dev/null`])
}
try {
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 500))
    try { if ((await fetch(`http://localhost:${appPort}/`)).ok) break } catch {}
  }
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 2 } })
  const page = await browser.newPage()
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`console.${m.type()}: ${m.text()}`) })
  await page.goto(`http://localhost:${appPort}/`, { waitUntil: 'load', timeout: 90000 })
  await page.waitForFunction(() => !!document.querySelector('pintell-widget'), { timeout: 60000 })
  await new Promise(r => setTimeout(r, 1500))
  const attr = await page.$eval('button', el => el.closest('[data-pintell-src]')?.getAttribute('data-pintell-src') ?? null)
  console.log('source attr on button:', attr)

  const chord = async () => { await page.keyboard.down('Meta'); await page.keyboard.press('KeyC'); await page.keyboard.press('KeyF'); await page.keyboard.up('Meta') }
  await chord()
  await new Promise(r => setTimeout(r, 900))
  const button = await page.$('button')
  const box = await button.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await new Promise(r => setTimeout(r, 400))
  await page.screenshot({ path: join(out, `${example}-1-open.png`) })
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await new Promise(r => setTimeout(r, 600))
  await page.keyboard.type('Make this button full width and a bit taller on mobile')
  await page.screenshot({ path: join(out, `${example}-2-draft.png`) })
  await page.keyboard.down('Meta'); await page.keyboard.press('Enter'); await page.keyboard.up('Meta')
  await new Promise(r => setTimeout(r, 2500))
  const h1 = await page.$('h1')
  const hb = await h1.boundingBox()
  await page.mouse.move(hb.x + 20, hb.y + 10)
  await new Promise(r => setTimeout(r, 400))
  await page.screenshot({ path: join(out, `${example}-3-picking.png`) })
  await page.mouse.click(hb.x + 20, hb.y + 10)
  await new Promise(r => setTimeout(r, 500))
  await page.keyboard.type('Title is too small')
  await page.keyboard.down('Meta'); await page.keyboard.press('Enter'); await page.keyboard.up('Meta')
  await new Promise(r => setTimeout(r, 2500))
  await page.keyboard.press('Escape')
  await new Promise(r => setTimeout(r, 600))
  await page.screenshot({ path: join(out, `${example}-4-list.png`) })

  const sendClicked = await page.evaluate(() => {
    const root = document.querySelector('pintell-widget').shadowRoot
    const send = [...root.querySelectorAll('button')].find(b => b.textContent.includes('Send to Claude'))
    send?.click()
    return !!send
  })
  await new Promise(r => setTimeout(r, 1200))
  await page.screenshot({ path: join(out, `${example}-5-sent.png`) })
  await page.evaluate(() => [...document.querySelector('pintell-widget').shadowRoot.querySelectorAll('button')].find(b => b.title === 'Settings')?.click())
  await new Promise(r => setTimeout(r, 900))
  await page.screenshot({ path: join(out, `${example}-6-settings.png`) })
  const folder = join(exampleDir, '.pintell', 'browser-check')
  const comments = JSON.parse(readFileSync(join(folder, 'comments.json'), 'utf8'))
  console.log(JSON.stringify({
    sendClicked,
    comments: comments.map(c => ({ text: c.text, status: c.status, components: c.element.components, source: c.element.source, selector: c.element.selector, shots: c.screenshots })),
    screenshots: existsSync(join(folder, 'screenshots')) ? readdirSync(join(folder, 'screenshots')) : [],
    wake: wakeLines.map(l => JSON.parse(l).type),
    errors,
  }, null, 2))
  await browser.close()
}
catch (error) {
  console.log('FAILED', error)
  console.log(devLog.slice(-3000))
  console.log(errors)
}
finally {
  if (!process.env.KEEP) spawnSync('node', [CLI, 'hook', 'session-end'], { input: JSON.stringify({ session_id: 'browser-check', cwd: exampleDir }), env })
  cleanup()
  process.exit(0)
}
