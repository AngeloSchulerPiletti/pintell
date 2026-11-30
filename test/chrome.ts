import { existsSync } from 'node:fs'
import process from 'node:process'

/** Chrome on this machine, or undefined. Browser tests are skipped without it, except in CI. */
export const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(path => path && existsSync(path))

export const chromeArgs = process.env.CI ? ['--no-sandbox'] : []
