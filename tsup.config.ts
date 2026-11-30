import { defineConfig } from 'tsup'

const external = ['vite', 'vue', 'react', '#app', 'virtual:pintell-entry', '@vue/compiler-sfc', './client.js', 'pintell']

export default defineConfig([
  {
    entry: { 'vite': 'src/vite/index.ts', 'nuxt': 'src/nuxt/index.ts', 'nuxt-plugin': 'src/nuxt/plugin.ts', 'vue': 'src/vue/index.ts' },
    format: 'esm',
    outExtension: () => ({ js: '.mjs' }),
    platform: 'node',
    target: 'node18',
    outDir: 'dist',
    external,
    splitting: true,
    clean: false,
  },
  {
    entry: { cli: 'src/node/cli.ts' },
    format: 'esm',
    outExtension: () => ({ js: '.mjs' }),
    platform: 'node',
    target: 'node18',
    outDir: 'dist',
    external,
    clean: false,
    banner: { js: '#!/usr/bin/env node' },
  },
  {
    entry: { react: 'src/react/index.tsx' },
    format: 'esm',
    outExtension: () => ({ js: '.mjs' }),
    // Not 'browser': esbuild would replace process.env.NODE_ENV with "development" here, for every app.
    platform: 'neutral',
    target: 'es2020',
    outDir: 'dist',
    external,
    clean: false,
    banner: { js: '\'use client\';' },
  },
  {
    entry: { pintell: 'src/node/cli.ts' },
    format: 'esm',
    outExtension: () => ({ js: '.mjs' }),
    platform: 'node',
    target: 'node18',
    outDir: 'claude-plugin/dist',
    noExternal: [/.*/],
    splitting: false,
    clean: true,
    minify: true,
    banner: { js: 'import { createRequire as __pintellRequire } from "node:module"; const require = __pintellRequire(import.meta.url);' },
  },
])
