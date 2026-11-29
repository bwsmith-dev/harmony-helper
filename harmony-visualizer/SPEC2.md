# Harmony Helper — Phase 2 Specification (`SPEC2.md`)

## 0. Agent Onboarding & Phase 1 Codebase Audit

You are extending an existing, working **Phase 1 SvelteKit** implementation of Harmony Helper. **Do not rebuild from scratch or break working Phase 1 behavior.** Execute this audit first:

1. **Inspect existing code:** Read `package.json`, `svelte.config.*`, `src/app.css`, `src/lib/engine/*`, `src/lib/components/*`, `src/lib/fixtures/*`, and `src/routes/*`.
2. **Preserve what already works:**
   - **Color palette:** Keep the existing *Her*-inspired warm palette in `src/app.css` (warm cream/blush paper surfaces, deep ink text, scarlet/coral primary accent, semantic orange/blue/green harmony states). Extend it with semantic tokens for the new features—do **not** replace it with cold grays, gradients, or generic SaaS styling.
   - **Working Web MIDI I/O:** Hardware MIDI input/output already works in Chrome. Preserve the existing `webmidi` v3 connection lifecycle and `CC64` sustain handling; only wire in the new output velocity control and optional manual reconnect button if disconnected.
3. **Install missing packages & inspect `.d.ts` files:**
   ```bash
   pnpm add roughjs
   ```
   Before writing code, inspect installed type declarations in `node_modules/` for:
   - `tonal` (`Voicing.sequence`, `Scale.get`, `Chord.detect`, `Chord.get`, `Note.midi`)
   - `smplr` (`SplendidGrandPiano`, `ElectricPiano`, `Mellotron`, `Soundfont` constructor signatures and preset names)
   - `roughjs` (`rough.generator()`, `generator.toPaths()`)
   - `webmidi` (`playNote` options)
4. **Verify SvelteKit server capability:** Phase 2 adds local-first SvelteKit `+server.ts` API routes reading/writing `./library/worksheets/`. Keep `export const ssr = false;` on page routes (`src/routes/+layout.ts`), which does **not** disable `+server.ts` endpoints.

---

## 1. Phase 2 Scope & Phase 3 Boundaries

### In Scope (Build All of This)
1. **Card State Machine (Flow B):** Strict phase gating on combined `tutor:` + `user:` cards so targets stay hidden and matching stays disabled until demo playback completes (fixing partial matches during tutor playback).
2. **DSL v2:** Smooth voice leading (`voicing: smooth`), slash-chord inversions (`G7/B`), explicit voicings (`[B3, D4, F4, G4]`), blind targets with OR alternatives (`?(C || Cmaj7)`), Hint/Reveal toggle, card-level inversion policy (`match: exact | pcset`), scale overlays (`scale: C major`), and free-play sandbox cards (`mode: free`, `detect: true`) with live chord detection.
3. **Multi-Layer Piano SVG:** Orthogonal visual channels (scale hatching/pip, chord root ring, solid target/live/match fills) with a single invariant hitbox layer supporting both `sketchy` and `clean` rendering.
4. **Audio Engine & Output Velocity:** Multiple `smplr` presets (Grand Piano, Electric Piano, sustained Organ/Pad), a built-in zero-dependency offline polyphonic Web Audio VA synth, and a global `outputVelocity` control (default `80`, replacing hardcoded `127`).
5. **Local-First Foldered Library:** Collapsible sidebar backed by SvelteKit `+server.ts` routes scanning and writing `./library/worksheets/` with automatic browser storage fallback.
6. **Sticky Progress Bar & Visual Craft:** Move overall worksheet progress into `TopBar`, add a `sketchy` (seeded `roughjs`) vs. `clean` (accessible crisp ink) toggle, and add a scarlet animated bird logo/mascot that flies between focused cards.

### Out of Scope (Reserved for `SPEC3.md` — Prep Boundaries Only)
- No LLM streaming, chat UI, BYOK modal, or competency tag drawer yet.
- **Prep hooks only:** Reserve `./library/chats/` directory convention, structure the sidebar header so a `Chats` tab can drop in cleanly beside `Worksheets`, and emit a lightweight `onCardComplete` event from cards (`{ cardIndex, title, status: 'completed' | 'skipped', hintsUsed }`).

