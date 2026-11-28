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
 * Records a wrapped MIDI hit into the rolling window, prunes expired entries,
 * and checks for strict exact chord equality.
 *
 * Step-transition bleed guard: if the chord matches, immediately clears `hits`
 * so shared tones cannot bleed into the next step's window.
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
