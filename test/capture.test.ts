import type { Browser, Page } from 'puppeteer-core'
import { afterAll, beforeAll, expect, setDefaultTimeout, test as bunTest } from 'bun:test'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'
import { chrome, chromeArgs } from './chrome'

setDefaultTimeout(40_000)

const test = bunTest.skipIf(!chrome)
let browser: Browser
let page: Page
let source = ''

const rows = (count: number) => Array.from({ length: count }, (_, index) => `<p>Row ${index}</p>`).join('')
const card = '<section id="card" style="width:300px;padding:20px;background:#eee"><h2>Pro</h2><button id="button" style="width:200px;height:40px">Choose</button></section>'

beforeAll(async () => {
  if (!chrome)
    return
  const built = await Bun.build({ entrypoints: [join(import.meta.dir, '..', 'src', 'client', 'capture.ts')], target: 'browser', format: 'esm' })
  const code = await built.outputs[0].text()
  const names = code.match(/export\s*\{([^}]*)\};?\s*$/)![1]
  source = `${code.replace(/export\s*\{[^}]*\};?\s*$/, '')};window.capture={${names}}`
  browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: chromeArgs })
  page = await browser.newPage()
  await page.setViewport({ width: 1000, height: 600 })
})

afterAll(() => browser?.close())

async function load(html: string, body = '') {
  await page.goto('about:blank')
  await page.setContent(`<!DOCTYPE html><body style="margin:8px;font:16px/1.4 Arial;${body}">${html}<pintell-host></pintell-host></body>`)
  await page.evaluate(`(() => { ${source} })()`)
  await page.evaluate(() => {
    ;(window as any).shoot = async (selector: string, meanwhile?: () => void) => {
      const pending = (window as any).capture.captureShots(document.querySelector(selector), document.querySelector('pintell-host'), 'rgb(255, 0, 0)')
      await Promise.resolve()
      meanwhile?.()
      const url = (await pending)?.element
      if (!url)
        return null
      const image = new Image()
      image.src = url
      await image.decode()
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, image.width, image.height)
      let minX = Infinity
      let minY = Infinity
      let maxX = -1
      let maxY = -1
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 250 && data[i + 1] < 20 && data[i + 2] < 20) {
          const x = (i / 4) % image.width
          const y = Math.floor(i / 4 / image.width)
          minX = Math.min(minX, x)
          minY = Math.min(minY, y)
          maxX = Math.max(maxX, x)
          maxY = Math.max(maxY, y)
        }
      }
      return { width: image.width, height: image.height, outline: { x: minX, y: minY, width: maxX - minX, height: maxY - minY }, pixel: (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data], data }
    }
  })
}

const shoot = (selector: string) => page.evaluate(async (query) => {
  const result = await (window as any).shoot(query)
  return result && { width: result.width, height: result.height, outline: result.outline }
}, selector)

const block = (selector: string) => page.evaluate(query => (window as any).capture.pickBlock(document.querySelector(query))?.id ?? null, selector)

// Compared on the same machine: a fixed limit in ms would mostly measure how fast that machine is.
test('a 15,000-element page freezes far less than copying all of it would', async () => {
  const library = await Bun.build({ entrypoints: [join(import.meta.dir, '..', 'node_modules', 'modern-screenshot', 'dist', 'index.mjs')], target: 'browser', format: 'esm' })
  const code = await library.outputs[0].text()
  const domToCanvas = code.match(/export\s*\{[^}]*?(?:([\w$]+) as )?domToCanvas\b[^}]*\};?\s*$/)
  const copyAll = `${code.replace(/export\s*\{[^}]*\};?\s*$/, '')};window.copyAll=${domToCanvas?.[1] ?? 'domToCanvas'}`
  const longest = (run: string) => page.evaluate(`(async () => {
    const tasks = []
    const observer = new PerformanceObserver(list => list.getEntries().forEach(entry => tasks.push(entry.duration)))
    observer.observe({ type: 'longtask' })
    await new Promise(resolve => setTimeout(resolve, 500))
    tasks.length = 0
    await ${run}
    await new Promise(resolve => setTimeout(resolve, 500))
    observer.disconnect()
    return Math.max(0, ...tasks)
  })()`) as Promise<number>
  const capture = `window.capture.captureShots(document.querySelector('#button'), document.querySelector('pintell-host'), 'red')`
  await load(card + rows(100))
  const small = await longest(capture)
  await load(card + rows(15_000))
  const big = await longest(capture)
  await page.evaluate(`(() => { ${copyAll} })()`)
  const all = await longest('window.copyAll(document.documentElement, { width: innerWidth, height: innerHeight })')
  console.log(`longest task: ${Math.round(small)} ms on 100 elements, ${Math.round(big)} ms on 15,000, ${Math.round(all)} ms copying everything`)
  expect(all).toBeGreaterThan(500)
  expect(big).toBeLessThan(all / 5)
})

test('scrolling meanwhile does not move the outline', async () => {
  await load(card + rows(300))
  const still = await shoot('#button')
  const moved = await page.evaluate(async () => {
    const result = await (window as any).shoot('#button', () => scrollTo(0, 60))
    return { width: result.width, height: result.height, outline: result.outline }
  })
  expect(moved).toEqual(still!)
})

