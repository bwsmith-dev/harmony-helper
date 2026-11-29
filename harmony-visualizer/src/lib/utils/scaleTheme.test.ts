import { describe, expect, it } from 'vitest';
import { resolveScaleTheme } from './scaleTheme.ts';

describe('resolveScaleTheme', () => {
	it('defaults to the scarlet accent for major, ionian, empty, or unknown scales', () => {
		expect(resolveScaleTheme(null).id).toBe('scarlet');
		expect(resolveScaleTheme(undefined).id).toBe('scarlet');
		expect(resolveScaleTheme('C major').id).toBe('scarlet');
		expect(resolveScaleTheme('F ionian').id).toBe('scarlet');
		expect(resolveScaleTheme('Custom Mystery Scale').id).toBe('scarlet');
		expect(resolveScaleTheme('C major').whiteStroke).toBe('#D9463E');
	});

	it('assigns distinct themes across modal and scale families', () => {
		const lydian = resolveScaleTheme('C lydian');
		const mixolydian = resolveScaleTheme('C mixolydian');
		const dorian = resolveScaleTheme('D dorian');
		const minor = resolveScaleTheme('A minor');
		const harmonicMinor = resolveScaleTheme('C harmonic minor');
		const phrygian = resolveScaleTheme('C phrygian');
		const blues = resolveScaleTheme('A minor pentatonic');
		const wholeTone = resolveScaleTheme('C whole tone');

		expect(lydian.id).toBe('lydian');
		expect(mixolydian.id).toBe('mixolydian');
		expect(dorian.id).toBe('dorian');
		expect(minor.id).toBe('minor');
		expect(harmonicMinor.id).toBe('minor');
		expect(phrygian.id).toBe('phrygian');
		expect(blues.id).toBe('blues');
		expect(wholeTone.id).toBe('symmetric');

		const uniqueWhiteStrokes = new Set([
			resolveScaleTheme('C major').whiteStroke,
			lydian.whiteStroke,
			mixolydian.whiteStroke,
			dorian.whiteStroke,
			minor.whiteStroke,
			phrygian.whiteStroke,
			blues.whiteStroke,
			wholeTone.whiteStroke
		]);
		expect(uniqueWhiteStrokes.size).toBe(8);
	});
});
