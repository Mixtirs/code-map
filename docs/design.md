# Foothold: design (as built)

Baseline from `main` at `ee28313` (1 Dec 2026). This describes the architecture **as it is**, so later changes can be
checked against it. For what each part must do, see [requirements.md](requirements.md); for problems, [review.md](review.md).

## 1. The big picture

Foothold is an Electron app with three processes-worth of code and one shared types file:

```
┌──────────────────────── Main process (Node) ─────────────────────────┐
│ index.ts  ── IPC handlers, window, holds `current` repo + `ai` runner │
│   │                                                                   │
│   ├─ pipeline.ts  mapRepo / mapSources                                │
│   │     ├─ repo/github.ts  parse URL → download zip → extract .py     │
│   │     ├─ repo/local.ts   walk a folder → .py                        │
│   │     ├─ parser/python.ts  Tree-sitter → FileNode/FunctionNode/Block│
│   │     └─ links/resolve.ts  imports + calls → Link[]                 │
│   ├─ ai.ts        AiRunner → Anthropic SDK, disk cache (userData)     │
│   └─ settings.ts  settings.json + safeStorage key (userData)          │
└───────────────▲───────────────────────────────────────────────────────┘
                │ ipcRenderer.invoke / send  (10 calls, preload/index.ts)
┌───────────────┴──────────── Renderer (sandboxed, React) ──────────────┐
│ App.tsx  ── all screen state                                          │
│   ├─ lib/graph.ts (index, chains, levels) lib/search.ts lib/steps.ts  │
│   ├─ layout/client.ts ──postMessage──► layout.worker.ts → compute.ts  │
│   │                                     (ELK for files, own stacking) │
│   ├─ layout/positions.ts  dragged boxes (localStorage)                │
│   ├─ components/Diagram.tsx                                           │
│   │     ├─ layout/route.ts  A* link routing                           │
│   │     ├─ layout/flow.ts   boxes + routes → React Flow nodes/edges   │
│   │     └─ MapNodes, LinkEdge, HoverCard, Legend                      │
│   └─ components/SidePanel, CodeViewer, SettingsDialog, FirstRun       │
└───────────────────────────────────────────────────────────────────────┘
shared/types.ts: RepoGraph, Block, Link, AiNotes, Prefs, DEFAULT_PREFS, CodeMapApi
```

The main process owns everything that touches the disk, the network or secrets. The renderer only gets the parsed
graph (no source text) and asks for one file's source when the code viewer opens.

## 2. Main process

### 2.1 `src/main/index.ts`
- Creates one `BrowserWindow` (1440×900, `contextIsolation`, `sandbox`, no `nodeIntegration`, preload script).
  `setWindowOpenHandler` denies every new window and opens `https://` links with `shell.openExternal`.
- Module-level state: `current` (`{ graph, sources: Map<fileId, text> }`) and `ai` (the running `AiRunner`).
- IPC handlers:

| Channel | Does |
| --- | --- |
| `repo:load(url)` | cancels AI, `mapRepo` with `net.fetch` (or the `CODEMAP_TEST_ZIP_DIR` stand-in), sets `current`, returns `LoadResult` |
| `repo:openFolder()` | folder dialog (or `CODEMAP_TEST_FOLDER`), `readPythonFolder` → `mapSources`, sets `current` |
| `repo:source(fileId)` | returns `current.sources.get(fileId)` |
| `settings:get` / `settings:save(update)` | `settings.ts`; also sets `nativeTheme.themeSource` |
| `ai:run` / `ai:cancel` | starts a new `AiRunner` for `current` or cancels it |
| events to the screen | `repo:progress`, `ai:notes`, `ai:status` |

- `wasmDir` is `resources/` in development and `<resources>/wasm` when packaged (electron-builder `extraResources`).

### 2.2 `pipeline.ts`
Electron-free so tests can call it with plain Node. `mapRepo` = parse URL → `downloadZip` → `extractPythonFiles` →
`mapSources`. `mapSources` loads the parser once (`getParser`, cached promise), parses each file (yielding to the event
loop every 50 files), collects warnings, calls `resolveLinks`, and builds `RepoGraph.stats`.

