# Harmony Helper — Chordbook DSL v2 Reference

A **Harmony Helper worksheet** is a standard Markdown (`.md`) document that interleaves concise music-theory prose with interactive ```` ```chordbook ```` fenced code blocks. Each ```` ```chordbook ```` block renders an interactive two-octave piano card with audio playback, MIDI/pointer chord matching, optional scale overlays, and live chord detection.

## Worksheet Structure

Worksheets may begin with optional YAML frontmatter (`title` and `tags`), followed by normal Markdown headings, paragraphs, lists, and one or more ```` ```chordbook ```` blocks:

```markdown
---
title: Smooth ii–V–I Voice Leading
tags: [ii-V-I, voice-leading, inversions]
---

# Smooth ii–V–I Voice Leading

Short explanation prose...
```

---

## Directive Reference

Every line inside a ```` ```chordbook ```` block MUST use `key: value` syntax from the table below:

| Directive | Default | Valid Values | Purpose |
| :--- | :--- | :--- | :--- |
| `title` | *(auto)* | Any short text | Card heading displayed above the keyboard. |
| `range` | `C3-B4` | `<Note>-<Note>` spanning ≥ 1 octave (2-octave standard: `C3-B4`, `F2-E4`, etc.) | Keyboard display range; out-of-range notes wrap by octaves into this window. |
| `tempo` | `90` | Integer `20`–`300` (BPM) | Playback tempo for the `tutor:` demo sequence. |
| `voicing` | `root` | `root` \| `smooth` | `root` stacks chords monotonically from the root; `smooth` chooses compact voice-led inversions with minimal hand motion. |
| `match` | `exact` | `exact` \| `pcset` | `exact` requires the exact MIDI pitch set shown; `pcset` accepts any inversion/octave of the chord's pitch classes (extra wrong notes are still rejected). |
| `scale` | *(none)* | Any standard scale name (e.g., `C major`, `D dorian`, `G mixolydian`, `A harmonic minor`) | Overlays subtle scale-tone hatch and indicator dots on keys in the scale. |
| `mode` | `guided` (or `free` if neither `tutor` nor `user` is given) | `guided` \| `free` | `guided` runs demo / target-matching exercises; `free` provides an open sandbox keyboard. |
| `detect` | `false` (`true` when `mode: free`) | `true` \| `false` | Displays a live detected chord name as the student plays. |
| `tutor` | *(none)* | Pipe-separated chords: `Dm7 \| G7 \| Cmaj7` | Demo sequence played by the tutor when the student clicks **Play Demo**. |
| `user` | *(none)* | Pipe-separated target steps (supports `?` blind and `\|\|` alternatives) | Interactive sequence the student must play to complete the card. |

---

## Chord Notation & Voicing Rules

1. **Standard Chord Symbols:** Use standard jazz/pop symbols such as `C`, `Dm7`, `G7`, `Cmaj7`, `Cm7b5`, `F#m7`, `Bb9`, `G13sus4`, `Edim7`, `Abmaj7`.
2. **Slash Chords (Inversions / Bass Notes):** Use `/` strictly for an explicit bass note, e.g., `G7/B`, `Dm7/F`, `Cmaj7/E`. The bass pitch class is placed as the lowest note in the card's range.
3. **Explicit Note Lists:** Use square brackets for an exact voicing: `[B3, D4, F4, G4]`.
4. **Smooth Voice Leading:** Set `voicing: smooth` to automatically choose close-position inversions across the `tutor:` and `user:` progression. Explicit slash chords (`G7/B`) and bracketed note lists (`[B3, D4, F4, G4]`) always override `voicing: smooth`.
5. **Range Rule:** Default keyboard range is `C3-B4` (24 keys, 2 octaves). Avoid extreme out-of-range voicings; notes outside `range` wrap by octaves into the 2-octave window.

---

## Blind Targets & OR Alternatives

- **Blind target (`?`):** Prefix a step in `user:` with `?` to hide target key highlights and conceal the chord name until solved (or until the student clicks **Hint / Reveal**):
  - `user: ?Cmaj7`
- **Multiple valid answers (`||`):** Wrap alternatives in parentheses separated by `||`:
  - `user: ?(C || Cmaj7 || C6)`
- **Named blind prompt:** Add a short prompt label before the parentheses:
  - `user: ?Resolve(C || Cmaj7 || C6)`
- **Pairing `match: pcset` vs `match: exact`:**
  - Use `match: pcset` for ear-training, blind resolutions, or any exercise where the student may play any inversion.
  - Use `match: exact` when practicing a specific voicing, slash-chord inversion, or explicit bracketed fingering.

---

## Free-Play Sandbox Syntax

Use `mode: free` (optionally with `scale:` and `detect: true`) for open improvisation, motif exploration, or student-invented progressions:

```chordbook
title: D Dorian Exploration
mode: free
scale: D dorian
detect: true
```

---

## Four Valid Copy-Paste Examples

### 1. Demo + Guided Resolution
```chordbook
title: The Classic ii–V–I Resolution
range: C3-B4
tempo: 84
tutor: Dm7 | G7
user: Cmaj7
```

### 2. Smooth Voice Leading with Scale Context
```chordbook
title: Voice-Led ii–V–I in C Major
voicing: smooth
match: pcset
scale: C major
tempo: 78
tutor: Dm7 | G7 | Cmaj7
user: Dm7 | G7 | Cmaj7
```

### 3. Blind Ear-Training Resolution
```chordbook
title: Hear and Resolve the Cadence
voicing: smooth
match: pcset
scale: C major
tempo: 80
tutor: Dm7 | G7
user: ?Resolve(C || Cmaj7 || C6)
```

### 4. Free-Play Exploration
```chordbook
title: Modal Interchange Sandbox (C Major / C Minor)
mode: free
scale: C aeolian
detect: true
```

---

## Strict Rules & Failure Modes to Avoid

- **NEVER invent directives** outside the 10 valid keys (`title`, `range`, `tempo`, `voicing`, `match`, `scale`, `mode`, `detect`, `tutor`, `user`).
- **NEVER use `/` for chord alternatives.** `/` is strictly for slash-chord bass notes (like `G7/B`). Use `||` for alternatives (`(C || Cmaj7)`) and single `|` for sequential steps (`Dm7 | G7 | Cmaj7`).
- **NEVER put comments (`#`, `//`) or prose** inside a ```` ```chordbook ```` block. Every non-empty line must be `key: value`.
- **Keep exercises focused:** 1–4 chords per step sequence, and 1–2 interactive ```` ```chordbook ```` blocks per chat reply.
