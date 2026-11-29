import { useEffect, useState, type ReactNode } from 'react'
import { Bot, Check, KeyRound, Map as MapIcon, Palette, RotateCcw, Waves, X } from 'lucide-react'
import { ACCENTS, AI_MODELS, DEFAULT_PREFS, type Settings, type SettingsUpdate } from '../../../shared/types'

interface Props {
  settings: Settings
  /** Saves a change; the app shows it straight away. */
  onChange: (u: SettingsUpdate) => Promise<Settings>
  onClose: () => void
}

type Section = 'appearance' | 'map' | 'motion' | 'claude'

const SECTIONS: { id: Section; label: string; icon: ReactNode }[] = [
  { id: 'appearance', label: 'Appearance', icon: <Palette size={15} /> },
  { id: 'map', label: 'Map', icon: <MapIcon size={15} /> },
  { id: 'motion', label: 'Motion', icon: <Waves size={15} /> },
  { id: 'claude', label: 'Claude', icon: <Bot size={15} /> }
]

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  )
}

function Row({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {children}
      {help && <span className="field-help">{help}</span>}
    </div>
  )
}

function Switch({ on, onChange, label, help }: { on: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  return (
    <label className="switch-row">
      <span className="switch-text">
        <span className="field-label">{label}</span>
        {help && <span className="field-help">{help}</span>}
      </span>
      <input type="checkbox" className="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

export function SettingsDialog({ settings: s, onChange, onClose }: Props) {
  const [section, setSection] = useState<Section>('appearance')
  const [key, setKey] = useState('')
  const [savingKey, setSavingKey] = useState(false)
  const [keySaved, setKeySaved] = useState(false)
  const set = (u: SettingsUpdate) => void onChange(u)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const saveKey = async (remove = false) => {
    setSavingKey(true)
    await onChange({ apiKey: remove ? null : key.trim() })
    setSavingKey(false)
    setKey('')
    setKeySaved(!remove)
  }

  const preset = ACCENTS.some((a) => a.id === s.accent.toLowerCase())

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal settings" role="dialog" aria-label="Settings" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="settings-body">
          <nav className="settings-nav" aria-label="Settings sections">
            {SECTIONS.map((x) => (
              <button key={x.id} className={section === x.id ? 'on' : ''} onClick={() => setSection(x.id)}>
                {x.icon} {x.label}
              </button>
            ))}
          </nav>

          <div className="settings-pane">
            {section === 'appearance' && (
              <>
                <Row label="Accent colour" help="The one colour that marks what matters: selected links, buttons, highlights. Everything else keeps the Foothold palette.">
                  <div className="swatches" role="radiogroup" aria-label="Accent colour">
                    {ACCENTS.map((a) => (
                      <button
                        key={a.id}
                        role="radio"
                        aria-checked={s.accent.toLowerCase() === a.id}
                        className={`swatch-btn${s.accent.toLowerCase() === a.id ? ' on' : ''}`}
                        style={{ background: a.id }}
                        title={a.label}
                        aria-label={a.label}
                        onClick={() => set({ accent: a.id })}
                      >
                        {s.accent.toLowerCase() === a.id && <Check size={14} />}
                      </button>
                    ))}
                    <label className={`swatch-btn swatch-custom${!preset ? ' on' : ''}`} title="Pick your own" style={!preset ? { background: s.accent } : undefined}>
                      {!preset ? <Check size={14} /> : '+'}
                      <input type="color" value={s.accent} onChange={(e) => set({ accent: e.target.value })} aria-label="Custom accent colour" />
                    </label>
                  </div>
                </Row>
                <Row label="Theme">
                  <Segmented
                    label="Theme"
                    value={s.theme}
                    onChange={(theme) => set({ theme })}
                    options={[
                      ['system', 'Match system'],
                      ['dark', 'Dark'],
                      ['light', 'Light']
                    ]}
                  />
                </Row>
                <Row label="Text size" help="For the side panel, code and cards. Zoom the map to change its text.">
                  <Segmented
                    label="Text size"
                    value={s.fontSize}
                    onChange={(fontSize) => set({ fontSize })}
                    options={[
                      ['small', 'Small'],
                      ['medium', 'Medium'],
                      ['large', 'Large'],
                      ['xlarge', 'Extra large']
                    ]}
                  />
                </Row>
                <Row label="Spacing" help="How much room boxes get on the map.">
                  <Segmented
                    label="Spacing"
                    value={s.spacing}
                    onChange={(spacing) => set({ spacing })}
                    options={[
                      ['compact', 'Compact'],
                      ['comfortable', 'Comfortable']
                    ]}
                  />
                </Row>
                <Row label="Background">
                  <Segmented
                    label="Background"
                    value={s.background}
                    onChange={(background) => set({ background })}
                    options={[
                      ['dots', 'Dots'],
                      ['grid', 'Grid'],
                      ['plain', 'Plain']
                    ]}
                  />
                </Row>
              </>
            )}

            {section === 'map' && (
              <>
                <Row label="Layout direction" help="Which way the files flow. Links always leave a box on the far side and arrive on the near side.">
                  <Segmented
                    label="Layout direction"
                    value={s.direction}
                    onChange={(direction) => set({ direction })}
                    options={[
                      ['LR', 'Left → right'],
                      ['TB', 'Top → down']
                    ]}
                  />
                </Row>
                <Row label="Link style">
                  <Segmented
                    label="Link style"
                    value={s.linkStyle}
                    onChange={(linkStyle) => set({ linkStyle })}
                    options={[
                      ['curved', 'Curved'],
                      ['stepped', 'Stepped'],
                      ['straight', 'Straight']
                    ]}
                  />
                </Row>
                <Row label="Link thickness">
                  <Segmented
                    label="Link thickness"
                    value={s.linkThickness}
                    onChange={(linkThickness) => set({ linkThickness })}
                    options={[
                      ['thin', 'Thin'],
                      ['normal', 'Normal'],
                      ['thick', 'Thick']
                    ]}
                  />
                </Row>
                <Row label="Open repos at" help="The zoom level a repo starts at.">
                  <Segmented
                    label="Default zoom level"
                    value={s.defaultLevel}
                    onChange={(defaultLevel) => set({ defaultLevel })}
                    options={[
                      ['files', 'Files'],
                      ['functions', 'Functions'],
                      ['blocks', 'Blocks']
                    ]}
                  />
                </Row>
                <Switch on={s.signatures} onChange={(signatures) => set({ signatures })} label="Show function signatures" help="The inputs a function takes, under its name." />
                <Switch on={s.minimap} onChange={(minimap) => set({ minimap })} label="Show minimap" help="The small overview in the top-right corner." />
              </>
            )}

            {section === 'motion' && (
              <Row label="Animations" help="Full: the view glides when it moves. Reduced: the view jumps, small fades stay. Off: nothing moves on its own.">
                <Segmented
                  label="Animations"
                  value={s.motion}
                  onChange={(motion) => set({ motion })}
                  options={[
                    ['full', 'Full'],
                    ['reduced', 'Reduced'],
                    ['off', 'Off']
                  ]}
                />
              </Row>
            )}

            {section === 'claude' && (
              <>
                <div className="field">
                  <span className="field-label">
                    <KeyRound size={14} /> Claude API key
                  </span>
                  <div className="url-row">
                    <input
                      className="input"
                      type="password"
                      placeholder={s.hasApiKey ? (s.keyFromEnv ? 'Using ANTHROPIC_API_KEY from your system' : '•••••••• saved') : 'sk-ant-…'}
                      value={key}
                      onChange={(e) => {
                        setKey(e.target.value)
                        setKeySaved(false)
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && key.trim() && saveKey()}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button className="btn btn-primary" onClick={() => saveKey()} disabled={savingKey || !key.trim()}>
                      Save key
                    </button>
                  </div>
                  <span className="field-help">
                    {keySaved ? 'Saved. ' : ''}Used to write block names, notes and feature groups. Stored encrypted on this computer only. Get one at{' '}
                    <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">
                      console.anthropic.com
                    </a>
                    .
                  </span>
                  {s.hasApiKey && !s.keyFromEnv && (
                    <button className="link-btn" onClick={() => saveKey(true)}>
                      Remove saved key
                    </button>
                  )}
                </div>
                <Row label="Model" help="Results are cached, so opening the same repo again is free.">
                  <select className="input" value={s.model} onChange={(e) => set({ model: e.target.value })}>
                    {AI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </Row>
                <Row label="Note length" help="How much Claude writes in each hover note. Applies the next time you press Explain with Claude.">
                  <Segmented
                    label="Note length"
                    value={s.noteLength}
                    onChange={(noteLength) => set({ noteLength })}
                    options={[
                      ['short', 'Short'],
                      ['detailed', 'Detailed']
                    ]}
                  />
                </Row>
              </>
            )}
          </div>
        </div>

        <div className="modal-actions settings-actions">
          <button
            className="btn btn-ghost"
            onClick={() => set({ reset: true })}
            title="Every setting back to how Foothold ships. Your API key is kept."
            disabled={isDefault(s)}
          >
            <RotateCcw size={13} /> Reset to defaults
          </button>
          <span className="settings-saved muted small">Changes apply and save straight away</span>
          <button className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}

function isDefault(s: Settings) {
  return (Object.keys(DEFAULT_PREFS) as (keyof typeof DEFAULT_PREFS)[]).every((k) => String(s[k]).toLowerCase() === String(DEFAULT_PREFS[k]).toLowerCase())
}
