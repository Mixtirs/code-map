import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { STOPPED, type AiNotes, type AiStatus, type RepoGraph } from '../src/shared/types'
import { mapFiles } from './helpers'

const parse = vi.hoisted(() => vi.fn())

vi.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {
    status?: number
  }
  class AuthenticationError extends APIError {}
  class PermissionDeniedError extends APIError {}
  class NotFoundError extends APIError {}
  class RateLimitError extends APIError {}
  class APIConnectionError extends APIError {}
  class APIUserAbortError extends APIError {}
  class Anthropic {
    beta = { messages: { parse } }
    static APIError = APIError
    static AuthenticationError = AuthenticationError
    static PermissionDeniedError = PermissionDeniedError
    static NotFoundError = NotFoundError
    static RateLimitError = RateLimitError
    static APIConnectionError = APIConnectionError
    static APIUserAbortError = APIUserAbortError
  }
  return { default: Anthropic }
})

import Anthropic from '@anthropic-ai/sdk'
import { AiRunner } from '../src/main/ai'

const SAMPLE = join(__dirname, '../samples/todo_app')
const PATHS = ['main.py', 'todo/__init__.py', 'todo/formatting.py', 'todo/store.py']

let graph: RepoGraph
let sources: Map<string, string>
let cacheDir: string
let savedFake: string | undefined

beforeEach(async () => {
  savedFake = process.env['CODEMAP_FAKE_AI']
  delete process.env['CODEMAP_FAKE_AI']
  parse.mockReset()
  cacheDir = mkdtempSync(join(tmpdir(), 'ai-cache-'))
  const files = PATHS.map((path) => ({ path, text: readFileSync(join(SAMPLE, path), 'utf8') }))
  graph = await mapFiles(files)
  sources = new Map(graph.files.map((f) => [f.id, files.find((x) => x.path === f.path)?.text ?? '']))
})

afterEach(() => {
  rmSync(cacheDir, { recursive: true, force: true })
  if (savedFake === undefined) delete process.env['CODEMAP_FAKE_AI']
  else process.env['CODEMAP_FAKE_AI'] = savedFake
})

const isFeatureCall = (req: { system: string }) => req.system.startsWith('You group the functions')

/** Answers file calls with F1 / B1 / B999, and the features call with the given features. */
function scriptParse(features: { name: string; description: string; function_refs: string[] }[] = []) {
  parse.mockImplementation(async (req: { system: string }) => {
    if (isFeatureCall(req)) return { stop_reason: 'end_turn', parsed_output: { features } }
    return {
      stop_reason: 'end_turn',
      parsed_output: {
        functions: [{ ref: 'F1', summary: ' Does the thing. ' }],
        blocks: [
          { ref: 'B1', name: ' First Step ', purpose: ' It runs first. ' },
          { ref: 'B999', name: 'Ghost', purpose: 'Not a real block.' }
        ]
      }
    }
  })
}

function runner() {
  return new AiRunner('key', 'model-x', 'short', cacheDir)
}

async function runIt(r = runner(), g = graph) {
  const emitted: Partial<AiNotes>[] = []
  const statuses: AiStatus[] = []
  await r.run(g, sources, (n) => emitted.push(n), (s) => statuses.push(s))
  return { emitted, statuses, last: statuses[statuses.length - 1] }
}

const filesWithFunctions = () => graph.files.filter((f) => f.functions.length > 0)

