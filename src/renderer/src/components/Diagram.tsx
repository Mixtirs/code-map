import { useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlow, Background, BackgroundVariant, Controls, MiniMap, useReactFlow, useViewportStore, type Edge, type Node } from '@xyflow/react'
import type { AiNotes, Prefs, RepoGraph } from '../../../shared/types'
import type { LayoutResult } from '../layout/compute'
import { buildFlow, collectLinks, type LinkEdgeData, type MapNodeData, type ViewState } from '../layout/flow'
import { routeLinks, type Pt } from '../layout/route'
import { chainOf } from '../lib/graph'
import { ArrowDefs, edgeTypes } from './LinkEdge'
import type { GraphIndex } from '../lib/graph'
import { nodeTypes, ToggleContext } from './MapNodes'
import { HoverCard } from './HoverCard'
import { Legend } from './Legend'

interface Props {
  graph: RepoGraph
  index: GraphIndex
  /** The automatic layout (used to know when a new one arrives) */
  layout: LayoutResult | null
  /** The same layout with the user's dragged boxes applied (what is drawn) */
  placed: LayoutResult | null
  onMove: (id: string, pos: { x: number; y: number }) => void
  busy: boolean
  ai: AiNotes
  view: ViewState
  dark: boolean
  prefs: Prefs
  hasKey: boolean
  onSelect: (id: string | null) => void
  onToggle: (id: string) => void
  /** Fit the whole map when this changes */
  fitKey: number
  /** Centre on this id when focusKey changes */
  focus: { id: string; key: number; waitLayout: boolean } | null
}

const THICKNESS: Record<Prefs['linkThickness'], number> = { thin: 0.7, normal: 1, thick: 1.5 }

// Zoom buckets: labels change size and detail with zoom, so they stay readable.
const zoomClass = (z: number) => (z < 0.22 ? 'zoom-far' : z < 0.6 ? 'zoom-mid' : 'zoom-near')