---

## 2. Target Project Layout

Adapt existing Phase 1 filenames where sensible rather than duplicating files:

```text
library/
└── worksheets/
    ├── Getting Started/
    │   ├── 01-ii-v-i.md                 # Migrated Phase 1 fixture (updated with Flow B)
    │   └── 02-seventh-chords.md         # Migrated Phase 1 fixture
    └── Intermediate/
        ├── 01-voice-leading.md          # Showcases voicing: smooth, slash chords, scale: C major
        └── 02-ear-and-sandbox.md        # Showcases blind ?(C || Cmaj7), match: pcset, mode: free
src/
├── app.css                              # Existing Her-inspired tokens + data-ui-style="sketchy|clean" rules
├── lib/
│   ├── types.ts                         # DSL v2 specs, CardPhase, SoundPreset, LibraryNode, UIStyle
│   ├── engine/
│   │   ├── music.ts                     # Pure TS: DSL v2 parser, Voicing.sequence + fallback, slash chords, Scale.get
│   │   ├── matcher.ts                   # Pure TS: exact & pcset matchers, OR alternatives, Chord.detect helper
│   │   ├── vaSynth.ts                   # Pure Web Audio polyphonic VA synth (offline, infinite sustain)
│   │   ├── audio.ts                     # smplr multi-preset manager + vaSynth + MIDI-out + outputVelocity
│   │   ├── midi.svelte.ts               # Existing WebMIDI v3 + pointer + CC64 + dual capture + velocity routing
│   │   ├── worksheet.svelte.ts          # Active card, CardPhase map, completion tracking, onCardComplete hook
│   │   ├── library.svelte.ts            # Folder tree state, API client + localStorage/sessionStorage fallback
│   │   └── preferences.svelte.ts        # Persisted UI style (sketchy|clean), soundPreset, outputVelocity
│   ├── utils/
│   │   └── rough.ts                     # Deterministic seeded roughjs path generator helpers
│   └── components/
│       ├── TopBar.svelte                # Bird logo perch, sticky progress bar, audio/MIDI/velocity/capture/style controls
│       ├── LibrarySidebar.svelte        # Collapsible chat-folder sidebar (folders, .md list, upload, + folder)
│       ├── WorksheetView.svelte         # Editorial document column + bird perch registration
│       ├── ChordbookCard.svelte         # Flow B state machine, blind reveal/hint, free-play chord readout
│       ├── Piano2Octave.svelte          # 24-key SVG: orthogonal scale/root/fill channels + sketchy/clean skins
│       └── BirdMascot.svelte            # License-clear scarlet inline SVG bird with Svelte 5 Spring flight
└── routes/
    ├── +layout.ts                       # export const ssr = false;
    ├── +layout.svelte                   # Global styles & metadata
    ├── +page.svelte                     # App shell: TopBar + LibrarySidebar + WorksheetView + BirdMascot
    └── api/
        └── library/
            ├── worksheets/
            │   ├── +server.ts           # GET (tree scan) & POST (save .md to folder)
            │   └── [...path]/
            │       └── +server.ts       # GET (read raw .md) & DELETE (delete .md)
            └── folders/
                └── +server.ts           # POST (create folder under library/worksheets)
```

Keep `music.ts` and `matcher.ts` **100% pure TypeScript** (zero DOM/Svelte imports) for Vitest testing.

---

## 3. DSL v2 Specification (`src/lib/engine/music.ts`)

