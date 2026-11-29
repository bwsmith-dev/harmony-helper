# Harmony Helper — Phase 1 MVP Specification (`SPEC.md`)

## 0. Agent Onboarding & Existing Repository Audit

You are building on top of an existing Svelte repository started by a teammate. **Do not blindly scaffold a new project or blindly delete existing files.** Execute this audit first:

1. **Inspect the repo:** Read `package.json`, `svelte.config.*`, `vite.config.*`, `tsconfig.json`, `src/app.css` (or global styles), and all files under `src/`.
2. **Verify versions & runtime:**
   - Confirm **Svelte 5** (runes mode) and **Node 22+** (required by `@humanspeak/svelte-markdown`). If the repo is on Svelte 4 or missing Tailwind CSS v4, upgrade cleanly before writing feature code.
   - Check whether the repo is **SvelteKit** or plain **Vite + Svelte**. If SvelteKit, add `export const ssr = false;` in `src/routes/+layout.ts` so Web MIDI and Web Audio never execute server-side.
3. **Reuse vs. overwrite policy:**
   - **Keep:** Working project configuration, fonts, build scripts, and any clean teammate utilities that already satisfy this spec.
   - **Adapt or overwrite:** Placeholder routes, demo counters, conflicting CSS resets, or partial prototypes that fight the architecture below. Remove dead/orphaned prototype files so there is a single source of truth.
4. **Verify installed library types before coding:** Inspect the `.d.ts` files in `node_modules/` for `smplr`, `webmidi`, `tonal`, and `@humanspeak/svelte-markdown` after installing. In particular, confirm whether the installed `smplr` version uses factory instantiation (`SplendidGrandPiano(ctx)` + `await piano.ready`) or class instantiation (`new SplendidGrandPiano(ctx)` + `await piano.load`).

---

## 1. Product Goal & Scope

**Harmony Helper** is an interactive, read-only Markdown worksheet viewer for music harmony practice—think of a Jupyter Notebook where prose cells are interleaved with interactive 2-octave piano widgets instead of code cells.

A teacher (or later, an AI agent) authors a `.md` worksheet containing explanations and ```` ```chordbook ```` blocks. Students open the `.md` file in Harmony Helper and step through demonstrations (`tutor:`) and gated performance exercises (`user:`) using a physical MIDI keyboard or mouse/touch clicks.

### In Scope (Phase 1 MVP)
- Loading built-in `.md` worksheets and uploading local `.md` files.
- Rendering Markdown prose interleaved with interactive ```` ```chordbook ```` 2-octave (`C3–B4`) SVG keyboard cards.
- Web MIDI input (with `CC64` sustain pedal), optional MIDI output to external hardware, and built-in sampled piano audio (`smplr`).
- Unified mouse/touch click input (plus a Mouse Latch helper for testing chords without a MIDI controller).
- Live-configurable capture engine (`held` vs. `window` rolling debounce) for A/B testing feel.
- Single-active-widget routing and linear exercise completion tracking.
- Editorial print/notebook UI styling.

### Out of Scope (Phase 2 — Keep Boundaries Clean, Do Not Build Yet)
- Live LLM chat UI (`@ai-sdk/svelte`) or agent backend (Mastra).
- Live editing of worksheet Markdown cells.
- Pitch-class/inversion-agnostic matching or automatic octave-transposing voice leading.

> **Extensibility rule:** Decouple Markdown acquisition from rendering. `<WorksheetView>` must accept any Markdown string so Phase 2 can stream AI responses into the exact same viewer.

---

## 2. Tech Stack & Dependencies

Install only what is missing from `package.json`:

```bash
pnpm add webmidi smplr tonal @humanspeak/svelte-markdown marked
```

