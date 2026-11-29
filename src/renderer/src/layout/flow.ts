import type { Edge, Node } from '@xyflow/react'
import type { AiNotes, BlockKind, RepoGraph } from '../../../shared/types'
import type { Box, LayoutResult } from './compute'
import { blockCount, chainOf, titleOf, type GraphIndex } from '../lib/graph'
import { toPath, type Pt } from './route'

export interface LinkEdgeData extends Record<string, unknown> {
  kind: 'import' | 'call' | 'logical'
  path: string
  width: number
  state: '' | 'on' | 'dim' | 'hover'
  arrow: boolean
  label: string
  fromTitle: string
  toTitle: string
}

// Turns a layout (boxes) plus what the user is doing (selection, feature,
// step) into React Flow nodes and edges. Cheap: runs on the main thread.

export interface MapNodeData extends Record<string, unknown> {
  kind: 'file' | 'function' | 'block'
  title: string
  /** the code itself, shown under an AI name */
  code?: string
  subtitle?: string
  blockKind?: BlockKind
  lines: [number, number]
  expandable: boolean
  expanded: boolean
  childCount: number
  hasParseErrors?: boolean
  hasNote?: boolean
  state: '' | 'highlight' | 'dim'
  step: boolean
  hit: boolean
}

export interface LinkToggles {
  import: boolean
  call: boolean
  logical: boolean
}

export interface ViewState {
  selected: string | null
  featureId: string | null
  stepId: string | null
  hits: Set<string>
  toggles: LinkToggles
}

type MapNode = Node<MapNodeData>

export type LinkKind = 'import' | 'call' | 'logical'
export interface LinkInfo {
  key: string
  kind: LinkKind
  from: string
  to: string
  label: string
  count: number
  featureId?: string
}

/** Options from Settings that change how links look. */
export interface LinkLook {
  style: 'curved' | 'stepped' | 'straight'
  /** multiplies every line width */
  thickness: number
  /** id of the link under the mouse */
  hovered: string | null
  /** show function parameters under function names */
  signatures: boolean
}

/**
 * The links to draw between boxes that are on screen. A link into a closed box
 * is moved up to the nearest open parent, and links that land on the same two
 * boxes are merged (with a count).
 */
export function collectLinks(graph: RepoGraph, index: GraphIndex, layout: LayoutResult, ai: AiNotes, toggles: LinkToggles): LinkInfo[] {
  const onScreen = new Set(layout.boxes.map((b) => b.id))
  const boxOf = new Map(layout.boxes.map((b) => [b.id, b]))

  // Nearest box on screen for any id (its own box, or a collapsed parent's).
  const visibleOf = (id: string): string | null => {
    const chain = chainOf(index, id)
    for (let i = chain.length - 1; i >= 0; i--) {
      if (onScreen.has(chain[i])) {
        // Must be the first collapsed one from the top.
        for (let j = 0; j < i; j++) if (!boxOf.get(chain[j])?.expanded) return chain[j]
        return chain[i]
      }
    }
    return null
  }

  const edgeMap = new Map<string, LinkInfo>()
  const addEdge = (kind: LinkKind, fromId: string, toId: string, label: string, featureId?: string) => {
    const from = visibleOf(fromId)
    const to = visibleOf(toId)
    if (!from || !to || from === to) return
    const key = `${kind}|${from}|${to}|${featureId ?? ''}`
    const e = edgeMap.get(key)
    if (e) e.count++
    else edgeMap.set(key, { key, kind, from, to, label, count: 1, featureId })
  }
  for (const link of graph.links) if (toggles[link.kind]) addEdge(link.kind, link.from, link.to, link.label)
  if (toggles.logical) {
    for (const f of ai.features) {
      // Chain the feature's functions, ordered by file, so related code is tied together.
      const ids = [...f.functionIds].sort((a, b) => a.localeCompare(b))
      for (let i = 1; i < ids.length; i++) addEdge('logical', ids[i - 1], ids[i], f.name, f.id)
    }
  }
  return [...edgeMap.values()]
}

const ARROW_BACK = 6

function trimEnd(pts: Pt[], by: number): Pt[] {
  const a = pts[pts.length - 2]
  const b = pts[pts.length - 1]
  const l = Math.hypot(b.x - a.x, b.y - a.y)
  if (l <= by + 1) return pts
  return [...pts.slice(0, -1), { x: b.x - ((b.x - a.x) / l) * by, y: b.y - ((b.y - a.y) / l) * by }]
}

