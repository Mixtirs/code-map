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

These are targets, not results. Where a target could be checked on 6 Dec 2026, the measured number is next to it.

| Target | Measured |
| --- | --- |
| A ~15-file repo is mapped in under 10 seconds | About 1.0 s for `pallets/itsdangerous` (15 files, 114 functions), 3 runs in the real app, from a local zip (download not included). `psf/requests` (37 files): 1.4 to 2.0 s. |
| A first-time user finds where a function is called within 2 minutes, using search and links | Not measured yet |
| Every solid link matches a real import or call in the code (spot-check 10 links) | 10 of 10 match (`pallets/itsdangerous`: 5 imports, 5 calls) |
| Claude explains every file in a repo under 20 files | Not checked with a real API key. Test mode: 13 of 15 files; the other 2 are `__init__.py` files with only imports, which are not sent to Claude. |

Also always true: the app never runs the mapped code (only Tree-sitter reads it).

## What already exists, and what is different

A short look at the kinds of tools people use today (checked on the web, 6 Dec 2026; not a full market study).

| Kind of tool | What it gives you | What is missing for our user |
| --- | --- | --- |
| Call-graph generators (for example code2flow, pyan) | One picture of which function calls which | A command line to run, and a still image you cannot open, search or step through |
| AI chat about code | Answers to questions about the code | You must know what to ask, the shape of the project is never shown, and the answer may be wrong with no warning |
| Code editors (Go to definition, Find references) | Jump from one name to another | You see one file at a time and must already know where to look |

**Foothold's edge:**

1. One map of the whole project you can open box by box: files, functions and the steps inside them.
2. Certain and guessed links look different. Solid lines come from the parser; Claude's guesses are dashed and tagged **AI**.
3. A desktop app with an installer. No command line, and the code is never run.
4. Built for people who find reading every line slow, with notes written like a patient friend.

---

**Sources:** `README.md`, `HANDOFF.md` (What's left, Known issues), `brand/BRAND.md` (Final check, Rules of thumb),
`brand/brand-guide.src.html`, `src/shared/types.ts`, `src/renderer/src/components/SidePanel.tsx`,
`src/main/ai.ts`, `docs/requirements.md`, `docs/design.md`. Screens and measurements taken from the app on 6 Dec 2026.
