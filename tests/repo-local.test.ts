import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { basename, join } from 'path'
import { readPythonFolder, folderRepoInfo } from '../src/main/repo/local'

const MB = 1024 * 1024
const roots: string[] = []

function tree(files: Record<string, string | Buffer>): string {
  const root = mkdtempSync(join(tmpdir(), 'foothold-local-'))
  roots.push(root)
  for (const [rel, data] of Object.entries(files)) {
    const full = join(root, rel)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, data)
  }
  return root
}

afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true })
})

describe('readPythonFolder', () => {
  it('reads .py with forward-slash paths, sorted', async () => {
    const root = tree({ 'pkg/b.py': 'y = 2', 'a.py': 'x = 1', 'README.md': '# hi' })
    const r = await readPythonFolder(root)
    expect(r.files.map((f) => f.path)).toEqual(['a.py', 'pkg/b.py'])
  })

  it('skips SKIP_DIRS and every dot folder', async () => {
    const root = tree({ 'ok.py': '', 'venv/x.py': '', 'node_modules/z.py': '', '.hidden/h.py': '' })
    const r = await readPythonFolder(root)
    expect(r.files.map((f) => f.path)).toEqual(['ok.py'])
  })

  it.skipIf(process.platform === 'win32')('skips symlinked files and folders', async () => {
    const root = tree({ 'real.py': 'x = 1', 'realdir/inner.py': 'y = 2' })
    symlinkSync(join(root, 'real.py'), join(root, 'link.py'))
    symlinkSync(join(root, 'realdir'), join(root, 'linkdir'))
    const r = await readPythonFolder(root)
    expect(r.files.map((f) => f.path)).toEqual(['real.py', 'realdir/inner.py'])
  })

  it('skips files over 1 MB with a note', async () => {
    const root = tree({ 'big.py': Buffer.alloc(MB + 1, 97) })
    const r = await readPythonFolder(root)
    expect(r.files).toEqual([])
    expect(r.skipped).toBe(1)
    expect(r.warnings[0]).toMatch(/^Skipped big\.py \(1024 KB/)
  })
})

describe('folderRepoInfo', () => {
  it('describes a local folder', () => {
    const root = join(tmpdir(), 'my-project')
    expect(folderRepoInfo(root)).toEqual({ owner: 'local', name: basename(root), ref: '', url: '', localPath: root })
  })
})
