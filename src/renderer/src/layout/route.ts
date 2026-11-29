import { SIZE, type Box } from './compute'

// Draws links around boxes instead of through them.
//
// Every link leaves its box on the "out" side (right, or bottom when the map
// runs top to bottom) and arrives on the "in" side (left, or top). Links that
// share a side get their own connection point, ordered so they don't cross
// near the box. Between the two points the path is found with A* on a sparse
// grid made from the edges of nearby boxes: it only moves in straight lines,
// pays extra for every bend, and never goes through a box or its title row.
// Lines that end up on the same track are then pushed a few pixels apart.
//
// The router always works left to right. For top-to-bottom maps x and y are
// swapped going in and swapped back coming out.

export interface Pt {
  x: number
  y: number
}
export interface LinkEnds {
  key: string
  from: string
  to: string
}
export type Direction = 'LR' | 'TB'

/** How far the line starts from the source box, and the arrow tip from the target box. */
export const GAP_OUT = 2
export const GAP_IN = 3
/** Straight bit at each end, so arrows always point straight into the box. */
const STUB = 18
/** Clearance kept around every box. */
const MARGIN = 10
const BEND = 36
const TRACK = 5

interface R {
  x1: number
  y1: number
  x2: number
  y2: number
}

const HEAD: Record<Box['kind'], number> = { file: SIZE.fileHeader, function: SIZE.fnHeader, block: SIZE.header }

