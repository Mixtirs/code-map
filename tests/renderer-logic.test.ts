import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join, relative } from 'path'
import { mapFiles } from './helpers'
import type { AiNotes, RepoGraph, RepoInfo } from '../src/shared/types'
import { computeLayout, SIZE, type LayoutResult } from '../src/renderer/src/layout/compute'
import { applyMoves, loadMoves, repoKey, saveMoves } from '../src/renderer/src/layout/positions'
import { buildFlow, collectLinks, type LinkLook, type LinkToggles, type ViewState } from '../src/renderer/src/layout/flow'
import { chainOf, expandedForLevel, indexGraph, revealIn, type GraphIndex } from '../src/renderer/src/lib/graph'
import { search } from '../src/renderer/src/lib/search'
import { findEntryPoint } from '../src/renderer/src/lib/steps'

function readPyTree(root: string) {
  const out: { path: string; text: string }[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) walk(full)
      else if (name.endsWith('.py')) out.push({ path: relative(root, full).replace(/\\/g, '/'), text: readFileSync(full, 'utf8') })
    }
  }
  walk(root)
  return out
}

const noAi = (): AiNotes => ({ blocks: {}, functions: {}, features: [] })
const allOn: LinkToggles = { import: true, call: true, logical: true }

const MAIN_MODULE = 'fn:main.py:(module code)'
const RUN = 'fn:main.py:run:7'
const CLEAN = 'fn:todo/formatting.py:clean:1'
const RENDER = 'fn:todo/formatting.py:render_list:8'
const STORE_INIT = 'fn:todo/store.py:TodoStore.__init__:6'
const SAVE = 'fn:todo/store.py:TodoStore.save:27'

let graph: RepoGraph
let index: GraphIndex
let fnLayout: LayoutResult
let blockLayout: LayoutResult

beforeAll(async () => {
  graph = await mapFiles(readPyTree(join(__dirname, '../samples/todo_app')))
  index = indexGraph(graph)
  fnLayout = await computeLayout(graph, expandedForLevel(graph, 'functions'))
  blockLayout = await computeLayout(graph, expandedForLevel(graph, 'blocks'))
})

describe('applyMoves', () => {
  it('returns the very same layout when nothing was moved', () => {
    expect(applyMoves(fnLayout, {})).toBe(fnLayout)
  })

  it('clamps a child dragged above/left of its file header', () => {
    const out = applyMoves(fnLayout, { [RUN]: { x: -50, y: -50 } })
    const box = out.boxes.find((b) => b.id === RUN)!
    expect(box.x).toBe(4)
    expect(box.y).toBe(SIZE.fileHeader - 6)
  })

  it('clamps a block to its function header height', () => {
    const id = 'b:main.py:0'
    const parent = blockLayout.boxes.find((b) => b.id === blockLayout.boxes.find((x) => x.id === id)!.parentId)!
    expect(parent.kind).toBe('function')
    const box = applyMoves(blockLayout, { [id]: { x: -50, y: -50 } }).boxes.find((b) => b.id === id)!
    expect(box.x).toBe(4)
    expect(box.y).toBe(SIZE.fnHeader - 6)
  })

  it('does not clamp a top-level box', () => {
    const out = applyMoves(fnLayout, { 'f:main.py': { x: -50, y: -70 } })
    const box = out.boxes.find((b) => b.id === 'f:main.py')!
    expect([box.x, box.y, box.ax, box.ay]).toEqual([-50, -70, -50, -70])
  })

  it('grows the parent to fit a child dragged far out, and does not mutate the input', () => {
    const before = fnLayout.boxes.find((b) => b.id === 'f:main.py')!
    const [w0, h0] = [before.w, before.h]
    const out = applyMoves(fnLayout, { [RUN]: { x: 500, y: 600 } })
    const file = out.boxes.find((b) => b.id === 'f:main.py')!
    const child = out.boxes.find((b) => b.id === RUN)!
    expect(file.w).toBe(500 + child.w + SIZE.pad)
    expect(file.h).toBe(600 + child.h + SIZE.pad)
    expect(before.w).toBe(w0)
    expect(before.h).toBe(h0)
    expect(out).not.toBe(fnLayout)
  })

  it('makes absolute positions follow the parents', () => {
    const out = applyMoves(blockLayout, { 'f:main.py': { x: 100, y: 200 }, [RUN]: { x: 30, y: 70 }, 'b:main.py:0': { x: 12, y: 60 } })
    const byId = new Map(out.boxes.map((b) => [b.id, b]))
    const file = byId.get('f:main.py')!
    const fn = byId.get(RUN)!
    const blk = byId.get('b:main.py:0')!
    expect([file.ax, file.ay]).toEqual([100, 200])
    expect([fn.ax, fn.ay]).toEqual([130, 270])
    expect([blk.ax, blk.ay]).toEqual([142, 330])
  })
})

