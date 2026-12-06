# Foothold: the app

## Links

| What | Link |
| --- | --- |
| **Live link** (download page for Mac and Windows) | https://github.com/Mixtirs/code-map/releases/tag/v1.0.0 |
| Source code (GitHub) | https://github.com/Mixtirs/code-map |
| Clickable prototype of the screens | https://claude.ai/artifact/4ntQVNhRTM4rfbRTFFEB14 |
| Brand guide | https://claude.ai/artifact/Uw2KGNSf6JZ8rPmdRhCnVS |
| AI agent | None. An "Ask Foothold" agent was not built. |

Foothold is a desktop app, not a website, so its live link is the release page: anyone can download it there and
run it on Windows or Mac. The Mac `.dmg` is universal, so it runs on both Intel and Apple Silicon Macs.

The installers in release v1.0.0 are built from `main` by the repo's **Build apps** GitHub workflow, which attaches
them to the release. `main` includes the bug fixes from the code review: Claude notes from an earlier repo no longer
show on a new one, standard-library imports no longer draw false links, the Claude panel no longer gets stuck after a
failed load, one damaged zip entry no longer fails the whole repo, and Stop now stops requests already in flight.
All 110 tests and the type check pass.

## Install

**Mac**

1. Download `Foothold-1.0.0-universal.dmg` from the release page.
2. Open it and drag **Foothold** to **Applications**.
3. Open **Foothold** from Applications. The app isn't signed, so macOS says it can't check it for malware. Click **Done**
   (not **Move to Bin**).
4. Open **System Settings** → **Privacy & Security**, scroll down to the line about Foothold, and click **Open Anyway**.
   Enter your password, then click **Open Anyway** again. You only do this once.
5. If there is no **Open Anyway** button, or macOS says the app "is damaged and can't be opened", run this once in
   Terminal, then open the app again:
   `xattr -dr com.apple.quarantine /Applications/Foothold.app`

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

---

**Sources:** `README.md` (Installation), `HANDOFF.md` (Known issues, First things to check), `.github/workflows/build.yml`,
`brand/BRAND.md`, `docs/review.md`, git history of `main`.