/** `only`: route just these links (used while a box is being dragged, to stay smooth). */
export function routeLinks(boxes: Box[], links: LinkEnds[], dir: Direction, only?: Set<string>): Map<string, Pt[]> {
  const t = dir === 'TB'
  const sw = (p: Pt): Pt => (t ? { x: p.y, y: p.x } : p)
  const rectOf = (b: Box): R =>
    t ? { x1: b.ay, y1: b.ax, x2: b.ay + b.h, y2: b.ax + b.w } : { x1: b.ax, y1: b.ay, x2: b.ax + b.w, y2: b.ay + b.h }
  const byId = new Map(boxes.map((b) => [b.id, b]))

  // ---- Obstacles ----
  // A closed box is solid. An open file is only its title row, because links
  // may run between the functions inside it. An open function or step is solid
  // too (its steps sit too close together for a line to pass between them),
  // except for links that start or end inside it: those only avoid its title
  // row and the steps inside it.
  const inflate = (r: R): R => ({ x1: r.x1 - MARGIN, y1: r.y1 - MARGIN, x2: r.x2 + MARGIN, y2: r.y2 + MARGIN })
  const obstacles: Obstacle[] = boxes.map((b) => {
    const open = b.expanded
    const units: string[] = []
    for (let p = b.parentId ? byId.get(b.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined)
      if (p.kind !== 'file') units.push(p.id)
    return {
      id: b.id,
      full: inflate(rectOf(b)),
      head: open ? inflate(rectOf({ ...b, h: Math.min(b.h, HEAD[b.kind] - 4) })) : null,
      file: b.kind === 'file',
      units
    }
  })
  const chain = (id: string) => {
    const out = new Set<string>()
    for (let b = byId.get(id); b; b = b.parentId ? byId.get(b.parentId) : undefined) out.add(b.id)
    return out
  }

  // ---- Connection points: spread links that share a side ----
  const center = (id: string) => {
    const r = rectOf(byId.get(id)!)
    return (r.y1 + r.y2) / 2
  }
  const outs = new Map<string, LinkEnds[]>()
  const ins = new Map<string, LinkEnds[]>()
  for (const l of links) {
    if (!byId.has(l.from) || !byId.has(l.to)) continue
    ;(outs.get(l.from) ?? outs.set(l.from, []).get(l.from)!).push(l)
    ;(ins.get(l.to) ?? ins.set(l.to, []).get(l.to)!).push(l)
  }
  const portY = new Map<string, { out: number; in: number }>()
  const spread = (id: string, list: LinkEnds[], other: (l: LinkEnds) => string, side: 'out' | 'in') => {
    const r = rectOf(byId.get(id)!)
    const b = byId.get(id)!
    // Open boxes keep their points next to the title row, where people look.
    const top = r.y1 + 6
    const bottom = b.expanded && !t ? Math.min(r.y2, r.y1 + Math.max(HEAD[b.kind], 40 + list.length * 6)) - 6 : r.y2 - 6
    const sorted = [...list].sort((a, c) => center(other(a)) - center(other(c)))
    sorted.forEach((l, i) => {
      const y = top + ((bottom - top) * (i + 1)) / (sorted.length + 1)
      const p = portY.get(l.key) ?? { out: 0, in: 0 }
      p[side] = y
      portY.set(l.key, p)
    })
  }
  for (const [id, list] of outs) spread(id, list, (l) => l.to, 'out')
  for (const [id, list] of ins) spread(id, list, (l) => l.from, 'in')

  // ---- Route every link ----
  const paths = new Map<string, Pt[]>()
  for (const l of links) {
    const p = portY.get(l.key)
    if (!p || (only && !only.has(l.key))) continue
    const a = rectOf(byId.get(l.from)!)
    const b = rectOf(byId.get(l.to)!)
    const S = { x: a.x2 + GAP_OUT, y: p.out }
    const S1 = { x: a.x2 + STUB, y: p.out }
    const T1 = { x: b.x1 - STUB, y: p.in }
    const T = { x: b.x1 - GAP_IN, y: p.in }
    const inner = chain(l.from)
    for (const id of chain(l.to)) inner.add(id)
    const mid = findPath(S1, T1, obstacles, inner) ?? fallback(S1, T1, a, b)
    paths.set(l.key, simplify([S, ...mid, T]))
  }

  nudge(paths)
  if (t) for (const [k, pts] of paths) paths.set(k, pts.map(sw))
  return paths
}

// ---------------------------------------------------------------------------

interface Obstacle {
  id: string
  full: R
  head: R | null
  file: boolean
  /** open functions/steps this box sits in */
  units: string[]
}

function findPath(s: Pt, e: Pt, all: Obstacle[], inner: Set<string>): Pt[] | null {
  for (const pad of [150, 600]) {
    const area: R = {
      x1: Math.min(s.x, e.x) - pad,
      y1: Math.min(s.y, e.y) - pad,
      x2: Math.max(s.x, e.x) + pad,
      y2: Math.max(s.y, e.y) + pad
    }
    const inside = (p: Pt, r: R) => p.x > r.x1 && p.x < r.x2 && p.y > r.y1 && p.y < r.y2
    const obs: R[] = []
    for (const o of all) {
      const f = o.full
      if (f.x2 <= area.x1 || f.x1 >= area.x2 || f.y2 <= area.y1 || f.y1 >= area.y2) continue
      if (o.units.some((u) => !inner.has(u))) continue // hidden inside a solid box
      const r = o.head && (o.file || inner.has(o.id)) ? o.head : f
      if (inside(s, r) || inside(e, r)) continue
      obs.push(r)
    }
    const res = astar(s, e, obs)
    if (res) return res
  }
  return null
}

function fallback(s: Pt, e: Pt, a: R, b: R): Pt[] {
  if (e.x >= s.x) {
    const mx = (s.x + e.x) / 2
    return [s, { x: mx, y: s.y }, { x: mx, y: e.y }, e]
  }
  const y = Math.max(a.y2, b.y2) + MARGIN * 2
  return [s, { x: s.x, y }, { x: e.x, y }, e]
}

function uniq(vals: number[]): number[] {
  const v = vals.map((x) => Math.round(x * 2) / 2).sort((a, b) => a - b)
  return v.filter((x, i) => i === 0 || x !== v[i - 1])
}
function indexOf(arr: number[], v: number): number {
  const x = Math.round(v * 2) / 2
  let lo = 0
  let hi = arr.length - 1
  while (lo <= hi) {
    const m = (lo + hi) >> 1
    if (arr[m] === x) return m
    if (arr[m] < x) lo = m + 1
    else hi = m - 1
  }
  return lo
}

const DI = [1, 0, -1, 0]
const DJ = [0, 1, 0, -1]

// Reused between calls, so routing hundreds of links doesn't allocate hundreds of big arrays.
const heap = { f: new Float64Array(4096), s: new Int32Array(4096), n: 0 }
const buf = { g: new Float64Array(0), prev: new Int32Array(0), seen: new Uint32Array(0), stamp: 0 }

function astar(s: Pt, e: Pt, obs: R[]): Pt[] | null {
  let x1 = Math.min(s.x, e.x)
  let y1 = Math.min(s.y, e.y)
  let x2 = Math.max(s.x, e.x)
  let y2 = Math.max(s.y, e.y)
  for (const r of obs) {
    x1 = Math.min(x1, r.x1)
    y1 = Math.min(y1, r.y1)
    x2 = Math.max(x2, r.x2)
    y2 = Math.max(y2, r.y2)
  }
  const xsRaw = [s.x, e.x, (s.x + e.x) / 2, x1 - 24, x2 + 24]
  const ysRaw = [s.y, e.y, (s.y + e.y) / 2, y1 - 24, y2 + 24]
  for (const r of obs) xsRaw.push(r.x1, r.x2), ysRaw.push(r.y1, r.y2)
  const xs = uniq(xsRaw)
  const ys = uniq(ysRaw)
  const nx = xs.length
  const ny = ys.length
  const N = nx * ny
  const bPt = new Uint8Array(N)
  const bH = new Uint8Array(N) // segment (i,j)-(i+1,j)
  const bV = new Uint8Array(N) // segment (i,j)-(i,j+1)
  for (const r of obs) {
    const i1 = indexOf(xs, r.x1)
    const i2 = indexOf(xs, r.x2)
    const j1 = indexOf(ys, r.y1)
    const j2 = indexOf(ys, r.y2)
    for (let i = i1; i <= i2; i++) {
      for (let j = j1; j <= j2; j++) {
        const k = i * ny + j
        const inI = i > i1 && i < i2
        const inJ = j > j1 && j < j2
        if (inI && inJ) bPt[k] = 1
        if (i < i2 && inJ) bH[k] = 1
        if (inI && j < j2) bV[k] = 1
      }
    }
  }
  const si = indexOf(xs, s.x)
  const sj = indexOf(ys, s.y)
  const ti = indexOf(xs, e.x)
  const tj = indexOf(ys, e.y)

  if (N > 250000) return null
  const S = N * 4
  if (buf.g.length < S) {
    buf.g = new Float64Array(S)
    buf.prev = new Int32Array(S)
    buf.seen = new Uint32Array(S)
  }
  const { g, prev, seen } = buf
  const stamp = ++buf.stamp
  const gOf = (st: number) => (seen[st] === stamp ? g[st] : Infinity)
  heap.n = 0
  const push = (f: number, st: number) => {
    if (heap.n >= heap.f.length) {
      const nf = new Float64Array(heap.f.length * 2)
      nf.set(heap.f)
      const ns = new Int32Array(heap.s.length * 2)
      ns.set(heap.s)
      heap.f = nf
      heap.s = ns
    }
    const F = heap.f
    const H = heap.s
    let c = heap.n++
    while (c > 0) {
      const p = (c - 1) >> 1
      if (F[p] <= f) break
      F[c] = F[p]
      H[c] = H[p]
      c = p
    }
    F[c] = f
    H[c] = st
  }
  const pop = (): number => {
    const F = heap.f
    const H = heap.s
    const top = H[0]
    const n = --heap.n
    if (n > 0) {
      const lf = F[n]
      const ls = H[n]
      let c = 0
      for (;;) {
        const l = c * 2 + 1
        if (l >= n) break
        const r = l + 1
        const m = r < n && F[r] < F[l] ? r : l
        if (F[m] >= lf) break
        F[c] = F[m]
        H[c] = H[m]
        c = m
      }
      F[c] = lf
      H[c] = ls
    }
    return top
  }
  // Distance left, plus one bend if the target isn't straight ahead.
  const h = (i: number, j: number) => {
    const dx = Math.abs(xs[i] - xs[ti])
    const dy = Math.abs(ys[j] - ys[tj])
    return dx + dy + (dx > 0.1 && dy > 0.1 ? BEND : 0)
  }

  const start = (si * ny + sj) * 4 + 0
  g[start] = 0
  seen[start] = stamp
  prev[start] = -1
  push(h(si, sj), start)
  let goal = -1
  let expanded = 0
  while (heap.n > 0) {
    const st = pop()
    const d = st & 3
    const k = st >> 2
    const i = Math.floor(k / ny)
    const j = k % ny
    if (i === ti && j === tj && d !== 2) {
      goal = st
      break
    }
    if (++expanded > 80000) return null
    const gc = gOf(st)
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d ^ 2)) continue // no U-turns
      const ni = i + DI[nd]
      const nj = j + DJ[nd]
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue
      const nk = ni * ny + nj
      if (bPt[nk]) continue
      if (nd === 0 && bH[k]) continue
      if (nd === 2 && bH[nk]) continue
      if (nd === 1 && bV[k]) continue
      if (nd === 3 && bV[nk]) continue
      const len = Math.abs(xs[ni] - xs[i]) + Math.abs(ys[nj] - ys[j])
      const ng = gc + len + (nd === d ? 0 : BEND) + (ni === ti && nj === tj && nd !== 0 ? BEND : 0)
      const ns = nk * 4 + nd
      if (ng < gOf(ns)) {
        g[ns] = ng
        seen[ns] = stamp
        prev[ns] = st
        push(ng + h(ni, nj) * 1.15, ns)
      }
    }
  }
  if (goal < 0) return null
  const out: Pt[] = []
  for (let st = goal; st >= 0; st = prev[st]) {
    const k = st >> 2
    out.push({ x: xs[Math.floor(k / ny)], y: ys[k % ny] })
  }
  return out.reverse()
}

