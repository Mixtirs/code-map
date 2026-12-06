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

- A person who has never seen the repo finds where a given function is called **within 2 minutes**.
  **PROPOSED – Nawaf to confirm**
- A first-time user gets from opening the app to a full map of a ~15-file repo **in under 1 minute**.
  **PROPOSED – Nawaf to confirm**
- **3 of 5** test users can say in their own words what the repo does after **5 minutes** on the map.
  **PROPOSED – Nawaf to confirm**

Measured so far (speed only, not with users): `psf/requests` (37 files, about 2,150 blocks) loads in about 1.5 seconds.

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
`HANDOFF.md` (Known issues), `docs/requirements.md` on branch `workflow-baseline` (section 1, NFR-2).
