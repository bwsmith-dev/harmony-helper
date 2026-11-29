import { marked } from 'marked';
import { Chord, Note } from 'tonal';
import type { CardMode, ChordbookSpec, ChordStep, Segment } from '../types';

export const DEFAULT_MIN_MIDI = 48; // C3
export const DEFAULT_MAX_MIDI = 71; // B4
export const DEFAULT_TEMPO = 90;

export function wrapMidi(
	midi: number,
	min = DEFAULT_MIN_MIDI,
	max = DEFAULT_MAX_MIDI
): number {
	let n = midi;
	while (n < min) n += 12;
	while (n > max) n -= 12;
	return n;
}

export function midiToLabel(midi: number): string {
	return Note.fromMidi(midi) || `MIDI ${midi}`;
}

export function midiToPitchClass(midi: number): string {
	const name = Note.fromMidi(midi);
	if (!name) return '';
	return name.replace(/-?\d+$/, '');
}

export function chordSymbolToMidi(
	token: string,
	minMidi = DEFAULT_MIN_MIDI,
	maxMidi = DEFAULT_MAX_MIDI
): { ok: true; midiNotes: number[] } | { ok: false; error: string } {
	const trimmed = token.trim();
	if (!trimmed) {
		return { ok: false, error: 'Empty chord token' };
	}

	// Explicit bracketed note list escape hatch: e.g. [C3, E3, G3, B3]
	if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
		const inner = trimmed.slice(1, -1).trim();
		if (!inner) {
			return { ok: false, error: `Empty note list "${trimmed}"` };
		}
		const parts = inner
			.split(',')
			.map((p) => p.trim())
			.filter(Boolean);
		if (parts.length === 0) {
			return { ok: false, error: `Empty note list "${trimmed}"` };
		}
		const wrapped: number[] = [];
		for (const part of parts) {
			const midi = Note.midi(part);
			if (midi === null || midi === undefined) {
				return { ok: false, error: `Invalid note "${part}" in "${trimmed}"` };
			}
			wrapped.push(wrapMidi(midi, minMidi, maxMidi));
		}
		const unique = [...new Set(wrapped)].sort((a, b) => a - b);
		return { ok: true, midiNotes: unique };
	}

	// Standard chord symbol via tonal
	const chord = Chord.get(trimmed);
	if (chord.empty || chord.notes.length === 0) {
		return { ok: false, error: `Unrecognized chord symbol "${trimmed}"` };
	}

	// Monotonic ascending voicing rule:
	// Place root at lowest MIDI >= minMidi, then each subsequent pitch class strictly above previous.
	const voiced: number[] = [];
	let prevMidi: number | null = null;

	for (const pitchClass of chord.notes) {
		const chroma = Note.chroma(pitchClass);
		if (chroma === undefined) {
			return { ok: false, error: `Invalid pitch class "${pitchClass}" in chord "${trimmed}"` };
		}

		let midi: number;
		if (prevMidi === null) {
			const minChroma = ((minMidi % 12) + 12) % 12;
			const offset = (chroma - minChroma + 12) % 12;
			midi = minMidi + offset;
		} else {
			const prevChroma = ((prevMidi % 12) + 12) % 12;
			const step = (chroma - prevChroma + 12) % 12;
			midi = prevMidi + (step === 0 ? 12 : step);
		}

		prevMidi = midi;
		voiced.push(wrapMidi(midi, minMidi, maxMidi));
	}

	const unique = [...new Set(voiced)].sort((a, b) => a - b);
	return { ok: true, midiNotes: unique };
}

function parseRange(
	value: string
): { ok: true; minMidi: number; maxMidi: number } | { ok: false; error: string } {
	const parts = value.split(/[-–]/).map((s) => s.trim());
	if (parts.length !== 2 || !parts[0] || !parts[1]) {
		return { ok: false, error: `Invalid range "${value}" (expected format like C3-B4)` };
	}
	const minMidi = Note.midi(parts[0]);
	const maxMidi = Note.midi(parts[1]);
	if (minMidi === null || minMidi === undefined || maxMidi === null || maxMidi === undefined) {
		return { ok: false, error: `Unrecognized note in range "${value}"` };
	}
	if (maxMidi - minMidi < 11) {
		return { ok: false, error: `Range "${value}" must span at least one octave` };
	}
	return { ok: true, minMidi, maxMidi };
}