export function buildFlow(
  index: GraphIndex,
  layout: LayoutResult,
  ai: AiNotes,
  view: ViewState,
  links: LinkInfo[],
  routes: Map<string, Pt[]>,
  look: LinkLook,
  cache: Map<string, { key: string; node: MapNode }>
): { nodes: MapNode[]; edges: Edge<LinkEdgeData>[] } {
  const onScreen = new Set(layout.boxes.map((b) => b.id))

  // ---- What to emphasise ----
  const emphasis = new Set<string>()
  if (view.selected && onScreen.has(view.selected)) emphasis.add(view.selected)
  if (view.featureId) {
    const f = ai.features.find((x) => x.id === view.featureId)
    f?.functionIds.forEach((id) => {
      const chain = chainOf(index, id)
      for (let i = chain.length - 1; i >= 0; i--) if (onScreen.has(chain[i])) return emphasis.add(chain[i])
    })
  }
  const focusOn = !!(view.selected || view.featureId)
  const touchesOf = (e: LinkInfo) =>
    view.selected ? e.from === view.selected || e.to === view.selected : !!view.featureId && e.featureId === view.featureId
  if (view.selected) for (const e of links) if (touchesOf(e)) emphasis.add(e.from).add(e.to)
  // Boxes that hold an emphasised box stay readable too.
  const context = new Set<string>()
  for (const id of emphasis) for (const c of chainOf(index, id)) if (!emphasis.has(c)) context.add(c)

  // ---- Edges ----
  const edges: Edge<LinkEdgeData>[] = []
  const radius = look.style === 'curved' ? 28 : 6
  for (const e of links) {
    const pts = routes.get(e.key)
    if (!pts) continue
    const touches = touchesOf(e)
    const hovered = look.hovered === e.key
    const state: LinkEdgeData['state'] = hovered ? 'hover' : focusOn ? (touches ? 'on' : 'dim') : ''
    const base = e.kind === 'import' ? 2.4 : e.kind === 'call' ? 1.3 : 1.6
    const width = base * look.thickness * (state === 'on' || state === 'hover' ? 1.8 : 1)
    const line = look.style === 'straight' ? [pts[0], pts[pts.length - 1]] : pts
    // The arrowhead covers the last few pixels, so the line stops under it.
    const path = toPath(e.kind === 'logical' ? line : trimEnd(line, ARROW_BACK), radius)
    const fromItem = index.items.get(e.from)
    const toItem = index.items.get(e.to)
    edges.push({
      id: e.key,
      source: e.from,
      target: e.to,
      type: 'route',
      zIndex: state === 'on' || state === 'hover' ? 2000 : 1000,
      selectable: false,
      focusable: false,
      data: {
        kind: e.kind,
        path,
        width,
        state,
        arrow: e.kind !== 'logical',
        label: e.kind === 'logical' ? `AI-guessed · ${e.label}` : e.kind === 'import' ? `Imports ${e.label}` : `Calls ${e.label}${e.count > 1 ? ` ×${e.count}` : ''}`,
        fromTitle: fromItem ? titleOf(fromItem, ai) : e.from,
        toTitle: toItem ? titleOf(toItem, ai) : e.to
      }
    })
  }

  // ---- Nodes ----
  const nodes: MapNode[] = []
  for (const box of layout.boxes) {
    const item = index.items.get(box.id)
    if (!item) continue
    const data = nodeData(box, item, ai, look.signatures)
    data.state = focusOn ? (emphasis.has(box.id) ? 'highlight' : context.has(box.id) ? '' : 'dim') : ''
    data.step = view.stepId === box.id
    data.hit = view.hits.has(box.id)
    const key = JSON.stringify([box.x, box.y, box.w, box.h, data])
    const prev = cache.get(box.id)
    if (prev && prev.key === key) {
      nodes.push(prev.node)
      continue
    }
    const node: MapNode = {
      id: box.id,
      type: box.kind,
      position: { x: box.x, y: box.y },
      parentId: box.parentId,
      selectable: true,
      style: { width: box.w, height: box.h },
      width: box.w,
      height: box.h,
      data
    }
    cache.set(box.id, { key, node })
    nodes.push(node)
  }
  return { nodes, edges }
}

function nodeData(box: Box, item: NonNullable<ReturnType<GraphIndex['items']['get']>>, ai: AiNotes, signatures: boolean): MapNodeData {
  const base = { state: '' as const, step: false, hit: false, expanded: box.expanded }
  if (item.kind === 'file') {
    const fns = item.file.functions.filter((f) => !f.isModuleCode).length
    return {
      ...base,
      kind: 'file',
      title: item.file.path,
      subtitle: `${fns} function${fns === 1 ? '' : 's'} · ${item.file.lineCount} lines`,
      lines: [1, item.file.lineCount],
      expandable: item.file.functions.length > 0,
      childCount: item.file.functions.length,
      hasParseErrors: item.file.hasParseErrors
    }
  }
  if (item.kind === 'function') {
    const fn = item.fn
    return {
      ...base,
      kind: 'function',
      title: fn.name,
      subtitle: fn.isModuleCode ? 'runs when the file loads' : signatures ? fn.params : undefined,
      lines: [fn.startLine, fn.endLine],
      expandable: fn.blocks.length > 0,
      childCount: blockCount(fn.blocks),
      hasNote: !!ai.functions[fn.id]
    }
  }
  const b = item.block
  const note = ai.blocks[b.id]
  return {
    ...base,
    kind: 'block',
    title: note?.name ?? b.label,
    code: note ? b.label : undefined,
    blockKind: b.kind,
    lines: [b.startLine, b.endLine],
    expandable: b.children.length > 0,
    childCount: blockCount(b.children),
    hasNote: !!note
  }
}

export { titleOf }
