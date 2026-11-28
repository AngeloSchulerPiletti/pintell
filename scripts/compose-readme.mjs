import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import puppeteer from 'puppeteer-core'
import sharp from 'sharp'

const raw = resolve(process.argv[2])
const out = resolve(process.argv[3] ?? 'docs/readme')
mkdirSync(out, { recursive: true })
const rects = JSON.parse(readFileSync(join(raw, 'rects.json'), 'utf8'))
const VIEW = { width: 1440, height: 900 }
const SCALE = 3
const RED = '#e5372f'
const png = buffer => `data:image/png;base64,${buffer.toString('base64')}`

function union(...boxes) {
  const list = boxes.filter(Boolean)
  const x = Math.min(...list.map(b => b.x))
  const y = Math.min(...list.map(b => b.y))
  return { x, y, width: Math.max(...list.map(b => b.x + b.width)) - x, height: Math.max(...list.map(b => b.y + b.height)) - y }
}

function frameAround(box, pad, ratio) {
  let x = box.x - pad
  let y = box.y - pad
  let width = box.width + pad * 2
  let height = box.height + pad * 2
  if (width / height < ratio) {
    const grow = height * ratio - width
    x -= grow / 2
    width += grow
  }
  else {
    const grow = width / ratio - height
    y -= grow / 2
    height += grow
  }
  width = Math.min(width, VIEW.width)
  height = Math.min(height, VIEW.height)
  x = Math.min(Math.max(0, x), VIEW.width - width)
  y = Math.min(Math.max(0, y), VIEW.height - height)
  return { x, y, width, height }
}

async function crop(file, box) {
  return sharp(join(raw, file)).extract({
    left: Math.round(box.x * SCALE),
    top: Math.round(box.y * SCALE),
    width: Math.round(box.width * SCALE),
    height: Math.round(box.height * SCALE),
  }).png().toBuffer()
}

const css = `
* { margin: 0; box-sizing: border-box; }
body { width: 1600px; height: 1000px; overflow: hidden; background: ${RED}; font-family: -apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif; }
.window { position: absolute; left: 50%; overflow: hidden; border-radius: 18px; background: #0b0b0c; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.06), 0 50px 100px -30px rgba(70, 6, 2, 0.6); transform: translateX(-50%); }
.bar { position: relative; display: flex; align-items: center; height: 44px; padding: 0 18px; background: #232325; }
.lights { display: flex; gap: 8px; }
.lights span { width: 12px; height: 12px; border-radius: 99px; }
.url { position: absolute; left: 50%; transform: translateX(-50%); display: flex; align-items: center; justify-content: center; width: 260px; height: 28px; border-radius: 8px; background: #161618; color: #b4b4b9; font-size: 13px; }
.window img { display: block; width: 100%; }
.float { position: absolute; left: 50%; border-radius: calc(24px * var(--k)); box-shadow: 0 40px 90px -25px rgba(70, 6, 2, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.04); transform: translateX(-50%); }
`

const bar = '<div class="bar"><div class="lights"><span style="background:#ff5f57"></span><span style="background:#febc2e"></span><span style="background:#28c840"></span></div><div class="url">localhost:3000</div></div>'

function page(body) {
  return `<!doctype html><html><head><style>${css}</style></head><body>${body}</body></html>`
}

async function step(name, file, { focus, extra, pad, ratio, windowWidth, top, dock, minTop = 0 }) {
  const box = frameAround(union(focus, extra), pad, ratio)
  if (box.y < minTop)
    box.y = Math.min(minTop, VIEW.height - box.height)
  const shot = await crop(file, box)
  let body = `<div class="window" style="top:${top}px;width:${windowWidth}px">${bar}<img src="${png(shot)}"></div>`
  if (dock) {
    const dockShot = await crop(file, dock)
    const width = 760
    const k = width / dock.width
    body += `<img class="float" style="--k:${k};bottom:72px;width:${width}px" src="${png(dockShot)}">`
  }
  return { name, html: page(body) }
}

const steps = [
  await step('steps/select.png', '1-select.png', { focus: rects['1-select'].focus, pad: 56, ratio: 1.9, windowWidth: 1060, top: 72, dock: rects['1-select'].dock }),
  await step('steps/write.png', '2-write.png', { focus: rects['2-write'].focus, extra: rects['2-write'].target, pad: 40, ratio: 1.6, windowWidth: 960, top: 56, dock: rects['2-write'].dock, minTop: 98 }),
  await step('steps/send.png', '3-ready.png', { focus: rects['3-ready'].focus, pad: 40, ratio: 1.45, windowWidth: 1080, top: 72 }),
  await step('steps/reply.png', '4-done.png', { focus: rects['4-done'].focus, pad: 40, ratio: 1.25, windowWidth: 1000, top: 48 }),
]

const coverBar = readFileSync(join(raw, 'cover-bar.png'))
const cover = { name: 'cover.png', html: `<!doctype html><html><head><style>* { margin: 0 } body { width: 1600px; height: 800px; display: grid; place-items: center; background: ${RED}; } img { width: 820px; filter: drop-shadow(0 40px 80px rgba(80, 8, 4, 0.35)); }</style></head><body><img src="${png(coverBar)}"></body></html>`, height: 800 }

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
for (const item of [cover, ...steps]) {
  const tab = await browser.newPage()
  await tab.setViewport({ width: 1600, height: item.height ?? 1000, deviceScaleFactor: 2 })
  await tab.setContent(item.html, { waitUntil: 'load' })
  const buffer = await tab.screenshot()
  await sharp(buffer).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 }).toFile(join(out, item.name))
  await tab.close()
}
await browser.close()
console.log('composed into', out)