function parseProgression(
	value: string,
	directive: 'tutor' | 'user',
	minMidi: number,
	maxMidi: number,
	errors: string[]
): ChordStep[] {
	const tokens = value.split('|').map((t) => t.trim());
	const steps: ChordStep[] = [];
	for (const token of tokens) {
		if (!token) {
			errors.push(`Empty chord entry in "${directive}:"`);
			continue;
		}
		const res = chordSymbolToMidi(token, minMidi, maxMidi);
		if (!res.ok) {
			errors.push(`${directive}: ${res.error}`);
		} else {
			steps.push({ symbol: token, midiNotes: res.midiNotes });
		}
	}
	return steps;
}

export function parseChordbookBlock(raw: string): ChordbookSpec {
	const errors: string[] = [];
	let title: string | undefined;
	let minMidi = DEFAULT_MIN_MIDI;
	let maxMidi = DEFAULT_MAX_MIDI;
	let tempo = DEFAULT_TEMPO;
	let tutorRaw: string | undefined;
	let userRaw: string | undefined;

	const lines = raw.split(/\r?\n/);
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i].trim();
		if (!line) continue;

		const colonIdx = line.indexOf(':');
		if (colonIdx === -1) {
			errors.push(`Line ${i + 1}: expected "key: value", got "${line}"`);
			continue;
		}

		const key = line.slice(0, colonIdx).trim().toLowerCase();
		const value = line.slice(colonIdx + 1).trim();

		switch (key) {
			case 'title':
				if (value) title = value;
				break;
			case 'range': {
				const parsed = parseRange(value);
				if (!parsed.ok) {
					errors.push(parsed.error);
				} else {
					minMidi = parsed.minMidi;
					maxMidi = parsed.maxMidi;
				}
				break;
			}
			case 'tempo': {
				const n = Number(value);
				if (!Number.isFinite(n) || n < 20 || n > 300) {
					errors.push(`Invalid tempo "${value}" (expected 20–300 BPM)`);
				} else {
					tempo = n;
				}
				break;
			}
			case 'tutor':
				tutorRaw = value;
				break;
			case 'user':
				userRaw = value;
				break;
			default:
				errors.push(`Unknown directive "${key}:"`);
				break;
		}
	}

	const tutor = tutorRaw !== undefined ? parseProgression(tutorRaw, 'tutor', minMidi, maxMidi, errors) : [];
	const user = userRaw !== undefined ? parseProgression(userRaw, 'user', minMidi, maxMidi, errors) : [];

	if (tutor.length === 0 && user.length === 0 && errors.length === 0) {
		errors.push('Chordbook block must define at least one "tutor:" or "user:" progression');
	}

	if (errors.length > 0) {
		return { ok: false, errors, raw };
	}

	const mode: CardMode = tutor.length > 0 && user.length > 0 ? 'both' : tutor.length > 0 ? 'tutor' : 'user';

	return {
		ok: true,
		title,
		minMidi,
		maxMidi,
		tempo,
		tutor,
		user,
		mode,
		raw
	};
}

export function segmentMarkdown(source: string): Segment[] {
	const tokens = marked.lexer(source);
	const segments: Segment[] = [];
	let proseBuffer = '';
	let mdIndex = 0;
	let cardIndex = 0;

	const flushProse = () => {
		if (proseBuffer.trim().length > 0) {
			segments.push({
				kind: 'markdown',
				id: `md-${mdIndex++}`,
				content: proseBuffer
			});
		}
		proseBuffer = '';
	};

	for (const token of tokens) {
		if (token.type === 'code' && typeof token.lang === 'string' && token.lang.trim().toLowerCase() === 'chordbook') {
			flushProse();
			segments.push({
				kind: 'chordbook',
				id: `card-${cardIndex}`,
				cardIndex,
				spec: parseChordbookBlock(token.text)
			});
			cardIndex++;
		} else {
			proseBuffer += token.raw;
		}
	}

	flushProse();
	return segments;
}
