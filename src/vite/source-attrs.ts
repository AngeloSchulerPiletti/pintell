import { relative } from 'node:path'
import { parse as parseJs } from '@babel/parser'
import MagicString from 'magic-string'
import { SOURCE_ATTR } from '../shared/constants'

const SKIP_TAGS = new Set(['template', 'slot', 'script', 'style', 'html', 'head', 'body'])

function vueAttr(file: string, line: number, column: number) {
  const value = `${file}:${line}:${column}`.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  return ` ${SOURCE_ATTR}="${value}"`
}

function jsxAttr(file: string, line: number, column: number) {
  const value = `${file}:${line}:${column}`
  return /["\\{}<>]/.test(value) ? ` ${SOURCE_ATTR}={${JSON.stringify(value)}}` : ` ${SOURCE_ATTR}="${value}"`
}

/**
 * Adds a data-pintell-src="file:line:col" attribute to every native element in a Vue SFC template.
 */
export async function addVueSourceAttrs(code: string, id: string, root: string) {
  let compiler: typeof import('@vue/compiler-sfc')
  try {
    compiler = await import('@vue/compiler-sfc')
  }
  catch {
    return null
  }
  const { descriptor, errors } = compiler.parse(code, { filename: id, sourceMap: false })
  const template = descriptor.template
  if (errors.length || !template?.ast || (template.lang && template.lang !== 'html'))
    return null
  const file = relative(root, id)
  const output = new MagicString(code)
  let changed = false
  const visit = (node: any) => {
    if (node.type === 1 && node.tagType === 0 && !SKIP_TAGS.has(node.tag)) {
      const already = node.props?.some((prop: any) => prop.name === SOURCE_ATTR)
      if (!already) {
        output.appendLeft(node.loc.start.offset + 1 + node.tag.length, vueAttr(file, node.loc.start.line, node.loc.start.column))
        changed = true
      }
    }
    node.children?.forEach(visit)
    node.branches?.forEach(visit)
  }
  template.ast.children.forEach(visit)
  return changed ? { code: output.toString(), map: output.generateMap({ hires: 'boundary', source: id }) } : null
}

/**
 * Adds a data-pintell-src="file:line:col" attribute to every native JSX element.
 */
export function addJsxSourceAttrs(code: string, id: string, root: string) {
  let ast: any
  try {
    ast = parseJs(code, { sourceType: 'module', plugins: id.endsWith('.tsx') ? ['jsx', 'typescript'] : ['jsx'], errorRecovery: true })
  }
  catch {
    return null
  }
  const file = relative(root, id)
  const output = new MagicString(code)
  let changed = false
  const visit = (node: any) => {
    if (!node || typeof node !== 'object')
      return
    if (Array.isArray(node)) {
      node.forEach(visit)
      return
    }
    if (node.type === 'JSXOpeningElement' && node.name?.type === 'JSXIdentifier' && /^[a-z]/.test(node.name.name) && !SKIP_TAGS.has(node.name.name)) {
      const already = node.attributes?.some((item: any) => item.name?.name === SOURCE_ATTR)
      if (!already) {
        output.appendLeft(node.name.end, jsxAttr(file, node.loc.start.line, node.loc.start.column + 1))
        changed = true
      }
    }
    for (const key in node) {
      if (key !== 'loc' && key !== 'start' && key !== 'end' && key !== 'extra' && key !== 'comments' && key !== 'leadingComments' && key !== 'trailingComments')
        visit(node[key])
    }
  }
  visit(ast.program)
  return changed ? { code: output.toString(), map: output.generateMap({ hires: 'boundary', source: id }) } : null
}
