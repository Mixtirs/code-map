import { describe, it, expect } from 'vitest'
import { Session } from '../src/main/session'

class FakeRunner {
  cancelled = 0
  cancel() {
    this.cancelled++
  }
}

describe('Session (current behaviour)', () => {
  it('begin() cancels and clears the runner and returns increasing generations', () => {
    const s = new Session<string, FakeRunner>()
    const r = s.startRunner(new FakeRunner())
    const g1 = s.begin()
    expect(r.cancelled).toBe(1)
    expect(s.runner).toBeNull()
    expect(s.begin()).toBeGreaterThan(g1)
  })

  it('begin() with no runner is fine', () => {
    expect(() => new Session<string, FakeRunner>().begin()).not.toThrow()
  })

  it('finish always sets current', () => {
    const s = new Session<string, FakeRunner>()
    const g1 = s.begin()
    s.begin()
    s.finish(g1, 'old')
    expect(s.current).toBe('old')
  })

  it('startRunner cancels the previous runner and stores the new one', () => {
    const s = new Session<string, FakeRunner>()
    const a = s.startRunner(new FakeRunner())
    const b = new FakeRunner()
    expect(s.startRunner(b)).toBe(b)
    expect(a.cancelled).toBe(1)
    expect(b.cancelled).toBe(0)
    expect(s.runner).toBe(b)
  })

  it('cancelRunner cancels and clears', () => {
    const s = new Session<string, FakeRunner>()
    const a = s.startRunner(new FakeRunner())
    s.cancelRunner()
    expect(a.cancelled).toBe(1)
    expect(s.runner).toBeNull()
    expect(() => s.cancelRunner()).not.toThrow()
  })

  it('owns is identity with the current runner', () => {
    const s = new Session<string, FakeRunner>()
    const a = s.startRunner(new FakeRunner())
    const b = new FakeRunner()
    expect(s.owns(a)).toBe(true)
    expect(s.owns(b)).toBe(false)
    s.startRunner(b)
    expect(s.owns(a)).toBe(false)
    expect(s.owns(b)).toBe(true)
  })

  it('a runner cancelled directly (ai:cancel) still owns the session', () => {
    const s = new Session<string, FakeRunner>()
    const r = s.startRunner(new FakeRunner())
    s.runner?.cancel()
    expect(r.cancelled).toBe(1)
    expect(s.owns(r)).toBe(true)
  })
})
