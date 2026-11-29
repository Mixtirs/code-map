import { memo } from 'react'
import type { Edge, EdgeProps } from '@xyflow/react'
import type { LinkEdgeData } from '../layout/flow'

// One link on the map. The path is worked out ahead of time (layout/route.ts),
// so this only draws it: the visible line, plus a wider invisible line that
// makes it easy to hover.

export const LinkEdgeView = memo(({ data }: EdgeProps<Edge<LinkEdgeData>>) => {
  if (!data) return null
  const strong = data.state === 'on' || data.state === 'hover'
  return (
    <>
      <path
        className={`link-path link-${data.kind}${data.state ? ` link-${data.state}` : ''}`}
        d={data.path}
        fill="none"
        style={{ strokeWidth: data.width }}
        markerEnd={data.arrow ? `url(#fh-arrow${strong ? '-on' : ''})` : undefined}
      />
      <path className="react-flow__edge-interaction link-hit" d={data.path} fill="none" strokeOpacity={0} strokeWidth={14} />
    </>
  )
})

export const edgeTypes = { route: LinkEdgeView }

/** Arrowheads, shared by every link. Small, and drawn in screen units so thick lines don't make them huge. */
export function ArrowDefs() {
  return (
    <svg className="arrow-defs" aria-hidden>
      <defs>
        {[
          ['fh-arrow', 'arrow-plain'],
          ['fh-arrow-on', 'arrow-on']
        ].map(([id, cls]) => (
          <marker key={id} id={id} className={cls} viewBox="0 0 8 8" refX="2" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
            <path d="M0,0.6 L8,4 L0,7.4 z" />
          </marker>
        ))}
      </defs>
    </svg>
  )
}