function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const p of pts) {
    const a = out[out.length - 1]
    if (a && Math.abs(a.x - p.x) < 0.5 && Math.abs(a.y - p.y) < 0.5) continue
    if (out.length >= 2) {
      const b = out[out.length - 2]
      const col = (Math.abs(b.x - a.x) < 0.5 && Math.abs(a.x - p.x) < 0.5) || (Math.abs(b.y - a.y) < 0.5 && Math.abs(a.y - p.y) < 0.5)
      if (col) out.pop()
    }
    out.push(p)
  }
  return out
}

/** Push lines that share a track apart, so they read as separate links. */
function nudge(paths: Map<string, Pt[]>) {
  type Seg = { pts: Pt[]; k: number; lo: number; hi: number }
  for (const vertical of [true, false]) {
    const groups = new Map<number, Seg[]>()
    for (const pts of paths.values()) {
      // Never move the first or last piece: those touch the boxes.
      for (let k = 1; k < pts.length - 2; k++) {
        const a = pts[k]
        const b = pts[k + 1]
        const same = vertical ? Math.abs(a.x - b.x) < 0.5 : Math.abs(a.y - b.y) < 0.5
        if (!same) continue
        const c = Math.round(vertical ? a.x : a.y)
        const lo = Math.min(vertical ? a.y : a.x, vertical ? b.y : b.x)
        const hi = Math.max(vertical ? a.y : a.x, vertical ? b.y : b.x)
        ;(groups.get(c) ?? groups.set(c, []).get(c)!).push({ pts, k, lo, hi })
      }
    }
    for (const segs of groups.values()) {
      if (segs.length < 2) continue
      segs.sort((a, b) => a.lo - b.lo)
      const ends: number[] = []
      const track = segs.map((s) => {
        let t = ends.findIndex((e) => e < s.lo - 1)
        if (t < 0) t = ends.push(0) - 1
        ends[t] = s.hi
        return t
      })
      const n = ends.length
      if (n < 2) continue
      const step = Math.min(TRACK, 16 / (n - 1))
      segs.forEach((s, i) => {
        const off = (track[i] - (n - 1) / 2) * step
        const a = s.pts[s.k]
        const b = s.pts[s.k + 1]
        if (vertical) {
          a.x += off
          b.x += off
        } else {
          a.y += off
          b.y += off
        }
      })
    }
  }
}