describe('AiRunner', () => {
  it('maps refs back to ids and drops unknown refs', async () => {
    scriptParse()
    const { emitted } = await runIt()
    const fileNotes = emitted.filter((n) => n.functions)
    expect(fileNotes.length).toBe(filesWithFunctions().length)
    for (const f of filesWithFunctions()) {
      const firstFn = f.functions[0]
      const note = fileNotes.find((n) => n.functions && firstFn.id in n.functions)
      expect(note).toBeDefined()
      expect(note!.functions).toEqual({ [firstFn.id]: 'Does the thing.' })
      const ids = Object.keys(note!.blocks ?? {})
      expect(ids.length).toBeLessThanOrEqual(1)
      for (const id of ids) {
        expect(note!.blocks![id]).toEqual({ name: 'First Step', purpose: 'It runs first.' })
        expect(id).not.toContain('B999')
      }
    }
    const allBlocks = fileNotes.flatMap((n) => Object.keys(n.blocks ?? {}))
    expect(allBlocks.length).toBeGreaterThan(0)
  })

  it('second run hits the cache', async () => {
    scriptParse()
    await runIt()
    const first = parse.mock.calls.length
    expect(first).toBe(filesWithFunctions().length + 1)
    await runIt()
    expect(parse.mock.calls.length).toBe(first)
  })

  it('bad key stops the run', async () => {
    parse.mockRejectedValue(new (Anthropic.AuthenticationError as unknown as new (m: string) => Error)('nope'))
    const { last } = await runIt()
    expect(last.state).toBe('error')
    expect(last.message).toBe('The API key was rejected. Check it in Settings.')
    expect(parse.mock.calls.every(([req]) => !isFeatureCall(req))).toBe(true)
  })

  it('feature refs are unique across features', async () => {
    scriptParse([
      { name: 'One', description: 'first', function_refs: ['F1', 'F2'] },
      { name: 'Two', description: 'second', function_refs: ['F2', 'F3'] },
      { name: 'Empty', description: 'only repeats', function_refs: ['F1'] }
    ])
    const { emitted } = await runIt()
    const features = emitted.find((n) => n.features)!.features!
    const ids = features.flatMap((f) => f.functionIds)
    expect(ids.length).toBeGreaterThan(0)
    expect(new Set(ids).size).toBe(ids.length)
    expect(features.map((f) => f.name)).toEqual(['One', 'Two'])
    expect(features.every((f) => f.functionIds.length > 0)).toBe(true)
  })

  it('cancel aborts in-flight requests', async () => {
    const one: RepoGraph = { ...graph, files: [filesWithFunctions()[0]] }
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    let signal: AbortSignal | undefined
    parse.mockImplementation(async (_req: unknown, opts?: { signal?: AbortSignal }) => {
      signal = opts?.signal
      await gate
      return {
        stop_reason: 'end_turn',
        parsed_output: { functions: [{ ref: 'F1', summary: 'Late summary.' }], blocks: [] }
      }
    })
    const r = runner()
    const running = runIt(r, one)
    await vi.waitFor(() => expect(parse).toHaveBeenCalledTimes(1))
    expect(signal?.aborted).toBe(false)
    r.cancel()
    expect(signal?.aborted).toBe(true)
    release()
    const { emitted, last } = await running
    expect(emitted).toHaveLength(0)
    expect(last).toMatchObject({ state: 'idle', message: 'Stopped.' })
    expect(parse).toHaveBeenCalledTimes(1)
  })

  it('cancel says Stopping at once, then Stopped', async () => {
    parse.mockImplementation(
      (_req: unknown, opts: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          opts.signal.addEventListener('abort', () =>
            reject(new (Anthropic.APIUserAbortError as unknown as new (m: string) => Error)('aborted'))
          )
        )
    )
    const r = runner()
    const statuses: AiStatus[] = []
    const emitted: Partial<AiNotes>[] = []
    const running = r.run(graph, sources, (n) => emitted.push(n), (s) => statuses.push(s))
    await vi.waitFor(() => expect(parse).toHaveBeenCalled())
    r.cancel()
    expect(statuses[statuses.length - 1]).toMatchObject({ state: 'running', message: 'Stopping…' })
    r.cancel()
    await running
    const afterStop = statuses.slice(statuses.findIndex((s) => s.message === 'Stopping…'))
    expect(afterStop.map((s) => s.message)).toEqual(['Stopping…', 'Stopped.'])
    expect(statuses[statuses.length - 1]).toMatchObject({ state: 'idle', message: 'Stopped.' })
    expect(statuses.filter((s) => s.message === 'Stopped.')).toHaveLength(1)
    expect(emitted).toHaveLength(0)
  })

  it('stop during features ends Stopped, not done', async () => {
    scriptParse()
    const files = parse.getMockImplementation()!
    parse.mockImplementation((req: { system: string }, opts: { signal: AbortSignal }) =>
      isFeatureCall(req)
        ? new Promise((_resolve, reject) =>
            opts.signal.addEventListener('abort', () =>
              reject(new (Anthropic.APIUserAbortError as unknown as new (m: string) => Error)('aborted'))
            )
          )
        : files(req, opts)
    )
    const r = runner()
    const statuses: AiStatus[] = []
    const emitted: Partial<AiNotes>[] = []
    const running = r.run(graph, sources, (n) => emitted.push(n), (s) => statuses.push(s))
    await vi.waitFor(() => expect(parse.mock.calls.some(([req]) => isFeatureCall(req))).toBe(true))
    r.cancel()
    await running
    expect(statuses[statuses.length - 1]).toMatchObject({ state: 'idle', message: 'Stopped.' })
    expect(statuses.some((s) => s.state === 'done' || s.state === 'error')).toBe(false)
    expect(emitted.some((n) => n.features)).toBe(false)
  })

  it('cancel after the run ended sends nothing', async () => {
    parse.mockRejectedValue(new Error('boom'))
    const r = runner()
    const { statuses, last } = await runIt(r)
    expect(last).toMatchObject({ state: 'error', message: 'boom' })
    const count = statuses.length
    r.cancel()
    expect(statuses).toHaveLength(count)
  })

  it('stop after a file error still ends Stopped', async () => {
    let calls = 0
    parse.mockImplementation((_req: unknown, opts: { signal: AbortSignal }) => {
      calls++
      if (calls === 1) return Promise.reject(new Error('boom'))
      return new Promise((_resolve, reject) =>
        opts.signal.addEventListener('abort', () =>
          reject(new (Anthropic.APIUserAbortError as unknown as new (m: string) => Error)('aborted'))
        )
      )
    })
    const r = runner()
    const statuses: AiStatus[] = []
    const running = r.run(graph, sources, () => {}, (s) => statuses.push(s))
    await vi.waitFor(() => expect(statuses.some((s) => s.message.startsWith('Explained 1 of'))).toBe(true))
    r.cancel()
    await running
    expect(statuses[statuses.length - 1]).toMatchObject({ state: 'idle', message: STOPPED })
    expect(statuses.filter((s) => s.message === STOPPED)).toHaveLength(1)
  })
})
