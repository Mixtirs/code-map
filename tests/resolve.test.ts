import { describe, it, expect } from 'vitest'
import { mapFiles } from './helpers'

const f = (path: string, text = '') => ({ path, text })

async function linkSets(files: { path: string; text: string }[]) {
  const g = await mapFiles(files)
  const all = g.links.map((l) => `${l.kind} ${l.from} -> ${l.to}`)
  return {
    imports: all.filter((s) => s.startsWith('import ')),
    calls: g.links.filter((l) => l.kind === 'call').map((l) => l.to),
    callLinks: g.links.filter((l) => l.kind === 'call'),
    all
  }
}

const fnIdPrefix = (path: string, name: string) => `fn:${path}:${name}:`

describe('link resolution', () => {
  it('relative import level 1 and 2', async () => {
    const r = await linkSets([
      f('pkg/__init__.py'),
      f('pkg/sub/__init__.py'),
      f('pkg/sub/m.py', 'from . import x\nfrom .. import y\n'),
      f('pkg/sub/x.py', 'A = 1\n'),
      f('pkg/y.py', 'B = 1\n')
    ])
    expect(r.imports).toContain('import f:pkg/sub/m.py -> f:pkg/sub/x.py')
    expect(r.imports).toContain('import f:pkg/sub/m.py -> f:pkg/y.py')
  })

  it('import a.b.c then a.b.c.f()', async () => {
    const r = await linkSets([
      f('main.py', 'import a.b.c\n\ndef run():\n    a.b.c.f()\n'),
      f('a/b/c.py', 'def f():\n    pass\n')
    ])
    expect(r.imports.filter((s) => s.startsWith('import f:main.py'))).toEqual(['import f:main.py -> f:a/b/c.py'])
    expect(r.calls).toHaveLength(1)
    expect(r.calls[0].startsWith(fnIdPrefix('a/b/c.py', 'f'))).toBe(true)
  })

  it('alias', async () => {
    const r = await linkSets([
      f('main.py', 'import pkg.util as u\n\ndef run():\n    u.f()\n'),
      f('pkg/util.py', 'def f():\n    pass\n')
    ])
    expect(r.calls).toHaveLength(1)
    expect(r.calls[0].startsWith(fnIdPrefix('pkg/util.py', 'f'))).toBe(true)
  })

  it('star import', async () => {
    const r = await linkSets([
      f('main.py', 'from pkg.util import *\n\ndef run():\n    f()\n'),
      f('pkg/util.py', 'def f():\n    pass\n')
    ])
    expect(r.imports).toContain('import f:main.py -> f:pkg/util.py')
    expect(r.calls).toHaveLength(1)
    expect(r.calls[0].startsWith(fnIdPrefix('pkg/util.py', 'f'))).toBe(true)
  })

  it('re-export through __init__', async () => {
    const r = await linkSets([
      f('pkg/__init__.py', 'from .impl import f\n'),
      f('pkg/impl.py', 'def f():\n    pass\n'),
      f('main.py', 'from pkg import f\n\ndef run():\n    f()\n')
    ])
    expect(r.calls).toHaveLength(1)
    expect(r.calls[0].startsWith(fnIdPrefix('pkg/impl.py', 'f'))).toBe(true)
  })

  it('self, cls and Class.m', async () => {
    const r = await linkSets([
      f(
        'c.py',
        'class K:\n    def a(self):\n        pass\n    def b(self):\n        pass\n    def c(self):\n        pass\n' +
          '    def run(self):\n        self.a()\n        cls.b()\n        K.c()\n'
      )
    ])
    expect(r.calls).toHaveLength(3)
    const names = ['a', 'b', 'c'].map((n) => r.calls.some((t) => t.startsWith(fnIdPrefix('c.py', `K.${n}`))))
    expect(names).toEqual([true, true, true])
  })

  it('Class() goes to __init__', async () => {
    const r = await linkSets([
      f('c.py', 'class K:\n    def __init__(self):\n        pass\n\ndef make():\n    K()\n')
    ])
    expect(r.calls).toHaveLength(1)
    expect(r.calls[0].startsWith(fnIdPrefix('c.py', 'K.__init__'))).toBe(true)
  })

  it('no __init__ means no link', async () => {
    const r = await linkSets([f('c.py', 'class K:\n    def m(self):\n        pass\n\ndef make():\n    K()\n')])
    expect(r.callLinks).toHaveLength(0)
  })

  it('obj.method() gets no link', async () => {
    const r = await linkSets([
      f('c.py', 'class K:\n    def m(self):\n        pass\n\ndef make():\n    obj = K()\n    obj.m()\n')
    ])
    expect(r.callLinks).toHaveLength(0)
  })

  it('stdlib import never suffix-matches a repo file', async () => {
    const r = await linkSets([
      f('main.py', 'import json\nimport logging\nimport typing\n'),
      f('app/compat/json.py', 'def loads(s):\n    return s\n'),
      f('tools/logging.py', 'def info(s):\n    pass\n'),
      f('vendor/typing.py', 'X = 1\n')
    ])
    expect(r.imports).toHaveLength(0)
  })

  it('exact stdlib-named repo module still links', async () => {
    const r = await linkSets([
      f('main.py', 'import json\n'),
      f('json.py', 'def loads(s):\n    return s\n')
    ])
    expect(r.imports).toContain('import f:main.py -> f:json.py')
  })

  it('nested def calls are not collected today', async () => {
    const r = await linkSets([
      f('main.py', 'def helper():\n    pass\n\ndef go():\n    def inner():\n        helper()\n    inner()\n')
    ])
    expect(r.calls.some((t) => t.startsWith(fnIdPrefix('main.py', 'helper')))).toBe(false)
  })
})
