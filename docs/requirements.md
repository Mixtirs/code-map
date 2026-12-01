# Foothold: requirements (as built)

Baseline taken from `main` at `ee28313` (1 Dec 2026). This file describes what Foothold **does today**, not what it
should do. Where today's behaviour is a known gap, it says so and points to [review.md](review.md).

Requirement ids (`FR-…`, `NFR-…`) are used by [review.md](review.md) and the fix plan.

## 1. Purpose and users

Foothold turns a Python project into a map of boxes you can open and follow, so people who can judge code but find
reading every line slow can see how it fits together first. It is a desktop app for Windows and macOS.

## 2. Functional requirements

### Opening code

| Id | Requirement | Where |
| --- | --- | --- |
| FR-1 | Accept a public GitHub repo as `https://github.com/o/r`, `…/r.git`, `…/tree/<ref>`, `github.com/o/r` or `o/r`; reject anything else with a plain message. | `src/main/repo/github.ts` `parseGitHubUrl` |
| FR-2 | Download the repo as GitHub's zip (`codeload.github.com/<o>/<r>/zip/<ref>`), in memory, with progress; stop past 60 MB. 404 gives "not found, may be private or misspelled". | `downloadZip` |
| FR-3 | Read only `.py` files from the zip, dropping the top `repo-ref/` folder, skipping `..` paths, files over 1 MB (with a note), and folders in `SKIP_DIRS` (`venv`, `site-packages`, `build`, `dist`, `.git`, …). At most 1,500 files and 25 MB of Python. Nothing is written to disk. | `extractPythonFiles` |
| FR-4 | "Open a folder on this computer" reads `.py` files from a chosen folder with the same limits, also skipping hidden folders and symlinks, max depth 25. | `src/main/repo/local.ts` |
| FR-5 | **Never run, import or execute the mapped code.** | whole app |

### Parsing and links

| Id | Requirement | Where |
| --- | --- | --- |
| FR-6 | Parse each file with Tree-sitter (WASM). Every top-level function, class method (including nested classes) becomes a function node `fn:<path>:<Class.name>:<line>`. Top-level statements that are not imports, defs or the module docstring become one "(module code)" function. | `src/main/parser/python.ts` |
| FR-7 | Split each function body into blocks: neighbouring simple statements merge into one block; `if`/`for`/`while`/`try`/`with`/`match` become container blocks with branch children (`elif`, `else`, `except …`, `finally`, `case …`, loop `else`); inner `def`/`class` become a single "def" block. Docstrings, comments and `pass` are dropped. | `BlockBuilder` |
| FR-8 | Files with syntax errors still load, with a parser warning and a "!" badge. | `pipeline.ts` |
| FR-9 | Solid **import links** (file → file) from `import x`, `import x as y`, `from x import y`, relative imports and `from x import *`. | `src/main/links/resolve.ts` |
| FR-10 | Solid **call links** (block → function) for `f()`, `self.m()`/`cls.m()`, `Class.m()`, `module.f()`, `a.b.c.f()`, `Class()` (→ `__init__`), names imported or re-exported up to 3 levels. Calls on variables (`store.add()`) get no link. | `resolveCall` |
| FR-11 | Solid links are meant to be certain (found by the parser). *Known gap: see review H-2 and M-8.* | |

### The map

| Id | Requirement | Where |
| --- | --- | --- |
| FR-12 | Show files, functions and blocks as nested boxes. Three zoom levels (Files, Functions, Blocks); default from Settings (Functions). Any box with children opens/closes with ▸ or double-click. | `App.tsx`, `lib/graph.ts` |
| FR-13 | Lay out boxes in a web worker (ELK places files; functions in columns; blocks stacked in run order), falling back to the main thread if the worker fails. Show "Laying out…" meanwhile. | `layout/compute.ts`, `client.ts` |
| FR-14 | Route links around boxes (A* on a sparse grid), leaving on the right and arriving on the left (bottom/top in top-to-bottom mode), one connection point per link. A link into a closed box goes to its nearest visible parent; parallel links are merged with a count. | `layout/route.ts`, `flow.ts` |
| FR-15 | Drag any box; positions are saved per repo in `localStorage` (`foothold.moved.<repo>`) and restored. "Reset layout" clears them. | `layout/positions.ts` |
| FR-16 | Select a box: its links turn accent and thicker, unrelated boxes and links dim. Hover a link: tooltip "kind · from → to". Hover a box for 280 ms: hover card with kind, lines, code, AI note and link counts. | `Diagram.tsx`, `HoverCard.tsx` |
| FR-17 | Click a box to show its file's source in the side panel, syntax-highlighted, with the box's lines highlighted and scrolled into view. | `CodeViewer.tsx` |
| FR-18 | Toggle import, call and AI-guessed links on and off. Legend shows block colours and link styles. | `SidePanel.tsx`, `Legend.tsx` |
| FR-19 | Search (Ctrl/Cmd+F) over file paths, function names, block labels, AI names and notes; best 40 hits; Enter or click jumps to and selects a hit. | `lib/search.ts` |
| FR-20 | Step through from the selected function, or a guessed entry point (`if __name__ == "__main__"`, then `main.py`/`app.py`/…, then `main()`), listing blocks in text order and stepping into called repo functions up to 4 calls deep and 400 steps, no recursion. ←/→/Esc keys. | `lib/steps.ts` |

