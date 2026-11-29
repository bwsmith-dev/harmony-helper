# Harmony Helper — Phase 3 Specification (`SPEC3.md`)

## 0. Agent Onboarding & Phase 2 Codebase Audit

You are extending a working **Phase 2 SvelteKit** implementation of Harmony Helper. **Preserve all working Phase 2 features** (DSL v2, Flow B card state machine, multi-layer piano SVG, VA synth + `smplr` presets, `outputVelocity`, `sketchy`/`clean` toggle, scarlet bird mascot, and `./library/worksheets/` server routes). Execute this audit first:

1. **Inspect existing code:** Read `package.json`, `src/app.css`, `src/lib/types.ts`, `src/lib/engine/*`, `src/lib/components/*`, and `src/routes/**`.
2. **Install Phase 3 AI packages:**
   ```bash
   pnpm add ai @ai-sdk/svelte @ai-sdk/openai-compatible
   ```
3. **Inspect installed `.d.ts` files before coding (mandatory):** AI SDK v5/v6 uses `Chat` + `DefaultChatTransport` (`@ai-sdk/svelte`), `convertToModelMessages` + `toUIMessageStreamResponse()` (`ai`), and `createOpenAICompatible` (`@ai-sdk/openai-compatible`). Check exact installed exports and parameter shapes inside `node_modules/ai`, `node_modules/@ai-sdk/svelte`, and `node_modules/@ai-sdk/openai-compatible` rather than guessing from older v3/v4 patterns.
4. **Keep `music.ts` and `matcher.ts` pure TypeScript:** Phase 3 imports `music.ts` on **both** the Svelte client and SvelteKit `+server.ts` routes (for server-side worksheet validation). Ensure neither file references `window`, `document`, or Svelte runes.

---

## 1. Phase 3 Scope Overview

Phase 3 delivers two workstreams cleanly:
1. **Phase 2 Fixes & Ergonomics:** Fix MIDI-in-to-MIDI-out note doubling, restore auto-advance/scroll behind a toggle, add warm dark mode, and switch chord labels off monospace onto a readable chord typeface.
2. **Single-Model AI Tutor, Knowledge Profile & Worksheet Compiler:** Add a standalone `CHORDBOOK_SPEC.md` grammar reference, streaming-safe ```` ```chordbook ```` rendering, BYOK OpenRouter + Local OpenAI-compatible chat with fast failover switching, collapsible reasoning traces, manual turn-by-turn **Continue** + toggleable free-play chord capture, competency tags with lightweight tutor suggestions, saved `./library/chats/`, and a validating **Save as Worksheet** compiler.

---

## 2. Phase 2 Bugfixes & Quality-of-Life Polish

Implement these first and verify they do not regress Phase 2 behavior:

### 2.1 Fix MIDI-In to MIDI-Out Loop (Note Doubling)
- **Bug:** Currently, when hardware MIDI Input and hardware MIDI Output are both selected (e.g., Yamaha Reface CP with Local Control ON), user-played hardware notes echo back to MIDI Output, causing doubled notes and max-volume perception.
- **Fix in `midi.svelte.ts` and `audio.ts`:** Tag every `noteOn`/`noteOff` call with its origin: `source: 'midi-in' | 'pointer' | 'tutor'`.
  - `tutor` and `pointer` events **always** route to the selected output (`smplr`, `va-synth`, or hardware `midi-out`, using `outputVelocity`).
  - `midi-in` events **only** trigger audio when a **local synth** (`piano`, `ep`, `organ`, `pad`, `va-synth`) is selected—**never** route `midi-in` back out to hardware `midi-out` unless an explicit `midiThru` setting (default `false`) is toggled ON.
  - Keep `midi-in` feeding `rawDown`, `sustained`, live highlights, matching, and `Chord.detect()` identically regardless of output selection.

### 2.2 Auto-Advance & Smooth Scroll Toggle
- Add persisted `autoAdvance = $state(true)` in `preferences.svelte.ts` and expose a compact **Auto-advance** toggle in `TopBar` (or the capture/controls group). - When a `user:` card enters `completed`: - If `autoAdvance === true`: after the brief completion flash (~350ms), set `activeIndex` to the next uncompleted interactive card in the active worksheet (or current chat turn) and scroll that card gently into view (`element.scrollIntoView({ behavior: 'smooth', block: 'nearest' })`), causing the scarlet bird mascot to glide to the newly focused card. - If `autoAdvance === false`: stay focused on the completed card until the user clicks another card.  ### 2.3 Warm Dark Mode Toggle - Add persisted `theme = $state<'light' | 'dark'>('light')` in `preferences.svelte.ts`, reflected onto `document.documentElement.dataset.theme` (`data-theme="light"` | `"dark"`).
- Add a clean sun/moon toggle button in `TopBar`.
- Define warm editorial dark tokens in `src/app.css` under `:root[data-theme='dark']`:
  - **Surfaces:** Warm espresso/charcoal paper (e.g. `--paper-bg: #1B1715`, `--card-bg: #241F1C`, `--card-muted: #2D2723`)—**no cold blue-slate Tailwind grays**.
  - **Ink & Borders:** Warm parchment ink (`--ink: #F4EDE4`, `--ink-muted: #B6ABA0`, `--border-ink: #E5D9CA` / muted warm border on inactive cards).
  - **Accents & Semantics:** Keep the *Her* scarlet/coral accent luminous and legible; tune orange/blue/green pills and piano fills for WCAG AA contrast on dark cards while keeping white/black piano keys clearly distinguishable (warm ivory white keys `#EFE7DB` + deep obsidian black keys `#141110` with visible stroke edges).
  - Verify both `sketchy` (`roughjs` strokes read `--border-ink` dynamically) and `clean` modes look intentional in dark mode.

