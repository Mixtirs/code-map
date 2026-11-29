# Foothold

**Foothold turns a Python project into a map of boxes you can open and follow, so beginners who are afraid of real code
can see how it fits together before they read a single line.**

(The project was called "Code Map" while we built it. Brand notes: [brand/BRAND.md](brand/BRAND.md).)

A desktop app (Windows and Mac) that turns a Python project, from GitHub or from your own computer,
into an interactive diagram, so you can see how the code fits together without reading every line.

Built for the Nmkkn AI Hackathon (Nov–Dec 2026). To install and run it, see [Installation](#installation). For status and known issues, see [HANDOFF.md](HANDOFF.md).

## Installation

### 1. Requirements

- **[Node.js](https://nodejs.org) 22.12 or newer** (the LTS version is fine). npm comes with it.
- **[Git](https://git-scm.com/downloads)**
- **Mac only: Xcode Command Line Tools**, needed to build the Mac app:

  ```bash
  xcode-select --install
  ```

Check that everything is there (same on Mac, Linux and Windows):

```bash
node -v
git --version
```

`node -v` should print `v22.12.0` or higher.

### 2. Download

```bash
git clone https://github.com/Mixtirs/code-map.git
cd code-map
```

### 3. Install

```bash
npm install
```

This takes a minute or two the first time, and it also downloads Electron.

### 4. Run

```bash
npm run dev
```

The Foothold window opens. To try it, paste this repo into the box and press **→**:

```
https://github.com/pallets/itsdangerous
```

You should see 15 files and 114 functions. You can also press **Open a folder on this computer** and pick any Python project.
To stop the app, close the window or press `Ctrl+C` in the terminal.

### 5. Build the desktop app

Build each app on its own system: the Mac app on a Mac, the Windows app on Windows.

**Mac** (Terminal):

```bash
npm run dist:mac
```

The files appear in the `release` folder: a `.dmg` (such as `release/Foothold-0.1.0-arm64.dmg`) and a `.zip`.
Open the `.dmg` and drag **Foothold** to **Applications**.

The app isn't signed, so the first time you open it:

1. In **Applications**, right-click **Foothold** and choose **Open**.
2. Click **Open** again in the warning.

If macOS says the app "is damaged and can't be opened", run this once, then open it again:

```bash
xattr -cr "/Applications/Foothold.app"
```

**Windows** (PowerShell):

```powershell
npm run dist:win
```

The files appear in the `release` folder:

- `release\Foothold Setup 0.1.0.exe`: the installer (adds a desktop and Start menu shortcut)
- `release\Foothold 0.1.0.exe`: the portable version (runs without installing)

The app isn't signed, so the first time Windows may show "Windows protected your PC".
Click **More info**, then **Run anyway**.

**No Mac or Windows computer?** GitHub can build both: open the repo on GitHub, then **Actions**, **Build apps**,
**Run workflow**. After about 10 minutes, the run page has two downloads at the bottom: `code-map-mac` and `code-map-windows`.

### 6. Updating

Inside the `code-map` folder:

```bash
git pull
npm install
```

Then `npm run dev` runs the new version. To rebuild the desktop app cleanly, delete the old build folders first:

**Mac / Linux:**

```bash
rm -rf out release
npm run dist:mac
```

**Windows (PowerShell):**

```powershell
Remove-Item -Recurse -Force out, release -ErrorAction SilentlyContinue
npm run dist:win
```

Before installing the new build, quit Foothold. On Mac, also eject any old **Foothold** disk in Finder and
replace the app in **Applications**.

### 7. Claude API key (optional)

Without a key you still get the full map. With one, Claude writes a short name for every block, hover notes and the
dashed "AI-guessed" links.

1. Create a key at [console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys)
   (it starts with `sk-ant-`). Your account needs some credit.
2. In Foothold, click the **gear icon** (Settings) at the top of the side panel.
3. Choose the **Claude** section, paste the key into **Claude API key**, and press **Save key**.
4. Close Settings and press **Explain with Claude**.

The key is stored encrypted on your computer only. Tip: pick **Haiku** under **Model** while testing, because it costs the least.

### 8. Troubleshooting

**`Error: Electron uninstall` when you run `npm run dev`**

Electron's program didn't finish downloading during `npm install`. Run its installer again
(same on Mac, Linux and Windows):

```bash
node node_modules/electron/install.js
```

If it still fails on a Mac, write the missing `path.txt` file by hand:

```bash
printf "Electron.app/Contents/MacOS/Electron" > node_modules/electron/path.txt
```

On Windows (PowerShell), the same fix is:

```powershell
Set-Content -NoNewline node_modules\electron\path.txt "electron.exe"
```

**The built app still shows the old design**

The build reused old files. Do the clean rebuild from [step 6](#6-updating) (delete `out` and `release`, then build again),
quit the old app, and install the new one.

### Other commands

| Command | What it does |
| --- | --- |
| `npm test` | Runs the parser and layout tests |
| `npm run typecheck` | Checks the TypeScript for mistakes |

## What it does

- **Open code:** paste a public GitHub repo URL (the app downloads GitHub's zip, no git needed), or press
  **Open a folder on this computer**. Only `.py` files are read. **The code is never run.**
- **Blocks:** Tree-sitter reads each file and splits every function into blocks, one per step.
  Neighbouring simple lines become one block; `if` / `for` / `while` / `try` / `with` / `match` become a block you can open (▸).
  Each block type has its own colour, shown in the legend.
- **Hard links** (solid lines), found by the parser: blue when a file imports another file, amber when a block calls a function in this repo.
- **Claude notes** (needs an API key in Settings): press **Explain with Claude** to get a short name for every block,
  a one-line note on every function and block (rest the mouse on a box to see it), and feature groups drawn as
  **dashed "AI-guessed" links**. Notes are cached, so a second look at the same code is free.
- **Click to code:** click a box to see its lines in the side panel, highlighted.
- **Zoom levels:** Files, Functions or Blocks. Labels stay readable at every zoom.
- **Search** (Ctrl+F): find a file, function or step and jump to it.
- **Step through:** walks the code in run order from the entry point, going into functions it calls. Use ← and → keys. Nothing is executed; it follows the code's text.
- Dark and light themes, a resizable side panel and a short first-run hint.

## How it's organised

```
src/
  main/            Node side of Electron (file and network access)
    repo/          GitHub URL parsing + zip download, local folder reading
    parser/        Tree-sitter → functions and blocks
    links/         imports + calls → hard links
    ai.ts          Claude calls: block names, notes, feature groups (cached on disk)
    settings.ts    API key (encrypted with the OS keychain), model, theme
    pipeline.ts    the whole flow: source files → graph
  preload/         the safe bridge the screen uses to ask the Node side for things
  renderer/        the screen (React + React Flow)
    src/components side panel, diagram, boxes, hover card, code viewer, settings, legend
    src/layout     positions boxes in a web worker (ELK arranges files, blocks are stacked in run order)
    src/lib        graph index, search, step-through order
  shared/types.ts  the data shapes both sides agree on
resources/         Tree-sitter WebAssembly files (Python grammar)
build/icon.png     app icon
samples/           a tiny to-do app used by the tests
tests/             parser and layout tests
```

## Limits (on purpose)

- Python only. Zips over 60 MB, single files over 1 MB and folders like `venv/` or `site-packages/` are skipped.
- A call on a variable (`store.add()`) gets no solid link, because knowing what `store` is would mean running the code.
  Claude's dashed links help fill that gap, and they are always marked as guesses.
