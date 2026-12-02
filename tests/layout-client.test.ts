import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RepoGraph } from '../src/shared/types'
import { LayoutClient } from '../src/renderer/src/layout/client'

// A stand-in for the browser's Worker. Like the real one, once terminated it
// silently ignores every message: no error, no reply.
class FakeWorker {
  static all: FakeWorker[] = []
  onmessage: ((e: { data: unknown }) => void) | null = null
  onerror: ((e: { message: string }) => void) | null = null
  terminated = false
  constructor() {
    FakeWorker.all.push(this)
  }
  postMessage(msg: { type: string; reqId?: number }) {
    if (this.terminated) return
    if (msg.type === 'layout') {
      queueMicrotask(() => this.onmessage?.({ data: { type: 'layout', reqId: msg.reqId, result: { boxes: [] } } }))
    }
  }
  terminate() {
    this.terminated = true
  }
}

const graph = { repo: 'o/r', files: [], links: [] } as unknown as RepoGraph

// Resolves to 'timeout' if the layout never answers (the "Laying out…" forever bug).
const within = <T,>(p: Promise<T>, ms = 500) =>
  Promise.race([p, new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ms))])

describe('LayoutClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    FakeWorker.all = []
  })

  it('answers a layout request', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const c = new LayoutClient()
    c.setGraph(graph)
    expect(await within(c.layout(new Set()))).toEqual({ boxes: [] })
  })

  // React StrictMode (on in `npm run dev`) mounts App, unmounts it, then mounts
  // it again. The unmount calls dispose(), but App keeps the same client, so
  // the client must still work afterwards instead of posting to a dead worker.
  it('still answers after dispose(), as happens in React StrictMode', async () => {
    vi.stubGlobal('Worker', FakeWorker)
    const c = new LayoutClient()
    c.dispose()
    c.setGraph(graph)
    expect(await within(c.layout(new Set()))).toEqual({ boxes: [] })
  })

  it('does not start a worker before it is needed', () => {
    vi.stubGlobal('Worker', FakeWorker)
    new LayoutClient()
    expect(FakeWorker.all.length).toBe(0)
  })
})
