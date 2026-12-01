import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { AiNotes, AiStatus, RepoGraph } from '../src/shared/types'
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
  class Anthropic {
    beta = { messages: { parse } }
    static APIError = APIError
    static AuthenticationError = AuthenticationError
    static PermissionDeniedError = PermissionDeniedError
    static NotFoundError = NotFoundError
    static RateLimitError = RateLimitError
    static APIConnectionError = APIConnectionError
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

const isFeatureCall = (req: { max_tokens: number }) => req.max_tokens === 16000

/** Answers file calls with F1 / B1 / B999, and the features call with the given features. */
function scriptParse(features: { name: string; description: string; function_refs: string[] }[] = []) {
  parse.mockImplementation(async (req: { max_tokens: number }) => {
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

  it('cancel today only stops between files', async () => {
    // Pins current behaviour (review item M-1): an in-flight call is not aborted.
    const one: RepoGraph = { ...graph, files: [filesWithFunctions()[0]] }
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    parse.mockImplementation(async () => {
      await gate
      return {
        stop_reason: 'end_turn',
        parsed_output: { functions: [{ ref: 'F1', summary: 'Late summary.' }], blocks: [] }
      }
    })
    const r = runner()
    const running = runIt(r, one)
    await vi.waitFor(() => expect(parse).toHaveBeenCalledTimes(1))
    r.cancel()
    release()
    const { emitted, last } = await running
    expect(emitted).toHaveLength(1)
    expect(Object.values(emitted[0].functions ?? {})).toEqual(['Late summary.'])
    expect(last).toMatchObject({ state: 'idle', message: 'Stopped.' })
    expect(parse).toHaveBeenCalledTimes(1)
  })
})
