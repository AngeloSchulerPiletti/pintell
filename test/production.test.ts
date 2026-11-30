import { expect, test } from 'bun:test'
import { join } from 'node:path'

/** Bundles the published React entry the way an app's production or development build does. */
async function bundle(mode: string) {
  const built = await Bun.build({
    entrypoints: [join(import.meta.dir, '..', 'dist', 'react.mjs')],
    external: ['react', 'pintell'],
    minify: true,
    define: { 'process.env.NODE_ENV': JSON.stringify(mode), 'process.env.NEXT_PUBLIC_PINTELL_TOKEN': '"SECRET_TOKEN"' },
  })
  return built.outputs[0].text()
}

/** Runs the bundled component once and reports whether it tried to start Pintell. */
async function starts(mode: string, props: object) {
  const code = (await bundle(mode))
    .replace(/import\s*\{\s*useEffect(?:\s+as\s+([\w$]+))?\s*\}\s*from\s*["']react["'];?/, (_, name = 'useEffect') => `const ${name}=globalThis.__effect;`)
    .replace(/import\(["']pintell["']\)/g, 'globalThis.__load()')
    .replace(/export\s*\{([^}]*)\}/, (_, names: string) => `return {${names.split(',').map(item => item.trim().split(/\s+as\s+/)).map(([from, to]) => `${JSON.stringify(to ?? from)}:${from}`).join(',')}}`)
  let loaded = 0
  Object.assign(globalThis, { __effect: (run: () => void) => run(), __load: () => (loaded++, Promise.resolve({ mount: () => () => {} })) })
  new Function(code)().Pintell(props)
  return loaded > 0
}

test('a production build has no token in it', async () => {
  expect(await bundle('production')).not.toContain('SECRET_TOKEN')
})

test('<Pintell /> does nothing in production, even with a token', async () => {
  expect(await starts('production', {})).toBe(false)
  expect(await starts('production', { token: 'abc' })).toBe(false)
})

test('<Pintell /> starts in development', async () => {
  expect(await starts('development', {})).toBe(true)
})