| Concern | Package / Approach | Notes |
|---|---|---|
| **Framework** | Svelte 5 + TypeScript (strict) | Use runes (`$state`, `$derived`, `$effect`, `$props`) and `SvelteSet` from `svelte/reactivity`. No legacy Svelte 4 stores (`writable`) or `$:` reactive statements. |
| **Styling** | Tailwind CSS v4 | Editorial print/notebook theme defined via CSS custom properties in `src/app.css`. Use `@tailwindcss/typography` (or scoped prose styles) for Markdown typography. |
| **Markdown** | `@humanspeak/svelte-markdown` + `marked` | Use `marked.lexer()` to split ```` ```chordbook ```` blocks deterministically (Section 5), and render all Markdown segments via `@humanspeak/svelte-markdown`. |
| **MIDI I/O** | `webmidi` (v3) | `WebMidi.enable()`, hot-plug `connected`/`disconnected` listeners, `noteon`, `noteoff`, `controlchange` (`CC64`), outbound `playNote`/`stopNote`. |
| **Audio Synth** | `smplr` | `SplendidGrandPiano` with `CacheStorage` for cached piano samples over HTTP. |
| **Music Theory** | `tonal` | `Chord.get()`, `Note.midi()`, `Note.fromMidi()`. |
| **Piano Widget** | Custom `Piano2Octave.svelte` | **Do not install third-party piano libraries.** Hand-roll a 24-key SVG keyboard (~80–120 lines). |

---

## 3. Project Layout

Target layout (adapt to `src/routes/+page.svelte` for SvelteKit or `src/App.svelte` for Vite SPA):

```text
src/
├── app.css                              # Theme tokens, Google Fonts / font stacks, editorial prose styles
├── lib/
│   ├── types.ts                         # Shared interfaces (ChordStep, ChordbookSpec, Segment, CaptureConfig)
│   ├── engine/
│   │   ├── music.ts                     # wrapMidi(), chordSymbolToMidi(), parseChordbookBlock(), segmentMarkdown()
│   │   ├── matcher.ts                   # Pure chord-matching functions (strict set equality, rolling window pruning)
│   │   ├── audio.ts                     # AudioContext manager, smplr SplendidGrandPiano, tutor sequence scheduler, MIDI-out bridge
│   │   ├── midi.svelte.ts               # Unified WebMIDI v3 + pointer input store, rawDown/sustained, dual capture engine
│   │   └── worksheet.svelte.ts          # Loaded markdown, parsed segments, activeIndex, completed SvelteSet, reset/upload
│   ├── components/
│   │   ├── TopBar.svelte                # Sticky toolbar: worksheet picker/upload, MIDI I/O, capture mode, live note readout
│   │   ├── WorksheetView.svelte         # Editorial document column, progress header, interleaved Markdown + ChordbookCards
│   │   ├── ChordbookCard.svelte         # Interactive exercise card (header, chord pills, tutor playback, user gating, error box)
│   │   └── Piano2Octave.svelte          # Custom 24-key SVG piano (C3–B4, 3 highlight states, pointer + latch input)
│   └── fixtures/
│       ├── index.ts                     # Registry of built-in sample worksheets
│       ├── ii-v-i.md                    # Default fixture: ii–V–I in C major
│       └── seventh-chords.md            # Secondary fixture: Cmaj7, C7, Cm7, Cm7b5 comparison
└── routes/ (or App.svelte)
    ├── +layout.ts                       # export const ssr = false; (SvelteKit only)
    ├── +layout.svelte                   # Imports app.css, sets page title
    └── +page.svelte                     # Mounts TopBar + WorksheetView + global cleanup listeners
```

Keep `music.ts` and `matcher.ts` **100% pure TypeScript** (zero Svelte/DOM imports) so they are trivially unit-testable with Vitest.

---

## 4. ```` ```chordbook ```` DSL Specification

### Grammar
Inside any fenced Markdown code block labeled `chordbook`:

```chordbook
title: The Classic ii–V–I Resolution
range: C3-B4
tempo: 84
tutor: Dm7 | G7
user: Cmaj7
```

### Directives
- `title:` *(optional)* Short heading displayed in the card header.
- `range:` *(optional, default `C3-B4`)* MVP always renders a 2-octave `C3–B4` window (MIDI `48–71`). Store `minMidi`/`maxMidi` on the parsed spec so alternate 2-octave windows are supported cleanly.
- `tempo:` *(optional, default `90` BPM)* Controls chord playback duration during `tutor:` demonstrations (e.g., 2 beats per chord).
- `tutor:` *(optional)* Pipe-separated (`|`) chord symbols played sequentially on clicking **Play Demo**. While each chord sounds, its notes highlight in **blue** on the keyboard and its pill highlights in the card header.
- `user:` *(optional)* Pipe-separated (`|`) chord symbols the student must play in order. Displays the current target chord in **orange** and gates progression until matched.

### Card Modes
A block may contain:
1. **`tutor:` only** — Pure demonstration card (does not block exercise progression; still clickable to listen).
2. **`user:` only** — Pure practice exercise (tracked in completion progress).
3. **Both `tutor:` and `user:`** — Call-and-response card: student can click **Play Demo** to hear the `tutor:` setup (`Dm7 | G7`), and the keyboard stays ready for them to play the `user:` target (`Cmaj7`).

