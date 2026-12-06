// Data shapes shared by the Node side (main) and the screen (renderer).
// Everything the parser finds ends up in one RepoGraph.

/** What kind of step a block is. */
export type BlockKind =
  | 'simple' // neighbouring plain lines (assignments, prints, returns...) merged together
  | 'if'
  | 'for'
  | 'while'
  | 'try'
  | 'with'
  | 'match'
  | 'branch' // one arm inside a container: "else", "except ValueError", "case 1"...
  | 'def' // a function or class defined inside another function

export interface Block {
  id: string
  kind: BlockKind
  /** Short text shown on the block. Phase 2 replaces this with an AI name. */
  label: string
  startLine: number // 1-based, inclusive
  endLine: number
  /** Inner blocks, for containers (if/for/while/try/with/match/branch). */
  children: Block[]
  /** Raw call targets written in this block, e.g. "helper", "self.save", "utils.load". */
  calls: string[]
}

export interface FunctionNode {
  id: string
  fileId: string
  /** "load" or "User.save" for methods. "(module code)" for top-level statements. */
  name: string
  className?: string
  params: string
  startLine: number
  endLine: number
  isModuleCode: boolean
  blocks: Block[]
}

export interface FileNode {
  id: string
  /** Path inside the repo, always with forward slashes. */
  path: string
  /** Python module name, e.g. "pkg.utils". */
  module: string
  lineCount: number
  functions: FunctionNode[]
  hasParseErrors: boolean
}

export type LinkKind = 'import' | 'call'

/** A "hard" link: found by the parser, not guessed. Drawn as a solid line. */
export interface Link {
  id: string
  kind: LinkKind
  /** import: file id -> file id. call: block id -> function id. */
  from: string
  to: string
  label: string
}

export interface RepoInfo {
  owner: string
  name: string
  ref: string
  /** GitHub URL, or '' for a local folder */
  url: string
  /** Set when the code came from a folder on this computer */
  localPath?: string
}

export interface RepoGraph {
  repo: RepoInfo
  files: FileNode[]
  links: Link[]
  warnings: string[]
  stats: {
    files: number
    functions: number
    blocks: number
    importLinks: number
    callLinks: number
    skippedFiles: number
  }
}

export interface Progress {
  stage: 'download' | 'unzip' | 'parse' | 'link' | 'done'
  message: string
  /** 0..1 when known */
  fraction?: number
}

export type LoadResult = { ok: true; graph: RepoGraph } | { ok: false; error: string }

// ---------- AI (Claude) ----------

export interface AiBlockNote {
  /** Short name shown on the block, e.g. "Load saved to-dos" */
  name: string
  /** 1-2 plain-English sentences, shown on hover */
  purpose: string
}

/** A group of functions that together make one feature of the app. AI-guessed. */
export interface AiFeature {
  id: string
  name: string
  description: string
  functionIds: string[]
}

export interface AiNotes {
  blocks: Record<string, AiBlockNote>
  /** Function id -> one-sentence summary */
  functions: Record<string, string>
  features: AiFeature[]
}

export interface AiStatus {
  state: 'idle' | 'running' | 'done' | 'error'
  message: string
  filesDone: number
  filesTotal: number
}

// Claude status lines shown while Stop winds a run down, and once it has.
export const STOPPING = 'Stopping…'
export const STOPPED = 'Stopped.'

export const AI_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (best)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (faster)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (cheapest)' }
] as const

/** Everything in Settings except the API key. Applied live and saved between sessions. */
export interface Prefs {
  // Appearance
  /** Replaces the brand Lavender. Slate, Mist and Steel never change. */
  accent: string
  theme: 'system' | 'dark' | 'light'
  fontSize: 'small' | 'medium' | 'large' | 'xlarge'
  spacing: 'compact' | 'comfortable'
  background: 'dots' | 'grid' | 'plain'
  // Map
  direction: 'LR' | 'TB'
  linkStyle: 'curved' | 'stepped' | 'straight'
  linkThickness: 'thin' | 'normal' | 'thick'
  signatures: boolean
  minimap: boolean
  defaultLevel: 'files' | 'functions' | 'blocks'
  // Motion
  motion: 'full' | 'reduced' | 'off'
  // Claude
  model: string
  noteLength: 'short' | 'detailed'
}

export const BRAND_ACCENT = '#a396e6'

export const DEFAULT_PREFS: Prefs = {
  accent: BRAND_ACCENT,
  theme: 'system',
  fontSize: 'medium',
  spacing: 'comfortable',
  background: 'dots',
  direction: 'LR',
  linkStyle: 'stepped',
  linkThickness: 'normal',
  signatures: true,
  minimap: true,
  defaultLevel: 'functions',
  motion: 'full',
  model: 'claude-opus-5-5',
  noteLength: 'short'
}

/** Accent presets: soft, mid-light tones that sit on Slate and on Mist like the brand Lavender does. */
export const ACCENTS = [
  { id: BRAND_ACCENT, label: 'Lavender (Foothold)' },
  { id: '#c792e0', label: 'Lilac' },
  { id: '#e293b4', label: 'Rose' },
  { id: '#e8a07e', label: 'Apricot' },
  { id: '#d8b878', label: 'Sand' },
  { id: '#8cc5a2', label: 'Sage' },
  { id: '#7dbbe0', label: 'Sky' },
  { id: '#8fa8eb', label: 'Periwinkle' }
] as const

export interface Settings extends Prefs {
  hasApiKey: boolean
  /** true when the key comes from the ANTHROPIC_API_KEY environment variable */
  keyFromEnv: boolean
}

export type SettingsUpdate = Partial<Prefs> & {
  /** a new key, or null to remove the saved one */
  apiKey?: string | null
  /** put every preference back to its default (the API key is kept) */
  reset?: boolean
}

/** What the preload script exposes to the screen as window.api */
export interface CodeMapApi {
  loadRepo(url: string): Promise<LoadResult>
  openFolder(): Promise<LoadResult | null>
  onProgress(cb: (p: Progress) => void): () => void
  getSource(fileId: string): Promise<string | null>
  getSettings(): Promise<Settings>
  saveSettings(s: SettingsUpdate): Promise<Settings>
  /** Starts naming blocks and grouping features for the repo that is loaded now. */
  runAi(): Promise<void>
  cancelAi(): Promise<void>
  onAiNotes(cb: (notes: Partial<AiNotes>) => void): () => void
  onAiStatus(cb: (s: AiStatus) => void): () => void
  /** Tells the main process the first screen has rendered, so the splash can close. */
  appReady(): void
}
