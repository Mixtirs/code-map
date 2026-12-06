# Foothold: PRD

## 1. Problem

To understand an unfamiliar Python project, you have to read it file by file, line by line, and hold the connections
in your head. This is slow. For beginners it is also scary, so many stop before they start.

## 2. Target user

People who can judge code but find reading every line slow: they understand concepts and can tell good structure
from bad, but they are not strong in a programming language. One segment, not "everyone who codes".

## 3. Goal and success metric

**Goal:** let this user see how a Python project fits together before they read a single line, without running the code.

**Success metrics (targets):**

- A ~15-file repo is mapped in **under 10 seconds**. (Measured: about 1.0 s for `pallets/itsdangerous`, 15 files.)
- A first-time user finds where a function is called **within 2 minutes**, using search and links. (Not measured yet.)
- **Every** solid link matches a real import or call in the code, spot-checking 10 links. (Checked: 10 of 10.)
- Claude explains **every file** in a repo under 20 files. (Not checked with a real API key.)

## 4. Core features (3)

1. **Map any Python project.** Paste a public GitHub link or open a local folder. Files, functions and the steps inside
   each function become boxes. Imports (thick lines) and calls (thin lines) are drawn from the parser, so they are certain.
2. **Look closer without reading everything.** Three zoom levels (Files, Functions, Blocks), a hover card on every box,
   click a box to see its highlighted code, search (Ctrl+F), and step through the code in run order.
3. **Plain-English notes from Claude (optional).** With the user's API key: a short name and note for every box, and
   dashed "AI-guessed" links that group functions into features. Everything from Claude wears a dashed "AI" tag.

## 5. User flow

1. Open Foothold and paste a GitHub link (or open a folder, or press **Try an example repo**).
2. See the map at the Functions level, with a one-time tip.
3. Rest the mouse on a box to read what it is and how many places call it.
4. Click the box to see its code and its links, highlighted on the map.
5. Press **Start from …** to step through the code in run order.
6. Optional: press **Explain with Claude** for names, notes and feature groups.

## 6. Out of scope

- Running, importing or debugging the user's code. Never.
- Languages other than Python.
- Private GitHub repos.
- Exporting the map as an image.
- Editing code inside Foothold.
- Signed installers.
- A chat agent ("Ask Foothold") was not built.

## 7. Tech and constraints

- **Stack:** Electron 45, React 18, TypeScript, React Flow (`@xyflow/react`) for the map, ELK (`elkjs`) for layout,
  `web-tree-sitter` (Python grammar, WebAssembly) for parsing, Anthropic SDK for Claude, electron-builder for installers.
- **Safety:** the code is never executed. The screen runs sandboxed and reaches files and network only through 10
  fixed calls. The API key is encrypted with the system keychain.
- **Limits:** Python only; zips over 60 MB, files over 1 MB, more than 1,500 files and folders like `venv/` are skipped.
- **Links:** a call on a variable (`store.add()`) gets no solid link, because that would need running the code.
- **Cost:** Claude notes need the user's own API key with credit. The map works without one.
- **Platforms:** Windows and Mac installers are built by the GitHub "Build apps" workflow. They are unsigned, so
  both systems warn on first launch.

---

**Sources:** `README.md`, `HANDOFF.md`, `brand/BRAND.md`, `package.json`, `src/renderer/src/components/FirstRun.tsx`,
`.github/workflows/build.yml`, `docs/requirements.md`, `docs/design.md`. Measurements from the app on 6 Dec 2026 (see the MVP brief).
