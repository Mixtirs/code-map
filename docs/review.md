# Foothold: code review (baseline)

Whole-codebase review of `main` at `ee28313` (1 Dec 2026), done with the `requesting-code-review` process: one
independent reviewer read every file under `src/`, `tests/`, the build config and the workflow, and I read everything
separately and checked the findings against the code. No code was changed.

- **Tests:** `npm test` → 14 passed, 1 skipped (the optional `REAL_REPO` test). `npm run typecheck` → clean.
- **Coverage:** 38.9 % of lines (details in section 6).
- **Verdict:** no critical security holes, and the "never run the user's code" rule holds. There are four
  high-severity problems, mostly at the edges: two races between loading and Claude notes, solid links that are
  really guesses, and one bad file killing a whole load. Each is small and contained.

**Labels.** *Confirmed* means it was reproduced with a probe or traced line by line. *Plausible* means it follows from the
code but wasn't reproduced. Severity is by effect on a person using the app: **High** gives wrong results or a broken screen
in normal use, **Medium** is a real bug or risk in less common cases, **Low** is minor, cosmetic or tidy-up.

## What is done well

- The code is never executed. Zips are read in memory, and adm-zip 0.6.1 caps how far each entry can inflate (checked in
  `node_modules/adm-zip/zipEntry.js`).
- The Electron basics are right: `contextIsolation`, `sandbox`, no `nodeIntegration`, a 10-function preload API, a
  strict CSP, and `window.open` denied.
- Untrusted text (source code and AI notes) is rendered as React text. The only `innerHTML` is highlight.js output,
  which is escaped.
- The API key never reaches the renderer.
- Claude's answers are schema-checked (zod) and mapped back through short refs. Unknown refs are dropped.
- The pipeline and layout code don't depend on Electron, which is why the parser, layout and router can be tested in
  plain Node. Layout runs in a worker, and stale layouts are dropped.

## 1. High

### H-1 Claude notes from the previous repo appear on the new one (*confirmed by trace*)
`src/main/index.ts:59-77, 114-133`, `SidePanel.tsx:267-286`

1. `startNew()` cancels the AI runner when a load **starts**, not when `current` is replaced.
2. While repo B downloads, repo A is still on screen and **Explain with Claude** is still enabled. Clicking it starts a
   runner on A.
3. When B finishes, that runner is never cancelled and `ai === runner` stays true. A's notes, features and progress then
   flow into B's screen after `showGraph` cleared them.
4. Block ids are `b:<path>:<n>`, so files that share a path (`__init__.py`, `setup.py`, `conftest.py`) show A's names on B's
   boxes.

**Fix:** give each load a generation number. Cancel the runner when `current` is replaced, tag every `ai:*` event with
the generation, drop events that don't match, and disable Explain while loading.

### H-2 Solid "certain" links point at the wrong file for standard-library imports (*confirmed by probe*)
`src/main/links/resolve.ts:22-31` (`findModule` suffix fallback)

- **Probe:** `app/main.py` runs `import json; json.loads(...)`, and the repo also has `app/compat/json.py`. The result is a
  solid import link to `compat/json.py` and a solid call link to its `loads`.
- `from typing import List` with a `vendor/typing.py` in the repo does the same.
- Repos with their own `config.py`, `logging.py`, `types.py` or `json.py` are common.
- This breaks the core promise in FR-11: solid means found for certain, dashed means guessed.

**Fix:** only accept a suffix match when the import's first name is not a top-level module that isn't in the repo.
Concretely, don't suffix-match a module name whose first part is in a bundled list of standard-library modules. Also
never suffix-match single-name `import x` statements.

### H-3 A failed load leaves the Claude panel stuck on "running" (*confirmed by trace*)
`src/main/index.ts:65, 87`, `ai.ts:123-125`

1. A typo URL, a 404 or a folder with no `.py` files still calls `startNew()`, which cancels the runner and sets
   `ai = null`.
2. The runner's final "Stopped." status is then dropped by the `ai === runner` guard.
3. The old map stays on screen with a frozen progress bar, **Stop** does nothing, and **Explain** never comes back until a
   load succeeds.