### 2.3 `repo/github.ts` and `repo/local.ts`
`LIMITS` and `SKIP_DIRS` are defined in `github.ts` and reused by `local.ts`. The zip is read fully into memory and
`adm-zip` reads entries without writing to disk. The folder walker is async, sorted by name, skips symlinks and
dot-folders.

### 2.4 `parser/python.ts`
- `getParser(wasmDir)`: `web-tree-sitter` `Parser.init` + `Language.load(tree-sitter-python.wasm)`, once per process.
- `parsePythonFile` walks only the **top level** and **class bodies**: top-level `def` → function, `class` → methods
  (recursively for nested classes), everything else (minus imports and the module docstring) → "(module code)".
- `BlockBuilder` turns statement lists into blocks (ids `b:<path>:<counter>`, so stable for the same source).
  Each block records the raw call targets (`collectCalls`: `foo`, `self.bar`, `a.b.c`) found in it, not descending into
  inner defs.
- `findImports` collects every import statement anywhere in the file into `ImportRecord`s.
- Ids: file `f:<path>`, function `fn:<path>:<qualname>:<line>`, module code `fn:<path>:(module code)`.

### 2.5 `links/resolve.ts`
1. `byModule`: module name (`moduleNameFor`: path → dotted, `__init__` dropped, leading `src/` dropped) → file.
   `findModule(name)` tries an exact match, then a *unique* file whose module ends in `.name`.
2. Per file, imports become bindings (`module` or `symbol`), dotted imports and star imports, plus `import` links.
3. Every block's calls go through `resolveCall` (rules in requirements FR-10). `topLevel` follows re-exports up to
   3 levels. Each `(kind, from, to)` link is added once.

### 2.6 `ai.ts`
- `AiRunner(apiKey, model, noteLength, cacheDir)` with a `cancelled` flag.
- `run`: 4 workers pull files from a shared queue → `fileNotes` per file → `emit` partial notes → after all files,
  `features` once → `emit` features. Status messages go through `status`.
- `fileNotes`: builds a prompt of the numbered source plus refs `F1…`/`B1…` → `client.beta.messages.parse` with a Zod
  schema (`betaZodOutputFormat`), `effort: 'low'`, `max_tokens: 32000`, server-side fallback models → maps refs back
  to ids. `features`: up to 1,500 function summaries → 3–8 features, `effort: 'medium'`.
- Cache: `<userData>/ai-cache/<file|features>-<sha256(model, system, prompt)>.json`, never evicted.
- `CODEMAP_FAKE_AI` short-circuits both calls with fake data.
- The SDK client is created per request with `maxRetries: 3`, `timeout: 5 min`.

### 2.7 `settings.ts`
One JSON file at `<userData>/settings.json`, read on every call. Prefs are type-checked against `DEFAULT_PREFS`
(type only, not allowed values). The key is stored as `apiKeyEnc` (base64 of `safeStorage.encryptString`) or, if the
OS has no encryption, `apiKeyPlain`. `getApiKey` falls back to `ANTHROPIC_API_KEY`.

## 3. Preload bridge (`src/preload/index.ts`)
Exposes `window.api` (`CodeMapApi` in `shared/types.ts`): `loadRepo`, `openFolder`, `getSource`, `onProgress`,
`getSettings`, `saveSettings`, `runAi`, `cancelAi`, `onAiNotes`, `onAiStatus`. Listeners return an unsubscribe
function.

## 4. Renderer

### 4.1 State (`App.tsx`)
All state lives in `App` with `useState`: settings, panel width, `graph` + `index` (`indexGraph`), `expanded` ids,
`level`, `layout`, `moved`, toggles, `selected`, `featureId`, focus/fit requests, search `query`, `ai` notes and
status, `steps`. `showGraph` resets everything for a new repo. Settings changes are applied optimistically, then
replaced by what the main process saved. Small per-computer prefs (panel width, tip seen, legend) use `localStorage`.

