import { Chord, Note } from 'tonal';
import type { ChordAlternative, MatchPolicy } from '../types';

export function isExactChordMatch(
	candidate: ReadonlySet<number>,
	target: ReadonlySet<number>
): boolean {
	if (target.size === 0 || candidate.size !== target.size) return false;
	for (const n of target) {
		if (!candidate.has(n)) return false;
	}
	return true;
}

/**
 * Pitch-class set strict equality (inversion-agnostic, stray notes still rejected).
 */
export function isPcSetMatch(
	candidate: ReadonlySet<number>,
	target: ReadonlySet<number>
): boolean {
	if (target.size === 0 || candidate.size === 0) return false;

	const candPcs = new Set<number>();
	for (const n of candidate) {
		candPcs.add(((n % 12) + 12) % 12);
	}

	const targetPcs = new Set<number>();
	for (const n of target) {
		targetPcs.add(((n % 12) + 12) % 12);
	}

	if (candPcs.size !== targetPcs.size) return false;
	for (const pc of targetPcs) {
		if (!candPcs.has(pc)) return false;
	}
	return true;
}

/**
 * Checks whether `candidate` satisfies ANY alternative in a UserChordStep
 * under the card's `MatchPolicy` (`exact` or `pcset`).
 * Never allows superset matching (holding extra wrong notes always fails).
 */
export function isStepMatch(
	candidate: ReadonlySet<number>,
	alternatives: readonly ChordAlternative[],
	policy: MatchPolicy = 'exact'
): ChordAlternative | null {
	for (const alt of alternatives) {
		const targetSet = new Set(alt.midiNotes);
		const matched =
			policy === 'pcset'
				? isPcSetMatch(candidate, targetSet)
				: isExactChordMatch(candidate, targetSet);
		if (matched) return alt;
	}
	return null;
}

export function pruneWindowHits(
	hits: Map<number, number>,
	now: number,
	windowMs: number
): void {
	for (const [midi, ts] of hits) {
		if (now - ts > windowMs) {
			hits.delete(midi);
		}
	}
}

export function recordWindowHit(
	hits: Map<number, number>,
	wrappedMidi: number,
	now: number,
	windowMs: number
): Set<number> {
	hits.set(wrappedMidi, now);
	pruneWindowHits(hits, now, windowMs);
	return new Set(hits.keys());
}

/**
 * Phase 1 compatible single-target rolling window match.
 */
export function evaluateWindowMatch(
	hits: Map<number, number>,
	wrappedMidi: number,
	target: ReadonlySet<number>,
	now: number,
	windowMs: number
): boolean {
	const candidate = recordWindowHit(hits, wrappedMidi, now, windowMs);
	if (isExactChordMatch(candidate, target)) {
		hits.clear();
		return true;
	}
	return false;
}

/**
 * DSL v2 rolling-window match supporting OR alternatives and `exact` | `pcset` policy.
 * Clears `hits` immediately upon match to prevent step-transition bleed.
 */
export function evaluateWindowStepMatch(
	hits: Map<number, number>,
	wrappedMidi: number,
	alternatives: readonly ChordAlternative[],
	policy: MatchPolicy,
	now: number,
	windowMs: number
): ChordAlternative | null {
	const candidate = recordWindowHit(hits, wrappedMidi, now, windowMs);
	const matched = isStepMatch(candidate, alternatives, policy);
	if (matched) {
		hits.clear();
		return matched;
	}
	return null;
}

/**
 * Detects a human-readable chord label from currently sounding raw MIDI notes.
 * Returns `—` when empty, note names for 1–2 distinct pitch classes,
 * and `Chord.detect()` top result for 3+ distinct pitch classes.
 */
export function detectChordFromMidi(rawMidiNotes: Iterable<number>): string {
	const sorted = [...new Set(rawMidiNotes)].sort((a, b) => a - b);
	if (sorted.length === 0) return '—';

	const noteNames = sorted.map((m) => Note.fromMidi(m)).filter(Boolean);
	if (noteNames.length === 0) return '—';

	const distinctPcs = new Set(sorted.map((m) => ((m % 12) + 12) % 12));
	if (distinctPcs.size < 3) {
		return noteNames.join(' · ');
	}

	const detected = Chord.detect(noteNames);
	if (detected.length > 0) {
		return detected[0];
	}

	return noteNames.join(' · ');
}
