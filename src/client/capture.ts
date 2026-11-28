import { domToCanvas } from 'modern-screenshot'

export interface Shots {
  element?: string
  viewport?: string
}

const PADDING = 24
const AUTO_HEIGHT = 'data-pintell-auto-height'
const SCROLLED = 'data-pintell-scroll'

function px(value: string) {
  return Number.parseFloat(value) || 0
}

function collapsesThrough(element: Element) {
  const style = getComputedStyle(element)
  if (!/^(?:block|list-item)$/.test(style.display) || style.overflow !== 'visible')
    return false
  const first = element.firstElementChild
  const last = element.lastElementChild
  if (!first || !last)
    return false
  const top = px(getComputedStyle(first).marginTop) !== 0 && !px(style.paddingTop) && !px(style.borderTopWidth)
  const bottom = px(getComputedStyle(last).marginBottom) !== 0 && !px(style.paddingBottom) && !px(style.borderBottomWidth)
  return top || bottom
}

function hasAutoHeight(element: HTMLElement) {
  const before = element.getBoundingClientRect().height
  const inline = element.style.height
  element.style.height = 'auto'
  const auto = element.getBoundingClientRect().height
  element.style.height = inline
  return Math.abs(before - auto) < 0.5 && !inline
}

/**
 * Marks elements whose height comes from children margins that collapse through them, so the clone can keep that height automatic.
 */
function markAutoHeights(host: Element) {
  const marked: Element[] = []
  for (const element of [document.body, ...document.body.querySelectorAll('*')]) {
    if (element === host || !(element instanceof HTMLElement))
      continue
    if (collapsesThrough(element) && hasAutoHeight(element)) {
      element.setAttribute(AUTO_HEIGHT, '')
      marked.push(element)
    }
  }
  for (const element of document.body.querySelectorAll('*')) {
    if (element === host || (!element.scrollTop && !element.scrollLeft))
      continue
    element.setAttribute(SCROLLED, `${element.scrollLeft} ${element.scrollTop}`)
    marked.push(element)
  }
  return () => marked.forEach((element) => {
    element.removeAttribute(AUTO_HEIGHT)
    element.removeAttribute(SCROLLED)
  })
}

function applyScroll(clone: Node) {
  if (!(clone instanceof Element))
    return
  for (const element of clone.querySelectorAll(`[${SCROLLED}]`)) {
    const [left, top] = (element.getAttribute(SCROLLED) ?? '0 0').split(' ').map(Number)
    element.removeAttribute(SCROLLED)
    ;(element as HTMLElement).style.overflow = 'hidden'
    for (const child of element.children)
      (child as HTMLElement).style.translate = `${-left}px ${-top}px`
  }
}

/**
 * Takes one screenshot of the visible page and cuts two images from it: the element with some room around it, and the whole viewport with the element outlined.
 */
export async function captureShots(element: Element, host: Element, accent: string): Promise<Shots> {
  const width = window.innerWidth
  const height = window.innerHeight
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const background = getComputedStyle(document.body).backgroundColor
  const unmark = markAutoHeights(host)
  const page = await domToCanvas(document.documentElement, {
    onCloneNode: applyScroll,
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
    backgroundColor: background && background !== 'rgba(0, 0, 0, 0)' ? background : '#ffffff',
    filter: node => node !== host,
    style: { transform: `translate(${-window.scrollX}px, ${-window.scrollY}px)`, transformOrigin: 'top left' },
    timeout: 8000,
  }).finally(unmark)
  const rect = element.getBoundingClientRect()

  const viewport = document.createElement('canvas')
  viewport.width = page.width
  viewport.height = page.height
  const context = viewport.getContext('2d')!
  context.drawImage(page, 0, 0)
  context.strokeStyle = accent
  context.lineWidth = 3 * scale
  context.shadowColor = accent
  context.shadowBlur = 12 * scale
  context.strokeRect(rect.left * scale, rect.top * scale, rect.width * scale, rect.height * scale)

  const left = Math.max(0, rect.left - PADDING)
  const top = Math.max(0, rect.top - PADDING)
  const right = Math.min(width, rect.right + PADDING)
  const bottom = Math.min(height, rect.bottom + PADDING)
  const crop = document.createElement('canvas')
  crop.width = Math.max(1, Math.round((right - left) * scale))
  crop.height = Math.max(1, Math.round((bottom - top) * scale))
  crop.getContext('2d')!.drawImage(page, left * scale, top * scale, crop.width, crop.height, 0, 0, crop.width, crop.height)

  return { element: crop.toDataURL('image/png'), viewport: viewport.toDataURL('image/png') }
}