### 2.4 Chord Symbol Typography
- Stop rendering chord pills (`Dm7`, `G7/B`, `Cmaj7`, `Cm7b5`), progression strips, and live `Chord.detect()` readouts in `JetBrains Mono`.
- Introduce `--font-chord` in `src/app.css` mapped to the clean humanist sans/editorial display stack (`DM Sans`, `Inter`, system-ui) with `font-variant-numeric: lining-nums tabular-nums` and slightly tighter tracking (`-0.01em`), reserving `JetBrains Mono` strictly for raw code snippets, BPM/ms readouts, and raw MIDI debug text.
- Add a pure display helper `formatChordLabel(symbol: string): string` (display-only—never mutate DSL strings) that renders `#` as `♯` and note-accidental `b` as `♭` (carefully avoiding letter `b` inside words like `sub`, e.g., match `^([A-G])b` and `/([A-G])b` and `b(5|9|11|13)`), making chord symbols crisp and legible like a real lead sheet.

---

## 3. Canonical Chordbook Reference (`CHORDBOOK_SPEC.md`)

Create a plain, self-contained Markdown file at the **repository root**: `CHORDBOOK_SPEC.md`.

### Purpose
1. **Universal copy-paste guide:** Users can copy `CHORDBOOK_SPEC.md` and hand it to *any* external LLM (Claude, ChatGPT, Gemini, local models) to generate guaranteed-valid Harmony Helper worksheets.
2. **Single source of truth inside the app:** Server prompts in `src/lib/server/prompts.ts` read/import `CHORDBOOK_SPEC.md` directly so the Tutor and Worksheet Compiler strictly obey the same grammar.

