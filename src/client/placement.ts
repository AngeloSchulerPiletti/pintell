export interface Point { x: number, y: number }
export interface Size { width: number, height: number }

/** A place on the window's border: which side, and how far along it (0 to 1). Survives any resize. */
export interface IconSpot { edge: 'left' | 'right' | 'top' | 'bottom', along: number }

/** Distance from the bottom of the window to the panel at y = 0. Matches `.pt-stack` in the styles. */
export const EDGE_GAP = 24
export const MARGIN = 16
export const ICON_SIZE = 48
const POINTER_EDGE = 12
/** Room the folded icon's buttons need before and after it along the edge. Matches `.pt-fold` in the styles. */
const TOGGLE_ROOM = 52
const SEND_ROOM_ROW = 100
const SEND_ROOM_COLUMN = 52

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))

/**
 * Moves a panel the least amount that puts all of it on screen. Positions are offsets from bottom center.
 */
export function clampPanel(at: Point, size: Size, view: Size): Point {
  const limitX = Math.max(0, (view.width - size.width) / 2 - MARGIN)
  const limitY = Math.max(0, view.height - EDGE_GAP - size.height - MARGIN)
  return { x: clamp(at.x, -limitX, limitX), y: clamp(at.y, -limitY, 0) }
}

/**
 * True when half of the bar or less is on screen, or when the pointer dragging it reaches the border.
 */
export function shouldMinimize(at: Point, size: Size, view: Size, pointer?: Point) {
  if (pointer && (pointer.x <= POINTER_EDGE || pointer.y <= POINTER_EDGE || pointer.x >= view.width - POINTER_EDGE || pointer.y >= view.height - POINTER_EDGE))
    return true
  const left = (view.width - size.width) / 2 + at.x
  const top = view.height - EDGE_GAP - size.height + at.y
  const shownX = Math.min(left + size.width, view.width) - Math.max(left, 0)
  const shownY = Math.min(top + size.height, view.height) - Math.max(top, 0)
  return shownX <= size.width / 2 || shownY <= size.height / 2
}

export function nearestSpot(point: Point, view: Size): IconSpot {
  const distances = { left: point.x, right: view.width - point.x, top: point.y, bottom: view.height - point.y }
  const edge = (Object.keys(distances) as IconSpot['edge'][]).reduce((best, side) => distances[side] < distances[best] ? side : best)
  const vertical = edge === 'left' || edge === 'right'
  const room = Math.max(1, (vertical ? view.height : view.width) - ICON_SIZE)
  return { edge, along: clamp(((vertical ? point.y : point.x) - ICON_SIZE / 2) / room, 0, 1) }
}

/**
 * Top left corner of the icon, always fully inside the window.
 */
export function iconPoint(spot: IconSpot, view: Size): Point {
  const maxX = Math.max(0, view.width - ICON_SIZE - MARGIN)
  const maxY = Math.max(0, view.height - ICON_SIZE - MARGIN)
  const x = clamp(spot.along * (view.width - ICON_SIZE), MARGIN + TOGGLE_ROOM, maxX - SEND_ROOM_ROW)
  const y = clamp(spot.along * (view.height - ICON_SIZE), MARGIN + TOGGLE_ROOM, maxY - SEND_ROOM_COLUMN)
  switch (spot.edge) {
    case 'left': return { x: MARGIN, y }
    case 'right': return { x: maxX, y }
    case 'top': return { x, y: MARGIN }
    default: return { x, y: maxY }
  }
}

/** The panel position whose bar is centered on a point. */
export function panelFromPoint(point: Point, size: Size, view: Size): Point {
  return { x: point.x - view.width / 2, y: point.y + size.height / 2 - view.height + EDGE_GAP }
}
