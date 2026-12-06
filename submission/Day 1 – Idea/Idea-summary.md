# Foothold: idea summary

Foothold is a desktop app for Windows and Mac. It turns a Python project into a map of boxes you can open and follow.

## The problem

Opening an unfamiliar Python project means reading file after file, line by line, to learn how the parts connect.
This is slow. For people who are new to code, it is also scary.

## The people

People who can judge code but find reading every line slow. This includes beginners who are afraid of real code,
and people who understand concepts but are not strong in a programming language.

## From → To

From reading 15 unfamiliar files line by line → To seeing how they connect on one map before reading a single line.

(Example: the test repo `pallets/itsdangerous` has 15 Python files and 114 functions. Foothold shows them as one map.)

## First version

A desktop app that:

1. Opens a public GitHub repo by its link, or a folder on your computer. Python files only.
2. Reads the code with Tree-sitter and splits it into boxes: files, functions, and the steps inside each function.
3. Draws solid lines for imports (thick) and function calls (thin). These are found by the parser, so they are certain.
4. Lets you click a box to see its code, search, and step through the code in run order.
5. Optional, with a Claude API key: a short name and a plain-English note for every box, and dashed "AI-guessed"
   lines that group functions into features.

It never runs the code it shows.

## We succeeded if…

These are targets. Where they could be checked on 6 Dec 2026, the measured result is in brackets.

- A ~15-file repo is mapped in **under 10 seconds**.
  [Measured: `pallets/itsdangerous`, 15 files, about 1.0 s from pressing → to a finished map, 3 runs, read from a local zip so the download is not included.]
- A first-time user finds where a function is called **within 2 minutes**, using search and links.
  [Not measured yet.]
- **Every** solid link matches a real import or call in the code (spot-check 10 links).
  [Checked: 10 of 10 links in `pallets/itsdangerous` (5 imports, 5 calls) match a line in the code.]
- Claude explains **every file** in a repo under 20 files.
  [Not checked with a real API key. In test mode, 13 of 15 files in `pallets/itsdangerous` were explained. The other 2
  are `__init__.py` files with only imports, which Foothold does not send to Claude.]

## What could break it

- **Calls on variables get no line.** `store.add()` has no solid link, because knowing what `store` is would mean
  running the code. The map can look less connected than the code really is.
- **AI notes can be wrong.** They are marked with a dashed "AI" tag, but a beginner may still trust them too much.
- **Python only.** Any other language shows nothing.
- **Step-through follows the text.** It cannot know which branch of an `if` would really run.
- **Unsigned app.** Windows and macOS warn on first launch, which can scare off a beginner.
- **Big repos.** The Blocks level on a repo with thousands of blocks takes a second or two to lay out.
- **Claude costs money.** The notes need the user's own API key with credit. The map itself works without one.

---

**Sources:** `README.md` (intro, What it does, Limits), `brand/BRAND.md` (Story, Who it is for),
`HANDOFF.md` (Known issues), `docs/requirements.md` (section 1), `src/main/ai.ts` (which files go to Claude).
Measurements: real app run by Playwright, and a link check against the source, 6 Dec 2026.