### Full Grammar
All directives remain optional except at least one of `tutor:`, `user:`, or `mode: free` (an empty ```` ```chordbook ```` block defaults to `mode: free`):

```chordbook
title: Smooth ii–V–I Voice Leading
range: C3-B4
tempo: 84
voicing: smooth
match: exact
scale: C major
detect: false
tutor: Dm7 | G7/B
user: ?(Cmaj7 || C6 || C)
```

### Directives Reference
| Directive | Values | Default | Behavior |
|---|---|---|---|
| `title:` | string | `Exercise #N` | Card heading. |
| `range:` | `Note-Note` | `C3-B4` | 2-octave display window (MIDI `48–71`). |
| `tempo:` | number (BPM) | `90` | Playback tempo for `tutor:` steps (2 beats/chord). |
| `voicing:` | `root` \| `smooth` | `root` | Controls how chord symbols become MIDI voicings (see §3.1). |
| `match:` | `exact` \| `pcset` | `exact` | `exact` = strict wrapped MIDI set equality; `pcset` = strict pitch-class (`midi % 12`) equality (inversion-agnostic, stray notes still rejected). |
| `scale:` | `tonal` scale name (e.g. `C major`, `D dorian`, `A harmonic minor`) | *(none)* | Highlights scale pitch classes via the orthogonal scale layer on the piano. |
| `mode:` | `guided` \| `free` | `free` if no `tutor:` and no `user:`, else `guided` | `free` renders an open-ended sandbox card (excluded from worksheet completion totals). |
| `detect:` | `true` \| `false` | `true` when `mode: free`, else `false` | Displays live `Chord.detect()` label of currently played notes inside the card. |
| `tutor:` | pipe-separated steps (`\|`) | *(none)* | Demonstration chord sequence. |
| `user:` | pipe-separated steps (`\|`) | *(none)* | Gated student chord sequence; supports blind `?` and OR `\|\|` syntax. |

### 3.1 Voicing & Inversion Resolution Chain
For every chord step inside `tutor:` and `user:`, resolve into concrete wrapped MIDI notes using this strict precedence order:

1. **Explicit bracketed notes:** `[B3, D4, F4, G4]` -> parse each with `Note.midi()`, wrap into `[minMidi, maxMidi]`, record first note's pitch class as `rootPc`.
2. **Explicit slash chords:** e.g., `G7/B`, `Dm7/F`, `Cmaj7/E`:
   - Split on `/`: upper chord symbol + bass note.
   - Resolve bass note to the lowest MIDI value inside `[minMidi, maxMidi]`.
   - Resolve chord tones from `Chord.get(upper).notes`; place each remaining pitch class monotonically above the bass note (wrapping if exceeding `maxMidi`), guaranteeing the requested bass inversion sits at the bottom when within range. Set `rootPc` to the chord tonic (not the slash bass, or expose both `tonicPc` and `bassPc`).
3. **`voicing: smooth` (auto voice leading):**
   - Pass consecutive standard chord symbols across the card (flowing continuously from `tutor:` into `user:` primary targets so the student's resolution voice-leads smoothly from the tutor's cadence) into `tonal`'s `Voicing.sequence(symbols, [minNote, maxNote])`.
   - Convert returned note names via `Note.midi()` and wrap into `[minMidi, maxMidi]`.
   - **Exotic-chord fallback (critical):** If `Voicing.sequence` returns an empty array for a complex/altered symbol (e.g. `G13sus4`, `Cmaj9#11`, `F7alt`), fall back silently for that chord to step 4 (monotonic root position) instead of failing the block.
4. **Monotonic root-position default (`voicing: root` or fallback):**
   - Resolve `Chord.get(symbol).notes`; place root at lowest MIDI >= `minMidi`, place every subsequent pitch class at the lowest MIDI strictly greater than the previous note, then apply `wrapMidi()`.

### 3.2 Blind Targets (`?`) & Explicit OR Alternatives (`||`)
- **No superset matching:** Never accept `target ⊆ candidate` (holding extra keys must always fail).
- **Syntax inside `user:` steps:**
  - Single target: `Cmaj7` -> `{ blind: false, alternatives: [Cmaj7] }`
  - Single blind target: `?Cmaj7` -> `{ blind: true, alternatives: [Cmaj7] }`
  - Explicit OR alternatives (visible): `(Cmaj7 || C6)` -> `{ blind: false, alternatives: [Cmaj7, C6] }`
  - Blind OR alternatives: `?(C || Cmaj7 || C6)` -> `{ blind: true, alternatives: [C, Cmaj7, C6] }`
  - Optional prompt label on blind steps: `?Resolve(C || Cmaj7 || C6)` -> displays `"Resolve?"` on the pill instead of `"?"`.
- **Hint / Reveal behavior:**
  - While `blind && !revealed`, the piano renders **no orange target keys and no root ring** for that step, and the progression pill hides the chord symbol(s).
  - Clicking **Hint** reveals the primary alternative (`alternatives[0]`) on the piano in orange (and its root ring) and increments `hintsUsed` for that card. Clicking again toggles or keeps revealed for the current step.
  - Matching succeeds if the student's played notes satisfy `isStepMatch(candidate, step.alternatives, spec.match)`—i.e., matching **any** alternative under `exact` or `pcset`.

---

## 4. Card State Machine (Flow B) & Live Chord Detection

### 4.1 Explicit `CardPhase` per Card
Replace implicit target visibility with a deterministic state machine stored per card in `worksheet.svelte.ts`:

- **`free-play`**: `mode === 'free'`. No targets, no gating, live MIDI/pointer input always active when card is focused.
- **`awaiting-demo`**: Initial phase for any card containing `tutor:` (both `tutor:`-only and combined `tutor:` + `user:`).
  - **Targets hidden, user matching locked.**
  - Card displays prominent **Play Demo** CTA and, if `user:` exists, a secondary **Skip Demo** text button (transitions straight to `user-awaiting`).
- **`tutor-playing`**: Active while `tutor:` audio sequence is running.
  - **Targets hidden, user matching locked** (fixes Phase 1 partial-match bug during tutor playback).
  - Piano highlights only the currently sounding tutor chord in **blue** (plus its root ring).
  - When the final tutor chord finishes: if `user:` steps exist, automatically transition to `user-awaiting`; if `tutor:`-only, return to `awaiting-demo` (marked as "Listened" for UI polish, not blocking progress).
- **`user-awaiting`**: Initial phase for `user:`-only cards, and post-demo phase for combined cards.
  - Displays current `user:` step target (unless `blind && !revealed`), enables matching, and allows replaying the demo via a **Replay Demo** button (which temporarily re-enters `tutor-playing` and returns to `user-awaiting` on completion).
- **`step-matched`**: Brief (~300ms) celebratory green hold after matching a step; locks matching and clears `recentHits` before advancing `stepIndex` or entering `completed`.
- **`completed`**: All `user:` steps passed. Adds card index to `completed` `SvelteSet`, fires `onCardComplete({ cardIndex, title, status: 'completed', hintsUsed })`, keeps card replayable via **Reset Card**, and advances `activeIndex` to the next uncompleted interactive card.

### 4.2 Live Chord Detection (`matcher.ts`)
When `spec.detect === true` (default on `mode: free` cards) and the card is active:
- Sort currently sounding raw MIDI notes ascending (`[...rawDown, ...sustained]`), convert to note names via `Note.fromMidi()`, and pass to `tonal`'s `Chord.detect(noteNames)`.
- Display the top match cleanly in a monospace badge inside the card header (e.g., `Detected: Dm9` or `Detected: Cmaj7/E`, showing `—` when fewer than 3 distinct pitch classes are sounding, or interval/note names when 1–2 notes are held).

---

## 5. Multi-Layer Orthogonal Piano (`Piano2Octave.svelte`)

Preserve the 24-key (`C3–B4`, MIDI `48–71`) responsive SVG keyboard and render **four clean, non-colliding layers** in paint order:

1. **Base Key Geometry + Fill (Layer 1 — Performance State):**
   - White keys first (14), black keys second (10).
   - Solid fill priority:
     1. `isTargetVisible && isLive` (or `isMatchedFlash`) -> **Matched Green**
     2. `isLive` (user pressed or tutor sounding) -> **Active Blue**
     3. `isTargetVisible` -> **Target Orange**
     4. Default -> Warm Paper White / Deep Ink Black
   - Note: `isTargetVisible` is strictly `false` when `phase` is `awaiting-demo` or `tutor-playing`, or when the current step is `blind && !revealed`.
2. **Scale Context Overlay (Layer 2 — `spec.scale`):**
   - Keys whose pitch class belongs to `spec.scale` render a subtle, low-opacity diagonal SVG `<pattern>` hatch (on neutral keys) plus a tiny muted corner/bottom dot (visible even when a key is filled) so scale membership remains legible without clashing with target/live colors.
3. **Chord Root Marker (Layer 3):**
   - When a visible target chord or sounding tutor chord has a defined `rootPc`, draw a crisp high-contrast **outlined ring** (or bold diamond pip) near the lower key face on matching root keys so learners visually track root motion vs. guide tones.
4. **Skin & Invariant Hitbox (Layer 4):**
   - **Visual skin:**
     - In `clean` mode: crisp `1.5px` SVG `<rect>` strokes and flat fills.
     - In `sketchy` mode: overlay deterministic seeded `roughjs` SVG `<path>` elements generated via `rough.generator()` + `generator.toPaths(drawable)` (using a fixed seed per MIDI note, e.g. `seed: midi * 31`, so strokes **never jitter** on state updates). Keep roughness subtle (`roughness: 0.9`, `bowing: 0.8`) so black/white key boundaries stay unmistakable.
   - **Invariant hitbox layer:** Place transparent `<rect>` elements with `onpointerdown`, `onpointerup`, `onpointerleave`, `onpointercancel`, and `aria-label` on top of the visual strokes so pointer responsiveness, touch handling, and accessibility are 100% identical in both `sketchy` and `clean` modes.

---

## 6. Audio Engine, Offline VA Synth & Output Velocity

### 6.1 Global Output Velocity (`preferences.svelte.ts` + `TopBar.svelte`)
- Add persisted reactive `outputVelocity = $state(80)` (integer `1–127`, default `80`—never default to `127`).
- Expose a compact **Velocity** slider (`20–127`, numeric badge) in `TopBar` (or inside a clean Audio popover if toolbar width is tight).
- **Routing rules:**
  - **Tutor playback & SVG pointer clicks:** Trigger notes at `outputVelocity`.
  - **Outbound Web MIDI:** Pass `{ rawAttack: outputVelocity }` to `output.playNote()` (using `webmidi` v3's 0–127 `rawAttack` option,).
  - **Incoming hardware MIDI:** Preserve the keyboard's natural incoming velocity when triggering local audio (optionally scaled softly by a master volume gain, never hard-clamped to 127).

### 6.2 Sound Engine Presets (`audio.ts`)
Support switching sound source live from `TopBar` (calling `stopAll()` cleanly on switch):

| Preset ID | Label | Backing Engine | Character |
|---|---|---|---|
| `piano` | Grand Piano *(default)* | `smplr` `SplendidGrandPiano` | Acoustic percussive decay |
| `ep` | Electric Piano | `smplr` `ElectricPiano` | Warm tine EP |
| `organ` | Drawbar Organ | `smplr` `Soundfont` (`drawbar_organ`) or `Mellotron` | Infinite sustain (ideal for `mouseLatch`) |
| `pad` | Warm Pad | `smplr` `Soundfont` (`pad_2_warm`) | Soft sustained pad |
| `va-synth` | Warm Synth (Offline) | Built-in `vaSynth.ts` | Zero-network, instant load, infinite sustain |

- Verify exact `smplr` constructor arguments against `node_modules/smplr` `.d.ts` before coding; pass `CacheStorage` for sample caching and gracefully fall back to `va-synth` if sample fetches fail offline.

### 6.3 Built-In Polyphonic VA Synth (`src/lib/engine/vaSynth.ts`)
Implement a clean (~70–100 line) Web Audio polyphonic subtractive synthesizer:
- **Per voice (`Map<number, SynthVoice>`):**
  - Two lightly detuned oscillators (`triangle` at `0` cents + `sawtooth` at `+6` cents, lower mix on sawtooth) -> per-voice or shared lowpass `BiquadFilterNode` (`frequency` gently velocity-scaled between `900 Hz` and `3200 Hz`, `Q: 1.2`) -> per-voice `GainNode` -> master bus (`GainNode` at `~0.25` + `DynamicsCompressorNode` to prevent polyphonic clipping).
  - **Anti-click ADSR envelope:** Attack `0.015s`, Decay `0.18s`, Sustain `0.72` (holds indefinitely while latched or sustained), Release `0.22s` using `setTargetAtTime` / `linearRampToValueAtTime`, scheduling oscillator `.stop()` after release completes.
  - **Re-trigger safety:** If `noteOn(midi)` fires while that MIDI note is already sounding, release the prior voice cleanly before spawning the new one. Expose `noteOn(midi, velocity)`, `noteOff(midi)`, and `stopAll()`.

---

## 7. Local-First Foldered Library & Collapsible Sidebar

### 7.1 Filesystem Layout & Migration
- Store worksheets on disk under `./library/worksheets/<Folder Name>/<filename>.md`.
- Reserve `./library/chats/` (create `.gitkeep` or keep convention documented) for Phase 3.
- Move Phase 1's fixture files out of `src/lib/fixtures/` into `./library/worksheets/Getting Started/`, and add two new Phase 2 showcase worksheets under `./library/worksheets/Intermediate/` (see §9).

### 7.2 Optional YAML Frontmatter
Support optional frontmatter at the top of any `.md` worksheet (strip before rendering prose in `<WorksheetView>`):
```yaml
---
title: Smooth ii–V–I Voice Leading
tags: [ii-V-I, voice-leading, inversions]
---
```
If absent, derive the display title from the first `# H1` heading or cleaned filename.

### 7.3 SvelteKit Server API Routes (`src/routes/api/library/...`)
- **Security (mandatory):** Sanitize and resolve every incoming path with `path.resolve(WORKSHEETS_ROOT, relPath)` and verify `resolved.startsWith(WORKSHEETS_ROOT + path.sep)` before any `fs` read/write/delete—reject traversal attempts with HTTP `400`.
- `GET /api/library/worksheets` — Recursively reads `./library/worksheets/` and returns a sorted tree of `{ type: 'folder', name, path, children }` and `{ type: 'file', name, title, path, tags, updatedAt }`.
- `GET /api/library/worksheets/[...path]` — Returns `{ path, title, tags, content }` (raw markdown string).
- `POST /api/library/worksheets` — Body `{ folder: string, filename: string, content: string }`. Ensures `.md` extension, creates folder if needed, writes UTF-8 file, returns updated metadata.
- `DELETE /api/library/worksheets/[...path]` — Removes a `.md` file.
- `POST /api/library/folders` — Body `{ path: string }`. Creates a folder under `./library/worksheets/`.

### 7.4 Session / Browser Backup (`library.svelte.ts`)
- On boot, fetch `GET /api/library/worksheets`.
- If the server endpoint fails or is unavailable (e.g., static build without Node server), automatically fall back to Vite's `import.meta.glob('/library/worksheets/**/*.md', { query: '?raw', import: 'default' })` as read-only bundled defaults merged with user-uploaded worksheets persisted in `localStorage` (with `sessionStorage` backup if `localStorage` is restricted).
- Show a tiny subtle footer indicator in the sidebar (`Local Folder` vs. `Browser Session`).

### 7.5 Collapsible Sidebar UI (`LibrarySidebar.svelte`)
- Chat-app-style collapsible left drawer (`260px` wide on desktop, slide-over on narrow screens, toggle button in `TopBar`).
- **Top header:** Clean tab strip showing `Worksheets` (active; architecturally ready for Phase 3's `Chats` tab) + **+ Folder** and **Import `.md`** buttons (importing saves directly into the currently selected folder via `POST /api/library/worksheets`).
- **Folder tree:** Collapsible folder rows listing `.md` worksheets with active highlight, subtle completion badge (e.g. `2/3` or green check persisted per worksheet path in `localStorage`), and hover delete action (with confirmation).

---

## 8. Sticky TopBar, Sketchy/Clean Toggle & Animated Bird Mascot

### 8.1 Sticky `TopBar.svelte` Reorganization
Keep the sticky top bar uncluttered and scannable (use compact grouped controls or a neat Audio/MIDI popover on smaller viewports):
- **Left:** Sidebar toggle + **Scarlet Bird Logo Perch** + `Harmony Helper` editorial serif wordmark.
- **Center (Sticky Progress):** Active worksheet title + live completion readout (`1 / 3`) + slim ink-framed progress bar + compact **Reset** icon button. (Remove the duplicate progress block from `WorksheetView`.)
- **Right:**
  - Sound preset selector (`Grand Piano`, `Electric Piano`, `Organ`, `Warm Pad`, `Warm Synth`) + compact **Velocity** slider (`outputVelocity`, default `80`).
  - MIDI Input / Output pickers (preserve working Chrome Web MIDI; show compact live note pill).
  - Capture controls (`Held` | `Window` + `windowMs`, `Latch`).
  - **Style Toggle:** `Sketchy` | `Clean` segmented pill (`data-ui-style`).

### 8.2 Tactile `sketchy` vs. `clean` Theme Discipline
- **Palette:** Preserve the existing *Her*-inspired warm surfaces, deep ink, and scarlet/coral accent. **Strictly ban CSS gradients, neon glows, and blurry drop shadows.**
- **`sketchy` mode (default):**
  - Create `src/lib/utils/rough.ts` wrapping `rough.generator()` and `generator.toPaths()` with deterministic integer seeds derived from element IDs/indices so SVG borders never flicker on re-render.
  - Render hand-drawn `roughjs` SVG border frames on `<ChordbookCard>` containers, subtle sketchy horizontal rules, and subtle sketchy piano key outlines (paired with the invariant hitbox layer).
  - Optional ultra-subtle inline SVG `<feTurbulence>` paper grain texture on the page background at `2–3%` opacity (`pointer-events: none`).
- **`clean` mode (accessible high-clarity):**
  - Zero `roughjs` overlays; crisp `1.5px`–`2px` geometric ink borders, crisp piano keys, maximal legibility, and static mascot (no flight animation).

### 8.3 Animated Scarlet Bird Mascot (`BirdMascot.svelte`)
- **Asset & Licensing:** Hand-craft a minimal, clean inline SVG (original CC0 geometry or adapted from MIT-licensed Lucide `bird` icon paths) colored in the *Her* scarlet/coral-pink accent (`var(--accent-scarlet)`). Include two lightweight poses toggled by flight state:
  1. **Perched** (folded wing, cozy silhouette).
  2. **In flight** (raised wing, slight forward tilt).
- **Perching & Flight Mechanics:**
  - Place a home perch anchor inside `TopBar` (top-left logo slot) and a small perch anchor on the top corner of every `<ChordbookCard>` (`data-bird-perch={index}`).
  - Track the active card's anchor viewport/document coordinates (updating on `activeIndex` change, `ResizeObserver`, and window resize).
  - Animate `{ x, y }` using Svelte 5's `Spring` class (`import { Spring } from 'svelte/motion'`; `new Spring({ x, y }, { stiffness: 0.14, damping: 0.68 })`, updating `.target` and reading `.current`),.
  - While `Math.hypot(target.x - current.x, target.y - current.y) > 8`, switch to the **in-flight** SVG pose and flip horizontally (`scaleX(-1)`) when flying left. Settle cleanly back to **perched** on arrival.
  - Clicking the bird scrolls smoothly to the active card (or toggles back to top if already visible).
  - **Accessibility:** When `uiStyle === 'clean'` OR `window.matchMedia('(prefers-reduced-motion: reduce)').matches`, disable flight motion—keep the scarlet bird statically perched in the top-left logo slot and render a small static scarlet perch mark on the active card instead.

---

## 9. Showcase Worksheets (`library/worksheets/`)

Ensure these four worksheets exist under `./library/worksheets/` on first load:

1. **`Getting Started/01-ii-v-i.md`** — Migrated Phase 1 `ii–V–I` worksheet (now naturally demonstrating Flow B on its combined `tutor:` + `user:` card).
2. **`Getting Started/02-seventh-chords.md`** — Migrated Phase 1 seventh-chord comparison worksheet.
3. **`Intermediate/01-voice-leading.md`** — Demonstrates `scale: C major`, `voicing: smooth` on `Dm7 | G7 | Cmaj7` vs. explicit slash inversions (`Dm7 | G7/B | Cmaj7`), showing root ring motion alongside inner guide-tone continuity.
4. **`Intermediate/02-ear-and-sandbox.md`** — Demonstrates:
   - Card 1 (Blind resolution): `match: pcset`, `tutor: Dm7 | G7`, `user: ?Resolve(C || Cmaj7 || C6)` (student hears the cadence via Flow B, then resolves by ear in any inversion, with **Hint** available).
   - Card 2 (Free-play sandbox): `mode: free`, `scale: C major`, `detect: true` — prompts the student to explore their own progressions with live chord detection and sustained synth/organ audio.

---

## 10. Implementation Sequence & Verification

Implement and verify in vertical slices:

1. **Audit & Dependencies:** Inspect Phase 1 repo, install `roughjs`, confirm `tonal`/`smplr`/`webmidi` types, keep existing *Her* palette intact.
2. **DSL v2 & Matcher (`music.ts`, `matcher.ts`):** Implement `voicing: smooth` (+ exotic-chord fallback), slash chords, `?(A || B)`, `match: exact | pcset`, `scale:`, `mode: free`, `detect: true`, and `Chord.detect()`. Expand Vitest suite to cover:
   - `voicing: smooth` producing tighter voice movement than root position on `Dm7 | G7 | Cmaj7`.
   - Exotic fallback (`G13sus4`) resolving cleanly without errors.
   - Slash chord (`G7/B`) placing `B` as lowest note.
   - `?(C || Cmaj7)` passing on `C` or `Cmaj7` and rejecting `C + D` (no superset exploit).
   - `match: pcset` accepting inversions (`E3, G3, B3, C4` for `Cmaj7`) while rejecting stray notes.
   - Frontmatter stripping and malformed block error resilience.
3. **Audio Engine (`vaSynth.ts`, `audio.ts`, `preferences.svelte.ts`):** Build offline polyphonic VA synth, add multi-preset `smplr` loader, wire `outputVelocity` (default `80`) across tutor playback, pointer clicks, and outbound MIDI `rawAttack`.
4. **Card Flow B & Multi-Layer Piano (`worksheet.svelte.ts`, `ChordbookCard.svelte`, `Piano2Octave.svelte`):** Implement `CardPhase` gating, Hint/Reveal, live chord label readout, orthogonal scale/root/fill layers, and `roughjs` sketchy/clean skins over the shared hitbox layer.
5. **Local-First Library (`src/routes/api/library/*`, `library.svelte.ts`, `LibrarySidebar.svelte`):** Implement `+server.ts` routes with path-traversal guards, migrate fixtures + add new worksheets under `./library/worksheets/`, add session fallback, build collapsible sidebar.
6. **Sticky TopBar & Bird Mascot (`TopBar.svelte`, `BirdMascot.svelte`):** Move progress bar into `TopBar`, add velocity/sound/style controls, wire Svelte 5 `Spring` bird flight with reduced-motion and `clean`-mode guards.

### Definition of Done (Verification Checklist)
- [ ] `pnpm check`, `pnpm test`, and `pnpm build` pass with zero TypeScript or Svelte 5 rune errors.
- [ ] On combined `tutor:` + `user:` cards, opening the card hides orange targets and ignores user input until **Play Demo** finishes (or **Skip Demo** is clicked); playing notes during tutor demo never triggers partial matches.
- [ ] `voicing: smooth` voice-leads `Dm7 | G7 | Cmaj7` compactly inside 2 octaves, slash chords (`G7/B`) invert accurately, and exotic symbols (`G13sus4`) fall back without crashing.
- [ ] Blind card `?(C || Cmaj7 || C6)` hides targets initially, reveals primary voicing on **Hint**, accepts any listed chord (and inversions when `match: pcset`), and rejects chord + stray wrong note.
- [ ] Free-play card (`mode: free`, `detect: true`) displays live detected chord names as notes are played and does not block worksheet completion progress.
- [ ] Switching sound preset to **Warm Synth (Offline)** produces clean, click-free sustained polyphonic audio with zero network requests and holds cleanly under `mouseLatch`.
- [ ] Adjusting the **Velocity** slider (default `80`) audibly changes tutor/click volume and updates outbound MIDI `rawAttack` velocity (never hardcoded to `127`).
- [ ] Sidebar dynamically lists folders and `.md` files from `./library/worksheets/`; creating a folder and importing a `.md` file writes real files to disk and persists across page reloads.
- [ ] Worksheet progress bar remains pinned in `TopBar` while scrolling long worksheets.
- [ ] Toggling `Sketchy` vs. `Clean` switches hand-drawn `roughjs` cards/piano borders cleanly without jitter, preserves the *Her*-inspired palette, and maintains identical pointer hitboxes.
- [ ] Scarlet bird mascot sits in the top-left logo, glides smoothly to the focused card in `Sketchy` mode, and stays calm/static under `Clean` mode or `prefers-reduced-motion`.