### 4.2 Layout pipeline
1. `App` asks `LayoutClient.layout(expanded, {spacing, direction})` whenever `graph`, `expanded` or those prefs change.
   Only the newest request resolves; older ones resolve `null`.
2. `layout.worker.ts` (with `worker-shim.ts` so ELK doesn't hijack the worker) runs `computeLayout`:
   sizes are computed bottom-up; inside an open file functions go into up to 4 shortest-first columns; blocks stack
   top-down; ELK `layered` arranges only the file boxes, using file-to-file edges derived from all links.
   Result: `Box[]` with relative (`x,y`) and absolute (`ax,ay`) positions, parents before children.
3. `applyMoves(layout, moved)` overlays dragged positions and grows parents to fit.
4. `Diagram` → `collectLinks` (lift each link to the nearest visible box, merge duplicates, add feature chains) →
   `routeLinks` (all links, or only the dragged box's while dragging) → `buildFlow` (React Flow nodes with a per-box
   memo cache keyed by geometry + data, and `route` edges carrying a ready SVG path).
5. React Flow draws with `onlyRenderVisibleElements`. Custom node types `file`/`function`/`block` (`MapNodes.tsx`),
   one edge type `route` (`LinkEdge.tsx`), shared SVG arrow markers.

### 4.3 Link router (`route.ts`)
Works left-to-right (top-to-bottom swaps x/y in and out). Obstacles are inflated boxes; open files only block their
title row; open functions/blocks are solid except for links that start or end inside them. Ports are spread along each
side, sorted by the other end's centre. A* runs on a sparse grid made of obstacle edges, with a bend penalty, no
U-turns, a 150 px then 600 px search window, 80k-step and 250k-cell caps, and an elbow fallback. Afterwards `nudge`
spreads segments that share a track. `toPath` makes the SVG path with rounded corners.

### 4.4 Other screen logic
- `lib/search.ts`: linear scan of `index.items` with simple scoring.
- `lib/steps.ts`: depth-first walk of blocks and call links (see FR-20); `findEntryPoint` heuristics.
- `CodeViewer`: fetches the file's source over IPC, highlights **each line separately** with highlight.js and renders
  the HTML with `dangerouslySetInnerHTML` (highlight.js escapes the text).
- `SettingsDialog`: every control calls `onChange` immediately.

## 5. Data shapes (`shared/types.ts`)
`RepoGraph { repo, files: FileNode[], links: Link[], warnings, stats }`; `FileNode { functions: FunctionNode[] }`;
`FunctionNode { blocks: Block[] }`; `Block { kind, label, startLine, endLine, children, calls }`;
`Link { kind: 'import'|'call', from, to, label }`; `AiNotes { blocks, functions, features }`; `Prefs` +
`DEFAULT_PREFS`; `CodeMapApi`.

## 6. Build, test and release
- `electron-vite` builds `out/main`, `out/preload`, `out/renderer`; `electron-builder` packages (`dist:win`,
  `dist:mac`, `dist:linux`), app id `dev.codemap.app`, product name Foothold, unsigned.
- `.github/workflows/build.yml` (manual or `v*` tag): Node 22, `npm ci`, `npm test`, build on `windows-latest` and
  `macos-latest`, upload artifacts. No workflow runs on pushes or pull requests, and typecheck is not run in CI.
- Tests (`vitest`, Node environment): `tests/parser.test.ts` (URL parsing, sample app blocks and links),
  `tests/layout.test.ts` (layout at each level, step order), `tests/route.test.ts` (router geometry).
  There is no lint setup and no renderer/component or Electron end-to-end test in the repo
  (Playwright `_electron` was used by hand during development).

## 7. Design decisions worth keeping
- Never execute user code; Tree-sitter only.
- Pipeline and layout code are Electron-free and pure, which is what makes them testable.
- Solid = parser-found, dashed = AI-guessed. Anything that blurs this is a bug, not a feature.
- The renderer never sees the API key or the raw files unless it asks for one file to show.
