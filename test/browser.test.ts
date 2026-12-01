import type { Browser, Page } from 'puppeteer-core'
import type { ChildProcess } from 'node:child_process'
import { afterAll, beforeAll, beforeEach, expect, setDefaultTimeout, test as bunTest } from 'bun:test'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import puppeteer from 'puppeteer-core'
import { chrome, chromeArgs } from './chrome'

setDefaultTimeout(40_000)

const root = join(import.meta.dir, '..')
const CLI = join(root, 'claude-plugin', 'dist', 'pintell.mjs')
const example = join(root, 'examples', 'showcase')
const SESSION = 'browser-test'
const BRIDGE_PORT = 47960
const APP = 'http://localhost:5198/'

// Without Chrome these are skipped on your machine, but CI must never skip them silently.
bunTest.skipIf(!process.env.CI)('CI has Chrome', () => expect(chrome).toBeTruthy())
const test = bunTest.skipIf(!chrome)

const home = mkdtempSync(join(tmpdir(), 'pintell-browser-'))
let claude: ChildProcess
let dev: ChildProcess
let browser: Browser
let page: Page
let errors: string[] = []

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

beforeAll(async () => {
  if (!chrome)
    return
  const { CLAUDE_CODE_MESSAGING_SOCKET, CLAUDE_CODE_MESSAGING_TOKEN, CLAUDE_CODE_SESSION_ID, ...clean } = process.env
  claude = spawn('sleep', ['600'], { stdio: 'ignore' })
  const env = { ...clean, NODE_ENV: 'development', PINTELL_HOME: home, PINTELL_PORT: String(BRIDGE_PORT), CLAUDE_PID: String(claude.pid) } as Record<string, string>
  spawnSync('node', [CLI, 'hook', 'session-start'], { input: JSON.stringify({ session_id: SESSION, cwd: example, session_title: 'Browser test' }), env })
  dev = spawn('node', [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', '5198', '--strictPort'], { cwd: example, env, stdio: 'ignore' })
  for (let i = 0; i < 100; i++) {
    if (await fetch(APP).then(response => response.ok, () => false))
      break
    await wait(200)
  }
  browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: chromeArgs })
}, 60_000)

afterAll(async () => {
  await browser?.close()
  dev?.kill()
  claude?.kill()
  spawnSync('sh', ['-c', `lsof -ti tcp:${BRIDGE_PORT} -sTCP:LISTEN | xargs kill 2>/dev/null`])
  rmSync(home, { recursive: true, force: true })
  rmSync(join(example, '.pintell', SESSION), { recursive: true, force: true })
})

interface Box { x: number, y: number, width: number, height: number }

/** Bounding box of an element inside the widget, or null. */
function box(selector: string) {
  return page.evaluate((query): Box | null => {
    const rect = document.querySelector('pintell-widget')?.shadowRoot?.querySelector(query)?.getBoundingClientRect()
    return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null
  }, selector)
}

const text = (selector: string) => page.evaluate(query => document.querySelector('pintell-widget')?.shadowRoot?.querySelector(query)?.textContent?.trim() ?? null, selector)
const card = () => page.evaluate(() => document.querySelector('pintell-widget')?.shadowRoot?.querySelector<HTMLTextAreaElement>('.pt-draft textarea')?.value ?? null)
const userSelect = () => page.evaluate(() => document.documentElement.style.userSelect)

async function until(check: () => Promise<unknown>, what: string) {
  for (let i = 0; i < 100; i++) {
    if (await check())
      return
    await wait(50)
  }
  throw new Error(`Timed out: ${what}`)
}

/** Waits until an element in the widget stops moving, then returns its box. */
async function settled(selector: string) {
  let last = ''
  let result: Box | null = null
  await until(async () => {
    await wait(120)
    result = await box(selector)
    const now = JSON.stringify(result)
    const same = !!result && now === last
    last = now
    return same
  }, `${selector} to settle`)
  return result!
}

async function click(selector: string) {
  const at = await settled(selector)
  await page.mouse.click(at.x + Math.min(at.width / 2, 40), at.y + at.height / 2)
}

async function altClick(selector: string, offset = 10) {
  const at = (await (await page.$(selector))!.boundingBox())!
  await page.keyboard.down('Alt')
  await page.mouse.click(at.x + offset, at.y + 10)
  await page.keyboard.up('Alt')
}

