import assert from 'node:assert/strict'
import { expect, test } from 'bun:test'
import { addJsxSourceAttrs, addVueSourceAttrs } from '../src/vite/source-attrs'

test('vue templates get file:line:col on native elements only', async () => {
  const code = `<script setup>\nconst a = 1\n</script>\n\n<template>\n  <div class="a">\n    <MyButton />\n    <span v-if="a">hi</span>\n  </div>\n</template>\n`
  const result = await addVueSourceAttrs(code, '/root/src/App.vue', '/root')
  assert.ok(result)
  assert.match(result.code, /<div data-pintell-src="src\/App\.vue:6:3" class="a">/)
  assert.match(result.code, /<span data-pintell-src="src\/App\.vue:8:5" v-if/)
  assert.match(result.code, /<MyButton \/>/)
})

test('jsx gets file:line:col on intrinsic elements only', () => {
  const code = `export function A() {\n  return (\n    <section className="x">\n      <Button />\n      <p>{1}</p>\n    </section>\n  )\n}\n`
  const result = addJsxSourceAttrs(code, '/root/src/A.tsx', '/root')
  assert.ok(result)
  assert.match(result.code, /<section data-pintell-src="src\/A\.tsx:3:5" className="x">/)
  assert.match(result.code, /<p data-pintell-src="src\/A\.tsx:5:7">/)
  assert.match(result.code, /<Button \/>/)
})

test('paths with quotes stay valid in vue and jsx', async () => {
  const vue = await addVueSourceAttrs('<template>\n  <div />\n</template>\n', '/root/we"ird/App.vue', '/root')
  expect(vue!.code).toContain('data-pintell-src="we&quot;ird/App.vue:2:3"')
  const jsx = addJsxSourceAttrs('export const A = () => <div />\n', '/root/we"ird/A.tsx', '/root')
  expect(jsx!.code).toContain('data-pintell-src={"we\\"ird/A.tsx:1:24"}')
})
