import { describe, it, expect } from 'vitest'
import AdmZip from 'adm-zip'
import { extractPythonFiles, downloadZip, zipUrl } from '../src/main/repo/github'
import { makeZip, fakeResponse } from './helpers'

const MB = 1024 * 1024
const repo = { owner: 'psf', name: 'nope', ref: 'HEAD', url: 'https://github.com/psf/nope' }

describe('extractPythonFiles', () => {
  it('drops the top folder and reads only .py', () => {
    const r = extractPythonFiles(makeZip({ 'a.py': 'x = 1', 'pkg/b.py': 'y = 2', 'README.md': '# hi' }))
    expect(r.files.map((f) => f.path)).toEqual(['a.py', 'pkg/b.py'])
  })

  it('skips SKIP_DIRS', () => {
    const r = extractPythonFiles(makeZip({ 'venv/x.py': '', 'build/y.py': '', 'node_modules/z.py': '' }))
    expect(r.files).toEqual([])
    expect(r.skipped).toBe(3)
  })

  it('maps dot folders today', () => {
    const r = extractPythonFiles(makeZip({ '.github/s.py': 'x = 1' }))
    expect(r.files.map((f) => f.path)).toContain('.github/s.py')
  })

  it('skips files over 1 MB with a note', () => {
    const r = extractPythonFiles(makeZip({ 'big.py': Buffer.alloc(MB + 1, 97) }))
    expect(r.files).toEqual([])
    expect(r.skipped).toBe(1)
    expect(r.warnings[0]).toMatch(/^Skipped big\.py \(1024 KB/)
  })

  it('stops at 1500 files', () => {
    const entries: Record<string, string> = {}
    for (let i = 0; i < 1501; i++) entries[`f${String(i).padStart(4, '0')}.py`] = 'x = 1'
    const r = extractPythonFiles(makeZip(entries))
    expect(r.files.length).toBe(1500)
    expect(r.warnings).toContain('Only the first 1500 Python files were mapped.')
  })

  it('stops at 25 MB total without a note', () => {
    const entries: Record<string, Buffer> = {}
    for (let i = 0; i < 27; i++) entries[`f${String(i).padStart(2, '0')}.py`] = Buffer.alloc(1_000_000, 97)
    const r = extractPythonFiles(makeZip(entries))
    expect(r.files.length).toBe(26)
    expect(r.skipped).toBe(1)
    expect(r.warnings.some((w) => w.includes('f26.py'))).toBe(false)
    expect(r.warnings).toEqual([])
  })

  it('a damaged entry is skipped with a note', () => {
    const zip = new AdmZip()
    zip.addFile('r-main/a.py', Buffer.from('print("hello world")\n'))
    zip.addFile('r-main/b.py', Buffer.from('print("fine")\n'))
    zip.getEntry('r-main/a.py')!.header.method = 0 // stored, so the data is raw
    const buf = zip.toBuffer()
    const at = buf.indexOf('hello world')
    expect(at).toBeGreaterThan(0)
    buf[at] ^= 0xff
    const r = extractPythonFiles(buf)
    expect(r.files.map((f) => f.path)).toEqual(['b.py'])
    expect(r.skipped).toBe(1)
    expect(r.warnings).toContain('Could not read a.py from the zip.')
  })
})

describe('downloadZip', () => {
  it('404 names the repo', async () => {
    await expect(downloadZip(async () => fakeResponse(null, { status: 404 }), repo, () => {})).rejects.toThrow(/psf\/nope was not found/)
  })

  it('500', async () => {
    await expect(downloadZip(async () => fakeResponse(null, { status: 500 }), repo, () => {})).rejects.toThrow('GitHub download failed (HTTP 500).')
  })

  it('fetch throws', async () => {
    const f = async () => {
      throw new Error('offline')
    }
    await expect(downloadZip(f, repo, () => {})).rejects.toThrow(/^Could not reach GitHub/)
  })

  it('content-length over 60 MB is refused before reading the body', async () => {
    const res = fakeResponse(Buffer.alloc(10), { contentLength: 61 * MB })
    let read = false
    const body = res.body!
    const orig = body.getReader.bind(body) as (...x: unknown[]) => unknown
    body.getReader = ((...a: unknown[]) => {
      read = true
      return orig(...a)
    }) as typeof body.getReader
    await expect(downloadZip(async () => res, repo, () => {})).rejects.toThrow(/too big/)
    expect(read).toBe(false)
  })

  it('stream grows past 60 MB', async () => {
    // Lazily generated 61 MB body: a Buffer view is too heavy, so build a custom response.
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent >= 61) return c.close()
        sent++
        c.enqueue(new Uint8Array(MB))
      }
    })
    const res = { status: 200, ok: true, headers: new Headers(), body } as unknown as Response
    let received = 0
    await expect(downloadZip(async () => res, repo, (r) => (received = r))).rejects.toThrow(/too big/)
    expect(received).toBeLessThanOrEqual(61 * MB)
    expect(sent).toBeLessThanOrEqual(61)
  })
})

describe('zipUrl', () => {
  it('encodes refs but keeps slashes', () => {
    expect(zipUrl({ ...repo, ref: 'feat/a b' })).toBe('https://codeload.github.com/psf/nope/zip/feat/a%20b')
  })
})