**Fix:** same generation change as H-1. Only replace the runner once the new graph exists, and always send a final
`idle` status when a runner is cancelled.

### H-4 One damaged file in a GitHub zip fails the whole repo (*confirmed by probe*)
`src/main/repo/github.ts:152`

`entry.getData()` isn't wrapped in try/catch. One entry with a bad CRC gave
`ADM-ZIP: CRC32 checksum failed "r-main/a.py"`, and the whole map failed. Encrypted entries or unsupported compression
would do the same.

**Fix:** catch the error per entry, add the warning `Could not read <path> from the zip.`, and count it as `skipped`.

## 2. Medium

| Id | Where | Problem | Fix |
| --- | --- | --- | --- |
| M-1 | `src/main/ai.ts:65-67, 104, 132-143` | **Stop doesn't stop.** `cancel()` only sets a flag that is checked between files. Up to 4 in-flight requests (5-minute timeout, 3 retries each) keep running and billing, and the panel stays on "running". Stop pressed during the feature request still reports "done". *Plausible* | Pass an `AbortController` signal to `messages.parse`, and send `idle` right away |
| M-2 | `src/main/repo/local.ts:32, 44` | **One unreadable file fails the whole folder load.** This covers EACCES, a file deleted mid-walk, and locked files on Windows. Picking a huge folder (such as home) also walks to depth 25 with no progress or cancel. *Plausible* | try/catch per file with a warning; cap visited directories (for example 20,000) with a warning |
| M-3 | `src/main/repo/github.ts:54` | **Pasting a sub-folder link fails.** `…/requests/tree/main/src/requests` becomes the ref `main/src/requests`, which gives "branch … was not found… may be private". People paste this kind of link often. *Confirmed* | On a 404 with a slash in the ref, retry with the first path segment as the ref |
| M-4 | `FirstRun.tsx`, `App.tsx:197-217`, `index.ts:64-103` | **Two loads can run at once.** The empty-state buttons aren't disabled while loading. The main process keeps whichever load finished last as `current`, and the renderer shows whichever answer arrived last, so the code viewer can show source from the other repo. *Confirmed by trace* | Same generation number: the main process ignores a finished load that isn't the newest; disable the buttons while loading |
| M-5 | `index.ts:48, 82`, `ai.ts:172, 217` | **Test hooks are live in shipped apps.** `CODEMAP_TEST_ZIP_DIR`, `CODEMAP_TEST_FOLDER` and `CODEMAP_FAKE_AI` work in packaged builds. *Confirmed* | Only honour them when `!app.isPackaged` |
| M-6 | `index.ts:18-44` | **No `will-navigate` block or permission handler.** Dropping a file on the window navigates away from the app, and the preload API stays exposed to whatever page loads. IPC handlers don't check `event.senderFrame`. *Plausible, low risk* | `will-navigate` → `preventDefault()`; `session.setPermissionRequestHandler(() => false)` |
| M-7 | `settings.ts:65-66`, `SettingsDialog.tsx:644` | **The key is stored as plain text while the UI says "Stored encrypted".** This happens when `safeStorage` is unavailable, which is common on Linux without a keyring. Linux's `basic_text` backend also counts as unencrypted. *Confirmed* | Never write the key in plain text: encrypt with `safeStorage` when real encryption is available, otherwise keep it in memory for the session only; migrate old plain-text keys (plan Task 17, run right after Task 12) |
| M-8 | `parser/python.ts:83, 117-119, 372-386` | **Inner and conditional functions are invisible.** A `def` inside a function, or a top-level `def` inside `if`/`try` (`try: import x except ImportError: def x()`), is not a function node. Its calls are never collected, and calls to it get no link. *Confirmed* | First document it in README "Limits" (no behaviour change); a later feature could map them |
| M-9 | `package.json`, `.github/workflows/build.yml` | **Nothing checks pushes or pull requests.** CI runs only by hand or on tags, and never runs `typecheck`. There's no `engines` field for Node ≥ 22.12 and no linter, yet `eslint-disable` comments are in the code. `npm audit` reports 7 issues, all in the build chain (`cross-spawn` critical via electron-builder; `minimatch` moderate). | Add a `ci.yml` (Node 22, `npm ci`, `npm test`, `npm run typecheck`) on push and PR; add `"engines": {"node": ">=22.12"}`; update electron-builder |

