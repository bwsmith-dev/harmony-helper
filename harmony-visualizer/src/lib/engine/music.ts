import { marked } from 'marked';
import { Chord, Note, Scale, Voicing } from 'tonal';
import type {
	CardMode,
	ChordAlternative,
	ChordbookSpec,
	ChordStep,
	MatchPolicy,
	ParsedFrontmatter,
	ScaleSpec,
	Segment,
	UserChordStep,
	VoicingMode
} from '../types';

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

export function midiToChroma(midi: number): number {
	return ((midi % 12) + 12) % 12;
}

/**
 * Display-only helper that renders `#` as `♯` and note/extension-accidental `b` as `♭`
 * without mutating underlying DSL strings or touching `b` inside words like `sub`.
 */
export function formatChordLabel(symbol: string): string {
	if (!symbol) return symbol;
	return (
		symbol
			// All sharps become ♯
			.replace(/#/g, '♯')
			// Flat accidental after note letter at start, whitespace, `(`, `[`, `·`, `/`, or `,`
			.replace(/(^|[\s([·/,])([A-G])b/g, '$1$2♭')
			// Flat extensions like b5, b9, b11, b13 (not followed by another digit)
			.replace(/b(5|9|11|13)(?!\d)/g, '♭$1')
	);
}

/**
 * Parses optional YAML frontmatter at the top of a worksheet markdown file.
 * Strips the frontmatter block from `body` so prose renderers never show raw `---`.
 */
export function parseFrontmatter(markdown: string): ParsedFrontmatter {
	const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
	if (!match) {
		return { tags: [], body: markdown };
	}

	const yamlBlock = match[1];
	const body = markdown.slice(match[0].length);
	let title: string | undefined;
	const tags: string[] = [];

	const lines = yamlBlock.split(/\r?\n/);
	let inTagsList = false;

	for (const rawLine of lines) {
		const trimmed = rawLine.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;

		if (inTagsList && trimmed.startsWith('-')) {
			const item = trimmed
				.slice(1)
				.trim()
				.replace(/^["']|["']$/g, '');
			if (item) tags.push(item);
			continue;
		}
		inTagsList = false;

		const colonIdx = trimmed.indexOf(':');
		if (colonIdx === -1) continue;
		const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
		const value = trimmed.slice(colonIdx + 1).trim();

		if (key === 'title' && value) {
			title = value.replace(/^["']|["']$/g, '');
		} else if (key === 'tags') {
			if (value.startsWith('[') && value.endsWith(']')) {
				const inner = value.slice(1, -1);
				for (const part of inner.split(',')) {
					const clean = part.trim().replace(/^["']|["']$/g, '');
					if (clean) tags.push(clean);
				}
			} else if (!value) {
				inTagsList = true;
			} else {
				const clean = value.replace(/^["']|["']$/g, '');
				if (clean) tags.push(clean);
			}
		}
	}

	return { title, tags, body };
}

export function deriveWorksheetTitle(markdown: string, fallbackFileName?: string): string {
	const fm = parseFrontmatter(markdown);
	if (fm.title) return fm.title;

	const h1 = fm.body.match(/^\s*#\s+(.+?)\s*$/m);
	if (h1 && h1[1]) {
		return h1[1].replace(/[*_`]/g, '').trim();
	}

	if (fallbackFileName) {
		return fallbackFileName
			.replace(/\.md$/i, '')
			.replace(/^\d+[-_\s]+/, '')
			.replace(/[-_]+/g, ' ')
			.replace(/\b\w/g, (c) => c.toUpperCase())
			.trim();
	}

	return 'Untitled Worksheet';
}

function isBracketedToken(token: string): boolean {
	const t = token.trim();
	return t.startsWith('[') && t.endsWith(']');
}

function isSlashChordToken(token: string): boolean {
	const t = token.trim();
	return !isBracketedToken(t) && t.includes('/');
}

/**
 * Resolves a single chord token via precedence rules 1 (bracketed), 2 (slash chord),
 * or 4 (monotonic root position).
 */
export function resolveSingleChord(
	token: string,
	minMidi = DEFAULT_MIN_MIDI,
	maxMidi = DEFAULT_MAX_MIDI
): { ok: true; alternative: ChordAlternative } | { ok: false; error: string } {
	const trimmed = token.trim();
	if (!trimmed) {
		return { ok: false, error: 'Empty chord token' };
	}

	// 1. Explicit bracketed note list: [B3, D4, F4, G4]
	if (isBracketedToken(trimmed)) {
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
		let firstPc: number | null = null;
		for (const part of parts) {
			const midi = Note.midi(part);
			if (midi === null || midi === undefined) {
				return { ok: false, error: `Invalid note "${part}" in "${trimmed}"` };
			}
			const w = wrapMidi(midi, minMidi, maxMidi);
			if (firstPc === null) firstPc = midiToChroma(w);
			wrapped.push(w);
		}
		const unique = [...new Set(wrapped)].sort((a, b) => a - b);
		return {
			ok: true,
			alternative: {
				symbol: trimmed,
				midiNotes: unique,
				rootPc: firstPc,
				bassPc: firstPc
			}
		};
	}

	// 2. Explicit slash chord: e.g. G7/B, Dm7/F, Cmaj7/E
	if (isSlashChordToken(trimmed)) {
		const slashIdx = trimmed.lastIndexOf('/');
		const upper = trimmed.slice(0, slashIdx).trim();
		const bassStr = trimmed.slice(slashIdx + 1).trim();

		const bassChroma = Note.chroma(bassStr);
		if (bassChroma === undefined) {
			return { ok: false, error: `Invalid slash bass "${bassStr}" in "${trimmed}"` };
		}

		const chord = Chord.get(upper);
		if (chord.empty || chord.notes.length === 0) {
			return { ok: false, error: `Unrecognized chord symbol "${upper}" in "${trimmed}"` };
		}

		const minChroma = midiToChroma(minMidi);
		const bassOffset = (bassChroma - minChroma + 12) % 12;
		const bassMidi = minMidi + bassOffset;

		const voiced: number[] = [bassMidi];
		let prevMidi = bassMidi;

		// Place remaining chord pitch classes monotonically above the bass note
		const upperChromas: number[] = [];
		for (const pc of chord.notes) {
			const ch = Note.chroma(pc);
			if (ch !== undefined && ch !== bassChroma && !upperChromas.includes(ch)) {
				upperChromas.push(ch);
			}
		}

		for (const ch of upperChromas) {
			const prevChroma = midiToChroma(prevMidi);
			const step = (ch - prevChroma + 12) % 12;
			const nextMidi = prevMidi + (step === 0 ? 12 : step);
			prevMidi = nextMidi;
			voiced.push(wrapMidi(nextMidi, minMidi, maxMidi));
		}

		const tonicChroma = chord.tonic ? (Note.chroma(chord.tonic) ?? null) : null;
		const unique = [...new Set(voiced)].sort((a, b) => a - b);
		return {
			ok: true,
			alternative: {
				symbol: trimmed,
				midiNotes: unique,
				rootPc: tonicChroma,
				bassPc: bassChroma
			}
		};
	}

	// 4. Monotonic root-position default
	const chord = Chord.get(trimmed);
	if (chord.empty || chord.notes.length === 0) {
		return { ok: false, error: `Unrecognized chord symbol "${trimmed}"` };
	}

	const voiced: number[] = [];
	let prevMidi: number | null = null;

	for (const pitchClass of chord.notes) {
		const chroma = Note.chroma(pitchClass);
		if (chroma === undefined) {
			return { ok: false, error: `Invalid pitch class "${pitchClass}" in chord "${trimmed}"` };
		}

		let midi: number;
		if (prevMidi === null) {
			const minChroma = midiToChroma(minMidi);
			const offset = (chroma - minChroma + 12) % 12;
			midi = minMidi + offset;
		} else {
			const prevChroma = midiToChroma(prevMidi);
			const step = (chroma - prevChroma + 12) % 12;
			midi = prevMidi + (step === 0 ? 12 : step);
		}

		prevMidi = midi;
		voiced.push(wrapMidi(midi, minMidi, maxMidi));
	}

	const tonicChroma = chord.tonic ? (Note.chroma(chord.tonic) ?? null) : null;
	const unique = [...new Set(voiced)].sort((a, b) => a - b);
	return {
		ok: true,
		alternative: {
			symbol: trimmed,
			midiNotes: unique,
			rootPc: tonicChroma,
			bassPc: tonicChroma
		}
	};
}

/**
 * Phase 1 compatible helper: resolves a single chord symbol to wrapped MIDI notes.
 */
export function chordSymbolToMidi(
	token: string,
	minMidi = DEFAULT_MIN_MIDI,
	maxMidi = DEFAULT_MAX_MIDI
): { ok: true; midiNotes: number[] } | { ok: false; error: string } {
	const res = resolveSingleChord(token, minMidi, maxMidi);
	if (!res.ok) return res;
	return { ok: true, midiNotes: res.alternative.midiNotes };
}

/**
 * Generates smooth voice-led voicings for a sequence of standard chord symbols.
 * Uses tonal's `Voicing.sequence` first, and if tonal prefers root-position leaps
 * (e.g. `Dm7 -> G7 -> Cmaj7` where tonal's default bass:'none' penalizes inversions),
 * computes a compact minimum-movement inversion sequence within [minMidi, maxMidi].
 * Exotic chords where `Voicing.sequence` returns empty fall back silently to monotonic root.
 */
function resolveSmoothSequence(
	tokens: string[],
	minMidi: number,
	maxMidi: number
): (number[] | null)[] {
	if (tokens.length === 0) return [];
	const minNote = Note.fromMidi(minMidi) || 'C3';
	const maxNote = Note.fromMidi(maxMidi) || 'B4';

	// Step 1: try tonal's Voicing.sequence on standard symbols
	let tonalResult: string[][] = [];
	try {
		tonalResult = Voicing.sequence(tokens, {
			range: [minNote, maxNote],
			lowIntervals: false
		});
	} catch {
		tonalResult = tokens.map(() => []);
	}

	// Build smooth voice-led voicings anchored from the first chord,
	// preferring minimal L1 movement between consecutive chords while respecting range.
	const result: (number[] | null)[] = [];
	let prevVoicing: number[] | null = null;

	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i];
		const chord = Chord.get(token);
		if (chord.empty || chord.notes.length === 0) {
			result.push(null);
			continue;
		}

		// Collect tonal's candidate voicings (including inversions) within range
		const tonalNotes = tonalResult[i];
		const tonalMidis =
			tonalNotes && tonalNotes.length > 0
				? [
						...new Set(
							tonalNotes
								.map((n) => Note.midi(n))
								.filter((m): m is number => m !== null && m !== undefined)
								.map((m) => wrapMidi(m, minMidi, maxMidi))
						)
					].sort((a, b) => a - b)
				: null;

		if (prevVoicing === null) {
			// First chord: use tonal's choice if available, else monotonic root
			if (tonalMidis && tonalMidis.length > 0) {
				prevVoicing = tonalMidis;
				result.push(tonalMidis);
			} else {
				const fallback = resolveSingleChord(token, minMidi, maxMidi);
				const midis = fallback.ok ? fallback.alternative.midiNotes : null;
				prevVoicing = midis;
				result.push(midis);
			}
			continue;
		}

		// Generate all close-position inversions of this chord's pitch classes within [minMidi, maxMidi]
		const chromas = [
			...new Set(
				chord.notes
					.map((n) => Note.chroma(n))
					.filter((c): c is number => c !== undefined)
			)
		];

		const candidates: number[][] = [];
		if (tonalMidis && tonalMidis.length === chromas.length) {
			candidates.push(tonalMidis);
		}

		// Close-position voicings starting on each inversion across the 2-octave window
		for (let startMidi = minMidi; startMidi <= maxMidi; startMidi++) {
			const startChroma = midiToChroma(startMidi);
			const startIdx = chromas.indexOf(startChroma);
			if (startIdx === -1) continue;

			const voicing: number[] = [startMidi];
			let cur = startMidi;
			let valid = true;
			for (let k = 1; k < chromas.length; k++) {
				const targetChroma = chromas[(startIdx + k) % chromas.length];
				const step = (targetChroma - midiToChroma(cur) + 12) % 12;
				cur += step === 0 ? 12 : step;
				if (cur > maxMidi) {
					valid = false;
					break;
				}
				voicing.push(cur);
			}
			if (valid) {
				candidates.push(voicing);
			}
		}

		if (candidates.length === 0) {
			// Exotic chord fallback (e.g. G13sus4 or wide chord)
			const fallback = resolveSingleChord(token, minMidi, maxMidi);
			const midis = fallback.ok ? fallback.alternative.midiNotes : null;
			prevVoicing = midis;
			result.push(midis);
			continue;
		}

		// Pick the candidate with minimal voice-leading distance from prevVoicing
		let best = candidates[0];
		let bestCost = voiceLeadingDistance(prevVoicing, best);

		for (let c = 1; c < candidates.length; c++) {
			const cost = voiceLeadingDistance(prevVoicing, candidates[c]);
			if (cost < bestCost) {
				bestCost = cost;
				best = candidates[c];
			}
		}

		prevVoicing = best;
		result.push(best);
	}

	return result;
}

/**
 * Total semitone movement between two sorted voicings (greedy nearest-voice L1 + centroid tie-break).
 */
export function voiceLeadingDistance(a: readonly number[], b: readonly number[]): number {
	if (a.length === 0 || b.length === 0) return 0;
	let sum = 0;
	const len = Math.max(a.length, b.length);
	for (let i = 0; i < len; i++) {
		const noteA = a[Math.min(i, a.length - 1)];
		const noteB = b[Math.min(i, b.length - 1)];
		sum += Math.abs(noteA - noteB);
	}
	return sum;
}

interface RawUserStepToken {
	raw: string;
	blind: boolean;
	promptLabel?: string;
	alternativeTokens: string[];
}

function parseUserStepToken(token: string): RawUserStepToken {
	const raw = token.trim();
	let rest = raw;
	let blind = false;
	let promptLabel: string | undefined;

	if (rest.startsWith('?')) {
		blind = true;
		rest = rest.slice(1).trim();
	}

	// Check for optional label + parenthesized alternatives: Resolve(C || Cmaj7 || C6) or (C || Cmaj7)
	const parenMatch = rest.match(/^([^()]*)\((.+)\)$/);
	if (parenMatch) {
		const maybeLabel = parenMatch[1].trim();
		if (maybeLabel) {
			promptLabel = maybeLabel;
		}
		const inner = parenMatch[2].trim();
		const altTokens = inner
			.split('||')
			.map((s) => s.trim())
			.filter(Boolean);
		return { raw, blind, promptLabel, alternativeTokens: altTokens };
	}

	// Plain || without parens (lenient)
	if (rest.includes('||')) {
		const altTokens = rest
			.split('||')
			.map((s) => s.trim())
			.filter(Boolean);
		return { raw, blind, promptLabel, alternativeTokens: altTokens };
	}

	return { raw, blind, promptLabel, alternativeTokens: rest ? [rest] : [] };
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

function parseScaleDirective(
	value: string
): { ok: true; scale: ScaleSpec } | { ok: false; error: string } {
	const scale = Scale.get(value.trim());
	if (scale.empty || scale.notes.length === 0) {
		return { ok: false, error: `Unrecognized scale "${value}"` };
	}
	const pitchClasses = [
		...new Set(
			scale.notes
				.map((n) => Note.chroma(n))
				.filter((c): c is number => c !== undefined)
		)
	];
	return {
		ok: true,
		scale: {
			name: scale.name || value.trim(),
			pitchClasses
		}
	};
}

function splitTopLevelSteps(value: string): string[] {
	const parts: string[] = [];
	let current = '';
	let parenDepth = 0;

	for (let i = 0; i < value.length; i++) {
		const ch = value[i];
		if (ch === '(') {
			parenDepth++;
			current += ch;
		} else if (ch === ')') {
			parenDepth = Math.max(0, parenDepth - 1);
			current += ch;
		} else if (ch === '|' && parenDepth === 0) {
			// Preserve `||` (OR operator) inside a step; split only on single `|`
			if (value[i + 1] === '|') {
				current += '||';
				i++;
			} else {
				parts.push(current.trim());
				current = '';
			}
		} else {
			current += ch;
		}
	}
	parts.push(current.trim());
	return parts;
}

export function parseChordbookBlock(raw: string): ChordbookSpec {
	const errors: string[] = [];
	let title: string | undefined;
	let minMidi = DEFAULT_MIN_MIDI;
	let maxMidi = DEFAULT_MAX_MIDI;
	let tempo = DEFAULT_TEMPO;
	let voicing: VoicingMode = 'root';
	let match: MatchPolicy = 'exact';
	let scale: ScaleSpec | undefined;
	let explicitMode: CardMode | undefined;
	let explicitDetect: boolean | undefined;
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
				const num = Number(value);
				if (!Number.isFinite(num) || num < 20 || num > 300) {
					errors.push(`Invalid tempo "${value}" (expected BPM between 20 and 300)`);
				} else {
					tempo = Math.round(num);
				}
				break;
			}
			case 'voicing': {
				const v = value.toLowerCase();
				if (v === 'root' || v === 'smooth') {
					voicing = v;
				} else {
					errors.push(`Invalid voicing "${value}" (expected "root" or "smooth")`);
				}
				break;
			}
			case 'match': {
				const m = value.toLowerCase();
				if (m === 'exact' || m === 'pcset') {
					match = m;
				} else {
					errors.push(`Invalid match "${value}" (expected "exact" or "pcset")`);
				}
				break;
			}
			case 'scale': {
				if (value) {
					const parsed = parseScaleDirective(value);
					if (!parsed.ok) {
						errors.push(parsed.error);
					} else {
						scale = parsed.scale;
					}
				}
				break;
			}
			case 'mode': {
				const md = value.toLowerCase();
				if (md === 'guided' || md === 'free') {
					explicitMode = md;
				} else {
					errors.push(`Invalid mode "${value}" (expected "guided" or "free")`);
				}
				break;
			}
			case 'detect': {
				const d = value.toLowerCase();
				if (d === 'true' || d === 'false') {
					explicitDetect = d === 'true';
				} else {
					errors.push(`Invalid detect "${value}" (expected "true" or "false")`);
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
				// Ignore unknown directives for forward compatibility
				break;
		}
	}

	const tutorTokens = tutorRaw
		? splitTopLevelSteps(tutorRaw)
		: [];
	const userTokensRaw = userRaw
		? splitTopLevelSteps(userRaw)
		: [];

	const parsedUserTokens: RawUserStepToken[] = [];
	for (const tok of userTokensRaw) {
		if (!tok) {
			errors.push('Empty chord entry in "user:"');
			continue;
		}
		const parsed = parseUserStepToken(tok);
		if (parsed.alternativeTokens.length === 0) {
			errors.push(`Empty chord entry "${tok}" in "user:"`);
			continue;
		}
		parsedUserTokens.push(parsed);
	}

	// Build smooth voicing stream across tutor -> user primary targets if voicing === 'smooth'
	const smoothStreamTokens: string[] = [];
	const smoothTutorIndexMap = new Map<number, number>();
	const smoothUserPrimaryIndexMap = new Map<number, number>();

	if (voicing === 'smooth') {
		tutorTokens.forEach((tok, idx) => {
			if (tok && !isBracketedToken(tok) && !isSlashChordToken(tok)) {
				smoothTutorIndexMap.set(idx, smoothStreamTokens.length);
				smoothStreamTokens.push(tok);
			}
		});
		parsedUserTokens.forEach((step, idx) => {
			const primary = step.alternativeTokens[0];
			if (primary && !isBracketedToken(primary) && !isSlashChordToken(primary)) {
				smoothUserPrimaryIndexMap.set(idx, smoothStreamTokens.length);
				smoothStreamTokens.push(primary);
			}
		});
	}

	const smoothMidis =
		voicing === 'smooth'
			? resolveSmoothSequence(smoothStreamTokens, minMidi, maxMidi)
			: [];

	// Resolve tutor steps
	const tutor: ChordStep[] = [];
	tutorTokens.forEach((tok, idx) => {
		if (!tok) {
			errors.push('Empty chord entry in "tutor:"');
			return;
		}
		const single = resolveSingleChord(tok, minMidi, maxMidi);
		if (!single.ok) {
			errors.push(`tutor: ${single.error}`);
			return;
		}
		const smoothIdx = smoothTutorIndexMap.get(idx);
		const chosenMidis =
			smoothIdx !== undefined && smoothMidis[smoothIdx]
				? smoothMidis[smoothIdx]!
				: single.alternative.midiNotes;

		tutor.push({
			symbol: single.alternative.symbol,
			midiNotes: chosenMidis,
			rootPc: single.alternative.rootPc,
			bassPc: single.alternative.bassPc
		});
	});

	// Resolve user steps
	const user: UserChordStep[] = [];
	parsedUserTokens.forEach((parsedStep, idx) => {
		const alternatives: ChordAlternative[] = [];
		parsedStep.alternativeTokens.forEach((altTok, altIdx) => {
			const single = resolveSingleChord(altTok, minMidi, maxMidi);
			if (!single.ok) {
				errors.push(`user: ${single.error}`);
				return;
			}
			let chosenMidis = single.alternative.midiNotes;
			if (altIdx === 0) {
				const smoothIdx = smoothUserPrimaryIndexMap.get(idx);
				if (smoothIdx !== undefined && smoothMidis[smoothIdx]) {
					chosenMidis = smoothMidis[smoothIdx]!;
				}
			}
			alternatives.push({
				symbol: single.alternative.symbol,
				midiNotes: chosenMidis,
				rootPc: single.alternative.rootPc,
				bassPc: single.alternative.bassPc
			});
		});

		if (alternatives.length > 0) {
			user.push({
				raw: parsedStep.raw,
				blind: parsedStep.blind,
				promptLabel: parsedStep.promptLabel,
				alternatives
			});
		}
	});

	const hasTutorOrUser = tutor.length > 0 || user.length > 0 || tutorRaw !== undefined || userRaw !== undefined;
	const mode: CardMode = explicitMode ?? (hasTutorOrUser ? 'guided' : 'free');
	const detect: boolean = explicitDetect ?? (mode === 'free');

	if (mode === 'guided' && tutor.length === 0 && user.length === 0 && errors.length === 0) {
		errors.push('Guided chordbook block must define at least one "tutor:" or "user:" progression');
	}

	if (errors.length > 0) {
		return { ok: false, errors, raw };
	}

	return {
		ok: true,
		title,
		minMidi,
		maxMidi,
		tempo,
		voicing,
		match,
		scale,
		mode,
		detect,
		tutor,
		user,
		raw
	};
}

/**
 * Detects an unclosed trailing ```chordbook fence when streaming LLM output.
 * Returns the character index where the unclosed opening fence starts, or -1 if none.
 */
function findUnclosedChordbookFenceStart(body: string): number {
	const lines = body.split(/\r?\n/);
	let offset = 0;
	let inFence = false;
	let fenceChar = '';
	let fenceLen = 0;
	let fenceLang = '';
	let fenceStartOffset = -1;

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const trimmed = line.trim();

		if (!inFence) {
			const openMatch = trimmed.match(/^(`{3,}|~{3,})(.*)$/);
			if (openMatch) {
				inFence = true;
				fenceChar = openMatch[1][0];
				fenceLen = openMatch[1].length;
				fenceLang = openMatch[2].trim().toLowerCase().split(/\s+/)[0] ?? '';
				fenceStartOffset = offset;
			}
		} else {
			const closeRe = new RegExp(`^${fenceChar === '`' ? '`' : '~'}{${fenceLen},}\\s*$`);
			if (closeRe.test(trimmed)) {
				inFence = false;
				fenceLang = '';
				fenceStartOffset = -1;
			}
		}

		// Advance offset past this line + newline length in original string
		offset += line.length;
		if (body[offset] === '\r') offset++;
		if (body[offset] === '\n') offset++;
	}

	if (inFence && fenceLang === 'chordbook' && fenceStartOffset >= 0) {
		return fenceStartOffset;
	}
	return -1;
}

export function segmentMarkdown(
	markdown: string,
	options?: { streaming?: boolean }
): Segment[] {
	const { body } = parseFrontmatter(markdown);

	let completedBody = body;
	let hasPendingChordbook = false;

	if (options?.streaming) {
		const pendingStart = findUnclosedChordbookFenceStart(body);
		if (pendingStart !== -1) {
			completedBody = body.slice(0, pendingStart);
			hasPendingChordbook = true;
		}
	}

	const tokens = marked.lexer(completedBody);
	const segments: Segment[] = [];
	let markdownBuffer = '';
	let cardIndex = 0;
	let segIndex = 0;

	const flushMarkdown = () => {
		if (markdownBuffer.trim().length > 0) {
			segments.push({
				kind: 'markdown',
				id: `md-${segIndex++}`,
				content: markdownBuffer
			});
		}
		markdownBuffer = '';
	};

	for (const token of tokens) {
		if (token.type === 'code' && (token.lang ?? '').trim().toLowerCase() === 'chordbook') {
			flushMarkdown();
			const spec = parseChordbookBlock(token.text ?? '');
			segments.push({
				kind: 'chordbook',
				id: `card-${cardIndex}`,
				cardIndex,
				spec
			});
			cardIndex++;
		} else {
			markdownBuffer += token.raw;
		}
	}

	flushMarkdown();

	if (hasPendingChordbook) {
		segments.push({
			kind: 'chordbook-pending',
			id: 'pending-chordbook'
		});
	}

	return segments;
}
