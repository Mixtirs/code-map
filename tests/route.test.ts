import { describe, expect, it } from 'vitest'
import type { Box } from '../src/renderer/src/layout/compute'
import { routeLinks, type Pt } from '../src/renderer/src/layout/route'

const box = (id: string, ax: number, ay: number, w = 200, h = 50, extra: Partial<Box> = {}): Box => ({
  id,
  kind: 'function',
  x: ax,
  y: ay,
  ax,
  ay,
  w,
  h,
  expanded: false,
  ...extra
})

// Does the segment a-b pass through the inside of box r?
const crosses = (a: Pt, b: Pt, r: Box) => {
  const x1 = Math.min(a.x, b.x)
  const x2 = Math.max(a.x, b.x)
  const y1 = Math.min(a.y, b.y)
  const y2 = Math.max(a.y, b.y)
  return x2 > r.ax && x1 < r.ax + r.w && y2 > r.ay && y1 < r.ay + r.h
}

describe('link routing', () => {
  it('goes around a box in the way, leaves on the right and arrives on the left', () => {
    const a = box('a', 0, 0)
    const wall = box('wall', 300, -100, 100, 250)
    const c = box('c', 500, 0)
    const path = routeLinks([a, wall, c], [{ key: 'k', from: 'a', to: 'c' }], 'LR').get('k')!
    expect(path[0].x).toBeGreaterThan(a.ax + a.w)
    expect(path[1].y).toBe(path[0].y) // first piece is flat: it leaves straight out of the right side
    const last = path[path.length - 1]
    const before = path[path.length - 2]
    expect(last.x).toBeLessThan(c.ax)
    expect(last.x).toBeGreaterThan(c.ax - 8) // arrow tip sits just outside the border
    expect(before.y).toBe(last.y)
    expect(before.x).toBeLessThan(last.x) // and points in
    for (let i = 0; i < path.length - 1; i++) {
      expect(crosses(path[i], path[i + 1], wall)).toBe(false)
      expect(path[i].x === path[i + 1].x || path[i].y === path[i + 1].y).toBe(true) // only straight pieces
    }
  })

  it('never loops back into the side it left from when the target is behind', () => {
    const a = box('a', 500, 0)
    const c = box('c', 0, 200)
    const path = routeLinks([a, c], [{ key: 'k', from: 'a', to: 'c' }], 'LR').get('k')!
    expect(path[1].x).toBeGreaterThan(a.ax + a.w)
    for (let i = 0; i < path.length - 1; i++) {
      expect(crosses(path[i], path[i + 1], a)).toBe(false)
      expect(crosses(path[i], path[i + 1], c)).toBe(false)
    }
  })

  it('gives links that share a box their own connection points', () => {
    const a = box('a', 0, 0, 200, 80)
    const b = box('b', 400, -100)
    const c = box('c', 400, 200)
    const r = routeLinks([a, b, c], [{ key: 'ab', from: 'a', to: 'b' }, { key: 'ac', from: 'a', to: 'c' }], 'LR')
    const yb = r.get('ab')![0].y
    const yc = r.get('ac')![0].y
    expect(yb).not.toBe(yc)
    expect(yb).toBeLessThan(yc) // the upper target gets the upper point, so lines don't cross
  })

  it('runs top to bottom when asked', () => {
    const a = box('a', 0, 0)
    const c = box('c', 0, 300)
    const path = routeLinks([a, c], [{ key: 'k', from: 'a', to: 'c' }], 'TB').get('k')!
    expect(path[0].y).toBeGreaterThan(a.ay + a.h)
    expect(path[path.length - 1].y).toBeLessThan(c.ay)
  })
})
