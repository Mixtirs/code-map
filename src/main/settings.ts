import { app, safeStorage } from 'electron'
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { dirname, join } from 'path'
import { DEFAULT_PREFS, type Prefs, type Settings, type SettingsUpdate } from '../shared/types'

// Settings live in a small JSON file in the app's user-data folder.
// The API key is encrypted with the operating system's keychain (safeStorage)
// when that is available.

interface Stored extends Partial<Prefs> {
  apiKeyEnc?: string // base64 of encrypted key
  apiKeyPlain?: string // only used if the OS offers no encryption
}

const PREF_KEYS = Object.keys(DEFAULT_PREFS) as (keyof Prefs)[]

const file = () => join(app.getPath('userData'), 'settings.json')

function read(): Stored {
  try {
    return JSON.parse(readFileSync(file(), 'utf8'))
  } catch {
    return {}
  }
}

function write(s: Stored) {
  mkdirSync(dirname(file()), { recursive: true })
  writeFileSync(file(), JSON.stringify(s, null, 2))
}

export function getApiKey(): string | null {
  const s = read()
  if (s.apiKeyEnc && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(s.apiKeyEnc, 'base64'))
    } catch {
      /* fall through */
    }
  }
  if (s.apiKeyPlain) return s.apiKeyPlain
  return process.env['ANTHROPIC_API_KEY'] || null
}

export function getSettings(): Settings {
  const s = read()
  const stored = !!(s.apiKeyEnc || s.apiKeyPlain)
  const prefs = { ...DEFAULT_PREFS }
  // Only keep saved values of the right type, so an old or hand-edited file can't break the app.
  for (const k of PREF_KEYS) if (s[k] !== undefined && typeof s[k] === typeof DEFAULT_PREFS[k]) (prefs as Record<string, unknown>)[k] = s[k]
  return {
    ...prefs,
    hasApiKey: stored || !!process.env['ANTHROPIC_API_KEY'],
    keyFromEnv: !stored && !!process.env['ANTHROPIC_API_KEY']
  }
}

export function saveSettings(update: SettingsUpdate): Settings {
  const s = read()
  if (update.apiKey !== undefined) {
    delete s.apiKeyEnc
    delete s.apiKeyPlain
    const key = update.apiKey?.trim()
    if (key) {
      if (safeStorage.isEncryptionAvailable()) s.apiKeyEnc = safeStorage.encryptString(key).toString('base64')
      else s.apiKeyPlain = key
    }
  }
  if (update.reset) for (const k of PREF_KEYS) delete s[k]
  for (const k of PREF_KEYS) {
    const v = update[k]
    if (v !== undefined && typeof v === typeof DEFAULT_PREFS[k]) (s as Record<string, unknown>)[k] = v
  }
  write(s)
  return getSettings()
}
