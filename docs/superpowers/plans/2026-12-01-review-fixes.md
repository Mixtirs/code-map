# Foothold Review Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lock in Foothold's current behaviour with tests, then fix every issue in `docs/review.md`, highest severity
first, one small test-backed task per issue.

**Architecture:** Phase A adds tests only. Each one pins **today's** behaviour, including behaviour a later task will
change, so every fix shows up as a deliberate, visible change to a test. Phase B fixes the High, Medium and Low issues
in severity order. The only new module is `src/main/session.ts`: an Electron-free owner of "which load and which AI
run are current", so the IPC races (H-1, H-3, M-4) can be tested. Phase C (dead code) is optional and needs Nawaf's OK.

**Tech Stack:** TypeScript 7, Electron 45, vitest 5 (Node environment), adm-zip 0.6, web-tree-sitter 0.25,
@anthropic-ai/sdk 1.13.

**Spec:** `docs/review.md` (issues), `docs/requirements.md` (FR/NFR ids), `docs/design.md` (architecture).

## Global Constraints

- Don't delete or rewrite working code. Change only the lines a task names; dead code goes only in Phase C, with an OK.
- TDD applies to new changes: every Phase B task starts with a failing test.
- Phase A tests must pass on the **unchanged** code. If one fails, the test is wrong, not the code.
- The app must never run, import or execute the mapped code (FR-5).
- Solid links = found by the parser, certain. Dashed = AI-guessed (FR-11).
- Node.js 22.12 or newer. Run everything with `npm test` and `npm run typecheck`. Both must pass after every task.
- User-facing text: plain English for beginners, no jargon, no em dashes.
- Branch: work on a feature branch off `main`, one commit per task, message `<type>(<area>): <what> (<review id>)`.
- Shared test helper: Task 1 creates `tests/helpers.ts`, and later tasks import from it.

## Review Focus

These are inputs no single task's tests cover end to end, most likely first. Each has a test in the task named.

1. **Explain with Claude clicked, then a second repo opened before the first finishes.** No note, status or feature
   from the first repo may reach the second (Task 9, test `drops events from a runner whose load was replaced`).
2. **A typo URL entered while notes are being written.** The panel must not freeze; Explain and Stop keep working
   (Task 9, test `failed load leaves the current runner and its events alone`).
3. **A repo that has its own `json.py`, `logging.py` or `typing.py`.** No solid link to it from `import json` and friends
   (Task 10, test `stdlib import never suffix-matches a repo file`).
4. **A GitHub zip or folder with one unreadable file.** The rest still maps, with a note (Tasks 11 and 13).
5. **Stop pressed during the feature-grouping request.** The status ends as "Stopped.", never "done" (Task 12).

---

## Phase A: lock in current behaviour (tests only, no `src/` changes)

### Task 1: Zip extraction and download limits

**Files:**
- Create: `tests/helpers.ts`, `tests/repo-github.test.ts`

**Interfaces:**
- Produces: `tests/helpers.ts` exports
  `makeZip(entries: Record<string, string | Buffer>, top = 'r-main'): Buffer` (adm-zip, prefixes `top/`),
  `fakeResponse(body: Buffer | null, init?: { status?: number; contentLength?: number; chunk?: number }): Response`
  (a `ReadableStream` in `chunk`-byte pieces), and
  `mapFiles(files: {path: string; text: string}[]): Promise<RepoGraph>` (wraps `mapSources` with `wasmDir = resources/`).