### Claude notes (optional)

| Id | Requirement | Where |
| --- | --- | --- |
| FR-21 | With an API key, "Explain with Claude" sends each file's numbered source plus a list of its functions and blocks (4 files at a time) and gets a 2–5 word name and a plain-English purpose per block and a summary per function, as structured output. | `src/main/ai.ts` |
| FR-22 | Then one request groups functions into 3–8 features, drawn as dashed "AI-guessed" links and listed in the side panel; clicking one highlights its functions. | `AiRunner.features` |
| FR-23 | Results stream to the screen per file, can be stopped, and are cached on disk under `userData/ai-cache`, keyed by model, prompt and source hash, so repeat runs are free. | |
| FR-24 | Friendly errors for a bad key, no permission, unknown model, rate limit, no connection; a rejected key stops the run. Everything written by Claude is marked "AI". | `friendlyError`, `AiTag` |
| FR-25 | Without a key the full map still works; the panel and hover cards say how to add one. | |

### Settings

| Id | Requirement | Where |
| --- | --- | --- |
| FR-26 | Settings dialog with Appearance (accent, theme, text size, spacing, background), Map (direction, link style, thickness, signatures, minimap, starting level), Motion, Claude (key, model, note length). Changes apply at once and are saved; Reset keeps the key. The list of prefs is `DEFAULT_PREFS`. | `SettingsDialog.tsx`, `src/main/settings.ts` |
| FR-27 | The API key is encrypted with the OS keychain (`safeStorage`) when available; `ANTHROPIC_API_KEY` from the environment also works. | `settings.ts` |
| FR-28 | Saved values of the wrong type are ignored, so an old or hand-edited settings file can't break the app. | `getSettings` |

### Test hooks

| Id | Requirement |
| --- | --- |
| FR-29 | `CODEMAP_TEST_ZIP_DIR` reads `<owner>-<repo>.zip` from a folder instead of downloading; `CODEMAP_TEST_FOLDER` skips the folder dialog; `CODEMAP_FAKE_AI=1` returns fake notes without API calls. |

## 3. Non-functional requirements

### Performance

| Id | Requirement | Today |
| --- | --- | --- |
| NFR-1 | The window never freezes while a repo loads or lays out: parsing yields every 50 files, layout runs in a worker, only boxes in view are drawn. | Met |
| NFR-2 | `psf/requests` (37 files, ~2,150 blocks) loads in about 1.5 s and routes links in ~0.35 s (Functions) / ~0.45 s (Blocks). | Measured 24 and 29 Nov in the cloud |
| NFR-3 | While a box is dragged, only its own links are re-routed. | Met |
| NFR-4 | Hard limits: 60 MB zip, 1 MB per file, 1,500 files, 25 MB of Python, A* gives up after 80,000 steps or a 250,000-cell grid and falls back to a simple elbow line. | Met |

### Security and privacy

| Id | Requirement | Today |
| --- | --- | --- |
| NFR-5 | Mapped code is never executed (FR-5). | Met: only Tree-sitter reads it |
| NFR-6 | The screen runs with `contextIsolation`, `sandbox` and no Node integration; it reaches the Node side only through the 10 functions in `src/preload/index.ts`. | Met |
| NFR-7 | A Content-Security-Policy allows only the app's own scripts (`script-src 'self'`). | Met in `index.html` |
| NFR-8 | Links open in the system browser, only `https://`; the app never opens new windows. | Partly: see review |
| NFR-9 | The API key never leaves the main process and is stored encrypted. | Partly: plain-text fallback, see review |
| NFR-10 | Source code is sent to Anthropic only when the user presses "Explain with Claude". | Met |
| NFR-11 | Zip paths with `..` are skipped; zip entries can't inflate beyond their declared size (adm-zip 0.6). | Met |

### Platforms and toolchain

| Id | Requirement |
| --- | --- |
| NFR-12 | Runs on Windows (NSIS installer + portable `.exe`) and macOS (`.dmg` + `.zip`, arm64 and x64 as built by the runner). Linux works for development (`dist:linux` builds a folder) but is not a shipped target. |
| NFR-13 | Builds are unsigned; README explains the SmartScreen / Gatekeeper steps. |
| NFR-14 | **Node.js 22.12 or newer** (README). CI uses Node 22. `package.json` has no `engines` field, so nothing enforces this. |
| NFR-15 | Electron 45, React 18, TypeScript 7, Vite 8, electron-vite 6, vitest 5, @xyflow/react 13, elkjs 0.12, web-tree-sitter 0.25, @anthropic-ai/sdk 1.13, zod 4. |
| NFR-16 | `npm test` (vitest) and `npm run typecheck` must pass; the GitHub "Build apps" workflow runs `npm test` before building. |
| NFR-17 | Works without a network for local folders and without an API key (FR-25). |

### Usability

| Id | Requirement |
| --- | --- |
| NFR-18 | Plain-English UI and errors for beginners; dark and light themes; text size setting; reduced and off motion. |
| NFR-19 | Brand rules: four colours (Slate, Mist, Steel, Lavender), the accent setting replaces Lavender only, IBM Plex Sans/Mono (see `brand/BRAND.md`). |
