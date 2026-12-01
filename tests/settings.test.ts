import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const state = vi.hoisted(() => ({ dir: '', encryption: true }))

vi.mock('electron', () => ({
  app: { getPath: () => state.dir },
  safeStorage: {
    isEncryptionAvailable: () => state.encryption,
    encryptString: (s: string) => Buffer.from('enc:' + s),
    decryptString: (b: Buffer) => b.toString().slice(4)
  }
}))

import { getApiKey, getSettings, saveSettings } from '../src/main/settings'
import { DEFAULT_PREFS } from '../src/shared/types'

const originalEnv = process.env['ANTHROPIC_API_KEY']
const stored = () => JSON.parse(readFileSync(join(state.dir, 'settings.json'), 'utf8'))

beforeEach(() => {
  state.dir = mkdtempSync(join(tmpdir(), 'foothold-settings-'))
  state.encryption = true
  delete process.env['ANTHROPIC_API_KEY']
})

afterEach(() => {
  rmSync(state.dir, { recursive: true, force: true })
})

afterAll(() => {
  if (originalEnv === undefined) delete process.env['ANTHROPIC_API_KEY']
  else process.env['ANTHROPIC_API_KEY'] = originalEnv
})

describe('settings', () => {
  it('defaults when no file', () => {
    expect(getSettings()).toEqual({ ...DEFAULT_PREFS, hasApiKey: false, keyFromEnv: false })
    expect(getApiKey()).toBeNull()
  })

  it('encrypted key round-trip', () => {
    saveSettings({ apiKey: 'sk-ant-x' })
    const f = stored()
    expect(f.apiKeyEnc).toBeTruthy()
    expect(f.apiKeyPlain).toBeUndefined()
    expect(getApiKey()).toBe('sk-ant-x')
    expect(getSettings().hasApiKey).toBe(true)
  })

  it('plain-text key when encryption is unavailable', () => {
    state.encryption = false
    saveSettings({ apiKey: 'sk-ant-x' })
    const f = stored()
    expect(f.apiKeyPlain).toBe('sk-ant-x')
    expect(f.apiKeyEnc).toBeUndefined()
    expect(getApiKey()).toBe('sk-ant-x')
  })

  it('null removes the key', () => {
    saveSettings({ apiKey: 'sk-ant-x' })
    const s = saveSettings({ apiKey: null })
    expect(s.hasApiKey).toBe(false)
    expect(getApiKey()).toBeNull()
    const f = stored()
    expect(f.apiKeyEnc).toBeUndefined()
    expect(f.apiKeyPlain).toBeUndefined()
  })

  it('reset keeps the key and restores prefs', () => {
    saveSettings({ apiKey: 'sk-ant-x', minimap: false, theme: 'dark' })
    expect(getSettings().minimap).toBe(false)
    const s = saveSettings({ reset: true })
    expect(s.minimap).toBe(DEFAULT_PREFS.minimap)
    expect(s.theme).toBe(DEFAULT_PREFS.theme)
    expect(s.hasApiKey).toBe(true)
    expect(getApiKey()).toBe('sk-ant-x')
  })

  it('env key', () => {
    process.env['ANTHROPIC_API_KEY'] = 'sk-env'
    expect(getApiKey()).toBe('sk-env')
    expect(getSettings()).toMatchObject({ hasApiKey: true, keyFromEnv: true })
  })

  it('saved key wins over env', () => {
    process.env['ANTHROPIC_API_KEY'] = 'sk-env'
    saveSettings({ apiKey: 'sk-saved' })
    expect(getApiKey()).toBe('sk-saved')
    expect(getSettings()).toMatchObject({ hasApiKey: true, keyFromEnv: false })
  })

  it('wrong types ignored', () => {
    writeFileSync(join(state.dir, 'settings.json'), JSON.stringify({ minimap: 'yes' }))
    expect(getSettings().minimap).toBe(true)
  })

  it('wrong enum values accepted today', () => {
    expect(saveSettings({ theme: 'x' as never }).theme).toBe('x')
  })
})
