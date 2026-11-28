import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import puppeteer from 'puppeteer-core'

const raw = resolve(process.argv[2])
const out = resolve(process.argv[3] ?? 'docs/social')
mkdirSync(out, { recursive: true })
const data = file => `data:image/png;base64,${readFileSync(file).toString('base64')}`
const pin = data(resolve(import.meta.dirname, '..', 'docs', 'logo.png'))

const slides = [
  { name: 'x-1-select', w: 1600, h: 900, shot: '1-select.png', step: '01', title: 'Select an<br>element<i>.</i>', text: 'Press ⌘ C F in your running app and click anything you want to change.', focus: '0% 40%' },
  { name: 'x-2-write', w: 1600, h: 900, shot: '1-write.png', step: '02', title: 'Say what<br>should change<i>.</i>', text: 'Pintell saves the file and line, the component and two screenshots.', focus: '0% 45%' },
  { name: 'x-3-done', w: 1600, h: 900, shot: '3-done.png', step: '03', title: 'Claude does<br>the rest<i>.</i>', text: 'Send starts Claude Code in your terminal. Replies land next to each pin.', focus: '30% 70%' },
  { name: 'hero', w: 2000, h: 1000, shot: '3-done.png', step: null, title: 'Comment on the web<i>.</i><br>Talk in the terminal<i>.</i>', text: 'Pin comments on your running Vue, Nuxt or React app and send them, with screenshots, to Claude Code.', focus: '30% 70%' },
  { name: 'social-preview', w: 1280, h: 640, shot: '2-ready.png', step: null, title: 'Pintell', text: 'Comment on the web.<br>Talk in the terminal.', focus: '30% 70%', brand: true },
]

const html = slide => `<!doctype html><html><head><style>
* { box-sizing: border-box; margin: 0; }
body { width: ${slide.w}px; height: ${slide.h}px; overflow: hidden; background: #fff; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #1a1a1a; -webkit-font-smoothing: antialiased; }
.wrap { position: relative; width: 100%; height: 100%; display: flex; align-items: center; }
.copy { position: relative; z-index: 2; width: ${Math.round(slide.w * 0.36)}px; margin-left: ${Math.round(slide.w * 0.06)}px; display: flex; flex-direction: column; gap: ${slide.brand ? 16 : 24}px; }
.mark { display: flex; align-items: center; gap: 12px; font-size: ${slide.brand ? 22 : 18}px; font-weight: 700; letter-spacing: -0.01em; }
.mark img { width: ${slide.brand ? 64 : 44}px; height: ${slide.brand ? 64 : 44}px; margin: 0 -8px 0 -12px; }
.step { color: #e5372f; font-size: 16px; font-weight: 700; letter-spacing: 0.02em; }
h1 { font-size: ${slide.brand ? 88 : slide.name === 'hero' ? 64 : 68}px; line-height: 0.98; letter-spacing: -0.04em; font-weight: 700; }
h1 i { font-style: normal; color: #e5372f; }
p { max-width: 440px; color: #6e6e6e; font-size: ${slide.brand ? 24 : 20}px; line-height: 1.45; }
.frame { position: absolute; z-index: 1; top: ${Math.round(slide.h * 0.12)}px; left: ${Math.round(slide.w * 0.45)}px; width: ${Math.round(slide.w * 0.66)}px; height: ${Math.round(slide.h * 0.88)}px; border: 1px solid #efebe4; border-radius: 28px; overflow: hidden; background: #fff; box-shadow: 0 2px 4px rgba(26,26,26,0.03), 0 40px 120px -40px rgba(26,26,26,0.22); }
.bar { height: 40px; display: flex; align-items: center; gap: 8px; padding: 0 20px; border-bottom: 1px solid #f4f1ec; }
.bar span { width: 10px; height: 10px; border-radius: 99px; background: #ece9e3; }
.frame img { display: block; width: 100%; height: calc(100% - 40px); object-fit: cover; object-position: ${slide.focus}; }
.url { margin-left: 16px; padding: 4px 12px; border-radius: 99px; background: #f7f5f1; color: #a3a3a3; font-size: 12px; }
</style></head><body><div class="wrap">
<div class="copy">
  <div class="mark"><img src="${pin}">${slide.brand ? '' : 'Pintell'}</div>
  ${slide.step ? `<div class="step">${slide.step}</div>` : ''}
  <h1>${slide.title}</h1>
  <p>${slide.text}</p>
</div>
<div class="frame"><div class="bar"><span></span><span></span><span></span><div class="url">localhost:5173</div></div><img src="${data(join(raw, slide.shot))}"></div>
</div></body></html>`

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
for (const slide of slides) {
  const page = await browser.newPage()
  await page.setViewport({ width: slide.w, height: slide.h, deviceScaleFactor: 2 })
  await page.setContent(html(slide), { waitUntil: 'load' })
  await page.screenshot({ path: join(out, `${slide.name}.png`) })
  await page.close()
}
await browser.close()
console.log('composed', slides.length, 'images in', out)