### Deterministic Chord-to-MIDI Conversion (`music.ts`)
1. Support standard chord symbols (`Dm7`, `G7`, `Cmaj7`, `Cm7b5`, `F#m7`, `Bb9`) via `tonal`'s `Chord.get(symbol)`.
2. Support an optional explicit bracketed note list escape hatch (e.g. `[C3, E3, G3, B3]`) resolved via `Note.midi()`.
3. **Monotonic ascending voicing rule (critical):** `Chord.get(symbol).notes` returns pitch classes without octaves (e.g., `Dm7` -> `['D', 'F', 'A', 'C']`). Do **not** naively append `'3'` to every note (that would place `C3` below `D3`). Instead:
   - Place the first note (root) in the lowest octave >= `minMidi` (e.g., `D3 = 50`).
   - Place each subsequent pitch class at the lowest MIDI note strictly greater than the previous note (`F3 = 53`, `A3 = 57`, `C4 = 60`).
   - Wrap every resulting MIDI note into `[minMidi, maxMidi]` using `wrapMidi()`.
4. **Error resilience:** Never throw unhandled exceptions on malformed blocks or unrecognized chord symbols. Return `{ ok: false, errors: string[], raw }` so `<ChordbookCard>` renders a clean inline ink-bordered warning box showing the invalid token while the rest of the worksheet stays functional.

---

## 5. Deterministic Markdown Segmentation (No Index Drift)

Do **not** assign exercise indices using a mutable counter inside a Markdown component renderer—Svelte re-renders will desynchronize indices.

Instead, in `music.ts`, implement `segmentMarkdown(source: string)`:
1. Tokenize `source` using `marked.lexer(source)`.
2. Walk top-level tokens:
   - When `token.type === 'code' && token.lang?.trim() === 'chordbook'`, flush any accumulated prose tokens as `{ kind: 'markdown', id, content }` and emit `{ kind: 'chordbook', id, cardIndex, spec: parseChordbookBlock(token.text) }`.
   - Accumulate all other tokens' `raw` text into the current prose chunk.
3. `<WorksheetView>` renders `{#each segments as seg (seg.id)}`:
   - `markdown` -> `<SvelteMarkdown source={seg.content} />`
   - `chordbook` -> `<ChordbookCard index={seg.cardIndex} spec={seg.spec} />`

This guarantees stable card indices, accurate total exercise counts before mount, and zero conflict with normal fenced code blocks (`ts`, `json`, etc.).

---

## 6. Core Engine Rules (`src/lib/engine/`)

### 6.1 Two-Octave Wrapping & Duplicate-Octave Guard
```ts
export function wrapMidi(midi: number, min = 48, max = 71): number {
  let n = midi;
  while (n < min) n += 12;
  while (n > max) n -= 12;
  return n;
}
```
- **Source of truth must be raw MIDI numbers:** Store incoming hardware/pointer notes in `rawDown = new SvelteSet<number>()` and pedal-held notes in `sustained = new SvelteSet<number>()`.
- Derive `liveWrappedNotes: Set<number>` via `$derived` by mapping `[...rawDown, ...sustained]` through `wrapMidi(n, min, max)`.
- **Why:** If a student holds `C2` (`36`) and `C3` (`48`) simultaneously, both wrap to `48`. Releasing `C2` removes `36` from `rawDown` while `48` remains down—preventing the key from falsely turning off.

### 6.2 Strict Exact Matching
A candidate note set matches a target chord if and only if **strict set equality** holds:

```ts
export function isExactChordMatch(candidate: ReadonlySet<number>, target: ReadonlySet<number>): boolean {
  if (target.size === 0 || candidate.size !== target.size) return false;
  for (const n of target) {
    if (!candidate.has(n)) return false;
  }
  return true;
}
```
Do **not** use subset matching (`target ⊆ candidate`), or pressing extra wrong notes would pass the chord.

### 6.3 Dual Capture Modes (Live-Configurable)
Expose reactive capture config in `midi.svelte.ts`:
```ts
export const captureConfig = $state({
  mode: 'held' as 'held' | 'window',
  windowMs: 300,
  mouseLatch: false, // Allows clicking multiple keys sequentially with a mouse to build chords in `held` mode
});
```