export function Diagram(p: Props) {
  const flow = useReactFlow()
  const cache = useRef(new Map())
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const hoverTimer = useRef<number | null>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  // Rounded so the screen only updates when the zoom changes noticeably.
  const z = useViewportStore((s) => Math.round(s.transform[2] * 20) / 20 || 0.05)
  const zoom = zoomClass(z)
  const inv = Math.min(10, Math.max(1, 0.8 / z))
  const lastFit = useRef(-1)
  // Camera moves glide with full motion and jump otherwise.
  const motion = p.prefs.motion === 'full' ? 1 : 0
  const lastFocus = useRef(-1)

  const [linkHover, setLinkHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const links = useMemo(
    () => (p.placed ? collectLinks(p.graph, p.index, p.placed, p.ai, p.view.toggles) : []),
    [p.graph, p.index, p.placed, p.ai, p.view.toggles]
  )
  // While a box is dragged only its own links are re-drawn, so dragging stays smooth.
  // Everything is re-drawn properly when it is dropped.
  const [dragId, setDragId] = useState<string | null>(null)
  const lastRoutes = useRef(new Map<string, Pt[]>())
  const routes = useMemo(() => {
    if (!p.placed) return new Map<string, Pt[]>()
    let r: Map<string, Pt[]>
    if (dragId) {
      const moving = new Set(p.placed.boxes.filter((b) => chainOf(p.index, b.id).includes(dragId)).map((b) => b.id))
      const only = new Set(links.filter((l) => moving.has(l.from) || moving.has(l.to)).map((l) => l.key))
      r = new Map(lastRoutes.current)
      for (const [k, v] of routeLinks(p.placed.boxes, links, p.prefs.direction, only)) r.set(k, v)
    } else r = routeLinks(p.placed.boxes, links, p.prefs.direction)
    lastRoutes.current = r
    return r
  }, [p.placed, p.index, links, dragId, p.prefs.direction])
  const { nodes, edges } = useMemo<{ nodes: Node<MapNodeData>[]; edges: Edge<LinkEdgeData>[] }>(() => {
    if (!p.placed) return { nodes: [], edges: [] }
    const look = { style: p.prefs.linkStyle, thickness: THICKNESS[p.prefs.linkThickness], hovered: linkHover?.id ?? null, signatures: p.prefs.signatures }
    return buildFlow(p.index, p.placed, p.ai, p.view, links, routes, look, cache.current)
  }, [p.index, p.placed, p.ai, p.view, links, routes, linkHover?.id, p.prefs.linkStyle, p.prefs.linkThickness, p.prefs.signatures])
  const dragging = useRef(false)

  // New repo: forget cached nodes.
  useEffect(() => {
    cache.current = new Map()
  }, [p.graph])

  // Move the view: fit everything, or centre on one box. When the box was just
  // opened, wait for the new layout so we centre on where it really ends up.
  const focusLayout = useRef<{ key: number; layout: LayoutResult | null } | null>(null)
  // A fit asked for together with a new zoom level runs again once the new
  // layout arrives, so it fits the boxes that are really on screen.
  const fitPending = useRef<LayoutResult | null>(null)
  useEffect(() => {
    if (!p.layout) return
    const fit = () => requestAnimationFrame(() => flow.fitView({ padding: 0.08, duration: 350 * motion }))
    if (lastFit.current !== p.fitKey) {
      lastFit.current = p.fitKey
      fitPending.current = p.layout
      if (p.focus) lastFocus.current = p.focus.key // a fit replaces any older "go to this box"
      fit()
      return
    }
    const newFocus = !!p.focus && lastFocus.current !== p.focus.key
    if (fitPending.current && !newFocus) {
      if (fitPending.current !== p.layout) {
        fitPending.current = null
        fit()
      }
      return
    }
    fitPending.current = null
    if (!p.focus || lastFocus.current === p.focus.key) return
    if (p.focus.waitLayout) {
      if (focusLayout.current?.key !== p.focus.key) {
        focusLayout.current = { key: p.focus.key, layout: p.layout }
        return
      }
      if (focusLayout.current.layout === p.layout) return
    }
    const box = (p.placed ?? p.layout).boxes.find((b) => b.id === p.focus!.id)
    if (!box) return
    lastFocus.current = p.focus.key
    const z = Math.max(flow.getZoom(), box.kind === 'file' ? 0.5 : 0.9)
    flow.setCenter(box.ax + Math.min(box.w, 600) / 2, box.ay + Math.min(box.h, 320) / 2, { zoom: Math.min(z, 1.4), duration: 450 * motion })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.layout, p.fitKey, p.focus, flow])

  const startHover = (id: string, e: React.MouseEvent) => {
    if (dragging.current) return
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current)
    const rect = wrapper.current!.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    hoverTimer.current = window.setTimeout(() => setHover({ id, x, y }), 280)
  }
  const placeLinkTip = (id: string, e: React.MouseEvent) => {
    if (dragging.current) return
    const rect = wrapper.current!.getBoundingClientRect()
    setLinkHover({ id, x: e.clientX - rect.left, y: e.clientY - rect.top })
  }
  const hoveredLink = linkHover ? edges.find((e) => e.id === linkHover.id)?.data : undefined
  const endHover = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current)
    setHover(null)
  }

  return (
    <ToggleContext.Provider value={p.onToggle}>
      <div ref={wrapper} className={`diagram-inner ${zoom}`} style={{ '--inv': inv } as React.CSSProperties}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodeClick={(_e, n) => p.onSelect(n.id)}
          onNodeDoubleClick={(_e, n) => (n.data as MapNodeData).expandable && p.onToggle(n.id)}
          onPaneClick={() => p.onSelect(null)}
          onNodeMouseEnter={(e, n) => startHover(n.id, e)}
          onNodeMouseMove={(e, n) => (hover?.id === n.id ? undefined : startHover(n.id, e))}
          onNodeMouseLeave={endHover}
          onMoveStart={() => {
            endHover()
            setLinkHover(null)
          }}
          edgeTypes={edgeTypes}
          onEdgeMouseEnter={(e, edge) => placeLinkTip(edge.id, e)}
          onEdgeMouseMove={(e, edge) => placeLinkTip(edge.id, e)}
          onEdgeMouseLeave={() => setLinkHover(null)}
          onNodesChange={(changes) => {
            for (const c of changes.getByType('position')) if (c.position) p.onMove(c.id, c.position)
          }}
          onNodeDragStart={(_e, n) => {
            dragging.current = true
            setDragId(n.id)
            endHover()
            setLinkHover(null)
          }}
          onNodeDragStop={() => {
            dragging.current = false
            setDragId(null)
          }}
          nodeDragThreshold={4}
          nodesDraggable
          nodesConnectable={false}
          edgesFocusable={false}
          elementsSelectable
          onlyRenderVisibleElements
          minZoom={0.03}
          maxZoom={2.5}
          proOptions={{ hideAttribution: true }}
          forceColorMode={p.dark ? 'dark' : 'light'}
        >
          {p.prefs.background !== 'plain' && (
            <Background
              key={p.prefs.background}
              variant={p.prefs.background === 'grid' ? BackgroundVariant.Lines : BackgroundVariant.Dots}
              gap={p.prefs.background === 'grid' ? 48 : 24}
              size={1}
              lineWidth={0.5}
              color={p.prefs.background === 'grid' ? 'var(--canvas-grid)' : undefined}
            />
          )}
          <Controls showInteractive={false} position="bottom-right" />
          {p.prefs.minimap && (
          <MiniMap
            pannable
            zoomable
            position="top-right"
            nodeColor={(n) => (n.type === 'file' ? 'var(--mini-file)' : n.type === 'function' ? 'var(--mini-fn)' : 'var(--mini-block)')}
            maskColor="var(--mini-mask)"
          />
          )}
        </ReactFlow>
        <ArrowDefs />
        {linkHover && hoveredLink && (
          <div className="link-tip" style={{ left: linkHover.x + 14, top: linkHover.y + 14 }}>
            <div className="link-tip-kind">{hoveredLink.label}</div>
            <div className="link-tip-ends">
              <span>{hoveredLink.fromTitle}</span>
              <span className="link-tip-arrow">→</span>
              <span>{hoveredLink.toTitle}</span>
            </div>
          </div>
        )}
        <Legend aiOn={p.ai.features.length > 0} />
        {hover && (
          <HoverCard id={hover.id} x={hover.x} y={hover.y} index={p.index} ai={p.ai} hasKey={p.hasKey} bounds={wrapper.current?.getBoundingClientRect()} />
        )}
        {p.busy && (
          <div className="diagram-busy">
            <span className="spinner" /> Laying out…
          </div>
        )}
      </div>
    </ToggleContext.Provider>
  )
}
