import { domToCanvas } from 'modern-screenshot'

export interface Shots {
  element?: string
}

/** Room around the block in the picture, for the outline. */
const PADDING = 16
/** The cost of a picture grows with what is copied, so this caps it whatever the size of the page. */
const MAX_ELEMENTS = 300
const AUTO_HEIGHT = 'data-pintell-auto-height'
const SCROLLED = 'data-pintell-scroll'

function px(value: string) {
  return Number.parseFloat(value) || 0
}

/** Whether margins of descendants, at any depth, stick out of the element. */
function collapsesThrough(element: Element) {
  return (['Top', 'Bottom'] as const).some((side) => {
    for (let current: Element | null = element; current;) {
      const style = getComputedStyle(current)
      if (!/^(?:block|list-item)$/.test(style.display) || style.overflow !== 'visible' || px(style[`padding${side}`]) || px(style[`border${side}Width`]))
        return false
      current = side === 'Top' ? current.firstElementChild : current.lastElementChild
      if (current && px(getComputedStyle(current)[`margin${side}`]))
        return true
    }
    return false
  })
}

function hasAutoHeight(element: HTMLElement) {
  if (element.style.height)
    return false
  const before = element.getBoundingClientRect().height
  element.style.height = 'auto'
  const auto = element.getBoundingClientRect().height
  element.style.removeProperty('height')
  return Math.abs(before - auto) < 0.5
}

function markInside(block: Element) {
  const marked: Element[] = []
  const inside = [...block.querySelectorAll('*')]
  const unstyled = inside.filter(element => !element.hasAttribute('style'))
  // All checks before any change: alternating the two makes the browser lay out the page each time.
  const candidates = inside.filter(element => element instanceof HTMLElement && collapsesThrough(element)) as HTMLElement[]
  for (const element of candidates) {
    if (hasAutoHeight(element)) {
      element.setAttribute(AUTO_HEIGHT, '')
      marked.push(element)
    }
  }
  for (const element of [block, ...inside]) {
    if (!element.scrollTop && !element.scrollLeft)
      continue
    element.setAttribute(SCROLLED, `${element.scrollLeft} ${element.scrollTop}`)
    marked.push(element)
  }
  return () => {
    for (const element of marked) {
      element.removeAttribute(AUTO_HEIGHT)
      element.removeAttribute(SCROLLED)
    }
    for (const element of unstyled) {
      if (element.getAttribute('style') === '')
        element.removeAttribute('style')
    }
  }
}

function applyScroll(clone: Node) {
  if (!(clone instanceof Element))
    return
  const inside = [...clone.querySelectorAll(`[${SCROLLED}]`)]
  for (const element of clone.hasAttribute(SCROLLED) ? [clone, ...inside] : inside) {
    const [left, top] = (element.getAttribute(SCROLLED) ?? '0 0').split(' ').map(Number)
    element.removeAttribute(SCROLLED)
    ;(element as HTMLElement).style.overflow = 'hidden'
    for (const child of element.children)
      (child as HTMLElement).style.translate = `${-left}px ${-top}px`
  }
}

function countUpTo(element: Element, limit: number) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT)
  let count = 0
  while (count <= limit && walker.nextNode())
    count++
  return count
}

function fits(element: Element, rect: DOMRect) {
  return rect.width <= window.innerWidth && rect.height <= window.innerHeight && countUpTo(element, MAX_ELEMENTS) <= MAX_ELEMENTS
}

/**
 * The element and as much of what is around it as fits the limits. Null when even the element is too big.
 */
export function pickBlock(element: Element): HTMLElement | null {
  let best: HTMLElement | null = null
  let fallback: HTMLElement | null = null
  for (let current: Element | null = element; current && current !== document.body && current !== document.documentElement; current = current.parentElement) {
    const rect = current.getBoundingClientRect()
    if (!fits(current, rect))
      break
    if (best && rect.width * rect.height > window.innerWidth * window.innerHeight / 2)
      break
    if (!(current instanceof HTMLElement))
      continue
    fallback ??= current
    // Inline elements and table parts don't have a shape of their own.
    if (!/^(?:inline|contents|none|table-row|table-row-group|table-header-group|table-footer-group|table-cell)$/.test(getComputedStyle(current).display))
      best = current
  }
  best ??= fallback
  return best && best.offsetWidth && best.offsetHeight ? best : null
}

