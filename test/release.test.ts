import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { VERSION } from '../src/shared/constants'

const root = join(import.meta.dir, '..')
const readJson = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'))

test('every version number matches package.json', () => {
  const { version } = readJson('package.json')
  expect(VERSION).toBe(version)
  expect(readJson('claude-plugin/.claude-plugin/plugin.json').version).toBe(version)
  expect(readJson('.claude-plugin/marketplace.json').plugins[0].version).toBe(version)
})

test('the published CLI runs with node', () => {
  const cli = readFileSync(join(root, 'dist', 'cli.mjs'), 'utf8')
  expect(cli.startsWith('#!/usr/bin/env node\n')).toBe(true)
})