- **`held` mode:**
  - `noteOn(rawMidi, velocity)`: add `rawMidi` to `rawDown`; trigger audio/MIDI-out; evaluate `isExactChordMatch(liveWrappedNotes, currentTarget)`.
  - `noteOff(rawMidi)`: delete `rawMidi` from `rawDown`; if `sustainPedalDown` (`CC64 >= 64`), add `rawMidi` to `sustained`, else stop sounding note; re-evaluate match (lifting an accidental wrong note while still holding the right chord should pass).
  - `onControlChange(cc, rawValue)`: when `cc === 64`, update `sustainPedalDown = rawValue >= 64`. On pedal release (`< 64`), stop all notes in `sustained` that are not in `rawDown`, clear `sustained`, and re-evaluate match.
- **`window` mode (rolling debounce):**
  - Maintain `recentHits = new Map<number, number>()` (`wrappedMidi -> performance.now()`).
  - On `noteOn(rawMidi, velocity)`: compute `wrapped = wrapMidi(rawMidi)`, set `recentHits.set(wrapped, now)`, prune any entry where `now - ts > captureConfig.windowMs`, and evaluate `isExactChordMatch(new Set(recentHits.keys()), currentTarget)`.
  - **Step-transition bleed guard (critical):** The instant a chord matches, **immediately call `recentHits.clear()`**. Hold a short celebratory green confirmation state (~300ms) during which matching is locked, then advance `stepIndex` (or complete the card and advance `activeIndex`). This prevents shared tones (e.g., `D` and `F` between `Dm7` and `G7`) from bleeding into the next chord's rolling window.

### 6.4 Unified Input & Mouse Latch Helper
- **Web MIDI:** Initialize lazily or on mount via `WebMidi.enable()` wrapped in `try/catch`. If unsupported (e.g., Safari) or permission denied, do **not** error-screen—show a subtle status pill (`MIDI unavailable · Click keys to play`) and keep pointer playback fully functional. Listen to `WebMidi.addListener('connected', ...)` and `'disconnected'` to refresh device dropdowns automatically.
- **Pointer input:** SVG key `onpointerdown`, `onpointerup`, `onpointerleave`, `onpointercancel` call the exact same `noteOn`/`noteOff` entry points as `WEBMIDI.js`.
- **Mouse Latch mode (`mouseLatch` toggle):** Because a single mouse cursor cannot hold 3–4 keys simultaneously in `held` mode, when `mouseLatch` is toggled ON, clicking an SVG key toggles that key in `rawDown` (press-on / press-off), with a **Clear** button (or automatic release upon chord match). Default `mouseLatch` to `false` when a MIDI input is connected, and surface it cleanly on the card/toolbar for desktop testing.

### 6.5 Audio & Tutor Playback (`audio.ts`)
- Lazy-initialize a single `AudioContext` and `SplendidGrandPiano` (with `CacheStorage`) on the first user gesture (`await ctx.resume()`).
- Output router: if output is `'synth'` (default), trigger `smplr` `start()`/`stop()`; if a Web MIDI output device ID is selected, send `playNote()`/`stopNote()` via `WEBMIDI.js`.
- Tutor playback: clicking **Play Demo** schedules each chord in `spec.tutor` sequentially, updating a reactive `tutorPlayingNotes: SvelteSet<number>` and `tutorStepIndex` so the piano animates in **blue** in sync with the audio. Clicking **Stop**, switching active cards, or changing worksheets immediately cancels timers and calls `stopAll()`.

### 6.6 Single-Active-Widget Routing (`worksheet.svelte.ts`)
- Track `activeIndex = $state<number>(0)` (defaulting to the first card that has `user:` steps, or `0` if none) and `completed = new SvelteSet<number>()`.
- **Only the card at `activeIndex` subscribes to live MIDI matching and live blue/green key highlights.** Inactive cards render static orange target notes (or neutral keys for `tutor`-only cards) and remain visually calm.
- Clicking anywhere on an inactive card sets `activeIndex = index` and cancels any active tutor playback on other cards.
- Completing the final chord in a card's `user:` sequence adds `index` to `completed`, briefly flashes completion feedback, and auto-advances `activeIndex` to the next uncompleted `user:` card (if one exists) without jarring scroll jumps (use smooth `scrollIntoView({ behavior: 'smooth', block: 'nearest' })` only if off-screen).

---

## 7. Custom 2-Octave SVG Piano (`Piano2Octave.svelte`)