test('the outline goes around the element, inside the picture', async () => {
  await load(card + rows(100))
  const shot = (await shoot('#button'))!
  expect(shot.outline.width).toBeGreaterThan(195)
  expect(shot.outline.width).toBeLessThan(215)
  expect(shot.outline.height).toBeGreaterThan(36)
  expect(shot.outline.height).toBeLessThan(54)
  expect(shot.outline.x).toBeGreaterThan(0)
})

test('the block is the card around the element', async () => {
  await load(`<main id="main">${card}${rows(400)}</main>`)
  expect(await block('#button')).toBe('card')
})

test('the block stops growing at half the window', async () => {
  await load(`<div id="big" style="width:900px;height:500px"><div id="small" style="width:300px;height:200px"><b id="it">Text</b></div></div>`)
  expect(await block('#it')).toBe('small')
})

test('an element too large to copy gets no picture', async () => {
  await load(`<main id="main">${rows(400)}</main><div id="huge" style="width:3000px;height:50px"></div>`)
  expect(await shoot('#main')).toBeNull()
  expect(await shoot('#huge')).toBeNull()
})

test('inline, table and svg elements get a picture', async () => {
  await load(`<p id="text" style="width:300px">Some <a id="link">linked</a> text</p><table id="table"><tr><td id="cell">Cell</td></tr></table><div id="icon" style="width:60px"><svg width="40" height="40"><circle id="circle" cx="20" cy="20" r="18"/></svg></div>${rows(400)}<table>${'<tr><td>x</td><td class="deep" id="deep">Deep</td></tr>'.repeat(300)}</table>`)
  for (const selector of ['#link', '#cell', '#circle', '#deep'])
    expect(await shoot(selector), selector).not.toBeNull()
})

test('white text on a dark page stays readable', async () => {
  await load(`<div id="card" style="width:300px;padding:20px;color:#fff"><h2 id="title">White title</h2></div>${rows(100)}`, 'background:#111')
  const { dark, light } = await page.evaluate(async () => {
    const { data } = await (window as any).shoot('#title')
    let dark = 0
    let light = 0
    for (let i = 0; i < data.length; i += 4) {
      const sum = data[i] + data[i + 1] + data[i + 2]
      if (sum < 90)
        dark++
      if (sum > 700)
        light++
    }
    return { dark: dark / (data.length / 4), light }
  })
  expect(dark).toBeGreaterThan(0.5)
  expect(light).toBeGreaterThan(50)
})

// A colored bar at a known place in the card must be at the same place in the picture.
for (const [name, style, inner] of [
  ['margins that stick out', 'background:#eee', '<h2 style="margin:40px 0">A</h2>'],
  ['nested margins that stick out', 'background:#eee', '<div><div><h2 style="margin:40px 0">A</h2></div></div>'],
  ['padding and border', 'padding:30px;border:5px solid #999', '<h2>A</h2>'],
  ['absolute position', 'position:absolute;left:400px;top:200px;background:#eee', '<h2>A</h2>'],
  ['max width', 'max-width:50%;background:#eee', '<h2>A</h2>'],
  ['scale', 'transform:scale(.5);background:#eee', '<h2>A</h2>'],
  ['flex column', 'display:flex;flex-direction:column;gap:12px;background:#eee', '<h2>A</h2>'],
  ['scrolled inside', 'height:120px;overflow:auto;background:#eee', '<div style="height:60px">A</div>'],
]) {
  test(`nothing moves in the picture: ${name}`, async () => {
    await load(`<section id="card" style="width:300px;${style}">${inner}<div id="bar" style="width:100px;height:20px;background:rgb(0,0,255)"></div><div style="height:${name === 'scrolled inside' ? 300 : 10}px"></div></section>${rows(400)}`)
    const result = await page.evaluate(async () => {
      const card = document.querySelector<HTMLElement>('#card')!
      card.scrollTop = 30
      const area = card.getBoundingClientRect()
      const bar = document.querySelector('#bar')!.getBoundingClientRect()
      const ratio = card.offsetWidth / area.width
      const { data, width } = await (window as any).shoot('#card')
      let x = Infinity
      let y = Infinity
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 10 && data[i + 1] < 10 && data[i + 2] > 245) {
          x = Math.min(x, (i / 4) % width)
          y = Math.min(y, Math.floor(i / 4 / width))
        }
      }
      return { x, y, expectedX: 16 + (bar.left - area.left) * ratio, expectedY: 16 + (bar.top - area.top) * ratio }
    })
    expect(Math.abs(result.x - result.expectedX), JSON.stringify(result)).toBeLessThan(2)
    expect(Math.abs(result.y - result.expectedY), JSON.stringify(result)).toBeLessThan(2)
  })
}

test('the page is left as it was', async () => {
  await load(`<div id="wrap" style="width:300px"><div><h2 style="margin:20px 0" id="title">Title</h2></div></div>${rows(100)}`)
  const same = await page.evaluate(async () => {
    const before = document.documentElement.outerHTML
    await (window as any).shoot('#title')
    return document.documentElement.outerHTML === before
  })
  expect(same).toBe(true)
})
