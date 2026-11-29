import { describe, expect, it } from 'vitest';
import {
	chordSymbolToMidi,
	deriveWorksheetTitle,
	parseChordbookBlock,
	parseFrontmatter,
	segmentMarkdown,
	voiceLeadingDistance,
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

	it('places slash chord bass at the lowest MIDI note in range (G7/B)', () => {
		const res = chordSymbolToMidi('G7/B');
		expect(res.ok).toBe(true);
		if (res.ok) {
			// B3 = 59, D4 = 62, F4 = 65, G4 = 67
			expect(res.midiNotes[0]).toBe(59);
			expect(res.midiNotes[0] % 12).toBe(11); // B
			expect(res.midiNotes).toEqual([59, 62, 65, 67]);
		}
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
		const res = chordSymbolToMidi('[B3, D4, F4, G4]');
		expect(res).toEqual({ ok: true, midiNotes: [59, 62, 65, 67] });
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

describe('DSL v2 parseChordbookBlock', () => {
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
			expect(spec.mode).toBe('guided');
			expect(spec.voicing).toBe('root');
			expect(spec.match).toBe('exact');
			expect(spec.detect).toBe(false);
			expect(spec.tutor).toHaveLength(2);
			expect(spec.user).toHaveLength(1);
			expect(spec.tutor[0].midiNotes).toEqual([50, 53, 57, 60]);
			expect(spec.user[0].alternatives[0].midiNotes).toEqual([48, 52, 55, 59]);
		}
	});

	it('produces tighter voice movement with voicing: smooth than voicing: root on Dm7 | G7 | Cmaj7', () => {
		const rootSpec = parseChordbookBlock('voicing: root\ntutor: Dm7 | G7 | Cmaj7');
		const smoothSpec = parseChordbookBlock('voicing: smooth\ntutor: Dm7 | G7 | Cmaj7');
		expect(rootSpec.ok).toBe(true);
		expect(smoothSpec.ok).toBe(true);

		if (rootSpec.ok && smoothSpec.ok) {
			const rootDist =
				voiceLeadingDistance(rootSpec.tutor[0].midiNotes, rootSpec.tutor[1].midiNotes) +
				voiceLeadingDistance(rootSpec.tutor[1].midiNotes, rootSpec.tutor[2].midiNotes);
			const smoothDist =
				voiceLeadingDistance(smoothSpec.tutor[0].midiNotes, smoothSpec.tutor[1].midiNotes) +
				voiceLeadingDistance(smoothSpec.tutor[1].midiNotes, smoothSpec.tutor[2].midiNotes);

			expect(smoothDist).toBeLessThan(rootDist);
			for (const step of smoothSpec.tutor) {
				for (const n of step.midiNotes) {
					expect(n).toBeGreaterThanOrEqual(48);
					expect(n).toBeLessThanOrEqual(71);
				}
			}
		}
	});

	it('falls back cleanly without errors for exotic chords under voicing: smooth (G13sus4)', () => {
		const spec = parseChordbookBlock('voicing: smooth\ntutor: Dm7 | G13sus4 | Cmaj7');
		expect(spec.ok).toBe(true);
		if (spec.ok) {
			expect(spec.tutor).toHaveLength(3);
			expect(spec.tutor[1].midiNotes.length).toBeGreaterThanOrEqual(4);
			for (const n of spec.tutor[1].midiNotes) {
				expect(n).toBeGreaterThanOrEqual(48);
				expect(n).toBeLessThanOrEqual(71);
			}
		}
	});

	it('parses blind steps, prompt labels, OR alternatives, match: pcset, and scale:', () => {
		const raw = [
			'title: Ear Resolution',
			'match: pcset',
			'scale: C major',
			'tutor: Dm7 | G7',
			'user: ?Resolve(C || Cmaj7 || C6) | ?Dm7 | (F || Fmaj7)'
		].join('\n');

		const spec = parseChordbookBlock(raw);
		expect(spec.ok).toBe(true);
		if (spec.ok) {
			expect(spec.match).toBe('pcset');
			expect(spec.scale?.name).toBe('C major');
			expect(spec.scale?.pitchClasses).toEqual([0, 2, 4, 5, 7, 9, 11]);
			expect(spec.user).toHaveLength(3);
			expect(spec.user[0].blind).toBe(true);
			expect(spec.user[0].promptLabel).toBe('Resolve');
			expect(spec.user[0].alternatives.map((a) => a.symbol)).toEqual(['C', 'Cmaj7', 'C6']);
			expect(spec.user[1].blind).toBe(true);
			expect(spec.user[1].alternatives).toHaveLength(1);
			expect(spec.user[2].blind).toBe(false);
			expect(spec.user[2].alternatives.map((a) => a.symbol)).toEqual(['F', 'Fmaj7']);
		}
	});

	it('defaults empty chordbook block to mode: free with detect: true', () => {
		const spec = parseChordbookBlock('');
		expect(spec.ok).toBe(true);
		if (spec.ok) {
			expect(spec.mode).toBe('free');
			expect(spec.detect).toBe(true);
			expect(spec.tutor).toHaveLength(0);
			expect(spec.user).toHaveLength(0);
		}
	});

	it('returns graceful errors for malformed blocks and invalid chord tokens', () => {
		const raw = [
			'title: Broken Card',
			'not a key value line',
			'scale: Zzz blarg',
			'user: Dm7 | Zzzmaj13'
		].join('\n');

		const spec = parseChordbookBlock(raw);
		expect(spec.ok).toBe(false);
		if (!spec.ok) {
			expect(spec.errors.length).toBeGreaterThanOrEqual(3);
			expect(spec.raw).toBe(raw);
		}
	});

	it('returns an error when mode: guided has neither tutor nor user', () => {
		const spec = parseChordbookBlock('title: Empty Guided\nmode: guided');
		expect(spec.ok).toBe(false);
	});
});

describe('frontmatter & segmentMarkdown', () => {
	it('parses and strips YAML frontmatter before segmenting markdown', () => {
		const md = [
			'---',
			'title: Smooth ii–V–I Voice Leading',
			'tags: [ii-V-I, voice-leading, inversions]',
			'---',
			'',
			'# Ignored H1 For Title',
			'',
			'Intro prose.',
			'',
			'```chordbook',
			'title: Card 1',
			'tutor: Dm7 | G7',
			'```'
		].join('\n');

		const fm = parseFrontmatter(md);
		expect(fm.title).toBe('Smooth ii–V–I Voice Leading');
		expect(fm.tags).toEqual(['ii-V-I', 'voice-leading', 'inversions']);
		expect(fm.body).not.toContain('tags:');
		expect(deriveWorksheetTitle(md, '01-fallback.md')).toBe('Smooth ii–V–I Voice Leading');

		const segments = segmentMarkdown(md);
		expect(segments).toHaveLength(2);
		expect(segments[0].kind).toBe('markdown');
		if (segments[0].kind === 'markdown') {
			expect(segments[0].content).not.toContain('tags:');
			expect(segments[0].content).toContain('Intro prose.');
		}
		expect(segments[1]).toMatchObject({ kind: 'chordbook', id: 'card-0', cardIndex: 0 });
	});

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
