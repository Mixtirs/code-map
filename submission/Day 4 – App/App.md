# Foothold: the app

## Links

| What | Link |
| --- | --- |
| Source code (GitHub) | https://github.com/Mixtirs/code-map |
| Download (Mac and Windows installers) | https://github.com/Mixtirs/code-map/releases/tag/v1.0.0 |
| Brand guide | https://claude.ai/artifact/Uw2KGNSf6JZ8rPmdRhCnVS |
| AI agent | None. An "Ask Foothold" agent was not built. |

The installers in release v1.0.0 were built by the repo's **Build apps** GitHub workflow from the same app code as
`main` (commit `ee28313`). The release tag also holds this `submission/` folder and a small workflow change that attaches
the installers to the release. No app code under `src/` changed.

## Install

**Mac**

1. Download the `.dmg` from the release page.
2. Open it and drag **Foothold** to **Applications**.
3. The app isn't signed. The first time, right-click **Foothold** in Applications, choose **Open**, then **Open** again.
4. If macOS says the app "is damaged and can't be opened", run this once in Terminal, then open it again:
   `xattr -cr "/Applications/Foothold.app"`

**Windows**

1. Download the `Setup` `.exe` (installer) or the other `.exe` (portable, runs without installing).
2. The app isn't signed, so Windows may show "Windows protected your PC". Click **More info**, then **Run anyway**.

**Try it:** paste `https://github.com/pallets/itsdangerous` and press →. You should see 15 files and 114 functions.

**Optional:** for Claude notes, open Settings (gear icon) → Claude, paste an Anthropic API key and press **Save key**,
then press **Explain with Claude**.

## PRD used

[../Day 2 – MVP/PRD.md](../Day%202%20–%20MVP/PRD.md)

## Screenshots

Captured from the real app on 6 Dec 2026, with the example repo `pallets/itsdangerous`. All 20 screens are in
[../Day 2 – MVP/Foothold-screens.pdf](../Day%202%20–%20MVP/Foothold-screens.pdf).

| File | Shows |
| --- | --- |
| [1-start-screen-light.jpg](screenshots/1-start-screen-light.jpg) | Start screen, light theme |
| [2-map-dark.jpg](screenshots/2-map-dark.jpg) | The map at the Functions level, dark theme |
| [3-hover-note-dark.jpg](screenshots/3-hover-note-dark.jpg) | Hover note on `Signer.sign` |
| [4-code-panel.jpg](screenshots/4-code-panel.jpg) | A selected box, its code and its links |
| [5-step-through.jpg](screenshots/5-step-through.jpg) | Step through |
| [6-settings.jpg](screenshots/6-settings.jpg) | Settings, Appearance section |

**Note:** the Claude notes in these screenshots are the app's built-in test notes ("Fake summary…"), because no real
API key was available where they were taken. With a real key the same places show Claude's plain-English notes.

## Known limits

- Not yet tested on a clean computer from the installer: real GitHub download and a real Claude API key
  (the cloud test machine can do neither).
- Unsigned app: Windows and macOS warn on first launch.
- Python only.
- The bug fixes on branch `workflow-baseline` (AI notes from an old repo showing on a new one, false links from
  standard-library imports, a stuck Claude panel after a failed load, one bad zip entry failing a repo, Stop not stopping
  requests in flight) are **not** in this release, because that branch is not merged into `main`.

---

**Sources:** `README.md` (Installation), `HANDOFF.md` (Known issues, First things to check), `.github/workflows/build.yml`,
`brand/BRAND.md`, `docs/review.md` on branch `workflow-baseline`.