## 3. Low

| Id | Where | Problem |
| --- | --- | --- |
| L-1 | `settings.ts:50, 72` | Only types are checked, not allowed values. A hand-edited `"theme": "x"` reaches `nativeTheme.themeSource` (which throws), and a `null` update throws. The colour picker writes `settings.json` synchronously on every drag event. |
| L-2 | `github.ts:147`, `local.ts:39, 49` | Files dropped by the 25 MB total cap get no warning. "Only the first 1500" shows when a repo has exactly 1,500 files. |
| L-3 | `github.ts:137` vs `local.ts:29` | Local folders skip every dot-folder, but zips don't (`.github/scripts/x.py` is mapped). Both skip real packages named `build`, `env` or `dist`. *Confirmed* |
| L-4 | `pipeline.ts:46-58`, `parser/python.ts:9-20` | Parsing runs on the main process and yields only every 50 files, so big files can freeze IPC. If `getParser` fails once, the failure is cached forever. |
| L-5 | `ai.ts:73-88` | `userData/ai-cache` is never cleaned up. |
| L-6 | `CodeViewer.tsx:34-43` | Each line is highlighted on its own, so docstrings and multi-line strings get the wrong colours. A 1 MB file renders every line, with no virtualization. |
| L-7 | `layout/client.ts:54-66` | Layout requests that are replaced still run in full in the worker, so fast clicking on big repos queues up ELK runs. |
| L-8 | `positions.ts:42`, `App.tsx:339` | Saved positions are keyed by `owner/name@HEAD` with order-based block ids, so they drift when the code changes. "N boxes moved" counts boxes that no longer exist. Old repo keys are never pruned. |
| L-9 | `flow.ts:113` | AI feature chains are sorted by id string, so line `10` sorts before line `9`. This is cosmetic. |
| L-10 | `index.ts:27` | The window icon path `../../build/icon.png` isn't in the packaged files (`build.files` is `out/**`), so packaged Windows and Linux windows have no icon. *Plausible* |
| L-11 | `App.tsx:65-72` | `updateSettings` has no error handling. A failed save becomes an unhandled rejection and the screen keeps the optimistic value. |
| L-12 | `route.ts:216-243` | `astar` allocates its grid arrays before the `N > 250000` cap is checked. |

## 4. Dead code

| Id | Where | What |
| --- | --- | --- |
| D-1 | `layout/route.ts:445` | `midPoint` is exported and never used |
| D-2 | `lib/graph.ts:55` | `fileIdOf` is never used |
| D-3 | `links/resolve.ts:16, 43` | `unresolvedImports` is counted and returned, but no caller reads it |
| D-4 | `lib/search.ts:105, 136` | The `graph` parameter is unused (`void graph`) |
| D-5 | `layout/flow.ts:272` | `export { titleOf }` re-export, never imported from here |
| D-6 | `CodeViewer.tsx:21` | `item.kind === 'file' ? item.file.id : item.file.id`: both branches are the same |
| D-7 | `App.tsx:66`, `Diagram.tsx:329` | `eslint-disable` comments, but there is no ESLint in the project |

Per the rules for this work, dead code is only listed here. Removing it is a separate, opt-in task in the plan.

## 5. Tech debt

