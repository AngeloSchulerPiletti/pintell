import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import puppeteer from 'puppeteer-core'

const out = resolve(process.argv[2] ?? tmpdir())
mkdirSync(out, { recursive: true })
const repo = resolve(import.meta.dirname, '..')
const CLI = join(repo, 'claude-plugin', 'dist', 'pintell.mjs')
const exampleDir = join(repo, 'examples', 'showcase')
const home = mkdtempSync(join(tmpdir(), 'pintell-drag-'))
const bridgePort = 47950
const appPort = 5197
const fakeClaude = spawn('sleep', ['600'], { stdio: 'ignore' })
const { CLAUDE_CODE_MESSAGING_SOCKET, CLAUDE_CODE_MESSAGING_TOKEN, CLAUDE_CODE_SESSION_ID, ...cleanEnv } = process.env
const env = { ...cleanEnv, PINTELL_HOME: home, PINTELL_PORT: String(bridgePort), CLAUDE_PID: String(fakeClaude.pid) }
spawnSync('node', [CLI, 'hook', 'session-start'], { input: JSON.stringify({ session_id: 'drag-check', cwd: exampleDir, session_title: 'Drag check' }), env })
const dev = spawn('npx', ['vite', '--port', String(appPort), '--strictPort'], { cwd: exampleDir, env, stdio: 'ignore' })
const wait = ms => new Promise(r => setTimeout(r, ms))
const errors = []
try {
  for (let i = 0; i < 60; i++) { await wait(500); try { if ((await fetch(`http://localhost:${appPort}/`)).ok) break } catch {} }
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 } })
  const page = await browser.newPage()
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(`http://localhost:${appPort}/`, { waitUntil: 'load' })
  await page.waitForFunction(() => !!document.querySelector('pintell-widget'))
  await wait(1200)
  const shot = name => page.screenshot({ path: join(out, `drag-${name}.png`) })
  await page.keyboard.down('Meta'); await page.keyboard.press('KeyC'); await page.keyboard.press('KeyF'); await page.keyboard.up('Meta')
  await wait(700)
  const add = async (selector, text) => {
    const box = await (await page.$(selector)).boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await wait(600)
    await page.keyboard.type(text)
    await page.keyboard.down('Meta'); await page.keyboard.press('Enter'); await page.keyboard.up('Meta')
    await wait(1800)
  }
  await add('button.primary', 'First comment')
  await page.keyboard.press('Escape')
  await wait(500)
  const rects = () => page.evaluate(() => {
    const root = document.querySelector('pintell-widget').shadowRoot
    const r = el => { const b = el?.getBoundingClientRect(); return b ? [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)] : null }
    const list = root.querySelector('.pt-list-card')?.getBoundingClientRect()
    const item = root.querySelector('.pt-item')?.getBoundingClientRect()
    return { dock: r(root.querySelector('.pt-dock')), list: r(root.querySelector('.pt-list-card')), itemOffset: item && list ? Math.round(item.x - list.x) : null, selection: String(getSelection()) }
  })
  console.log('before', JSON.stringify(await rects()))
  await shot('1-before')
  const dock = await page.evaluate(() => { const b = document.querySelector('pintell-widget').shadowRoot.querySelector('.pt-copy').getBoundingClientRect(); return { x: b.x + 20, y: b.y + b.height / 2 } })
  await page.mouse.move(dock.x, dock.y)
  await page.mouse.down()
  for (let i = 1; i <= 20; i++) { await page.mouse.move(dock.x - i * 20, dock.y - i * 15); await wait(16) }
  console.log('mid', JSON.stringify(await rects()))
  await shot('2-mid')
  await page.mouse.up()
  await wait(400)
  console.log('after', JSON.stringify(await rects()))
  await shot('3-after')
  const near = await (await page.$('.feature:nth-child(1)')).boundingBox()
  await page.keyboard.down('Meta'); await page.keyboard.press('KeyC'); await page.keyboard.press('KeyF'); await page.keyboard.up('Meta')
  await wait(300)
  await page.keyboard.down('Meta'); await page.keyboard.press('KeyC'); await page.keyboard.press('KeyF'); await page.keyboard.up('Meta')
  await wait(700)
  await page.mouse.click(near.x + near.width / 2, near.y + near.height - 20)
  await wait(700)
  console.log('draft', JSON.stringify(await page.evaluate(() => {
    const root = document.querySelector('pintell-widget').shadowRoot
    const r = el => { const b = el?.getBoundingClientRect(); return b ? [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)] : null }
    return { draft: r(root.querySelector('.pt-draft')), stack: r(root.querySelector('.pt-stack')), stackHidden: root.querySelector('.pt-stack')?.classList.contains('pt-stack-hidden') }
  })))
  await wait(400)
  await shot('4-draft-low')
  await page.keyboard.press('Escape')
  await wait(600)
  console.log('after cancel hidden?', await page.evaluate(() => document.querySelector('pintell-widget').shadowRoot.querySelector('.pt-stack')?.classList.contains('pt-stack-hidden')))
  await page.keyboard.press('Escape')
  await wait(400)
  await page.evaluate(() => [...document.querySelector('pintell-widget').shadowRoot.querySelectorAll('button')].find(b => b.textContent.trim() === 'Hide')?.click())
  await wait(700)
  await shot('5-reopen')
  const reopen = await page.evaluate(() => { const b = document.querySelector('pintell-widget').shadowRoot.querySelector('.pt-reopen'); const r = b?.getBoundingClientRect(); return r ? { text: b.textContent.trim().replace(/\s+/g, ' '), right: Math.round(innerWidth - r.right), top: Math.round(r.top) } : null })
  console.log('reopen', JSON.stringify(reopen))
  await page.evaluate(() => document.querySelector('pintell-widget').shadowRoot.querySelector('.pt-reopen')?.click())
  await wait(700)
  console.log('list back', await page.evaluate(() => !!document.querySelector('pintell-widget').shadowRoot.querySelector('.pt-list-card')))
  await browser.close()
}
catch (error) { console.error('FAILED', error) }
finally {
  console.log('errors', errors)
  dev.kill(); fakeClaude.kill()
  spawnSync('sh', ['-c', `lsof -ti tcp:${bridgePort} -sTCP:LISTEN | xargs kill 2>/dev/null; lsof -ti tcp:${appPort} -sTCP:LISTEN | xargs kill 2>/dev/null; rm -rf ${exampleDir}/.pintell/drag-check`])
  process.exit(0)
}
