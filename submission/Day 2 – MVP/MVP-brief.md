# Foothold: MVP brief

## 1. Basics

| | |
| --- | --- |
| **Problem** | Learning how an unfamiliar Python project fits together means reading every file line by line. That is slow, and scary for beginners. |
| **Idea** | A desktop app that turns a Python project into a map of boxes (files, functions, steps) with lines between them, so you see the shape before you read the code. |
| **User** | People who can judge code but find reading every line slow, including beginners who are afraid of real code. |
| **Goal** | See how a Python project fits together before reading a single line, without ever running the code. |
| **Platform** | Desktop app for Windows (installer and portable `.exe`) and Mac (`.dmg`). Built with Electron. |

## 2. Features

**Must-have (built)**

- Open a public GitHub repo by link, or a folder on this computer. Only `.py` files are read. The code is never run.
- Split every function into blocks, one per step. `if` / `for` / `while` / `try` / `with` / `match` become blocks you can open (▸).
- Solid links found by the parser: imports (thick line) and function calls (thin line).
- Three zoom levels: Files, Functions, Blocks.
- Click a box to see its code in the side panel, with its lines highlighted.

**Nice-to-have (built)**

- "Explain with Claude" (needs the user's API key): a short name for every block, a hover note on every box,
  and dashed "AI-guessed" links that group functions into features. Notes are cached.
- Search (Ctrl+F) and jump to a file, function or step.
- Step through the code in run order (← and → keys). Nothing is executed.
- Drag boxes (positions saved per repo), links routed around boxes.
- Dark and light themes, Settings (Appearance, Map, Motion, Claude), first-run tip.

**Not now**

- Languages other than Python (JavaScript would need a new parser file).
- Export the map as an image.
- Remember the last opened repo.
- Private GitHub repos (only public zip downloads are used).
- Signed installers (needs paid certificates).

## 3. Flow

1. Open Foothold. The start screen shows three numbered steps.
2. Paste a GitHub link and press →, or press **Open a folder on this computer**. (Or **Try an example repo**.)
3. The map appears at the Functions level. A one-time tip explains clicking, ▸ and hovering.
4. Rest the mouse on a box to read its hover card. Click a box to see its code.
5. Switch zoom level, search, or press **Start from …** to step through the code in order.
6. Optional: add an API key in Settings and press **Explain with Claude** for names, notes and AI-guessed features.

## 4. Screens

All screens are in [Foothold-screens.pdf](Foothold-screens.pdf) (20 pages).

| Screen | What is on it |
| --- | --- |
| Start screen | Logo, "See how a Python project fits together", 3 numbered steps, **Try an example repo**, **Open a folder** |
| Side panel | Open code, repo name and counts, Search, Zoom level, Links toggles, Claude notes, Step through |
| Map | Boxes for files, functions and blocks, lines between them, legend, minimap, zoom and fit buttons |
| Hover card | Kind, lines, signature, AI note, how many places call it, "Click to see the code" |
| Code panel | The file's code, highlighted, with the box's lines marked |
| Settings | Appearance, Map, Motion, Claude sections; Reset to defaults |

## 5. States

| State | What the user sees |
| --- | --- |
| **Empty** | Start screen with three numbered steps and one Lavender button (**Try an example repo**). Side panel says "Only .py files are read. The code is never run." |
| **Loading** | Download progress, then "Laying out…" while the map is placed. |
| **Done** | The map, a line like "15 files · 114 functions", and the one-time tip. After Claude: "Explained 13 files and found 2 features." |
| **Edge: not a GitHub link** | "That does not look like a GitHub repo URL" with an example of a good link. |
| **Edge: repo not found** | "GitHub says … was not found. It may be private or misspelled." |
| **Edge: no API key** | The full map still works. The panel and hover cards say how to add a key. |
| **Edge: bad key, no credit, rate limit, no internet** | A plain message with the reason, in the Claude notes section. |
| **Edge: syntax error in a file** | The file still loads, with a "!" badge ("Some syntax was not understood"). |
| **Edge: too big** | Zips over 60 MB, files over 1 MB and folders like `venv/` are skipped. |

## 6. Feel

Calm, quiet and patient. A muted Slate background that can sit behind a busy diagram for an hour.
One accent colour (Lavender), used only where the eye should go next. No gradients, glows or sparkles.
Text written like a patient friend: "Click a box to see its code." See the Day 3 brand files.

## 7. Data

- **In:** Python source files from a GitHub zip (downloaded in memory) or a local folder. Nothing is written to disk.
- **Made by the app:** a graph of files → functions → blocks, plus links (import, call). Shape: `RepoGraph` in `src/shared/types.ts`.
- **Made by Claude (optional):** block names, notes, function summaries and feature groups. Cached on the user's computer, keyed by a hash of the code and the model.
- **Stored on the user's computer:** settings, the API key (encrypted with the system keychain), moved box positions.
- **Sent out:** source code goes to Anthropic only when the user presses **Explain with Claude**.

## 8. Success criteria

| Criterion | Target | Status |
| --- | --- | --- |
| Find where a function is called, never having seen the repo | within 2 minutes | **PROPOSED – Nawaf to confirm** |
| From opening the app to a full map of a ~15-file repo | under 1 minute | **PROPOSED – Nawaf to confirm** |
| Test users who can say what the repo does after 5 minutes on the map | 3 of 5 | **PROPOSED – Nawaf to confirm** |
| `psf/requests` (37 files, ~2,150 blocks) loads | about 1.5 s | Measured (cloud test, 24 Nov) |
| Every button, toggle and link works | 26 of 26 checks pass | Measured (automated run, 26 Nov) |
| The app never runs the mapped code | always | Met: only Tree-sitter reads it |

---

**Sources:** `README.md`, `HANDOFF.md` (What's left, Known issues), `brand/BRAND.md` (Final check, Rules of thumb),
`brand/brand-guide.src.html`, `src/shared/types.ts`, `src/renderer/src/components/SidePanel.tsx`,
`docs/requirements.md` and `docs/design.md` on branch `workflow-baseline`. Screens captured from the app on 6 Dec 2026.