| Id | What |
| --- | --- |
| T-1 | `countBlocks` (parser, leaves branches out) and `blockCount` (renderer, counts branches) have nearly the same name but count differently, so the stats and the box badges disagree. |
| T-2 | `App.tsx` holds about 25 pieces of state and every handler. It works, but it's the file most likely to break when features are added. |
| T-3 | `LIMITS` and `SKIP_DIRS` live in `github.ts` but are shared with `local.ts`. They belong in their own `repo/limits.ts`. |
| T-4 | No lint or format setup, and no CI on push or pull requests (see M-9). |
| T-5 | `getSettings()` reads `settings.json` from disk on every call (it's called on every save and every AI run). |

## 6. Test coverage

Measured with `vitest --coverage` (v8, run with a temporary `--no-save` install of `@vitest/coverage-v8`, so
`package.json` is unchanged):

| Area | Lines covered |
| --- | --- |
| `main/parser/python.ts` | 94 % |
| `main/links/resolve.ts` | 85 % (only through the 4-file sample) |
| `main/pipeline.ts` | 76 % (`mapRepo` untested) |
| `renderer/layout/compute.ts` | 100 % |
| `renderer/layout/route.ts` | 83 % |
| `renderer/lib/steps.ts` | 82 % |
| `renderer/lib/graph.ts` | 67 % |
| `main/repo/github.ts` | 24 % (only `parseGitHubUrl`) |
| `main/repo/local.ts`, `main/ai.ts`, `main/settings.ts`, `main/index.ts` | **0 %** |
| `renderer/layout/positions.ts`, `flow.ts`, `client.ts` | **0 %** |
| `renderer/lib/search.ts` | **0 %** |
| `renderer/components/*`, `App.tsx` | **0 %** |
| **Total** | **38.9 % lines, 26.9 % branches** |

### Areas that need "lock in current behaviour" tests before anything is fixed

These pin **today's** behaviour, including the parts we are about to change, so every fix shows up as a deliberate,
visible test change and nothing else moves by accident. They are Tasks 1-8 of the plan.

1. **`extractPythonFiles` / `downloadZip`:** the 1 MB per-file limit with its note, the 1,500-file cap, the 25 MB total,
   the 60 MB download stop (both from `content-length` and while streaming), `SKIP_DIRS`, `..` paths, the top-folder
   strip, 404 vs other HTTP errors, and a fetch that throws.
2. **`readPythonFolder`:** the same limits, symlinks skipped, dot-folders skipped, paths use `/`.
3. **`resolveLinks` on its own:** relative imports at levels 1 and 2, `import a.b.c` dotted calls, aliases, `from x import *`,
   re-export through `__init__`, `self`/`cls`/`Class.m`, `Class()` → `__init__`, no link for `obj.method()`, and the
   current stdlib suffix behaviour (H-2).
4. **`parseGitHubUrl` / `zipUrl`:** `www.`, `git+`, query and `#` stripped, branch with slashes, bad characters, empty input.
5. **`settings.ts`:** with `electron` mocked, cover encryption on and off, the env-var key, `reset` keeping the key,
   wrong-type values ignored, and the current acceptance of wrong enum values (L-1).
6. **`AiRunner`:** with a fake client, cover ref→id mapping, unknown refs dropped, cache hit with no second call,
   `AuthenticationError` stopping the run, `friendlyError` messages, and the current cancel behaviour (M-1).
7. **Renderer pure logic:** `applyMoves` (clamping, parent growth, absolute positions), `loadMoves`/`saveMoves` keying,
   `collectLinks` (lifting to visible parents, merging with counts, toggles, feature chains), `buildFlow` emphasis and
   dimming, `search` scoring, `chainOf`/`revealIn`/`expandedForLevel`, `findEntryPoint` order.
8. **IPC handlers:** they can't be tested while they sit inside `index.ts`. The plan moves their logic into a small
   Electron-free `session.ts` (new code, so test-first) before fixing H-1, H-3 and M-4.

Components and `App.tsx` are left without unit tests for now. They're best covered by a Playwright `_electron` smoke
test (load the sample folder, open Blocks, search, step), which the plan adds once the lock-in tests are in place.

## 7. Considered and set aside

- **AI note and feature quality, prompt wording:** these depend on the model, and there's no quality bar.
- **Model ids and the `server-side-fallback` beta:** they type-check against SDK 1.13. Whether the API accepts them can't be
  checked offline (HANDOFF already lists "test with a real key").
- **Colours, visual design and the legend:** brand decisions, covered by `brand/BRAND.md`.
- **Non-UTF-8 and Python 2 files:** they decode with replacement characters, which is acceptable.
- **No link for methods inherited from a base class:** a missing certain link doesn't break "solid = certain".
- **Step-through caps (400 steps, depth 4):** a sensible guard.
- **Mac signing and notarization:** a distribution decision, already in HANDOFF.
- **Saved key vs `ANTHROPIC_API_KEY` order:** product policy, and the current order is reasonable.
