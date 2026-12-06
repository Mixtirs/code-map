# Foothold: branding system

| What | Link |
| --- | --- |
| Identity site (the full brand guide, one page) | https://claude.ai/artifact/Uw2KGNSf6JZ8rPmdRhCnVS |
| Clickable prototype: all 20 app screens in the Foothold identity | https://claude.ai/artifact/4ntQVNhRTM4rfbRTFFEB14 |
Every section below has an image in [images/](images/), taken from the guide's source file.

## 1. Brand story

**Name.** A foothold is the first safe place to put your foot when you climb. The app is that first safe step into a
codebase: you stand on the map before you climb into the lines. (The app was called "Code Map" while it was built.)

**One sentence.**

> Foothold turns a Python project into a map of boxes you can open and follow, so beginners who are afraid of real code
> can see how it fits together before they read a single line.

**Who it is for:** people who are new to code, or who can judge code but find reading every line slow and scary.
**What it never does:** run the code it shows you.

## 2. Mood board

Image: [images/01-moodboard.png](images/01-moodboard.png)

What was taken from the reference (a slate desktop with flat code windows and one lavender accent):

- A muted slate ground, calm enough to sit behind a busy diagram for an hour.
- One flat lavender, used only where your eye should go next.
- Flat cards with small corners and a soft shadow. No borders fighting each other.
- Monospace for code and for headings, so the app speaks the same language as the code it maps.

Left out on purpose: the wallpaper, the ASCII art, the layout and the extra pastel swatches.

**Gap:** the reference picture itself is not in the repo (it was left out of the source file), so it shows as a broken
image in `01-moodboard.png`. It is in the published brand guide.

## 3. Colours (exactly 4)

Image: [images/02-colours.png](images/02-colours.png)

| Colour | HEX | Dark theme | Light theme |
| --- | --- | --- | --- |
| Slate | `#2B3040` | background | text |
| Mist | `#E9EBF2` | text | background |
| Steel | `#7A8297` | secondary: lines, icons, labels | same |
| Lavender | `#A396E6` | the one accent: action, selection, AI | same |

Every other shade is a mix of two of these four (for example, a card is 92% Slate and 8% Mist), so no new colour appears.

Contrast: text (Mist on Slate) 11.0 : 1. Slate text on Lavender 5.0 : 1. Steel 3.3 : 1, so it is used for lines and icons only.

## 4. Fonts and size scale

Image: [images/03-type.png](images/03-type.png)

| Font | Used for |
| --- | --- |
| **IBM Plex Mono** | headings, code, function names, labels, numbers, the logo |
| **IBM Plex Sans** | every sentence a person reads: notes, help, buttons |

Both are free (SIL Open Font License) and bundled inside the app.

| Size | Font | Example |
| --- | --- | --- |
| 28 px | Mono | "See the map first" (page title) |
| 17 px | Mono | "Settings" (section title) |
| 13 px | Sans | "Paste a public GitHub link, or open a folder on this computer." (body) |
| 11 px | Mono | "Zoom level" (label) |

## 5. Logo and icon

Images: [images/04-logo.png](images/04-logo.png), [images/app-icon-1024.png](images/app-icon-1024.png), [images/app-icon.svg](images/app-icon.svg)

- **Wordmark:** "foothold" in IBM Plex Mono SemiBold, lowercase. The two o's are two boxes on the map: one you have
  read (outline) and the next one to open (Lavender).
- **Icon:** the same idea: two boxes and the link between them, a step up from where you stand.
- Below 24 px, use the icon alone.

## 6. UI elements

Image: [images/05-ui.png](images/05-ui.png). These match the app's real styles.

- **Buttons:** one Lavender button per screen, for the main next step. Others are quiet.
- **Input:** focus shows a Lavender border. No glow ring.
- **Cards and hover card:** flat, small corners, soft shadow. AI text wears a small dashed **AI** tag.
- **Diagram blocks:** told apart by their icon, never by colour. All blocks wear Steel. Lavender marks only what you
  are looking at: the selected box (outline) and the current step (fill).
- **Links:** imports = thick line, calls = thin line, AI-guessed = dashed. Links of the selected box turn Lavender.

## 7. Mockups

- Brand guide mockup of the main map screen, dark theme: [images/06-mockup.png](images/06-mockup.png)
- Real app screens: [../Day 2 – MVP/Foothold-screens.pdf](../Day%202%20–%20MVP/Foothold-screens.pdf)
- The same screens as a clickable prototype: https://claude.ai/artifact/4ntQVNhRTM4rfbRTFFEB14

## 8. Social posts

Image: [images/07-social.png](images/07-social.png) (square, 1080 × 1080)

**Post:** "See the map before you read the code." A free desktop app for Python beginners. It never runs your code.
Button: "Map your first project →".

**Caption:**

> Opening a real codebase for the first time is scary. Foothold turns a Python project into boxes you can open and
> follow: files, functions, and the steps inside them. Rest your mouse on a box for a plain-English note. Click it to
> see the code.
>
> Built in 6 days at the Nmkkn AI Hackathon. Try it on your own project: github.com/Mixtirs/code-map

Only one social post exists in the repo.

## 9. Writing style

Image: [images/08-rules.png](images/08-rules.png)

- Write like a patient friend: "Click a box to see its code."
- Say what the button does. No slogans like "Unlock your potential".
- Every line says what to do ("Paste a public GitHub link…"). Errors say how to fix them.
- No icon on every heading. A word is enough.
- Lavender means "look here" or "do this next". One per view if you can.
- No gradients, glows or glass. Shadows stay soft and short.
- Tell things apart by shape, icon, thickness and dash before colour.

## How the brand was checked

- **Black-and-white review (26 Nov):** every screen checked in grayscale, both themes. Six fixes, for example block
  types got their own icons, and imports became thick lines and calls thin ones.
- **Anti-slop check (26 Nov):** removed heading icons, the "3 cards with icons" start screen, glows, and the ✨ AI icon.
- **Final check (26 Nov):** 26 automated clicks through every button and toggle, all passing after one fix.

---

**Sources:** `brand/BRAND.md`, `brand/brand-guide.src.html`, `brand/icon.svg`, `brand/icon.png`.