### Required Contents of `CHORDBOOK_SPEC.md`
- Brief overview of Harmony Helper worksheets (optional YAML frontmatter `title`/`tags`, standard Markdown prose interleaved with ```` ```chordbook ```` blocks).
- Complete directive table (`title`, `range`, `tempo`, `voicing`, `match`, `scale`, `mode`, `detect`, `tutor`, `user`) with defaults and valid values.
- Chord notation & voicing rules:
  - Standard chord symbols (`Dm7`, `G7`, `Cmaj7`, `Cm7b5`, `F#m7`, `Bb9`), slash chords (`G7/B`), explicit note lists (`[B3, D4, F4, G4]`), and `voicing: smooth`.
  - Range rule: default `C3-B4` (2 octaves); avoid extreme out-of-range voicings.
- Blind targets & OR syntax: `?Cmaj7`, `?(C || Cmaj7 || C6)`, `?Resolve(C || Cmaj7)`, and when to pair with `match: pcset` vs `match: exact`.
- Free-play sandbox syntax (`mode: free`, `scale: ...`, `detect: true`).
- Four concise, copy-pasteable valid examples covering: (1) Demo + Guided Resolution, (2) Smooth Voice Leading with Scale, (3) Blind Ear-Training Resolution, (4) Free-Play Exploration.
- **Strict Rules / Failure Modes to Avoid:**
  - Never invent directives outside the table.
  - Never use `/` for alternatives (`/` is strictly for slash-chord bass notes; use `||` for alternatives and `|` for sequential steps).
  - Never put comments or prose inside a ```` ```chordbook ```` block.
  - Keep exercises focused: 1–4 chords per step sequence, 1–2 interactive blocks per chat reply.

Surface a lightweight **"Copy DSL Spec"** button inside the AI Settings modal (or sidebar footer) that copies `CHORDBOOK_SPEC.md` to the clipboard.

---

## 4. Streaming-Safe Markdown Segmentation

Update `segmentMarkdown(source: string, options?: { streaming?: boolean })` in `src/lib/engine/music.ts`:

- **Problem:** During LLM token streaming, a response often ends mid-fence (e.g., ```` ```chordbook\ntitle: Cadence\ntutor: Dm ```` without a closing ```` ``` ````). Passing that to `parseChordbookBlock()` causes flashing red syntax errors and mounting/unmounting piano SVGs on every token.
- **Solution:**
  - Before calling `marked.lexer()`, when `options?.streaming === true`, check whether the trailing end of `source` contains an unclosed ```` ```chordbook ```` fence (regex matching the last opening ```` ```chordbook\b ```` with no subsequent closing ```` ``` ```` on its own line).
  - Split `source` into `completedPrefix` (everything before that unclosed fence) and `pendingRaw` (the partial fence).
  - Segment `completedPrefix` normally, and append `{ kind: 'chordbook-pending', id: 'pending-chordbook' }`.
  - Render `chordbook-pending` as a calm, fixed-height card skeleton matching the active `sketchy`/`clean` + `light`/`dark` theme with a subtle animated ink pulse and `"Composing interactive card…"` caption.
  - The instant the closing ```` ``` ```` arrives, `pendingRaw` becomes a complete ```` ```chordbook ```` segment and mounts cleanly as a real `<ChordbookCard>` with zero flicker.

---

## 5. AI Provider Layer & BYOK Quick-Switch Architecture

### 5.1 Provider Profiles (`preferences.svelte.ts` / `aiConfig.svelte.ts`)
Persist a list of quick-switchable provider profiles in `localStorage` (`harmony-helper:ai-profiles`):

```ts
export interface AIProviderProfile {
  id: string;
  label: string;                // e.g., "OpenRouter", "Local (LM Studio)", "Server Default (.env)"
  kind: 'openrouter' | 'local' | 'server-env';
  baseURL: string;              // e.g., "[https://openrouter.ai/api/v1](https://openrouter.ai/api/v1)" or "http://localhost:1234/v1"
  apiKey: string;               // blank for 'server-env' or unauthenticated local servers
  model: string;                // e.g., "google/gemini-2.5-flash" or local model ID
}
```

Ship three sensible default profiles out of the box:
1. **`server-env` ("Server Default (.env)"):** Uses server-side `OPENROUTER_API_KEY` (and optional `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL` from `.env`). Expose `GET /api/ai/status` returning `{ hasServerKey: boolean, defaultModel: string }` (never expose the actual key to the browser). Default active profile to `server-env` if `hasServerKey` is true, otherwise `openrouter`.
2. **`openrouter` ("OpenRouter (BYOK)"):** `baseURL: 'https://openrouter.ai/api/v1'`, user-supplied API key, editable model ID (with a few quick-pick presets + free-text input).
3. **`local` ("Local OpenAI-Compatible"):** `baseURL: 'http://localhost:1234/v1'`, optional key, editable model ID (with quick preset buttons for LM Studio `:1234/v1` and Ollama `:11434/v1`).

Allow users to add/duplicate custom profiles (e.g., two different OpenRouter models or backup keys) and **switch the active profile in 1 click** from a compact dropdown directly in the Chat header.

### 5.2 Server Provider Helper (`src/lib/server/ai.ts`)
- Resolve effective `{ baseURL, apiKey, model }` from the request payload, falling back to `$env/dynamic/private` (`OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL`) when `profile.kind === 'server-env'` or when `apiKey` is omitted and `baseURL` points to OpenRouter.
- Instantiate the model with `createOpenAICompatible({ name: 'harmony-provider', baseURL, apiKey: apiKey || 'not-needed', headers: ... })` (include optional `HTTP-Referer` and `X-Title: Harmony Helper` headers when calling `openrouter.ai`).
- Add `POST /api/ai/test` performing a tiny `generateText({ model, prompt: 'Reply with OK.', maxOutputTokens: 8 })` so the Settings modal can verify connectivity and display clear errors (invalid key, unreachable local server, bad model ID).
- Document `.env.example` at repo root with `OPENROUTER_API_KEY=`, `OPENROUTER_MODEL=google/gemini-2.5-flash`, `OPENROUTER_BASE_URL=https://openrouter.ai/api/v1`.

### 5.3 Graceful Error Recovery
If `/api/chat` or `/api/compile` fails (rate limit, 401, network drop), display a clean inline error banner inside the chat with the server's concise error message plus two immediate actions: **Retry** and **Switch Provider** (opens the quick-switcher / settings modal without losing the draft message or chat history).

---

## 6. Tutor Chat View, Reasoning Traces & Pedagogical Flow

### 6.1 Dual Workspace Shell (`+page.svelte`)
The app now operates cleanly across two main views switched via the sidebar (`Worksheets` vs. `Chats`):
- **`WorksheetView`:** Existing read-only `.md` worksheet experience (unchanged except for Phase 2 fixes).
- **`ChatView`:** Live interactive AI tutor thread using the exact same `<ChordbookCard>`, `<Piano2Octave>`, MIDI/audio engine, and `<BirdMascot>`.

### 6.2 Single-Model Tutor Route (`POST /api/chat`)
- Accepts `{ messages, provider, competencyProfile, freePlaySummary? }`.
- Builds the **Tutor System Prompt** (`src/lib/server/prompts.ts`) combining:
  1. Role: Concise, encouraging, music-theory-accurate harmony tutor. Prefer hands-on playing over long lectures.
  2. Embedded `CHORDBOOK_SPEC.md` rules (strict grammar adherence).
  3. Pedagogical pacing: Embed 1–2 focused ```` ```chordbook ```` exercises per turn; after introducing a concept, often follow up with either a blind resolution (`?(...)`) or a `mode: free` card asking the student to invent a short progression to check understanding.
  4. Injected student **Knowledge Profile** (`Confident`, `Learning`, `Unseen` topics) so the tutor avoids re-explaining confident fundamentals and scaffolds unseen ones.
  5. Instruction for optional lightweight competency suggestions (see §7.2).
- Streams via `streamText({ model, system, messages: convertToModelMessages(messages) })` and returns `result.toUIMessageStreamResponse({ sendReasoning: true })` (verify exact option name in installed `ai` `.d.ts`).

### 6.3 Collapsible Reasoning / Thinking Traces (`ChatMessage.svelte`)
Support reasoning traces across both cloud reasoning models and local models without leaking chain-of-thought into Markdown:
1. Render native AI SDK `part.type === 'reasoning'` chunks inside a sleek, collapsed-by-default disclosure toggle (`"Thought process"` / `"Thinking…"` while streaming).
2. Also strip/extract raw `<think>...</think>` blocks (including unclosed `<think>...` mid-stream) from `part.type === 'text'` before passing visible text into `segmentMarkdown()`, routing the extracted text into the exact same collapsible disclosure block.

### 6.4 Shared MIDI Focus & Bird Perch in Chat
- Every ```` ```chordbook ```` block across all assistant messages in the active chat receives a deterministic global card key (`${message.id}:${localIndex}`).
- Only **one** card in the entire chat thread holds `activeCardKey` at a time. Clicking any card (even in an earlier turn) claims MIDI focus and glides the scarlet bird mascot to that card's corner perch.
- When an assistant turn finishes streaming and contains interactive cards, if `autoAdvance` is ON, focus the first interactive card of that new turn automatically.

### 6.5 Latest-Turn Staged **Continue** Bar & Free-Play Capture Toggle
Do **not** auto-submit messages when a student finishes a card.
- Monitor cards belonging to the **most recent assistant message** only:
  - Track per-card status (`completed`, `skipped`, `hintsUsed`) via the Phase 2 `onCardComplete` hook (also add a subtle **Skip** action on active `user:` cards inside Chat).
  - Once at least one card in the latest turn is completed/skipped—or whenever the student plays on a `mode: free` card in the latest turn—surface a compact **staged context bar** directly above the chat input composer showing:
    - Status chips (e.g., `✓ Cadence Resolution (0 hints)`).
    - If a `mode: free` card is active in the latest turn and **Capture free-play** is toggled `ON`, show a live editable/clearable chord trail chip (e.g., `Played: Cmaj7 → Am7 → Dm7 → G7 [×]`).
    - A primary **Continue** button.
- **Free-Play Chord Trail Capture (Toggleable, Lightweight):**
  - Expose a compact toggle (`Capture free-play`, default `ON`, persisted in `preferences.svelte.ts`) on the composer bar or free-play card footer.
  - While active on a `mode: free` card in the latest turn, debounce `Chord.detect()` output by `400ms` (requiring >= 3 distinct pitch classes held or recently struck) so passing finger slips are ignored. Append the top chord label only when it differs from the previous captured chord, capped at `12` chords, with a one-click **Clear** icon.
- **Submitting:**
  - Clicking **Continue** sends a clean concise user message summarizing the staged card status (plus the captured free-play chord trail if present and toggle is ON) asking the tutor for feedback or the next step.
  - If the student instead types their own question and hits Send, prepend/attach the staged status cleanly as context and clear the staged bar.

---

## 7. Competency / Knowledge Profile & Lightweight Tutor Suggestions

### 7.1 Knowledge Profile Drawer (`CompetencyDrawer.svelte`)
- Accessible from a compact **"Knowledge"** pill button in the Chat header (showing counts, e.g., `3 Confident · 2 Learning`).
- Ships with curated default harmony topics:
  `triads`, `7th-chords`, `inversions`, `voice-leading`, `diatonic-functions`, `ii-V-I`, `secondary-dominants`, `modal-interchange`, `tritone-substitution`, `extended-chords`
- Plus a minimal inline input (`+ Add topic`) for custom concepts (e.g., `quartal-voicings`, `backdoor-cadence`).
- Clicking any topic pill cycles its state cleanly: `Unseen` -> `Learning` -> `Confident` -> `Unseen` (persisted in `localStorage` under `harmony-helper:competency`).
- Injected into `/api/chat` as a compact structured block in the system prompt.

### 7.2 Lightweight Tutor Tag Suggestions (Zero Tool-Call Complexity)
- Instruct the Tutor in the system prompt that—only when the student clearly demonstrates or explicitly mentions a skill change—it may append up to 2 lightweight HTML comment directives at the very end of its reply:
  ```html
  <!-- suggest-tag: ii-V-I=learning -->
  <!-- suggest-tag: secondary-dominants=confident -->
  ```
- In the client message parser, strip all `<!-- suggest-tag: ... -->` comments from visible Markdown before rendering and extract them onto the message.
- On the latest assistant message, render any suggestion whose target level differs from the user's current profile as a tiny, non-intrusive pill below the message:
  `Mark "ii-V-I" as Learning?` `[Apply]` `[×]`
- Clicking `[Apply]` updates the Knowledge Profile immediately; dismissing hides the pill. Zero extra LLM roundtrips or provider tool-calling quirks.

---

## 8. Worksheet Compiler ("Save as Worksheet")

Turn any live chat session into a clean, permanent, reusable `.md` worksheet under `./library/worksheets/`.

### 8.1 UI Flow (`CompileModal.svelte`)
- Clicking **Save as Worksheet** in the Chat header opens a compact modal:
  - **Title** (pre-filled from chat title, editable)
  - **Destination Folder** (dropdown of existing folders from `library.svelte.ts` + option to type a new folder name)
  - **Filename** (auto-slugified from title, editable, `.md` enforced)
  - **Compile & Save** button showing clear progress states (`Compiling transcript…` -> `Validating chordbook blocks…` -> `Repairing 1 block…` if needed -> `Saved!`).
- On success, refresh the sidebar `Worksheets` tree, store `compiledWorksheetPath` on the saved chat JSON, and show an **"Open Worksheet"** button that jumps straight to the newly compiled worksheet in `WorksheetView`.

### 8.2 Compiler Server Route (`POST /api/compile`)
1. Accepts `{ messages, title, folder, filename, provider }`.
2. Strips `<think>` / reasoning parts from the transcript and sends the cleaned conversation to `generateText()` using a dedicated **Worksheet Compiler System Prompt** + the full embedded `CHORDBOOK_SPEC.md`:
   - Distill the chat into a polished, self-contained educational `.md` worksheet with YAML frontmatter (`title`, `tags`).
   - Remove conversational filler ("Great job!", "Let me know when ready", failed user attempts, system status chips).
   - Preserve and polish the best explanations and sequence the interactive ```` ```chordbook ```` exercises cleanly (demonstration -> guided practice -> blind/free-play capstone where appropriate).
   - Output **raw Markdown only** (no outer wrapping code fence around the entire document).
3. **Deterministic Server-Side Validation + 1x Repair Loop:**
   - Run the generated Markdown through `segmentMarkdown(md)` and inspect every `chordbook` segment (`music.ts`).
   - Collect any segment where `spec.ok === false` (along with its exact `errors`), or flag if zero `chordbook` blocks exist.
   - If validation fails, run **at most 1 automatic repair call** to `generateText()` supplying the draft Markdown and the exact parser errors, instructing the model to fix only the invalid blocks and return the complete clean Markdown.
   - Re-validate; even if a minor warning remains, return `{ content, validationWarnings, savedPath }` cleanly rather than throwing away the compiled draft.
4. Write the compiled `.md` to `./library/worksheets/<folder>/<filename>.md` using the existing safe path-resolution helper from Phase 2 (or return the content for client `localStorage` save if running without filesystem write access).

---

## 9. Library Sidebar Tabs & `./library/chats/` Persistence

### 9.1 Sidebar Tabs (`LibrarySidebar.svelte`)
- Activate the two-tab header prepared in Phase 2: **`Worksheets`** | **`Chats`**.
- **`Worksheets` tab:** Existing foldered `.md` library (with visual badge/refresh when a chat compiles a new worksheet into it).
- **`Chats` tab:**
  - Primary **`+ New Chat`** button at top.
  - Chronological list (most recently updated first) of saved tutor chats showing chat title, message count / relative timestamp, subtle badge if compiled (`Worksheet saved`), and hover delete button (with confirmation).
  - Clicking a chat switches the main workspace to `ChatView` and loads that chat; clicking a worksheet switches to `WorksheetView`.

### 9.2 Chat Storage Routes (`src/routes/api/library/chats/...`)
Persist chats as JSON under `./library/chats/<safe-id>.json` (create `./library/chats/` automatically if missing; enforce strict ID sanitization `/^[a-zA-Z0-9_-]+$/` to prevent path traversal):

```ts
export interface SavedChatRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: unknown[];                    // AI SDK UIMessage[]
  cardStates: Record<string, { status: 'completed' | 'skipped'; hintsUsed: number }>;
  compiledWorksheetPath?: string;
}
```

- `GET /api/library/chats` — Returns sorted metadata list (`id`, `title`, `updatedAt`, `messageCount`, `compiledWorksheetPath`).
- `GET /api/library/chats/[id]` — Returns full `SavedChatRecord`.
- `POST /api/library/chats` — Upserts `./library/chats/<id>.json` (auto-save after each completed assistant turn and on card completion).
- `DELETE /api/library/chats/[id]` — Deletes the chat JSON file.
- **Browser Fallback (`chats.svelte.ts`):** Mirror `library.svelte.ts`—if `/api/library/chats` is unreachable, fall back seamlessly to `localStorage` (`harmony-helper:chats`).

---

## 10. Target Project Layout (Additions & Modified Files)

```text
CHORDBOOK_SPEC.md                                # Root canonical DSL v2 guide (copy-pasteable + imported into prompts)
.env.example                                     # OPENROUTER_API_KEY / OPENROUTER_MODEL / OPENROUTER_BASE_URL
library/
├── worksheets/                                  # Existing Phase 2 .md worksheets (compiler writes here)
└── chats/                                       # Saved JSON tutor chats (.gitkeep)
src/
├── app.css                                      # Warm dark theme tokens + --font-chord typography
├── lib/
│   ├── types.ts                                 # AIProviderProfile, CompetencyProfile, SavedChatRecord, pending segment
│   ├── engine/
│   │   ├── music.ts                             # Streaming-safe segmentMarkdown(), formatChordLabel()
│   │   ├── audio.ts                             # Source-aware routing (fixes midi-in -> midi-out loop)
│   │   ├── midi.svelte.ts                       # Tags noteOn/noteOff with origin ('midi-in'|'pointer'|'tutor')
│   │   ├── preferences.svelte.ts                # Adds theme, autoAdvance, midiThru, captureFreePlay, competency, AI profiles
│   │   ├── worksheet.svelte.ts                  # Respects autoAdvance toggle + smooth scroll
│   │   └── chats.svelte.ts                      # Chat library store (API + localStorage fallback, active chat state)
│   ├── server/
│   │   ├── ai.ts                                # createOpenAICompatible resolver + .env fallback
│   │   ├── prompts.ts                           # Imports CHORDBOOK_SPEC.md -> buildTutorPrompt(), buildCompilerPrompt()
│   │   └── paths.ts                             # Shared path-traversal-safe helpers for library/worksheets & library/chats
│   └── components/
│       ├── TopBar.svelte                        # Adds dark-mode toggle, Auto-advance toggle
│       ├── LibrarySidebar.svelte                # Activates Worksheets | Chats tabs + New Chat
│       ├── ChordbookCard.svelte                 # Uses --font-chord + formatChordLabel(); adds Skip button in chat mode
│       ├── ChatView.svelte                      # AI SDK Chat UI, provider quick-switch, staged Continue + free-play trail
│       ├── ChatMessage.svelte                   # Reasoning/<think> disclosure, streaming chordbook cards, tag suggestions
│       ├── AISettingsModal.svelte               # BYOK OpenRouter/Local profiles, Test Connection, Copy DSL Spec
│       ├── CompetencyDrawer.svelte              # Knowledge Profile topic pills (Unseen/Learning/Confident + custom)
│       └── CompileModal.svelte                  # Save as Worksheet folder/title picker + validation status
└── routes/
    ├── +page.svelte                             # Switches main pane between WorksheetView and ChatView
    └── api/
        ├── ai/
        │   ├── status/+server.ts                # GET server .env availability (never exposes key)
        │   └── test/+server.ts                  # POST lightweight provider connection test
        ├── chat/+server.ts                      # POST streaming tutor endpoint (AI SDK streamText)
        ├── compile/+server.ts                   # POST worksheet compiler + music.ts validation & 1x repair loop
        └── library/
            └── chats/
                ├── +server.ts                   # GET list, POST upsert chat JSON
                └── [id]/+server.ts              # GET & DELETE chat JSON
