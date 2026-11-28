import { describe, expect, it } from 'vitest';
import {
	chordSymbolToMidi,
	parseChordbookBlock,
	segmentMarkdown,
	wrapMidi
} from './music';

describe('wrapMidi', () => {
	it('wraps out-of-range low notes up by octaves into C3–B4 (48–71)', () => {
		expect(wrapMidi(36)).toBe(48); // C2 -> C3
		expect(wrapMidi(24)).toBe(48); // C1 -> C3
		expect(wrapMidi(47)).toBe(59); // B2 -> B3
	});

	it('wraps out-of-range high notes down by octaves into C3–B4 (48–71)', () => {
		expect(wrapMidi(76)).toBe(64); // E5 -> E4
		expect(wrapMidi(72)).toBe(60); // C5 -> C4
		expect(wrapMidi(84)).toBe(60); // C6 -> C4
	});

	it('leaves in-range notes unchanged', () => {
		expect(wrapMidi(48)).toBe(48);
		expect(wrapMidi(60)).toBe(60);
		expect(wrapMidi(71)).toBe(71);
	});
});

describe('chordSymbolToMidi', () => {
	it('voices Dm7 monotonically ascending as D3, F3, A3, C4 ([50, 53, 57, 60])', () => {
		const res = chordSymbolToMidi('Dm7');
		expect(res).toEqual({ ok: true, midiNotes: [50, 53, 57, 60] });
	});

	it('voices G7 monotonically ascending as G3, B3, D4, F4 ([55, 59, 62, 65])', () => {
		const res = chordSymbolToMidi('G7');
		expect(res).toEqual({ ok: true, midiNotes: [55, 59, 62, 65] });
	});

	it('voices Cmaj7 as C3, E3, G3, B3 ([48, 52, 55, 59])', () => {
		const res = chordSymbolToMidi('Cmaj7');
		expect(res).toEqual({ ok: true, midiNotes: [48, 52, 55, 59] });
	});

	it('supports Cm7b5, F#m7, and Bb9 with wrapping into C3–B4', () => {
		expect(chordSymbolToMidi('Cm7b5')).toEqual({ ok: true, midiNotes: [48, 51, 54, 58] });
		expect(chordSymbolToMidi('F#m7')).toEqual({ ok: true, midiNotes: [54, 57, 61, 64] });
		const bb9 = chordSymbolToMidi('Bb9');
		expect(bb9.ok).toBe(true);
		if (bb9.ok) {
			for (const n of bb9.midiNotes) {
				expect(n).toBeGreaterThanOrEqual(48);
				expect(n).toBeLessThanOrEqual(71);
			}
			expect(bb9.midiNotes).toEqual([58, 60, 62, 65, 68]);
		}
	});

	it('supports explicit bracketed note list escape hatch', () => {
		const res = chordSymbolToMidi('[C3, E3, G3, B3]');
		expect(res).toEqual({ ok: true, midiNotes: [48, 52, 55, 59] });
	});

	it('wraps out-of-range notes inside bracketed note lists', () => {
		const res = chordSymbolToMidi('[C2, E5, G3]');
		expect(res).toEqual({ ok: true, midiNotes: [48, 55, 64] });
	});

	it('returns an error object for unrecognized chord symbols without throwing', () => {
		const res = chordSymbolToMidi('NotAChord99');
		expect(res.ok).toBe(false);
	});
});

describe('parseChordbookBlock', () => {
	it('parses a complete call-and-response chordbook block', () => {
		const raw = [
			'title: The Classic ii–V–I Resolution',
			'range: C3-B4',
			'tempo: 84',
			'tutor: Dm7 | G7',
			'user: Cmaj7'
		].join('\n');

		const spec = parseChordbookBlock(raw);
		expect(spec.ok).toBe(true);
		if (spec.ok) {
			expect(spec.title).toBe('The Classic ii–V–I Resolution');
			expect(spec.minMidi).toBe(48);
			expect(spec.maxMidi).toBe(71);
			expect(spec.tempo).toBe(84);
			expect(spec.mode).toBe('both');
			expect(spec.tutor).toHaveLength(2);
			expect(spec.user).toHaveLength(1);
			expect(spec.tutor[0].midiNotes).toEqual([50, 53, 57, 60]);
		}
	});

	it('returns graceful errors for malformed blocks and invalid chord tokens', () => {
		const raw = [
			'title: Broken Card',
			'bogus: hello',
			'user: Dm7 | Zzzmaj13'
		].join('\n');

		const spec = parseChordbookBlock(raw);
		expect(spec.ok).toBe(false);
		if (!spec.ok) {
			expect(spec.errors.length).toBeGreaterThanOrEqual(2);
			expect(spec.raw).toBe(raw);
		}
	});

	it('returns an error when neither tutor nor user is specified', () => {
		const spec = parseChordbookBlock('title: Empty');
		expect(spec.ok).toBe(false);
	});
});

describe('segmentMarkdown', () => {
	it('splits chordbook blocks deterministically and preserves normal fenced code blocks', () => {
		const md = [
			'# Intro',
			'',
			'Some prose.',
			'',
			'```ts',
			'const x = 1;',
			'```',
			'',
			'```chordbook',
			'title: First',
			'tutor: Dm7 | G7',
			'```',
			'',
			'More prose.',
			'',
			'```chordbook',
			'title: Second',
			'user: Cmaj7',
			'```'
		].join('\n');

		const segments = segmentMarkdown(md);
		expect(segments).toHaveLength(4);
		expect(segments[0].kind).toBe('markdown');
		if (segments[0].kind === 'markdown') {
			expect(segments[0].content).toContain('const x = 1;');
		}
		expect(segments[1]).toMatchObject({ kind: 'chordbook', id: 'card-0', cardIndex: 0 });
		expect(segments[2].kind).toBe('markdown');
		expect(segments[3]).toMatchObject({ kind: 'chordbook', id: 'card-1', cardIndex: 1 });
	});
});
