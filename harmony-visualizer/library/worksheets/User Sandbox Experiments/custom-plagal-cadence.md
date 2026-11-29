---
title: Custom Plagal Cadence
tags: [G-major, ii-V-I, modal-interchange, voice-leading]
---

# Custom Plagal Cadence

## G Major Scale Guide

**Notes:** G A B C D E F♯ (one sharp, F♯)

**Right hand fingering (2 octaves):** 1-2-3-1-2-3-4-5 · 1-2-3-1-2-3-4-5
**Left hand fingering (2 octaves):** 5-4-3-2-1-3-2-1 · 5-4-3-2-1-3-2-1

The scale overlay hatches every scale tone in the two-octave window, so you can see F♯ where F natural would normally sit.

## Sandbox

Play freely. Because `detect: true` is set, the card names each chord as you play it, so you can check your voicings in real time.

```chordbook
title: G Major Sandbox — Play Anything
mode: free
range: G3-F#5
scale: G major
detect: true
```

## Diatonic 7th Chords in G Major

| Degree | Chord |
| :--- | :--- |
| I | Gmaj7 |
| ii | Am7 |
| iii | Bm7 |
| IV | Cmaj7 |
| V | D7 |
| vi | Em7 |
| vii | F♯m7♭5 |

## ii–V–I in G with Smooth Voice Leading

Am7 and D7 hand off to Gmaj7 with minimal hand motion. Play along with the demo, then play it back yourself.

```chordbook
title: ii–V–I in G — Smooth Voice Leading
voicing: smooth
match: pcset
scale: G major
tempo: 76
tutor: Am7 | D7 | Gmaj7
user: Am7 | D7 | Gmaj7
```

**Exercise:** Play a Gmaj7 in root position, then find the closest possible voicing of Cmaj7 without moving your hand more than a step or two. The detector will confirm the chord. Your ears will confirm whether you found the smooth voicing.

## Modal Interchange: The Cm(maj7)/B Pivot

A progression of Gmaj7 → Em9 → Cmaj7 → CmMaj7/B shows several useful techniques:

- **Gmaj7 → Em9:** The harmony stays put while the bass moves down a third, creating motion without a change of color. Em9 is E plus Gmaj7.
- **Em9 → Cmaj7:** The bass descends in thirds (G → E → C), a clean and purposeful line.
- **Cmaj7 → CmMaj7/B:** The 7th (B) goes into the bass, and E drops chromatically to E♭. This is modal interchange: Cm borrowed from G minor. It has a noir, neo-soul character.

Note that the G major overlay will not hatch E♭, because it sits outside the key. Hearing that single chromatic step is the point of the exercise.

```chordbook
title: Your Progression — Replay with Scale Context
voicing: smooth
match: pcset
scale: G major
tempo: 72
tutor: Gmaj7 | Em9 | Cmaj7 | CmMaj7/B
user: Gmaj7 | Em9 | Cmaj7 | CmMaj7/B
```

## Pivoting into G Minor

G, C, E♭, and B are all diatonic to G harmonic minor, so CmMaj7/B works as a pivot into G minor. The bass slide from B to A (CmMaj7/B → Am7♭5) is the only motion needed to begin a minor ii–V–i.

```chordbook
title: Pivot into G Minor — ii-V-i
voicing: smooth
match: pcset
scale: G harmonic minor
tempo: 72
tutor: CmMaj7/B | Am7b5 | D7 | Gm
user: CmMaj7/B | Am7b5 | D7 | Gm
```

## Blind Check: Resolve the ii–V

Play the ii–V and let your ear find the tonic without looking at the keys.

```chordbook
title: Hear and Resolve the Minor Cadence
voicing: smooth
match: pcset
scale: G harmonic minor
tempo: 72
tutor: Am7b5 | D7
user: ?Resolve(Gm || Gm7 || Gm6)
```