import type { PintellElement } from '../shared/types'
import { SOURCE_ATTR } from '../shared/constants'
import { describeLayout } from './layout'

const FRAMEWORK_NAMES = /^(?:Transition|TransitionGroup|Teleport|KeepAlive|Suspense|RouterView|RouterLink|NuxtLayout|NuxtPage|NuxtRoot|NuxtErrorBoundary|ClientOnly|RouteProvider|Fragment|StrictMode|Provider|Consumer|Context|ErrorBoundary|Router|Routes|Route|Outlet|InnerLayoutRouter|OuterLayoutRouter|ScrollAndFocusHandler|RenderFromTemplateContext|LoadingBoundary|HotReload|AppRouter|Head|nuxt-root|NuxtRoot)$/i

function cssPath(element: Element) {
  const parts: string[] = []
  let current: Element | null = element
  while (current && current !== document.documentElement) {
    if (current.id && !/^\d|[:.]/.test(current.id)) {
      parts.unshift(`#${CSS.escape(current.id)}`)
      break
    }
    const testId = current.getAttribute('data-testid')
    if (testId) {
      parts.unshift(`[data-testid="${CSS.escape(testId)}"]`)
      break
    }
    const tag = current.tagName.toLowerCase()
    const parent: Element | null = current.parentElement
    const siblings = parent ? [...parent.children].filter(child => child.tagName === current!.tagName) : []
    parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(current) + 1})` : tag)
    current = parent
  }
  return parts.join(' > ')
}

function xPath(element: Element) {
  const parts: string[] = []
  let current: Element | null = element
  while (current && current.nodeType === 1) {
    const tag = current.tagName.toLowerCase()
    const parent: Element | null = current.parentElement
    const index = parent ? [...parent.children].filter(child => child.tagName === current!.tagName).indexOf(current) + 1 : 1
    parts.unshift(`${tag}[${index}]`)
    current = parent
  }
  return `/${parts.join('/')}`
}

function relativeFile(file: string, root?: string) {
  if (root && file.startsWith(root))
    return file.slice(root.length).replace(/^\/+/, '')
  return file
}

function vueComponents(element: Element, root?: string) {
  const names: string[] = []
  let source: string | null = null
  let node: any = element
  while (node && !node.__vueParentComponent)
    node = node.parentElement
  let instance = node?.__vueParentComponent
  while (instance && names.length < 8) {
    const type = instance.type ?? {}
    const name = type.__name ?? type.name ?? (type.__file ? String(type.__file).split('/').pop()?.replace(/\.vue$/, '') : undefined)
    if (name && !FRAMEWORK_NAMES.test(name) && !names.includes(name)) {
      names.push(name)
      if (!source && type.__file)
        source = relativeFile(type.__file, root)
    }
    instance = instance.parent
  }
  return { names, source }
}

function reactComponents(element: Element, root?: string) {
  const names: string[] = []
  let source: string | null = null
  const key = Object.keys(element).find(item => item.startsWith('__reactFiber$'))
  let fiber = key ? (element as any)[key] : null
  while (fiber && names.length < 8) {
    const type = fiber.type
    if (type && typeof type !== 'string') {
      const target = type.render ?? type.type ?? type
      const name = type.displayName ?? target?.displayName ?? target?.name
      if (name && !FRAMEWORK_NAMES.test(name) && !names.includes(name))
        names.push(name)
    }
    if (!source && fiber._debugSource?.fileName)
      source = `${relativeFile(fiber._debugSource.fileName, root)}:${fiber._debugSource.lineNumber}`
    fiber = fiber.return
  }
  return { names, source }
}

export function describeElement(element: Element) {
  const source = element.closest(`[${SOURCE_ATTR}]`)?.getAttribute(SOURCE_ATTR)
  const vue = vueComponents(element).names
  const components = vue.length ? vue : reactComponents(element).names
  const name = components[0]
  const tag = element.tagName.toLowerCase()
  return { label: name ? `${name} › ${tag}` : tag, source: source ?? null }
}

/**
 * Collects everything Claude needs to find an element in the code.
 */
export function inspectElement(element: Element, clientX: number, clientY: number, root?: string): PintellElement {
  const rect = element.getBoundingClientRect()
  const vue = vueComponents(element, root)
  const react = vue.names.length ? { names: [], source: null } : reactComponents(element, root)
  const attrSource = element.closest(`[${SOURCE_ATTR}]`)?.getAttribute(SOURCE_ATTR) ?? null
  const html = element.outerHTML.replace(new RegExp(`\\s${SOURCE_ATTR}="[^"]*"`, 'g'), '')
  return {
    selector: cssPath(element),
    xpath: xPath(element),
    tag: element.tagName.toLowerCase(),
    text: (element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
    html: html.length > 1500 ? `${html.slice(0, 1500)}…` : html,
    components: vue.names.length ? vue.names : react.names,
    source: attrSource ?? react.source ?? vue.source,
    rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
    offsetX: rect.width ? (clientX - rect.left) / rect.width : 0.5,
    offsetY: rect.height ? (clientY - rect.top) / rect.height : 0.5,
    layout: describeLayout(element),
  }
}

export function findElement(target: PintellElement) {
  try {
    const element = document.querySelector(target.selector)
    if (element)
      return element
  }
  catch {}
  try {
    return document.evaluate(target.xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue as Element | null
  }
  catch {
    return null
  }
}
