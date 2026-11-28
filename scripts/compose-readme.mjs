import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import puppeteer from 'puppeteer-core'
import sharp from 'sharp'

const raw = resolve(process.argv[2])
const out = resolve(process.argv[3] ?? 'docs/readme')
mkdirSync(out, { recursive: true })
const data = file => `data:image/png;base64,${readFileSync(file).toString('base64')}`

const cover = `<!doctype html><html><head><style>
* { margin: 0; box-sizing: border-box; }
body { width: 1600px; height: 800px; display: grid; place-items: center; background: #e5372f; }
img { width: 820px; filter: drop-shadow(0 40px 80px rgba(80, 8, 4, 0.35)); }
</style></head><body><img src="${data(join(raw, 'cover-bar.png'))}"></body></html>`

const frame = shot => `<!doctype html><html><head><style>
* { margin: 0; box-sizing: border-box; }
html, body { background: transparent; }
body { width: 1280px; padding: 32px 32px 56px; font-family: -apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif; }
.window { overflow: hidden; border-radius: 14px; background: #1c1c1e; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), 0 30px 60px -20px rgba(0, 0, 0, 0.55); }
.bar { position: relative; display: flex; align-items: center; height: 48px; padding: 0 18px; background: #2a2a2c; border-bottom: 1px solid #111; }
.lights { display: flex; gap: 8px; }
.lights span { width: 12px; height: 12px; border-radius: 99px; }
.url { position: absolute; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; width: 420px; height: 30px; justify-content: center; border-radius: 8px; background: #1c1c1e; color: #c7c7cc; font-size: 13px; }
.url svg { color: #8e8e93; }
.page { display: block; width: 100%; }
</style></head><body><div class="window">
<div class="bar"><div class="lights"><span style="background:#ff5f57"></span><span style="background:#febc2e"></span><span style="background:#28c840"></span></div>
<div class="url"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>localhost:3000</div></div>
<img class="page" src="${data(join(raw, shot))}"></div></body></html>`

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
const render = async (html, file, width, height, transparent) => {
  const page = await browser.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 2 })
  await page.setContent(html, { waitUntil: 'load' })
  const body = await page.$('body')
  const png = await body.screenshot({ omitBackground: transparent })
  await sharp(png).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 }).toFile(join(out, file))
  await page.close()
}
await render(cover, 'cover.png', 1600, 800, false)
for (const [shot, file] of [['1-select.png', 'step-1.png'], ['2-write.png', 'step-2.png'], ['3-ready.png', 'step-3.png'], ['4-done.png', 'step-4.png']])
  await render(frame(shot), file, 1280, 900, true)
await browser.close()
console.log('composed into', out)
