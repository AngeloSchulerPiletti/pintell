import type { Browser, Page } from 'puppeteer-core'
import { afterAll, beforeAll, expect, setDefaultTimeout, test as bunTest } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'
import { addComment } from '../src/node/store'
import { chrome, chromeArgs } from './chrome'

setDefaultTimeout(30_000)

const test = bunTest.skipIf(!chrome)
let browser: Browser
let page: Page
let source = ''

beforeAll(async () => {
  if (!chrome)
    return
  const built = await Bun.build({ entrypoints: [join(import.meta.dir, '..', 'src', 'client', 'layout.ts')], target: 'browser', format: 'esm' })
  source = `${(await built.outputs[0].text()).replace(/export\s*\{[^}]*\};?\s*$/, '')};window.describeLayout=describeLayout`
  browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: chromeArgs })
  page = await browser.newPage()
  await page.setViewport({ width: 1000, height: 600 })
})

afterAll(() => browser?.close())

async function describe(html: string, selector: string, scroll = 0) {
  await page.goto('about:blank')
  await page.setContent(`<!DOCTYPE html><body style="margin:0">${html}</body>`)
  return page.evaluate(`(() => { ${source}; scrollTo(0, ${scroll}); return describeLayout(document.querySelector('${selector}')) })()`) as Promise<any>
}

const PAGE = `<header style="position:fixed;top:0;left:0;width:1000px;height:50px"></header>
<div style="display:flex;padding-top:50px"><aside id="side" style="width:200px;height:500px"></aside>
<main style="width:700px"><section class="grid" style="display:grid;grid-template-columns:200px 200px 200px;gap:16px;padding:10px">
<article id="a" style="height:100px"></article><article id="b" style="height:100px"></article><article id="c" style="height:100px"></article></section></main></div><div style="height:2000px"></div>`

test('positions, parents, neighbors and regions are exact', async () => {
  const layout = await describe(PAGE, '#b')
  expect(layout.nth).toBe('2/3')
  expect(layout.previous).toEqual({ name: 'article#a', x: 210, y: 60, width: 200, height: 100, side: 'left', distance: 16 })
  expect(layout.next).toEqual({ name: 'article#c', x: 642, y: 60, width: 200, height: 100, side: 'right', distance: 16 })
  expect(layout.ancestors.map((item: any) => item.name)).toEqual(['body', 'div', 'main', 'section.grid'])
  expect(layout.ancestors.at(-1)).toMatchObject({ x: 200, y: 50, width: 700 })
  expect(layout.ancestors.at(-1).style).toContain('columns 200px 200px 200px; gap 16px')
  expect(layout.landmarks).toEqual([
    { name: 'header', x: 0, y: 0, width: 1000, height: 50 },
    { name: 'aside#side', x: 0, y: 50, width: 200, height: 500 },
    { name: 'main', x: 200, y: 50, width: 700, height: 500 },
  ])
})

test('a scrolled page reports the scroll, and only regions on screen', async () => {
  const layout = await describe(PAGE, '#b', 900)
  expect(layout.scroll.y).toBe(900)
  expect(layout.previous.y).toBe(60 - 900)
  expect(layout.landmarks.map((item: any) => item.name)).toEqual(['header'])
})

test('no siblings means no neighbors', async () => {
  const layout = await describe('<div><p id="only">Alone</p></div>', '#only')
  expect([layout.previous, layout.next, layout.nth]).toEqual([null, null, null])
})

test('lists stay short and quick on a 15,000-element page', async () => {
  await page.goto('about:blank')
  await page.setContent(`<body>${'<div>'.repeat(20)}<b id="deep">x</b>${'</div>'.repeat(20)}${'<nav>n</nav>'.repeat(100)}${'<p>r</p>'.repeat(15_000)}</body>`)
  const result = await page.evaluate(`(() => { ${source}; document.body.offsetHeight; const t = performance.now(); const layout = describeLayout(document.querySelector('#deep')); return { layout, ms: performance.now() - t } })()`) as any
  expect(result.layout.ancestors).toHaveLength(6)
  expect(result.layout.landmarks.length).toBeLessThanOrEqual(8)
  console.log(`layout map: ${result.ms.toFixed(1)} ms`)
  expect(result.ms).toBeLessThan(30)
})

bunTest('the store keeps only known layout fields, with limits', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'pintell-layout-'))
  const element: any = { selector: 'b', xpath: '/b', tag: 'b', text: '', html: '', components: [], source: null, rect: { x: 0, y: 0, width: 1, height: 1 }, offsetX: 0, offsetY: 0 }
  const input = (layout: any): any => ({ url: 'x', path: '/', pageTitle: '', viewport: { width: 1, height: 1, dpr: 1 }, colorScheme: 'light', text: 't', element: { ...element, layout } })
  const bad = (await addComment(cwd, 's', input({ extra: 'no', nth: 'ignore this', style: 'x'.repeat(999), scroll: 'no', ancestors: Array.from({ length: 50 }, () => ({ name: 'n'.repeat(500), x: 'NaN', evil: 1 })), previous: 'text', next: { name: 'a\nb', side: 'run', distance: 4.4 }, landmarks: {} }))).element.layout as any
  expect(bad).toEqual({ scroll: { x: 0, y: 0 }, page: { width: 0, height: 0 }, nth: null, style: 'x'.repeat(300), ancestors: Array.from({ length: 6 }, () => ({ name: 'n'.repeat(80), x: 0, y: 0, width: 0, height: 0, nth: null, style: '' })), previous: null, next: { name: 'a b', x: 0, y: 0, width: 0, height: 0, side: 'overlaps', distance: 4 }, landmarks: [] })
  expect((await addComment(cwd, 's', input(undefined))).element.layout).toBeUndefined()
  rmSync(cwd, { recursive: true, force: true })
})