/** SVG path through the points, with rounded corners of up to `radius`. */
export function toPath(pts: Pt[], radius: number): string {
  if (pts.length < 2) return ''
  let d = `M${pts[0].x},${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1]
    const c = pts[i]
    const n = pts[i + 1]
    const l1 = Math.hypot(c.x - p.x, c.y - p.y)
    const l2 = Math.hypot(n.x - c.x, n.y - c.y)
    const r = Math.min(radius, l1 / 2, l2 / 2)
    if (r < 0.5) {
      d += `L${c.x},${c.y}`
      continue
    }
    const ax = c.x + ((p.x - c.x) / l1) * r
    const ay = c.y + ((p.y - c.y) / l1) * r
    const bx = c.x + ((n.x - c.x) / l2) * r
    const by = c.y + ((n.y - c.y) / l2) * r
    d += `L${ax},${ay}Q${c.x},${c.y} ${bx},${by}`
  }
  const last = pts[pts.length - 1]
  return d + `L${last.x},${last.y}`
}

/** Longest piece of the path: a calm place for a label or tooltip anchor. */
export function midPoint(pts: Pt[]): Pt {
  let best = 0
  let at: Pt = pts[0]
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y)
    if (l > best) {
      best = l
      at = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 }
    }
  }
  return at
}