- [ ] **Step 1: Write the tests** in `describe('extractPythonFiles')` and `describe('downloadZip')`:
  - `drops the top folder and reads only .py` → paths `['a.py', 'pkg/b.py']` from `r-main/a.py`, `r-main/pkg/b.py`, `r-main/README.md`
  - `skips SKIP_DIRS` → `venv/x.py`, `build/y.py`, `node_modules/z.py` all skipped, `skipped === 3`
  - `maps dot folders today` → `.github/s.py` **is** in `files` (pins L-3)
  - `skips files over 1 MB with a note` → a 1 MB + 1 byte file: `skipped === 1`, warning matches `/^Skipped big\.py \(1024 KB/`
  - `stops at 1500 files` → 1,501 tiny files: `files.length === 1500`, warning `Only the first 1500 Python files were mapped.`
  - `stops at 25 MB total without a note` → 26 files of 1,000,000 bytes: `files.length === 25`, `skipped === 1`, no warning mentions the 26th (pins L-2)
  - `a damaged entry fails the whole zip today` → flip one byte inside an entry's compressed data: `expect(() => extractPythonFiles(buf)).toThrow(/CRC32/)` (pins H-4)
  - `downloadZip: 404 names the repo` → rejects with `/psf\/nope was not found/`
  - `downloadZip: 500` → rejects with `GitHub download failed (HTTP 500).`
  - `downloadZip: fetch throws` → rejects with `/^Could not reach GitHub/`
  - `downloadZip: content-length over 60 MB` → rejects with `/too big/` before any body is read
  - `downloadZip: stream grows past 60 MB` → no content-length, 61 MB body in 1 MB chunks: rejects with `/too big/`, reported `received` never above 61 MB
  - `zipUrl encodes refs but keeps slashes` → ref `feat/a b` gives `…/zip/feat/a%20b`
- [ ] **Step 2: Run** `npx vitest run tests/repo-github.test.ts`. Expected: all PASS on unchanged code.
- [ ] **Step 3: Commit** `test(repo): lock in zip extraction and download limits`

### Task 2: Local folder reading

**Files:** Create: `tests/repo-local.test.ts`

**Interfaces:** Consumes: nothing. Builds a temp tree with `fs.mkdtempSync(os.tmpdir())`.

- [ ] **Step 1: Write the tests:**
  - `reads .py with forward-slash paths, sorted` → `['a.py', 'pkg/b.py']`
  - `skips SKIP_DIRS and every dot folder` → `venv/`, `.hidden/` skipped
  - `skips symlinked files and folders` (use `it.skipIf(process.platform === 'win32')`)
  - `skips files over 1 MB with a note`
  - `folderRepoInfo` → `{ owner: 'local', name: <basename>, ref: '', url: '', localPath: root }`
