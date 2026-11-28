import { describe, expect, it } from 'vitest';
import { evaluateWindowMatch, isExactChordMatch, recordWindowHit } from './matcher';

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

describe('rolling window matcher', () => {
	const dm7 = new Set([50, 53, 57, 60]);

	it('matches when notes are arpeggiated within windowMs and clears buffer on match', () => {
		const hits = new Map<number, number>();
		expect(evaluateWindowMatch(hits, 50, dm7, 1000, 300)).toBe(false);
		expect(evaluateWindowMatch(hits, 53, dm7, 1080, 300)).toBe(false);
		expect(evaluateWindowMatch(hits, 57, dm7, 1160, 300)).toBe(false);
		expect(evaluateWindowMatch(hits, 60, dm7, 1240, 300)).toBe(true);
		// Step-transition bleed guard: buffer must be empty immediately after match
		expect(hits.size).toBe(0);
	});

	it('prunes expired hits outside windowMs', () => {
		const hits = new Map<number, number>();
		recordWindowHit(hits, 50, 1000, 300);
		recordWindowHit(hits, 53, 1100, 300);
		recordWindowHit(hits, 57, 1200, 300);
		// At t=1350, note 50 (at t=1000) is 350ms old > 300ms and must be pruned
		const matched = evaluateWindowMatch(hits, 60, dm7, 1350, 300);
		expect(matched).toBe(false);
		expect(hits.has(50)).toBe(false);
		expect(hits.has(60)).toBe(true);
	});
});
