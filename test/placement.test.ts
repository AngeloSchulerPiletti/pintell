import { expect, test } from 'bun:test'
import { clampPanel, ICON_SIZE, iconPoint, nearestSpot, panelFromPoint, shouldMinimize } from '../src/client/placement'

const view = { width: 1440, height: 900 }
const bar = { width: 560, height: 80 }

test('the panel is pulled back on screen, counting its full height', () => {
  expect(clampPanel({ x: 900, y: -2000 }, { width: 560, height: 500 }, view)).toEqual({ x: 424, y: -360 })
  expect(clampPanel({ x: 10, y: -20 }, bar, view)).toEqual({ x: 10, y: -20 })
})

test('it folds only when half or less is visible, or the pointer reaches the border', () => {
  expect(shouldMinimize({ x: 0, y: 0 }, bar, view)).toBe(false)
  expect(shouldMinimize({ x: 600, y: 0 }, bar, view)).toBe(false)
  expect(shouldMinimize({ x: -720, y: 0 }, bar, view)).toBe(true)
  expect(shouldMinimize({ x: 0, y: -840 }, bar, view)).toBe(true)
  expect(shouldMinimize({ x: 0, y: -100 }, bar, view, { x: 4, y: 400 })).toBe(true)
})

test('the icon stays inside any window, on the side it was left on', () => {
  for (const point of [{ x: 0, y: 450 }, { x: 1440, y: 0 }, { x: 700, y: 0 }, { x: 700, y: 900 }, { x: -300, y: 1200 }]) {
    const spot = nearestSpot(point, view)
    for (const size of [view, { width: 320, height: 300 }]) {
      const at = iconPoint(spot, size)
      expect(at.x >= 0 && at.y >= 0 && at.x + ICON_SIZE <= size.width && at.y + ICON_SIZE <= size.height).toBe(true)
    }
  }
})

test('opening from any icon position lands fully on screen', () => {
  for (const spot of [{ edge: 'left', along: 0 }, { edge: 'right', along: 1 }, { edge: 'top', along: 0.5 }] as const) {
    const at = clampPanel(panelFromPoint(iconPoint(spot, view), bar, view), bar, view)
    expect(shouldMinimize(at, bar, view)).toBe(false)
  }
})