```

---

## 11. Implementation Sequence & Verification Checklist

Build and verify in vertical slices:

1. **Phase 2 Fixes & Polish:** Source-tagged MIDI routing (`audio.ts`, `midi.svelte.ts`), `autoAdvance` toggle + smooth scroll, warm dark theme (`app.css`, `TopBar.svelte`), and `--font-chord` + `formatChordLabel()`.
2. **Canonical Grammar & Streaming Parser:** Write `CHORDBOOK_SPEC.md`, add streaming-safe unclosed fence handling to `segmentMarkdown()`, and expand Vitest unit tests covering:
   - Unclosed trailing ```` ```chordbook ```` emitting `chordbook-pending` when `streaming: true`, then resolving cleanly once closed.
   - `formatChordLabel()` rendering `F#m7` -> `F♯m7`, `Bb9` -> `B♭9`, `Cm7b5` -> `Cm7♭5`, `G7/B` -> `G7/B`.
   - `<think>` extraction and `<!-- suggest-tag: ... -->` parsing/stripping.
   - MIDI-in events not calling outbound `midi-out` when `midiThru` is `false`, while `tutor` and `pointer` events still send to `midi-out`.
3. **Server AI & Chat Persistence:** Implement `src/lib/server/ai.ts`, `prompts.ts`, `/api/ai/status`, `/api/ai/test`, `/api/chat`, `/api/compile`, and `/api/library/chats/*`.
4. **BYOK Settings, Knowledge Profile & Sidebar Tabs:** Build `AISettingsModal.svelte`, `CompetencyDrawer.svelte`, `chats.svelte.ts`, and activate the `Chats` tab in `LibrarySidebar.svelte`.
5. **Tutor Chat UI & Worksheet Compiler:** Build `ChatView.svelte`, `ChatMessage.svelte`, and `CompileModal.svelte` wired to shared MIDI focus, the bird mascot, staged **Continue** + toggleable free-play capture, tag suggestion pills, and end-to-end compilation.

