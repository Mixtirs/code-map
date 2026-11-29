import type { RepoInfo } from '../../../shared/types'
import { SIZE, type Box, type LayoutResult } from './compute'

// Boxes the user dragged by hand. Each one keeps its own spot (relative to the
// box it sits in), everything else follows the automatic layout. A box that a
// child was dragged out of grows so the child still fits inside it.

export type Moved = Record<string, { x: number; y: number }>

const HEAD: Record<Box['kind'], number> = { file: SIZE.fileHeader, function: SIZE.fnHeader, block: SIZE.header }

export function applyMoves(layout: LayoutResult, moved: Moved): LayoutResult {
  if (Object.keys(moved).length === 0) return layout
  const boxes = layout.boxes.map((b) => ({ ...b }))
  const byId = new Map(boxes.map((b) => [b.id, b]))

  for (const b of boxes) {
    const m = moved[b.id]
    if (!m) continue
    const parent = b.parentId ? byId.get(b.parentId) : undefined
    // A child can't be pushed above or left of its box's title row.
    b.x = parent ? Math.max(4, m.x) : m.x
    b.y = parent ? Math.max(HEAD[parent.kind] - 6, m.y) : m.y
  }

  // Grow open boxes to fit their children, deepest first (children come after parents).
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i]
    if (!b.parentId) continue
    const p = byId.get(b.parentId)
    if (!p) continue
    p.w = Math.max(p.w, b.x + b.w + SIZE.pad)
    p.h = Math.max(p.h, b.y + b.h + SIZE.pad)
  }

  // Absolute positions follow from the parents.
  for (const b of boxes) {
    const p = b.parentId ? byId.get(b.parentId) : undefined
    b.ax = (p?.ax ?? 0) + b.x
    b.ay = (p?.ay ?? 0) + b.y
  }
  return { ...layout, boxes }
}

// ---- Saved per repo, so a reopened repo looks the way the user left it ----

export const repoKey = (r: RepoInfo) => `foothold.moved.${r.localPath ?? `${r.owner}/${r.name}@${r.ref}`}`

export function loadMoves(r: RepoInfo): Moved {
  try {
    const v = JSON.parse(localStorage.getItem(repoKey(r)) ?? '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

export function saveMoves(r: RepoInfo, moved: Moved) {
  try {
    if (Object.keys(moved).length === 0) localStorage.removeItem(repoKey(r))
    else localStorage.setItem(repoKey(r), JSON.stringify(moved))
  } catch {
    /* storage blocked: positions just aren't remembered */
  }
}