- **Range:** Fixed 24 keys (`C3` MIDI `48` through `B4` MIDI `71`): 14 white keys, 10 black keys.
- **Layout:** Responsive `<svg viewBox="0 0 700 180">` (e.g., white key width `50`, height `176`; black key width `30`, height `108`, positioned with realistic piano offsets—not naive 0.5 midpoints—for `C#/D#/F#/G#/A#`).
- **Paint order:** Render all 14 white `<rect>` keys first, then all 10 black `<rect>` keys on top so SVG z-order is automatic.
- **Visual state priority per key:**
  1. `isTarget && isLive` -> **Matched Green** (`#16A34A` white key / `#22C55E` black key)
  2. `isLive` (user pressed OR tutor sounding) -> **Active Blue** (`#3B82F6` white key / `#60A5FA` black key)
  3. `isTarget` -> **Target Orange** (`#FB923C` white key / `#EA580C` black key)
  4. Default -> Warm Paper White (`#FFFDF8`) / Deep Ink (`#292524`)
- **Readability cues:**
  - Crisp `1.5px` `#1C1917` key outlines with subtle bottom-only rounding (`rx="3"`).
  - Label `C3` and `C4` subtly at the bottom of their keys; show a centered high-contrast dot + note name (e.g. `F`, `A`) on highlighted target/matched keys so learners connect shapes to note names.
- **Pointer safety:** Apply `touch-action: none` and `select-none`. Attach a window `blur` listener to release any pointer-held notes so Alt-Tabbing never causes stuck keys.

---

## 8. Visual Direction & Interface Design

Aim for a **tactile print music workbook** aesthetic—warm paper, crisp editorial serifs, india-ink borders, and subtle hard offset card shadows (blending print/Looseleaf warmth with Neo-Brutalist structural clarity—zero generic dark-mode SaaS look).

### Theme Tokens (`src/app.css`)
- **Surfaces:**
  - `--paper-bg: #FAF7F0` (page background, optional faint dot grid at 3–4% opacity)
  - `--card-bg: #FFFDF8` (active cards & toolbar)
  - `--card-muted: #F3EFE4` (inactive cards & inset panels)
- **Ink & Borders:**
  - `--ink: #1C1917`
  - `--ink-muted: #57534E`
  - `--border-ink: #292524`
  - Active card shadow: `4px 4px 0px #1C1917` with `2px solid #1C1917`; inactive card: `1.5px solid #D6D0C4` (hover shifts to `#1C1917`).
- **Typography:**
  - Load `Newsreader` (or `Instrument Serif` / `Lora`) for headings and worksheet prose, `DM Sans` (or `Inter`) for compact UI controls, and `JetBrains Mono` for chord pills (`Dm7`, `G7`, `Cmaj7`) and MIDI readouts—with graceful system serif/sans/mono fallbacks.
- **Semantic Harmony Palette:**
  - Target: `#EA580C` / `#FFEDD5`
  - Live / Tutor: `#2563EB` / `#DBEAFE`
  - Match / Complete: `#15803D` / `#DCFCE7`

### Interface Regions
1. **Sticky `TopBar.svelte`:**
   - **Left:** Wordmark (`Harmony Helper` in editorial serif) + Worksheet selector dropdown + **Upload `.md`** button (triggers hidden `<input type="file" accept=".md,.markdown,text/markdown">`).
   - **Center:** MIDI Input select (with live green/amber status dot) + Audio Output select (`Grand Piano (Built-in)` + detected MIDI outputs).
   - **Right:** Capture mode segmented control (`Held` | `Window`), compact `windowMs` slider (`100–600ms`, shown/enabled in `Window` mode), `Latch` toggle for mouse chord testing, and a live monospace readout pill of currently sounding wrapped notes (e.g. `D3 F3 A3 C4`).
2. **Main `WorksheetView.svelte` (`max-w-3xl mx-auto px-5 py-8`):**
   - **Worksheet meta strip:** Exercise progress counter (`1 / 3 completed`) + thin ink progress bar + **Reset Progress** button.
   - **Prose + Cards:** Clean editorial spacing between Markdown sections and `<ChordbookCard>` blocks.