async function save() {
  await page.keyboard.down('Meta')
  await page.keyboard.press('Enter')
  await page.keyboard.up('Meta')
}

async function openWidget() {
  await page.evaluate(() => (window as any).pintell.open())
  await until(async () => await text('.pt-select') === 'Browser test', 'session')
  await settled('.pt-dock')
}

async function addComment(value: string) {
  await altClick('h1')
  await until(async () => await card() !== null, 'card')
  await page.keyboard.type(value)
  await save()
  await until(async () => await card() === null && await text('.pt-item-text') === value, 'comment saved')
}

async function startDrag() {
  const grip = await settled('.pt-grip')
  await page.mouse.move(grip.x + 8, grip.y + 16)
  await page.mouse.down()
  await page.mouse.move(grip.x + 60, grip.y - 200, { steps: 5 })
  expect(await userSelect()).toBe('none')
}

beforeEach(async () => {
  if (!chrome)
    return
  await page?.close()
  rmSync(join(example, '.pintell', SESSION), { recursive: true, force: true })
  // A fresh context: no saved position, draft or session from the previous test.
  page = await (await browser.createBrowserContext()).newPage()
  await page.setViewport({ width: 1280, height: 800 })
  errors = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warn')
      errors.push(message.text())
  })
  await page.goto(APP, { waitUntil: 'load' })
  await page.waitForFunction(() => !!(window as any).pintell)
})

test('+ Add keeps the text typed while editing', async () => {
  await openWidget()
  await addComment('First')
  await click('.pt-item-text')
  await until(async () => await card() === 'First', 'edit card')
  await page.keyboard.type(' more')
  await click('.pt-add')
  await wait(300)
  expect(await card()).toBe('First more')
  expect(await text('.pt-notice')).toContain('Save or cancel')
  await save()
  await until(async () => await text('.pt-item-text') === 'First more', 'edit saved')
  expect(errors).toEqual([])
})

test('alt + click keeps the text of a new comment, and says why', async () => {
  await openWidget()
  await page.keyboard.press('Escape')
  await altClick('h1')
  await until(async () => await card() !== null, 'card')
  await page.keyboard.type('Half written')
  await altClick('.feature')
  await wait(300)
  expect(await card()).toBe('Half written')
  expect(await text('.pt-notice, .pt-draft-notice')).toContain('Save or cancel')
})

test('alt + click and + Add still work when nothing was typed', async () => {
  await openWidget()
  await addComment('First')
  await page.keyboard.press('Escape')
  await altClick('h1', 200) // clear of the pin
  await until(async () => await card() === '', 'empty card')
  await page.evaluate(() => document.querySelector('pintell-widget')!.shadowRoot!.querySelector<HTMLElement>('.pt-add')!.click())
  await until(async () => await card() === null, 'empty card dropped')
  await page.keyboard.press('Escape')
  await altClick('h1', 200) // clear of the pin
  await until(async () => await card() === '', 'card opens again')
  expect(errors).toEqual([])
})

test('closing during a drag releases the page', async () => {
  await openWidget()
  await page.keyboard.press('Escape')
  await startDrag()
  await page.evaluate(() => (window as any).pintell.close())
  await until(async () => await box('.pt-stack') === null, 'panel closed')
  expect(await userSelect()).toBe('')
  await page.mouse.up()
  await openWidget()
  const before = await settled('.pt-dock')
  await page.mouse.move(before.x + before.width - 220, before.y + 8)
  await page.mouse.move(before.x + before.width - 260, before.y + 30, { steps: 4 })
  await wait(600)
  expect(await box('.pt-dock')).toEqual(before)
})

test('Esc during a drag puts the panel back and leaves it open', async () => {
  await openWidget()
  const before = await settled('.pt-dock')
  await startDrag()
  await page.keyboard.press('Escape')
  expect(await userSelect()).toBe('')
  await page.mouse.move(300, 300)
  await page.mouse.up()
  expect(await settled('.pt-dock')).toEqual(before)
  expect(await page.evaluate(() => document.documentElement.style.cursor)).toBe('crosshair')
})

