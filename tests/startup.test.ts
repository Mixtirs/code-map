import { describe, it, expect, vi, afterEach } from 'vitest'
import { startupGate, splashQuery } from '../src/main/startup'

afterEach(() => vi.useRealTimers())

describe('startupGate', () => {
  it('reveals once both the window has painted and React says it is ready', () => {
    vi.useFakeTimers()
    const reveal = vi.fn()
    const gate = startupGate({ timeoutMs: 10_000, onReveal: reveal })
    gate.painted()
    expect(reveal).not.toHaveBeenCalled()
    gate.rendered()
    expect(reveal).toHaveBeenCalledTimes(1)
    expect(reveal).toHaveBeenCalledWith('ready')
  })

  it('order does not matter', () => {
    const reveal = vi.fn()
    const gate = startupGate({ timeoutMs: 10_000, onReveal: reveal })
    gate.rendered()
    gate.painted()
    expect(reveal).toHaveBeenCalledTimes(1)
  })

  it('reveals anyway after the timeout if ready never comes', () => {
    vi.useFakeTimers()
    const reveal = vi.fn()
    const gate = startupGate({ timeoutMs: 10_000, onReveal: reveal })
    gate.painted()
    vi.advanceTimersByTime(9_999)
    expect(reveal).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(reveal).toHaveBeenCalledWith('timeout')
  })

  it('reveals only once, even with repeated signals and a late timeout', () => {
    vi.useFakeTimers()
    const reveal = vi.fn()
    const gate = startupGate({ timeoutMs: 10_000, onReveal: reveal })
    gate.painted()
    gate.rendered()
    gate.rendered()
    vi.advanceTimersByTime(20_000)
    expect(reveal).toHaveBeenCalledTimes(1)
  })

  it('cancel stops the timeout', () => {
    vi.useFakeTimers()
    const reveal = vi.fn()
    const gate = startupGate({ timeoutMs: 10_000, onReveal: reveal })
    gate.cancel()
    vi.advanceTimersByTime(20_000)
    expect(reveal).not.toHaveBeenCalled()
  })
})

describe('splashQuery', () => {
  it('animates only with full motion', () => {
    expect(splashQuery('full', true)).toEqual({ motion: 'full', theme: 'dark' })
    expect(splashQuery('reduced', false)).toEqual({ motion: 'static', theme: 'light' })
    expect(splashQuery('off', true)).toEqual({ motion: 'static', theme: 'dark' })
  })
})