3. **`ChordbookCard.svelte`:**
   - **Header row:** Card title (or `Exercise #N`), mode badge (`Demo` / `Practice` / `Call & Response`), and status badge (`Active · Listening` / `Completed ✓` / `Click to focus`).
   - **Progression strip:** Horizontal sequence of monospace chord pills separated by subtle arrows (`Dm7 -> G7 -> Cmaj7`). Separate `Tutor:` row (with **Play / Stop** button) and `Play:` row (showing current target pill outlined in orange, completed pills stamped green). Include a small **Replay Step / Reset Card** button when completed.
   - **Body:** `<Piano2Octave>` spanning full card width.
   - **Footer legend (compact):** Swatch dots for `Target` (orange), `Played / Demo` (blue), `Matched` (green) + subtle hint when `mouseLatch` is active (`Latch ON · Click Clear or complete chord to release`).

---

## 9. Built-In Fixtures (`src/lib/fixtures/`)

Ship two immediately playable fixtures:

1. **`ii-v-i.md` (Default on load):**
   - Brief editorial prose introducing the **ii–V–I progression in C major** and guide-tone movement (`F -> E`, `B -> C`).
   - Card 1 (`tutor:` only): `Dm7 | G7 | Cmaj7` — listen to the full cadence.
   - Card 2 (`tutor:` + `user:`): `tutor: Dm7 | G7` + `user: Cmaj7` — hear the setup, resolve it yourself.
   - Card 3 (`user:` only): `user: Dm7 | G7 | Cmaj7` — play the complete progression step by step.
2. **`seventh-chords.md` (Secondary fixture in dropdown):**
   - Short comparison of the four core 7th chord qualities built on C (`Cmaj7`, `C7`, `Cm7`, `Cm7b5`) with one `tutor:` comparison block and one `user:` drill block.

---

## 10. Implementation Sequence & Verification

Build and verify in vertical slices:

1. **Audit & Setup:** Inspect teammate repo, install dependencies, configure `ssr = false` (if SvelteKit) and `app.css` tokens.
2. **Pure Music & Matcher Engine (`music.ts`, `matcher.ts`):** Implement `wrapMidi`, monotonic `chordSymbolToMidi`, `parseChordbookBlock`, `segmentMarkdown`, and both matchers. Add Vitest unit tests covering:
   - Out-of-range wrapping (`C2 -> C3`, `E5 -> E4`).
   - Monotonic voicing (`Dm7` resolves to `D3, F3, A3, C4` = `[50, 53, 57, 60]`, never inverted below root).
   - Strict set equality (extra note rejects; exact match passes).
   - Rolling window expiration and post-match buffer clearing.
   - Graceful error objects on malformed ```` ```chordbook ```` blocks.
3. **Audio + Piano (`audio.ts`, `Piano2Octave.svelte`):** Render 24 keys with accurate black-key geometry, wire pointer events to `smplr` `SplendidGrandPiano`, confirm `AudioContext` unlocks on first click and produces clean piano audio with zero stuck notes.
4. **MIDI & Capture Store (`midi.svelte.ts`):** Wire `WEBMIDI.js` v3, `CC64` sustain, duplicate-octave raw tracking, `held` vs. `window` switching, and `mouseLatch`.
5. **Worksheet & Cards (`worksheet.svelte.ts`, `ChordbookCard.svelte`, `WorksheetView.svelte`, `TopBar.svelte`):** Connect segmented Markdown rendering, single-active-widget routing, tutor playback animation, file upload, and fixtures.

### Definition of Done (Manual Verification Checklist)
- [ ] App builds cleanly (`pnpm build` / `pnpm check`) with zero TypeScript or Svelte 5 rune warnings.
- [ ] Opening the app loads `ii-v-i.md` immediately with editorial styling and readable typography.
- [ ] Clicking keys on the active card plays piano audio and highlights blue; clicking keys on an inactive card focuses that card cleanly.
- [ ] In `held` mode with `mouseLatch` ON (or a real MIDI controller), playing the exact target chord turns keys green and advances the step/card; pressing an extra wrong note prevents matching until released.
- [ ] In `window` mode, arpeggiating target notes within `windowMs` passes the chord and clears `recentHits` so shared tones do not misfire the next chord.
- [ ] Duplicate-octave test: holding `C2` + `C3` then releasing `C2` keeps `C3` highlighted.
- [ ] `tutor:` Play button plays each chord audibly, animates blue keys per chord, and stops cleanly if interrupted.
- [ ] Uploading a custom local `.md` file replaces the active worksheet and resets completion state cleanly.
- [ ] Works cleanly with Web MIDI disabled/unavailable (no uncaught console errors).