### Definition of Done (Verification Checklist)
- [ ] `pnpm check`, `pnpm test`, and `pnpm build` pass with zero TypeScript or Svelte 5 rune errors.
- [ ] **MIDI Loop Fix:** With hardware MIDI In + MIDI Out both pointed at the same controller (and `MIDI Thru` off), playing keys on the hardware controller highlights keys and matches chords cleanly **without** echoing doubled notes back to MIDI Out; clicking **Play Demo** or clicking SVG keys still outputs sound to MIDI Out at `outputVelocity`.
- [ ] **Auto-Advance:** Completing a card advances focus and smoothly scrolls to the next uncompleted card when `Auto-advance` is ON, and stays put when OFF.
- [ ] **Warm Dark Mode & Chord Font:** Dark mode switches seamlessly across `Sketchy` and `Clean` modes with warm paper/ink contrast; chord pills render in readable humanist/editorial typography with `♯`/`♭` rather than monospace.
- [ ] **`CHORDBOOK_SPEC.md`:** Exists at repo root, accurately documents every DSL v2 feature, can be copied from the UI, and is imported directly by `src/lib/server/prompts.ts`.
- [ ] **BYOK & Fast Switch:** Connecting via `.env` fallback, OpenRouter BYOK key, or a Local OpenAI-compatible URL works; Test Connection verifies config; failing requests show an inline error with 1-click provider switching.
- [ ] **Streaming & Reasoning:** Streaming an assistant reply with ```` ```chordbook ```` shows a calm placeholder card until the fence closes (zero red error flicker), and reasoning/`<think>` traces stay neatly collapsed.
- [ ] **Pedagogical Loop:** Completing or skipping a card in the latest turn stages a status chip + manual **Continue** button (never auto-sends); playing chords on a `mode: free` card captures a clean deduplicated chord trail when the capture toggle is ON.
- [ ] **Knowledge Profile:** Toggling topic mastery updates subsequent tutor prompts; `<!-- suggest-tag: ... -->` comments are stripped from prose and render as dismissible one-click apply pills.
- [ ] **Worksheet Compiler & Library:** Clicking **Save as Worksheet** distills the chat, validates/repairs every ```` ```chordbook ```` block server-side, saves a clean `.md` into `./library/worksheets/<folder>/`, appears immediately in the `Worksheets` sidebar tab, and opens cleanly in `WorksheetView`.
- [ ] **Saved Chats:** Conversations persist under `./library/chats/*.json` (with `localStorage` fallback), reload cleanly from the `Chats` tab, and remain visually distinct from finalized `Worksheets`.