import type { PintellBox, PintellLayout } from '../shared/types'

const MAX_ANCESTORS = 6
const MAX_LANDMARKS = 8
/** Enough to find the landmarks of a real page, without measuring hundreds of them on an odd one. */
const MAX_LANDMARKS_CHECKED = 40
const MAX_SIBLINGS_COUNTED = 500
const LANDMARKS = 'header, nav, main, aside, footer, dialog, [role="dialog"]'

function box(rect: DOMRect): PintellBox {
  return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) }
}

function name(element: Element) {
  const label = element.id ? `#${element.id}` : element.classList[0] ? `.${element.classList[0]}` : ''
  return `${element.tagName.toLowerCase()}${label}`.slice(0, 80)
}

function nth(element: Element) {
  const parent = element.parentElement
  const count = parent?.childElementCount ?? 1
  if (!parent || count < 2 || count > MAX_SIBLINGS_COUNTED)
    return null
  return `${Array.prototype.indexOf.call(parent.children, element) + 1}/${count}`
}

/** The few properties that decide where things go. Defaults are left out. */
function styles(element: Element) {
  const style = getComputedStyle(element)
  const result: string[] = [style.display]
  const add = (label: string, value: string, ...defaults: string[]) => {
    if (value && !defaults.includes(value))
      result.push(`${label} ${value}`)
  }
  if (style.display.includes('flex')) {
    add('direction', style.flexDirection)
    add('wrap', style.flexWrap, 'nowrap')
  }
  if (style.display.includes('grid'))
    add('columns', style.gridTemplateColumns, 'none')
  if (/flex|grid/.test(style.display)) {
    add('gap', style.gap, 'normal', '0px')
    add('align-items', style.alignItems, 'normal')
    add('justify-content', style.justifyContent, 'normal')
  }
  add('padding', style.padding, '0px')
  add('margin', style.margin, '0px')
  add('position', style.position, 'static')
  return result.join('; ').slice(0, 300)
}

function neighbor(element: Element, rect: DOMRect, step: 'previousElementSibling' | 'nextElementSibling') {
  let current = element[step]
  for (let tries = 0; current && tries < 5; tries++, current = current[step]) {
    const other = current.getBoundingClientRect()
    if (!other.width || !other.height || current.tagName === 'PINTELL-WIDGET')
      continue
    const gaps = [
      { side: 'left', distance: rect.left - other.right },
      { side: 'right', distance: other.left - rect.right },
      { side: 'above', distance: rect.top - other.bottom },
      { side: 'below', distance: other.top - rect.bottom },
    ] as const
    const gap = gaps.reduce((best, item) => item.distance > best.distance ? item : best)
    const apart = gap.distance > -1
    return { name: name(current), ...box(other), side: apart ? gap.side : 'overlaps' as const, distance: apart ? Math.round(gap.distance) : 0 }
  }
  return null
}

/**
 * Where an element sits on the page, as text: what is around it, how far, and how its parents lay things out. Only reads.
 */
export function describeLayout(element: Element): PintellLayout {
  const rect = element.getBoundingClientRect()
  const root = document.documentElement
  const ancestors: PintellLayout['ancestors'] = []
  for (let current = element.parentElement; current && current !== root && ancestors.length < MAX_ANCESTORS; current = current.parentElement)
    ancestors.unshift({ name: name(current), ...box(current.getBoundingClientRect()), nth: nth(current), style: styles(current) })
  const landmarks: PintellLayout['landmarks'] = []
  const found = document.querySelectorAll(LANDMARKS)
  for (let index = 0; index < found.length && index < MAX_LANDMARKS_CHECKED && landmarks.length < MAX_LANDMARKS; index++) {
    const at = found[index].getBoundingClientRect()
    if (at.width && at.height && at.bottom > 0 && at.right > 0 && at.top < window.innerHeight && at.left < window.innerWidth)
      landmarks.push({ name: name(found[index]), ...box(at) })
  }
  return {
    scroll: { x: Math.round(window.scrollX), y: Math.round(window.scrollY) },
    page: { width: root.scrollWidth, height: root.scrollHeight },
    nth: nth(element),
    style: styles(element),
    ancestors,
    previous: neighbor(element, rect, 'previousElementSibling'),
    next: neighbor(element, rect, 'nextElementSibling'),
    landmarks,
  }
}