describe('saved moves', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    ;(globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k)
    }
  })
  const gh: RepoInfo = { owner: 'o', name: 'r', ref: 'HEAD', url: 'https://github.com/o/r' }
  const local: RepoInfo = { owner: 'local', name: 'x', ref: '', url: '', localPath: '/home/me/proj' }

  it('keys by owner/name@ref, or by local path', () => {
    expect(repoKey(gh)).toBe('foothold.moved.o/r@HEAD')
    expect(repoKey(local)).toBe('foothold.moved./home/me/proj')
  })

  it('round-trips moves', () => {
    saveMoves(gh, { a: { x: 1, y: 2 } })
    expect(store.has('foothold.moved.o/r@HEAD')).toBe(true)
    expect(loadMoves(gh)).toEqual({ a: { x: 1, y: 2 } })
    expect(loadMoves(local)).toEqual({})
  })

  it('removes the key when saving an empty object', () => {
    saveMoves(gh, { a: { x: 1, y: 2 } })
    saveMoves(gh, {})
    expect(store.has('foothold.moved.o/r@HEAD')).toBe(false)
  })

  it('falls back to {} on corrupt or non-object data', () => {
    store.set(repoKey(gh), '{nope')
    expect(loadMoves(gh)).toEqual({})
    store.set(repoKey(gh), 'null')
    expect(loadMoves(gh)).toEqual({})
  })
})

describe('collectLinks', () => {
  it('lifts a call from a block inside a closed function to that function box', () => {
    const links = collectLinks(graph, index, fnLayout, noAi(), { import: false, call: true, logical: false })
    const keys = links.map((l) => `${l.from} -> ${l.to}`)
    expect(keys).toContain(`${MAIN_MODULE} -> ${RUN}`)
    expect(keys).toContain(`${RUN} -> ${STORE_INIT}`)
    expect(keys).toContain(`${RUN} -> ${RENDER}`)
    expect(links.every((l) => l.kind === 'call')).toBe(true)
    expect(links.every((l) => !l.from.startsWith('b:') && !l.to.startsWith('b:'))).toBe(true)
  })

  it('merges two calls that land on the same two boxes into count 2', async () => {
    const g = await mapFiles([{ path: 'a.py', text: 'def g():\n    pass\n\n\ndef f(x):\n    g()\n    if x:\n        g()\n' }])
    const idx = indexGraph(g)
    const layout = await computeLayout(g, expandedForLevel(g, 'functions'))
    expect(g.links.filter((l) => l.kind === 'call')).toHaveLength(2)
    const calls = collectLinks(g, idx, layout, noAi(), { import: false, call: true, logical: false })
    expect(calls).toHaveLength(1)
    expect(calls[0].count).toBe(2)
  })

  it('turning off call removes the call links', () => {
    const links = collectLinks(graph, index, fnLayout, noAi(), { import: true, call: false, logical: false })
    expect(links.length).toBeGreaterThan(0)
    expect(links.every((l) => l.kind === 'import')).toBe(true)
  })

  it('chains a feature\'s functions in sorted id order', () => {
    const ai: AiNotes = {
      blocks: {},
      functions: {},
      features: [{ id: 'feat1', name: 'Saving', description: '', functionIds: [SAVE, RUN, CLEAN] }]
    }
    const links = collectLinks(graph, index, fnLayout, ai, { import: false, call: false, logical: true })
    expect(links.map((l) => [l.kind, l.from, l.to, l.label, l.featureId])).toEqual([
      ['logical', RUN, CLEAN, 'Saving', 'feat1'],
      ['logical', CLEAN, SAVE, 'Saving', 'feat1']
    ])
  })

  it('draws no logical links when that toggle is off', () => {
    const ai: AiNotes = { blocks: {}, functions: {}, features: [{ id: 'f', name: 'F', description: '', functionIds: [RUN, CLEAN] }] }
    expect(collectLinks(graph, index, fnLayout, ai, { import: false, call: false, logical: false })).toEqual([])
  })
})

describe('buildFlow', () => {
  const look: LinkLook = { style: 'stepped', thickness: 1, hovered: null, signatures: true }
  const stateMap = (selected: string | null) => {
    const links = collectLinks(graph, index, fnLayout, noAi(), allOn)
    const view: ViewState = { selected, featureId: null, stepId: null, hits: new Set(), toggles: allOn }
    const { nodes } = buildFlow(index, fnLayout, noAi(), view, links, new Map(), look, new Map())
    return new Map(nodes.map((n) => [n.id, n.data.state]))
  }

  it('leaves everything neutral with no selection', () => {
    expect([...stateMap(null).values()].every((s) => s === '')).toBe(true)
  })

  it('highlights the selection and its link ends, dims the rest, keeps parents plain', () => {
    const s = stateMap(RUN)
    expect(s.get(RUN)).toBe('highlight')
    // link ends: caller (module code) and callees
    expect(s.get(MAIN_MODULE)).toBe('highlight')
    expect(s.get(STORE_INIT)).toBe('highlight')
    expect(s.get(RENDER)).toBe('highlight')
    // parents of emphasised boxes
    expect(s.get('f:main.py')).toBe('')
    expect(s.get('f:todo/store.py')).toBe('')
    expect(s.get('f:todo/formatting.py')).toBe('')
    // unrelated
    expect(s.get(CLEAN)).toBe('dim')
    expect(s.get('f:todo/__init__.py')).toBe('dim')
  })
})