for (const width of [375, 320]) {
  test(`every panel control fits in a ${width}px window`, async () => {
    await openWidget()
    await addComment('First')
    for (const state of ['selecting', 'paused']) {
      if (state === 'paused')
        await page.keyboard.press('Escape')
      await page.setViewport({ width, height: 667 })
      const dock = await settled('.pt-dock')
      const controls = await page.evaluate(() => [...document.querySelector('pintell-widget')!.shadowRoot!.querySelectorAll('.pt-dock button, .pt-copy')].map((element) => {
        const rect = element.getBoundingClientRect()
        return { name: element.className, left: rect.left, right: rect.right, width: rect.width }
      }))
      for (const control of controls) {
        expect(control.left, control.name).toBeGreaterThanOrEqual(dock.x)
        expect(control.right, control.name).toBeLessThanOrEqual(dock.x + dock.width)
      }
      expect(controls.find(item => item.name.includes('pt-copy'))!.width).toBeGreaterThan(160)
      const toggle = controls.find(item => item.name.includes('pt-toggle'))!
      const send = controls.find(item => item.name.includes('pt-cta'))!
      expect(send.left - toggle.right, 'Pause and Send stay apart').toBeGreaterThan(40)
    }
  })
}

test('the Send button label keeps its space, and shortens in a narrow window', async () => {
  // innerText is what the user sees. textContent keeps spaces that the layout drops.
  const label = () => page.evaluate(() => document.querySelector('pintell-widget')?.shadowRoot?.querySelector<HTMLElement>('.pt-dock .pt-cta')?.innerText ?? null)
  await openWidget()
  await addComment('Label')
  await settled('.pt-dock .pt-cta')
  expect(await label()).toBe('Send to Claude')
  await page.setViewport({ width: 480, height: 800 })
  await settled('.pt-dock .pt-cta')
  expect(await label()).toBe('Send')
})

test('folding and sending while selecting logs no errors', async () => {
  await openWidget()
  await addComment('First')
  const grip = await settled('.pt-grip')
  await page.mouse.move(grip.x + 8, grip.y + 16)
  await page.mouse.down()
  await page.mouse.move(grip.x, 798, { steps: 8 })
  await page.mouse.up()
  await settled('.pt-icon')
  await click('.pt-fold-send')
  await until(async () => (await text('.pt-icon-notice'))?.startsWith('Sent 1 comment'), 'sent')
  expect(await box('.pt-fold-send')).toBeNull()
  expect(errors).toEqual([])
})

test('a double click on Send sends once', async () => {
  await openWidget()
  await addComment('First')
  await settled('.pt-cta')
  const sent = await page.evaluate(() => {
    let count = 0
    const original = WebSocket.prototype.send
    WebSocket.prototype.send = function (data) {
      if (JSON.parse(String(data)).type === 'send')
        count++
      return original.call(this, data)
    }
    const button = document.querySelector('pintell-widget')!.shadowRoot!.querySelector<HTMLElement>('.pt-cta')!
    button.click()
    button.click()
    return count
  })
  expect(sent).toBe(1)
})

function captureRequests() {
  return page.evaluate(() => performance.getEntriesByType('resource').filter(entry => /\/dist\/capture\.js/.test(entry.name)).length)
}

test('the screenshot code loads only when selecting starts', async () => {
  await wait(600)
  expect(await captureRequests()).toBe(0)
  await openWidget()
  await until(async () => await captureRequests() === 1, 'capture code to load')
  await addComment('With a picture')
  await until(async () => await box('.pt-thumb'), 'thumbnail')
  expect(await captureRequests()).toBe(1)
  expect(errors).toEqual([])
})

test('with screenshots off, the screenshot code never loads', async () => {
  const set = (value: boolean) => page.evaluate(async (screenshots, port, session) => {
    const { token } = (document.querySelector('pintell-widget') as any).config
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${token}`)
    await new Promise(resolve => (socket.onopen = resolve))
    socket.send(JSON.stringify({ type: 'hello', role: 'browser' }))
    socket.send(JSON.stringify({ type: 'settings', sessionId: session, settings: { screenshots } }))
    await new Promise(resolve => setTimeout(resolve, 300))
    socket.close()
  }, value, BRIDGE_PORT, SESSION)
  await set(false)
  try {
    await page.reload({ waitUntil: 'load' })
    await wait(800)
    await openWidget()
    await addComment('No picture')
    expect(await captureRequests()).toBe(0)
    expect(await box('.pt-thumb')).toBeNull()
  }
  finally {
    await set(true)
  }
})
