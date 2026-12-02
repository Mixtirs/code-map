import type { RepoGraph } from '../../../shared/types'
import type { LayoutOpts, LayoutResult } from './compute'
import { computeLayout } from './compute'

// Talks to the layout worker. Only the newest request matters: older answers
// are dropped, so fast clicking never shows a stale layout.

export class LayoutClient {
  private worker: Worker | null = null
  private reqId = 0
  private pending = new Map<number, (r: LayoutResult) => void>()
  private graph: RepoGraph | null = null

  /** Set once the worker could not start or crashed: lay out on the main thread from then on. */
  private noWorker = false

  // The worker starts on first use, not in the constructor, and dispose() only
  // stops it. Under React StrictMode (npm run dev) App is mounted, unmounted
  // (calling dispose) and mounted again with this same client, so the client
  // must start a fresh worker afterwards instead of posting to a dead one.
  private ensureWorker(): Worker | null {
    if (this.worker || this.noWorker) return this.worker
    try {
      const worker = new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (e) => {
        const cb = this.pending.get(e.data.reqId)
        this.pending.delete(e.data.reqId)
        if (!cb) return
        if (e.data.type === 'layout') cb(e.data.result)
        else {
          console.error('Layout worker failed:', e.data.error)
          this.fallback(cb)
        }
      }
      worker.onerror = (e) => {
        // Worker could not start or crashed: finish on the main thread from now on.
        console.error('Layout worker error:', e.message)
        this.worker = null
        this.noWorker = true
        for (const [id, cb] of this.pending) {
          this.pending.delete(id)
          this.fallback(cb)
        }
      }
      this.worker = worker
      if (this.graph) worker.postMessage({ type: 'graph', graph: this.graph })
    } catch {
      this.worker = null
      this.noWorker = true
    }
    return this.worker
  }

  private lastExpanded = new Set<string>()
  private lastOpts: LayoutOpts | undefined

  private fallback(cb: (r: LayoutResult) => void) {
    computeLayout(this.graph!, this.lastExpanded, this.lastOpts).then(cb)
  }

  setGraph(graph: RepoGraph) {
    this.graph = graph
    if (this.worker) this.worker.postMessage({ type: 'graph', graph })
    else this.ensureWorker() // sends the graph as it starts
  }

  /** Resolves with the layout, or null if a newer request replaced this one. */
  layout(expanded: Set<string>, opts?: LayoutOpts): Promise<LayoutResult | null> {
    const id = ++this.reqId
    this.lastExpanded = expanded
    this.lastOpts = opts
    if (!this.ensureWorker()) return computeLayout(this.graph!, expanded, opts).then((r) => (id === this.reqId ? r : null))
    return new Promise((resolve) => {
      for (const [old, cb] of this.pending) {
        this.pending.delete(old)
        ;(cb as unknown as (r: LayoutResult | null) => void)(null)
      }
      this.pending.set(id, resolve as (r: LayoutResult) => void)
      this.worker!.postMessage({ type: 'layout', reqId: id, expanded: [...expanded], opts })
    })
  }

  dispose() {
    this.worker?.terminate()
    this.worker = null
    // Nothing will answer these now: tell their callers they were replaced.
    for (const [id, cb] of this.pending) {
      this.pending.delete(id)
      ;(cb as unknown as (r: LayoutResult | null) => void)(null)
    }
  }
}