describe('search', () => {
  const score = (q: string, id: string, ai = noAi()) => search(graph, index, ai, q, 500).find((h) => h.id === id)?.score

  it('scores exact 100, prefix 80, contains 60, plus 3 for functions and 5 for files', () => {
    expect(score('clean', CLEAN)).toBe(103)
    expect(score('render', RENDER)).toBe(83)
    expect(score('list', RENDER)).toBe(63)
    expect(score('main.py', 'f:main.py')).toBe(105)
    expect(score('todo/f', 'f:todo/formatting.py')).toBe(85)
    expect(score('formatting', 'f:todo/formatting.py')).toBe(65)
    // block (no bonus): title is its label
    expect(score('text = clean(text)', 'b:todo/store.py:9')).toBe(100)
    expect(score('text = clean', 'b:todo/store.py:9')).toBe(80)
    expect(score('clean(text)', 'b:todo/store.py:9')).toBe(60)
  })

  it('scores a note-only match 30 (plus the kind bonus)', () => {
    const ai = noAi()
    ai.functions[RUN] = 'Handles the command line'
    ai.blocks['b:main.py:0'] = { name: 'Make the store', purpose: 'Opens the zebra file' }
    expect(score('command line', RUN, ai)).toBe(33)
    expect(score('zebra', 'b:main.py:0', ai)).toBe(30)
    // block's code label still counts as a note-only match once an AI name hides it
    expect(score('todostore(', 'b:main.py:0', ai)).toBe(30)
  })

  it('returns nothing under 2 characters (after trimming)', () => {
    expect(search(graph, index, noAi(), '')).toEqual([])
    expect(search(graph, index, noAi(), 'r')).toEqual([])
    expect(search(graph, index, noAi(), '  r  ')).toEqual([])
  })

  it('sorts by score then title, and honours the limit (default 40)', () => {
    const all = search(graph, index, noAi(), 'st', 500)
    expect(all.length).toBeGreaterThan(5)
    for (let i = 1; i < all.length; i++) expect(all[i - 1].score).toBeGreaterThanOrEqual(all[i].score)
    expect(search(graph, index, noAi(), 'st', 3)).toEqual(all.slice(0, 3))
    expect(search(graph, index, noAi(), 'st').length).toBe(Math.min(40, all.length))
  })

  it('caps results at 40 by default when more match', async () => {
    const text = Array.from({ length: 60 }, (_, i) => `def item_${i}():\n    pass\n`).join('\n\n')
    const g = await mapFiles([{ path: 'many.py', text }])
    const idx = indexGraph(g)
    expect(search(g, idx, noAi(), 'item_').length).toBe(40)
    expect(search(g, idx, noAi(), 'item_', 500).length).toBe(60)
  })
})

describe('findEntryPoint', () => {
  it('picks main.py module code (the __main__ guard)', () => {
    expect(findEntryPoint(graph)).toBe(MAIN_MODULE)
  })
})

describe('graph helpers', () => {
  it('expandedForLevel', () => {
    const fileIds = graph.files.map((f) => f.id)
    const fnIds = graph.files.flatMap((f) => f.functions.map((fn) => fn.id))
    expect(expandedForLevel(graph, 'files').size).toBe(0)
    expect([...expandedForLevel(graph, 'functions')].sort()).toEqual([...fileIds].sort())
    expect([...expandedForLevel(graph, 'blocks')].sort()).toEqual([...fileIds, ...fnIds].sort())
  })

  it('chainOf a block id runs file, function, ..., block', () => {
    const id = 'b:todo/store.py:3'
    const chain = chainOf(index, id)
    expect(chain[0]).toBe('f:todo/store.py')
    expect(chain[1]).toBe('fn:todo/store.py:TodoStore.load:10')
    expect(chain[chain.length - 1]).toBe(id)
    expect(chain.length).toBeGreaterThan(3)
    expect(chainOf(index, 'f:main.py')).toEqual(['f:main.py'])
  })

  it('revealIn adds every ancestor but not the id, and leaves the input untouched', () => {
    const id = 'b:todo/store.py:3'
    const start = new Set(['f:main.py'])
    const out = revealIn(index, start, id)
    expect([...out].sort()).toEqual(['f:main.py', ...chainOf(index, id).slice(0, -1)].sort())
    expect(out.has(id)).toBe(false)
    expect(start.size).toBe(1)
  })
})