function backgroundOf(element: Element) {
  for (let current: Element | null = element; current; current = current.parentElement) {
    const color = getComputedStyle(current).backgroundColor
    if (color && color !== 'transparent' && !/^rgba\(.*, 0\)$/.test(color))
      return color
  }
  return '#ffffff'
}

/** How many first children, going down, push their top margin out of the block. */
function leakingDepth(block: Element) {
  let depth = 0
  for (let current: Element = block; ; depth++) {
    const style = getComputedStyle(current)
    const child = [...current.childNodes].find(node => node.nodeType === Node.ELEMENT_NODE || (node.nodeType === Node.TEXT_NODE && /\S/.test(node.nodeValue!)))
    if (!/^(?:block|list-item)$/.test(style.display) || style.overflow !== 'visible' || style.float !== 'none' || /^(?:absolute|fixed)$/.test(style.position) || px(style.paddingTop) || px(style.borderTopWidth) || !(child instanceof HTMLElement))
      return depth
    const childStyle = getComputedStyle(child)
    if (!/^(?:block|list-item|table|flex|grid|flow-root)$/.test(childStyle.display) || childStyle.float !== 'none' || /^(?:absolute|fixed)$/.test(childStyle.position))
      return depth
    current = child
  }
}

/**
 * Takes a picture of the element and the block around it, with the element outlined. Null when the element is too big to copy quickly.
 */
export async function captureShots(element: Element, host: Element, accent: string): Promise<Shots | null> {
  const block = pickBlock(element)
  if (!block)
    return null
  // Everything is measured before the first wait, so the page can scroll or change meanwhile.
  const area = block.getBoundingClientRect()
  const rect = element.getBoundingClientRect()
  const width = block.offsetWidth
  const height = block.offsetHeight
  const zoom = width / area.width
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const background = backgroundOf(block)
  const display = getComputedStyle(block).display
  const depth = leakingDepth(block)
  const unmark = markInside(block)
  const picture = await domToCanvas(block, {
    onCloneNode: (clone) => {
      let child = clone as Element | null
      for (let level = 0; level < depth; level++) {
        child = child?.firstElementChild ?? null
        ;(child as HTMLElement | null)?.style.setProperty('margin-top', '0', 'important')
      }
      applyScroll(clone)
    },
    onCloneEachNode: (cloned) => {
      if (cloned instanceof Element && cloned.hasAttribute(AUTO_HEIGHT)) {
        const style = (cloned as HTMLElement).style
        style.removeProperty('height')
        style.removeProperty('block-size')
        cloned.removeAttribute(AUTO_HEIGHT)
      }
    },
    scale,
    width,
    height,
    filter: node => node !== host,
    style: {
      display: display === 'inline' ? 'inline-block' : display === 'table-cell' || display.startsWith('table-') ? 'block' : display,
      position: 'relative',
      inset: 'auto',
      float: 'none',
      margin: '0',
      transform: 'none',
      translate: 'none',
      scale: 'none',
      rotate: 'none',
      boxSizing: 'border-box',
      minWidth: '0',
      minHeight: '0',
      maxWidth: 'none',
      maxHeight: 'none',
    },
    timeout: 2000,
  }).finally(unmark)

  const canvas = document.createElement('canvas')
  canvas.width = Math.round((width + PADDING * 2) * scale)
  canvas.height = Math.round((height + PADDING * 2) * scale)
  const context = canvas.getContext('2d')!
  context.scale(scale, scale)
  context.fillStyle = background
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(picture, PADDING, PADDING, width, height)
  context.strokeStyle = accent
  context.lineWidth = 3
  context.strokeRect(PADDING + (rect.left - area.left) * zoom - 2, PADDING + (rect.top - area.top) * zoom - 2, rect.width * zoom + 4, rect.height * zoom + 4)
  return { element: canvas.toDataURL('image/png') }
}
