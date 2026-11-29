import { describe, expect, it } from 'vitest';
import {
	detectChordFromMidi,
	evaluateWindowMatch,
	evaluateWindowStepMatch,
	isExactChordMatch,
	isPcSetMatch,
	isStepMatch,
	recordWindowHit
} from './matcher';
import { parseChordbookBlock } from './music';

describe('isExactChordMatch', () => {
	const dm7 = new Set([50, 53, 57, 60]);

	it('passes on exact set equality', () => {
		expect(isExactChordMatch(new Set([50, 53, 57, 60]), dm7)).toBe(true);
	});

	it('rejects when an extra wrong note is held', () => {
		expect(isExactChordMatch(new Set([50, 53, 57, 60, 62]), dm7)).toBe(false);
	});

	it('rejects when a note is missing', () => {
		expect(isExactChordMatch(new Set([50, 53, 57]), dm7)).toBe(false);
	});

	it('rejects empty targets', () => {
		expect(isExactChordMatch(new Set(), new Set())).toBe(false);
	});
});

describe('isPcSetMatch & isStepMatch (OR alternatives + inversions)', () => {
	it('accepts inversions under pcset (E3, G3, B3, C4 for Cmaj7) while rejecting stray notes', () => {
		const cmaj7Root = new Set([48, 52, 55, 59]); // C3 E3 G3 B3
		const cmaj7FirstInv = new Set([52, 55, 59, 60]); // E3 G3 B3 C4
		const cmaj7PlusStray = new Set([52, 55, 59, 60, 62]); // + D4

		expect(isPcSetMatch(cmaj7FirstInv, cmaj7Root)).toBe(true);
		expect(isPcSetMatch(cmaj7PlusStray, cmaj7Root)).toBe(false);
	});

	it('passes ?(C || Cmaj7) on C or Cmaj7 and rejects C + D (no superset exploit)', () => {
		const spec = parseChordbookBlock('user: ?(C || Cmaj7)');
		expect(spec.ok).toBe(true);
		if (!spec.ok) return;

		const alts = spec.user[0].alternatives;
		// C3 E3 G3 = [48, 52, 55]
		expect(isStepMatch(new Set([48, 52, 55]), alts, 'exact')?.symbol).toBe('C');
		// C3 E3 G3 B3 = [48, 52, 55, 59]
		expect(isStepMatch(new Set([48, 52, 55, 59]), alts, 'exact')?.symbol).toBe('Cmaj7');
		// C + D (superset) must be rejected under both exact and pcset
		expect(isStepMatch(new Set([48, 50, 52, 55]), alts, 'exact')).toBeNull();
		expect(isStepMatch(new Set([48, 50, 52, 55]), alts, 'pcset')).toBeNull();
	});
});

describe('rolling window matcher', () => {
	const dm7 = new Set([50, 53, 57, 60]);

	it('matches when notes are arpeggiated within windowMs and clears buffer on match', () => {
		const hits = new Map<number, number>();
		expect(evaluateWindowMatch(hits, 50, dm7, 1000, 300)).toBe(false);
		expect(evaluateWindowMatch(hits, 53, dm7, 1080, 300)).toBe(false);
		expect(evaluateWindowMatch(hits, 57, dm7, 1160, 300)).toBe(false);
		expect(evaluateWindowMatch(hits, 60, dm7, 1240, 300)).toBe(true);
		expect(hits.size).toBe(0);
	});

	it('prunes expired hits outside windowMs', () => {
		const hits = new Map<number, number>();
		recordWindowHit(hits, 50, 1000, 300);
		recordWindowHit(hits, 53, 1100, 300);
		recordWindowHit(hits, 57, 1200, 300);
		const matched = evaluateWindowMatch(hits, 60, dm7, 1350, 300);
		expect(matched).toBe(false);
		expect(hits.has(50)).toBe(false);
		expect(hits.has(60)).toBe(true);
	});

	it('supports OR alternatives and pcset in rolling window mode', () => {
		const spec = parseChordbookBlock('match: pcset\nuser: ?(C || Cmaj7)');
		expect(spec.ok).toBe(true);
		if (!spec.ok) return;

		const hits = new Map<number, number>();
		const alts = spec.user[0].alternatives;
		expect(evaluateWindowStepMatch(hits, 52, alts, 'pcset', 1000, 300)).toBeNull();
		expect(evaluateWindowStepMatch(hits, 55, alts, 'pcset', 1050, 300)).toBeNull();
		const res = evaluateWindowStepMatch(hits, 60, alts, 'pcset', 1100, 300);
		expect(res?.symbol).toBe('C');
		expect(hits.size).toBe(0);
	});
});

describe('detectChordFromMidi', () => {
	it('returns — for empty input, note labels for 1-2 notes, and chord symbol for 3+ pitch classes', () => {
		expect(detectChordFromMidi([])).toBe('—');
		expect(detectChordFromMidi([60])).toBe('C4');
		expect(detectChordFromMidi([60, 64])).toBe('C4 · E4');
		const dm7 = detectChordFromMidi([50, 53, 57, 60]);
		expect(dm7).toMatch(/Dm7|F6/);
		const cmaj7 = detectChordFromMidi([48, 52, 55, 59]);
		expect(cmaj7).toMatch(/Cmaj7|CM7/);
	});
});