- [ ] **Step 2: Run** `npx vitest run tests/repo-local.test.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `test(repo): lock in local folder reading`

### Task 3: Link resolver on its own

**Files:** Create: `tests/resolve.test.ts`

**Interfaces:** Consumes `mapFiles` (Task 1). Assert with `links.map(l => \`${l.kind} ${l.from} -> ${l.to}\`)`.

- [ ] **Step 1: Write the tests**, each with its own tiny file set:
  - `relative import level 1 and 2` → `pkg/sub/m.py`: `from . import x` → `pkg/sub/x.py`; `from .. import y` → `pkg/y.py`
  - `import a.b.c then a.b.c.f()` → one import link and one call link to `a/b/c.py:f`
  - `alias` → `import pkg.util as u; u.f()` → call to `pkg/util.py:f`
  - `star import` → `from pkg.util import *; f()` → call to `f`
  - `re-export through __init__` → `pkg/__init__.py` has `from .impl import f`; `main.py` has `from pkg import f; f()` → call to `pkg/impl.py:f`
  - `self, cls and Class.m` → three call links inside one class
  - `Class() goes to __init__`, `no __init__ means no link`
  - `obj.method() gets no link`
  - `stdlib name suffix-matches a repo file today` → `import json; json.loads()` with `app/compat/json.py` → **both** links exist (pins H-2)
  - `nested def calls are not collected today` → `def go(): def inner(): helper()` gives no call link (pins M-8)
- [ ] **Step 2: Run** `npx vitest run tests/resolve.test.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `test(links): lock in import and call resolution`

### Task 4: GitHub URL parsing edge cases

**Files:** Modify: `tests/parser.test.ts` (add to `describe('GitHub URLs')`)

- [ ] **Step 1: Add tests:** `www.github.com/o/r` and `git+https://github.com/o/r.git` parse; `?tab=x` and `#readme` are
  stripped; `o/r/tree/feat/x` gives ref `feat/x`; `o/r/tree/main/src/pkg` gives ref `main/src/pkg` today (pins M-3);
  `o/r/blob/main/a.py` gives ref `HEAD` today; `''` throws `Paste a GitHub repo URL first.`; `o$/r` throws `/characters GitHub does not allow/`.
- [ ] **Step 2: Run** `npx vitest run tests/parser.test.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `test(repo): lock in GitHub URL edge cases`

### Task 5: Settings

**Files:** Create: `tests/settings.test.ts`

**Interfaces:** `vi.mock('electron', …)` providing `app.getPath(() => tmpDir)` and
`safeStorage { isEncryptionAvailable, encryptString(s) => Buffer.from('enc:' + s), decryptString(b) => b.toString().slice(4) }`,
with `isEncryptionAvailable` switchable per test. Delete `ANTHROPIC_API_KEY` in `beforeEach`.

- [ ] **Step 1: Write the tests:**
  - `defaults when no file` → `getSettings()` equals `{ ...DEFAULT_PREFS, hasApiKey: false, keyFromEnv: false }`
  - `encrypted key round-trip` → file has `apiKeyEnc`, no `apiKeyPlain`; `getApiKey() === 'sk-ant-x'`
  - `plain-text key when encryption is unavailable` → file has `apiKeyPlain` (pins M-7)
  - `null removes the key`, `reset keeps the key and restores prefs`
  - `env key` → `hasApiKey: true, keyFromEnv: true`, saved key wins over env
  - `wrong types ignored` → file `{ "minimap": "yes" }` gives `minimap: true`
  - `wrong enum values accepted today` → `saveSettings({ theme: 'x' as never }).theme === 'x'` (pins L-1)
- [ ] **Step 2: Run** `npx vitest run tests/settings.test.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `test(settings): lock in settings and key storage`

### Task 6: AiRunner

**Files:** Create: `tests/ai.test.ts`

**Interfaces:** `vi.mock('@anthropic-ai/sdk')` with a default class whose `beta.messages.parse` is a `vi.fn()` and
static error classes `AuthenticationError`, `PermissionDeniedError`, `NotFoundError`, `RateLimitError`,
`APIConnectionError`, `APIError`, all subclasses of `Error`. Graph from `mapFiles` over `samples/todo_app`. Cache dir: a temp folder.

- [ ] **Step 1: Write the tests:**
  - `maps refs back to ids and drops unknown refs` → parse returns `F1`, `B1`, `B999`: emitted notes hold the ids for `F1`/`B1` only
  - `second run hits the cache` → `parse` called N times on the first run, 0 more times on the second
  - `bad key stops the run` → first `parse` throws `AuthenticationError`: final status `{ state: 'error', message: 'The API key was rejected. Check it in Settings.' }`
  - `feature refs are unique across features`
  - `cancel today only stops between files` → cancel while one `parse` is pending: that call still resolves and is emitted (pins M-1)
- [ ] **Step 2: Run** `npx vitest run tests/ai.test.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `test(ai): lock in AiRunner behaviour with a fake client`

### Task 7: Renderer pure logic

**Files:** Create: `tests/renderer-logic.test.ts`

**Interfaces:** A `localStorage` stub on `globalThis` (a `Map`) in `beforeEach`. Graph from `mapFiles(samples/todo_app)`.

- [ ] **Step 1: Write the tests:**
  - `applyMoves` → with no moves it returns the same object; a child moved to `(-50, -50)` is clamped to `x = 4`, `y = HEAD - 6`; its parent grows to fit; `ax/ay` follow the parents
  - `saveMoves/loadMoves` → keyed `foothold.moved.o/r@HEAD`, or the local path; saving `{}` removes the key
  - `collectLinks` → a call into a closed function is lifted to that function's box; two calls to the same box merge with `count: 2`; turning off `call` removes them; feature functions are chained in sorted id order
  - `buildFlow` → selecting a box sets `state: 'highlight'` on it and its link ends, `'dim'` on unrelated boxes and `''` on its parents
  - `search` → exact 100, prefix 80, contains 60, note-only 30, plus 5 for files and 3 for functions; under 2 characters gives `[]`; limit 40
  - `findEntryPoint` → `main.py` module code in the sample (the `__main__` guard)
  - `expandedForLevel`, `revealIn`, `chainOf` on a block id
- [ ] **Step 2: Run** `npx vitest run tests/renderer-logic.test.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `test(renderer): lock in layout overlay, links, search and graph helpers`

### Task 8: Load/AI session module (new code, test-first)

The IPC races can't be tested inside `index.ts`. This task adds the session module and wires `index.ts` to it
**without changing behaviour**, so Task 9 can fix the races with tests.

**Files:**
- Create: `src/main/session.ts`, `tests/session.test.ts`
- Modify: `src/main/index.ts:14-16, 59-62, 64-137` (replace the `current`/`ai` variables and `startNew` with session calls)

**Interfaces:**
- Produces:
  ```ts
  export interface Runner { cancel(): void }
  export class Session<R, Run extends Runner> {
    current: R | null
    begin(): number                    // new load generation
    finish(gen: number, result: R): void
    runner: Run | null
    startRunner(run: Run): Run         // cancels the previous runner
    cancelRunner(): void               // cancels and clears runner
    owns(run: Run): boolean            // run === this.runner
  }
  ```
  `index.ts` uses `Session<{ graph: RepoGraph; sources: Map<string, string> }, AiRunner>`.

- [ ] **Step 1: Write failing tests** for today's semantics: `begin()` cancels the runner and clears it (as `startNew` does); `finish` always sets `current`; `startRunner` cancels the previous one; `owns` is identity.
- [ ] **Step 2: Run** `npx vitest run tests/session.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `src/main/session.ts`, then switch `index.ts` to it, line for line.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all PASS.
- [ ] **Step 5: Commit** `refactor(main): move load and AI ownership into a testable session (prep for H-1)`

---

## Phase B: fixes, highest severity first

### Task 9: Notes never cross repos, and a failed load can't freeze the panel (H-1, H-3, M-4)

**Files:**
- Modify: `src/main/session.ts`, `src/main/index.ts` (`repo:load`, `repo:openFolder`, `ai:run`),
  `src/renderer/src/components/SidePanel.tsx:284` and `FirstRun.tsx` (disable while loading)
- Test: `tests/session.test.ts`

**Interfaces:**
- Changes `Session`: `begin()` **no longer** cancels anything. `finish(gen, result): boolean` returns `false` and changes
  nothing if `gen` isn't the newest `begin()`. Otherwise it cancels the runner, sets `runner = null`, sets `current`, and returns `true`.
  New: `isLive(run: Run): boolean` = `owns(run)`.
- `EmptyState` gains `loading: boolean`.

- [ ] **Step 1: Update the Task 8 test for `begin()`**, and add failing tests:
  - `drops events from a runner whose load was replaced` → `startRunner(a)`; `g = begin()`; `finish(g, B)` → `a.cancel` called and `isLive(a) === false`
  - `failed load leaves the current runner and its events alone` → `startRunner(a)`; `begin()` with no `finish` → `isLive(a) === true`, `a.cancel` not called
  - `older load finishing last is ignored` → `g1 = begin(); g2 = begin(); finish(g2, B); finish(g1, A) === false`, `current === B`
- [ ] **Step 2: Run** `npx vitest run tests/session.test.ts`. Expected: the 3 new tests FAIL.
- [ ] **Step 3: Implement.** In `index.ts`, call `begin()` before loading, return `{ ok: false, error: 'A newer load replaced this one.' }`
  when `finish` returns false, and gate `send` in `ai:run` with `session.isLive(runner)`. In the renderer, `load()` ignores
  that error string, and Explain plus both empty-state buttons get `disabled={loading}`.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(main): tie Claude notes to the repo they started on (H-1, H-3, M-4)`

### Task 10: No solid link for standard-library names (H-2)

**Files:**
- Create: `src/main/links/stdlib.ts`
- Modify: `src/main/links/resolve.ts:22-31` (`findModule`)
- Test: `tests/resolve.test.ts`

**Interfaces:** Produces `export const STDLIB_TOP: ReadonlySet<string>`, the top-level module names of CPython 3.13's
`sys.stdlib_module_names`, copied as a literal list (no runtime Python).

- [ ] **Step 1: Change the Task 3 pin** into `stdlib import never suffix-matches a repo file`, and expect **no** links for
  `json`, `logging` and `typing` when `app/compat/json.py`, `tools/logging.py` and `vendor/typing.py` exist. Add
  `exact stdlib-named repo module still links` (a top-level `json.py` imported as `import json` links, because it's an exact match).
- [ ] **Step 2: Run** `npx vitest run tests/resolve.test.ts`. Expected: the changed test FAILS.
- [ ] **Step 3: Implement.** In `findModule`, skip the suffix fallback when `STDLIB_TOP.has(name.split('.')[0])`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS, and `tests/parser.test.ts` sample links are unchanged.
- [ ] **Step 5: Commit** `fix(links): no solid link from a stdlib import to a same-named repo file (H-2)`

### Task 11: One damaged zip entry is a note, not a failure (H-4)

**Files:** Modify: `src/main/repo/github.ts:152`. Test: `tests/repo-github.test.ts`

- [ ] **Step 1: Change the Task 1 pin** to `a damaged entry is skipped with a note`: the other files load, `skipped === 1`, and the warnings include `Could not read a.py from the zip.`
- [ ] **Step 2: Run** it. Expected: FAIL (throws).
- [ ] **Step 3: Implement** a try/catch around `entry.getData()` that pushes that warning and does `skipped++`.
- [ ] **Step 4: Run** `npx vitest run tests/repo-github.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(repo): skip an unreadable zip entry instead of failing the repo (H-4)`

### Task 12: Stop really stops, and says so (M-1)

Nawaf's addition (2 Dec): while it winds down show "Stopping…", then "Stopped." that disappears after a couple of seconds. (Today the final "Stopped." is sent but `SidePanel.tsx:287` hides every idle message.)

**Files:** Modify: `src/main/ai.ts` (`AiRunner`: `cancel`, `fileNotes`, `features`, `run`), `src/renderer/src/components/SidePanel.tsx:267-292`, `src/renderer/src/App.tsx` (aiStatus effect). Create: `src/renderer/src/lib/aiStatus.ts`. Test: `tests/ai.test.ts`, `tests/ai-status.test.ts`

**Interfaces:**
- `AiRunner` keeps an `AbortController`. Every `parse` call gets `{ signal }` as its second argument. `cancel()` aborts it and emits `{ state: 'running', message: 'Stopping…' }` once; when the workers have settled, `run` emits `{ state: 'idle', message: 'Stopped.' }` once.
- `src/renderer/src/lib/aiStatus.ts`: `export const STOPPED_HIDE_MS = 2500`; `export function showStatusText(s: AiStatus | null): boolean` (true for `error`, `done`, and `idle` with message `Stopped.`); `export function autoHideAfter(s: AiStatus | null): number | null` (`STOPPED_HIDE_MS` for idle `Stopped.`, else `null`).
- SidePanel uses `showStatusText` instead of `state !== 'idle'`; while `message === 'Stopping…'` the Stop link is disabled. App clears `aiStatus` after `autoHideAfter(...)` ms with a timer that is reset on every new status.

- [ ] **Step 1: Change the Task 6 pin** (and key the fake SDK's feature calls on the `system` text, not `max_tokens`), and add:
  - `cancel aborts in-flight requests` → the pending `parse` sees `signal.aborted === true`, and its result is not emitted
  - `cancel says Stopping at once, then Stopped` → status right after `cancel()` is `running` / `Stopping…`; the last status is `idle` / `Stopped.`; `Stopped.` is sent exactly once
  - `stop during features ends Stopped, not done`
  - `tests/ai-status.test.ts`: `showStatusText` true for idle `Stopped.`, error, done; false for null and plain idle; `autoHideAfter` is `2500` only for idle `Stopped.`
- [ ] **Step 2: Run** `npx vitest run tests/ai.test.ts tests/ai-status.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Treat an abort error as "stopped" in `run`'s catch, not as a failure.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS. Manual: Stop at 2/11 shows "Stopping…", then "Stopped." within a second or two, which disappears after about 2.5 s; Explain is back.
- [ ] **Step 5: Commit** `fix(ai): Stop aborts requests in flight and shows Stopping/Stopped (M-1)`

### Task 13: Unreadable local files and huge folders (M-2)

**Files:** Modify: `src/main/repo/local.ts:32, 44`, plus a `MAX_DIRS = 20000` constant. Test: `tests/repo-local.test.ts`

- [ ] **Step 1: Failing tests:**
  - `unreadable file is skipped with a note` (`chmod 000`, `skipIf` win32 or root) → warning `Could not read x.py.`
  - `stops after MAX_DIRS folders with a note` → `readPythonFolder(root, { maxDirs: 3 })` on a 5-folder tree gives the warning `This folder is very big, so only part of it was mapped.`
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The signature becomes `readPythonFolder(root: string, opts: { maxDirs?: number } = {})`, defaulting to `MAX_DIRS`.
- [ ] **Step 4: Run** `npx vitest run tests/repo-local.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(repo): tolerate unreadable files and cap folder walks (M-2)`

### Task 14: Sub-folder GitHub links work (M-3)

**Files:** Modify: `src/main/repo/github.ts` (`downloadZip`). Test: `tests/repo-github.test.ts`

- [ ] **Step 1: Failing test** `404 on a slashed ref retries with its first part`: the fake fetch returns 404 for `…/zip/main/src/pkg` and 200 for `…/zip/main`, so the download succeeds and the progress callback was called.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** On a 404 where `repo.ref` contains `/`, retry once with `ref.split('/')[0]`. The 404 message for the retry is unchanged.
- [ ] **Step 4: Run.** Expected: PASS. The Task 4 pin (the parsed ref) stays as it is.
- [ ] **Step 5: Commit** `fix(repo): accept links to a sub-folder of a repo (M-3)`

### Task 15: Test hooks only in development (M-5)

**Files:** Create `src/main/testHooks.ts`. Modify `index.ts:48, 82` and `ai.ts:172, 217` to use it. Test: `tests/testHooks.test.ts`

**Interfaces:** `export function testHooks(env: NodeJS.ProcessEnv, packaged: boolean): { zipDir?: string; folder?: string; fakeAi: boolean }`.
It returns all empty when `packaged` is true. `AiRunner` takes `fakeAi: boolean` as a 5th constructor argument (default `false`).

- [ ] **Step 1: Failing tests:** packaged gives `{ fakeAi: false }` even with every variable set; unpackaged passes them through.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, calling it with `app.isPackaged`.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(main): ignore test hooks in packaged builds (M-5)`

### Task 16: Block navigation and permission requests (M-6)

**Files:** Create `src/main/harden.ts`. Modify `index.ts` `createWindow`. Test: `tests/harden.test.ts`

**Interfaces:** `export function harden(wc: { on(ev: 'will-navigate', cb: (e: { preventDefault(): void }, url: string) => void): void; session: { setPermissionRequestHandler(h: (...a: unknown[]) => void): void } }, devUrl?: string): void`

- [ ] **Step 1: Failing tests** with a fake `wc`: navigating to `file:///x` or `https://evil` calls `preventDefault`; `devUrl` itself is allowed; the permission handler calls its callback with `false`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** and call `harden(win.webContents, process.env['ELECTRON_RENDERER_URL'])`.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS. Then check by hand: dropping a `.py` file on the window does nothing.
- [ ] **Step 5: Commit** `fix(main): block navigation and permission requests (M-6)`

### Task 17: Never store the API key as plain text (M-7) — runs right after Task 12, before Task 13

Nawaf's request (1 Dec): fix it with Electron `safeStorage`, ahead of the other Medium issues. Don't start before checkpoint 3 is approved.

**Files:** Modify `src/main/settings.ts`, `src/shared/types.ts` (`Settings.keyStorage`), `SettingsDialog.tsx:629, 644`. Test: `tests/settings.test.ts` (the electron mock gains `getSelectedStorageBackend`, default `'gnome_libsecret'`).

**Interfaces:**
- `canEncrypt(): boolean` in `settings.ts` = `safeStorage.isEncryptionAvailable() && !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')` (`basic_text` is Chromium's fixed-password fallback, not real encryption).
- `Settings.keyStorage: 'encrypted' | 'session' | 'env' | 'none'` (replaces nothing; `hasApiKey`/`keyFromEnv` stay).
- When `canEncrypt()` is false, a saved key lives only in a module-level variable for this run (`'session'`); nothing is written to disk.

- [ ] **Step 1: Failing tests** (changes the Task 5 pin `plain-text key when encryption is unavailable`):
  - `never writes apiKeyPlain` → encryption off, `saveSettings({ apiKey: 'sk-ant-x' })`: file has no `apiKeyPlain` and no `apiKeyEnc`; `getApiKey() === 'sk-ant-x'`; `keyStorage === 'session'`
  - `basic_text backend counts as no encryption` → available but backend `basic_text` on linux (stub `process.platform`): same as above
  - `old plain-text key is encrypted on first read` → file has `apiKeyPlain`, encryption on: after `getApiKey()` the file has `apiKeyEnc` and no `apiKeyPlain`
  - `old plain-text key without encryption is moved to memory` → file has `apiKeyPlain`, encryption off: `getApiKey()` returns it, the file no longer has `apiKeyPlain`, `keyStorage === 'session'`
  - `keyStorage` is `'encrypted'` with `apiKeyEnc`, `'env'` with only `ANTHROPIC_API_KEY`, `'none'` with nothing
- [ ] **Step 2: Run** `npx vitest run tests/settings.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** In the dialog, when `keyStorage === 'session'`, show `This computer has no secure keychain, so Foothold keeps your key only until you close the app. Set ANTHROPIC_API_KEY to avoid pasting it each time.` instead of "Stored encrypted on this computer only".
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(settings): never store the API key as plain text (M-7)`

### Task 18: Document inner and conditional functions (M-8)

**Files:** Modify `README.md` ("Limits"), `HANDOFF.md` ("Known issues"). Test: the Task 3 pin `nested def calls are not collected today` stays as it is.

- [ ] **Step 1: Add the line** `Functions defined inside another function, or inside an if/try at the top of a file, show as one "Inner definition" box. Calls made inside them get no solid link.`
- [ ] **Step 2: Run** `npm test`. Expected: PASS, unchanged.
- [ ] **Step 3: Commit** `docs: explain that inner functions are not mapped (M-8)`

### Task 19: CI on every push and pull request (M-9)

**Files:** Create `.github/workflows/ci.yml`. Modify `package.json` (`"engines": { "node": ">=22.12" }`, electron-builder to the newest 26.x that clears `npm audit` for `cross-spawn`).

- [ ] **Step 1: Write `ci.yml`:** on `push` and `pull_request`, `ubuntu-latest`, Node `22.12`, `npm ci`, `npm test`, `npm run typecheck`.
- [ ] **Step 2: Verify** `npm audit --omit=dev` reports 0, and `npm audit` reports no critical issues.
- [ ] **Step 3: Push the branch.** Expected: the CI run is green.
- [ ] **Step 4: Commit** `ci: test and typecheck on every push and PR; require Node 22.12 (M-9)`

### Tasks 20-31: Low issues, one task each

Same five steps each: failing test, run (FAIL), smallest fix, run `npm test` (PASS), commit `fix(<area>): … (L-n)`.

| Task | Issue | Test (name: assertion) | Fix |
| --- | --- | --- | --- |
| 20 | L-1 | `settings.test.ts` `rejects values outside the allowed list`: `saveSettings({ theme: 'x' })` leaves `theme === 'system'`; `saveSettings(null as never)` doesn't throw (changes the Task 5 pin) | `ALLOWED: Partial<Record<keyof Prefs, readonly string[]>>` in `shared/types.ts`, checked in `getSettings` and `saveSettings`; accent must match `/^#[0-9a-f]{6}$/i` |
| 21 | L-2 | `repo-github.test.ts` `total cap adds one note`: warning `Stopped at 25 MB of Python. 1 more file was not mapped.` (changes the Task 1 pin); `exactly 1500 files gives no note` | one summary warning after the loop, in both readers |
| 22 | L-3 | `repo-github.test.ts` `skips dot folders like local folders do`: `.github/s.py` skipped (changes the Task 1 pin) | add the `startsWith('.')` check to `extractPythonFiles` |
| 23 | L-4 | `pipeline.test.ts` `retries the parser after a failed init`: first `getParser('/bad')` rejects, then `getParser(resources)` resolves | clear `parserPromise` on rejection; yield every 10 files or 2 MB, whichever comes first |
| 24 | L-5 | `ai.test.ts` `prunes cache to 2000 files`: 2,005 files in, 2,000 newest left | `pruneCache(dir, max = 2000)` after each run |
| 25 | L-6 | `highlight.test.ts` `docstring lines stay string-coloured`: line 2 of a 3-line docstring contains `hljs-string` | new `highlightLines(source): string[]` in `renderer/src/lib/highlight.ts` (highlight the whole file once, split on line ends while keeping open spans) used by `CodeViewer` |
| 26 | L-7 | `layout-client.test.ts` `drops queued requests`: with a fake worker, 3 quick requests post 3 messages, but the worker shim answers only the newest | worker keeps `latestReqId` and skips older ones before `computeLayout` |
| 27 | L-8 | `renderer-logic.test.ts` `movedCount counts only boxes on screen`: `countMoved(layout, moved)` returns 1 when 1 of 2 ids exists | export `countMoved` from `positions.ts` and use it in `App.tsx:339` |
| 28 | L-9 | `renderer-logic.test.ts` `feature chain follows line order`: ids with lines 9 and 10 chain 9 → 10 | sort by `(fileId, startLine)` from the index |
| 29 | L-10 | `build-config.test.ts` `window icon is packaged`: `package.json` `build.extraResources` contains `build/icon.png` | add it to `extraResources`, and use `process.resourcesPath` when packaged |
| 30 | L-11 | `App` has no unit harness, so this one is checked by hand: with `saveSettings` made to reject in devtools, the screen goes back to the saved value and shows `Could not save settings.` | try/catch in `updateSettings`, re-read with `getSettings()` |
| 31 | L-12 | `route.test.ts` `huge grid gives up before allocating`: spy on `Uint8Array`, an obstacle set with N > 250000 creates none | move the `N > 250000` check above the allocations |

---

## Phase C (optional, needs Nawaf's OK): dead code and tech debt

Each step goes in its own commit, and `npm test && npm run typecheck` must stay green. There's no new test, because
nothing behaves differently. The typecheck is the test.

- [ ] **Task 32:** remove D-1 to D-6 (`midPoint`, `fileIdOf`, the unused `unresolvedImports` return, the `graph` parameter of `search` and its two callers, the `titleOf` re-export, the duplicate ternary).
- [ ] **Task 33:** add ESLint (flat config, `typescript-eslint` recommended plus `react-hooks`) and add `npm run lint` to `ci.yml`. This makes the D-7 comments real.
- [ ] **Task 34:** T-1: rename the parser's `countBlocks` to `countSteps`, with a one-line comment on each counter. Covered by the existing `stats` assertions.
- [ ] **Task 35:** T-3: move `LIMITS` and `SKIP_DIRS` to `src/main/repo/limits.ts`, re-exported from `github.ts`.
- [ ] **Task 36:** an Electron smoke test (Playwright `_electron`, `CODEMAP_TEST_FOLDER=samples/todo_app`) that opens the window, waits for 4 file boxes, switches to Blocks, searches `clean`, and presses step-through once. Run it in `ci.yml` with `xvfb-run`.

T-2 (splitting `App.tsx`) and T-5 (caching settings reads) are left out on purpose. They're rewrites of working code
with no bug behind them, so they wait until a feature needs them.

## Self-review notes

- Execution order (Nawaf, 1 Dec): 1-12, then 17, then 13-16, 18-31.
- Every High and Medium issue has its own task (9-19), and every Low issue has one (20-31). Dead code and tech debt are in Phase C.
- Every Phase A pin that a later fix changes is named in that fix's Step 1: tasks 10, 11, 12, 14, 20, 21 and 22.
- `Session` methods used in Task 9 (`begin`, `finish`, `startRunner`, `cancelRunner`, `owns`, `isLive`) are all defined in Task 8 or Task 9.
