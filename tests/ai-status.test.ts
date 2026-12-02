import { describe, expect, it } from 'vitest'
import type { AiStatus } from '../src/shared/types'
import { STOPPED_HIDE_MS, autoHideAfter, showStatusText } from '../src/renderer/src/lib/aiStatus'

const st = (state: AiStatus['state'], message: string): AiStatus => ({ state, message, filesDone: 0, filesTotal: 0 })

describe('aiStatus', () => {
  it('showStatusText is true for idle Stopped., error and done', () => {
    expect(showStatusText(st('idle', 'Stopped.'))).toBe(true)
    expect(showStatusText(st('error', 'The API key was rejected. Check it in Settings.'))).toBe(true)
    expect(showStatusText(st('done', 'Explained 3 files and found 2 features.'))).toBe(true)
  })

  it('showStatusText is false for null and plain idle', () => {
    expect(showStatusText(null)).toBe(false)
    expect(showStatusText(st('idle', ''))).toBe(false)
    expect(showStatusText(st('idle', 'Ready.'))).toBe(false)
  })

  it('autoHideAfter is 2500 only for idle Stopped.', () => {
    expect(STOPPED_HIDE_MS).toBe(2500)
    expect(autoHideAfter(st('idle', 'Stopped.'))).toBe(2500)
    expect(autoHideAfter(null)).toBeNull()
    expect(autoHideAfter(st('idle', ''))).toBeNull()
    expect(autoHideAfter(st('error', 'Stopped.'))).toBeNull()
    expect(autoHideAfter(st('done', 'Explained 3 files and found 2 features.'))).toBeNull()
    expect(autoHideAfter(st('running', 'Stopping…'))).toBeNull()
  })
})
