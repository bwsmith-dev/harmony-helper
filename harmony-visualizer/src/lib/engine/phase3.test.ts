import { describe, expect, it, vi } from 'vitest';
import { CHORDBOOK_SPEC } from '../chordbookSpec';
import { extractTagSuggestions, extractThinkBlocks, parseAssistantText } from './chatParser';
import { formatChordLabel, segmentMarkdown } from './music';

// Mock webmidi & smplr so audio routing tests run purely in Node without browser audio/MIDI globals
const mockPlayNote = vi.fn();
const mockStopNote = vi.fn();

vi.mock('webmidi', () => ({
	WebMidi: {
		enabled: true,
		getOutputById: vi.fn(() => ({
			playNote: mockPlayNote,
			stopNote: mockStopNote,
			sendAllNotesOff: vi.fn()
		}))
	}
}));

vi.mock('smplr', () => ({
	CacheStorage: vi.fn(),
	SplendidGrandPiano: vi.fn(),
	ElectricPiano: vi.fn(),
	Soundfont: vi.fn()
}));

import { audioEngine, resolveAudioRoute } from './audio';
import { preferences } from './preferences.svelte';

describe('Phase 3: formatChordLabel', () => {
	it('formats sharps and flat accidentals/extensions cleanly without mutating prose words', () => {
		expect(formatChordLabel('F#m7')).toBe('F♯m7');
		expect(formatChordLabel('Bb9')).toBe('B♭9');
		expect(formatChordLabel('Cm7b5')).toBe('Cm7♭5');
		expect(formatChordLabel('G7/B')).toBe('G7/B');
		expect(formatChordLabel('G7/Bb')).toBe('G7/B♭');
		expect(formatChordLabel('Dbmaj7#11')).toBe('D♭maj7♯11');
		expect(formatChordLabel('G7b9b13')).toBe('G7♭9♭13');
		expect(formatChordLabel('subV7')).toBe('subV7');
		expect(formatChordLabel('Bb4 · D4')).toBe('B♭4 · D4');
	});
});

describe('Phase 3: streaming-safe segmentMarkdown', () => {
	it('emits chordbook-pending for an unclosed trailing ```chordbook fence when streaming: true', () => {
		const partial = [
			'Try resolving this cadence:',
			'',
			'```chordbook',
			'title: Cadence',
			'tutor: Dm'
		].join('\n');

		const streamingSegs = segmentMarkdown(partial, { streaming: true });
		expect(streamingSegs).toHaveLength(2);
		expect(streamingSegs[0].kind).toBe('markdown');
		expect(streamingSegs[1]).toEqual({ kind: 'chordbook-pending', id: 'pending-chordbook' });
	});

	it('resolves cleanly to a real chordbook card once the closing fence arrives', () => {
		const completed = [
			'Try resolving this cadence:',
			'',
			'```chordbook',
			'title: Cadence',
			'tutor: Dm7 | G7',
			'user: Cmaj7',
			'```'
		].join('\n');

		const segs = segmentMarkdown(completed, { streaming: true });
		expect(segs).toHaveLength(2);
		expect(segs[0].kind).toBe('markdown');
		expect(segs[1].kind).toBe('chordbook');
		if (segs[1].kind === 'chordbook') {
			expect(segs[1].spec.ok).toBe(true);
		}
	});

	it('preserves completed earlier chordbook cards while a second trailing chordbook fence is still streaming', () => {
		const partialTwo = [
			'Card 1:',
			'',
			'```chordbook',
			'title: First',
			'tutor: Dm7 | G7',
			'```',
			'',
			'Now card 2:',
			'',
			'```chordbook',
			'title: Second',
			'user: Cma'
		].join('\n');

		const segs = segmentMarkdown(partialTwo, { streaming: true });
		expect(segs.map((s) => s.kind)).toEqual([
			'markdown',
			'chordbook',
			'markdown',
			'chordbook-pending'
		]);
		if (segs[1].kind === 'chordbook') {
			expect(segs[1].spec.ok).toBe(true);
		}
	});
});

describe('Phase 3: <think> extraction & <!-- suggest-tag --> parsing', () => {
	it('extracts complete and unclosed streaming <think> blocks without leaking into prose', () => {
		const complete = '<think>Let me pick a ii-V-I in C.</think>\n\nPlay this cadence!';
		const res1 = extractThinkBlocks(complete);
		expect(res1.thinkBlocks).toEqual(['Let me pick a ii-V-I in C.']);
		expect(res1.isThinkingOpen).toBe(false);
		expect(res1.textWithoutThink).toBe('Play this cadence!');

		const streamingOpen = '<think>Checking voice leading for G7 to Cmaj7...';
		const res2 = extractThinkBlocks(streamingOpen);
		expect(res2.thinkBlocks).toEqual(['Checking voice leading for G7 to Cmaj7...']);
		expect(res2.isThinkingOpen).toBe(true);
		expect(res2.textWithoutThink).toBe('');
	});

	it('strips <!-- suggest-tag: ... --> directives and parses up to 2 valid suggestions', () => {
		const reply = [
			'Nicely played! Your voice leading is getting smooth.',
			'<!-- suggest-tag: ii-V-I=learning -->',
			'<!-- suggest-tag: secondary-dominants=confident -->',
			'<!-- suggest-tag: extra-topic=unseen -->'
		].join('\n');

		const res = extractTagSuggestions(reply);
		expect(res.cleanedText).toBe('Nicely played! Your voice leading is getting smooth.');
		expect(res.tagSuggestions).toEqual([
			{ topic: 'ii-V-I', level: 'learning' },
			{ topic: 'secondary-dominants', level: 'confident' }
		]);
	});

	it('combines think extraction and tag stripping cleanly in parseAssistantText', () => {
		const raw =
			'<think>Student resolved G7 cleanly.</think>\nGreat resolution!\n<!-- suggest-tag: ii-V-I=confident -->';
		const parsed = parseAssistantText(raw);
		expect(parsed.thinkBlocks).toEqual(['Student resolved G7 cleanly.']);
		expect(parsed.visibleText).toBe('Great resolution!');
		expect(parsed.tagSuggestions).toEqual([{ topic: 'ii-V-I', level: 'confident' }]);
	});
});

describe('Phase 3: MIDI-in to MIDI-out loop prevention', () => {
	it('resolveAudioRoute blocks midi-in -> midi-out when midiThru is false, and allows tutor/pointer', () => {
		expect(resolveAudioRoute('midi-in', 'hw-out-1', false)).toBe('none');
		expect(resolveAudioRoute('midi-in', 'hw-out-1', true)).toBe('midi-out');
		expect(resolveAudioRoute('midi-in', 'synth', false)).toBe('local-synth');
		expect(resolveAudioRoute('tutor', 'hw-out-1', false)).toBe('midi-out');
		expect(resolveAudioRoute('pointer', 'hw-out-1', false)).toBe('midi-out');
	});

	it('AudioEngine does not send midi-in notes to hardware MIDI out when midiThru is false, while tutor & pointer still do', () => {
		mockPlayNote.mockClear();
		mockStopNote.mockClear();

		preferences.setMidiThru(false);
		audioEngine.setOutputDevice('hw-reface-cp');

		// Hardware MIDI-in must NOT echo back to MIDI out
		audioEngine.noteOn(60, 96, 'midi-in');
		audioEngine.noteOff(60, 'midi-in');
		expect(mockPlayNote).not.toHaveBeenCalled();
		expect(mockStopNote).not.toHaveBeenCalled();

		// Tutor & pointer events MUST still route to MIDI out
		audioEngine.noteOn(64, 80, 'tutor');
		audioEngine.noteOff(64, 'tutor');
		audioEngine.noteOn(67, 80, 'pointer');
		audioEngine.noteOff(67, 'pointer');
		expect(mockPlayNote).toHaveBeenCalledTimes(2);
		expect(mockStopNote).toHaveBeenCalledTimes(2);

		// When midiThru is explicitly turned ON, midi-in DOES route to MIDI out
		preferences.setMidiThru(true);
		audioEngine.noteOn(60, 100, 'midi-in');
		audioEngine.noteOff(60, 'midi-in');
		expect(mockPlayNote).toHaveBeenCalledTimes(3);
		expect(mockStopNote).toHaveBeenCalledTimes(3);

		// Cleanup back to defaults
		preferences.setMidiThru(false);
		audioEngine.setOutputDevice('synth');
	});
});

describe('Phase 3: CHORDBOOK_SPEC.md canonical examples', () => {
	it('contains valid copy-paste chordbook examples that all parse without errors', () => {
		const segs = segmentMarkdown(CHORDBOOK_SPEC);
		const cards = segs.filter((s) => s.kind === 'chordbook');
		expect(cards.length).toBeGreaterThanOrEqual(4);
		for (const card of cards) {
			if (card.kind === 'chordbook') {
				expect(card.spec.ok).toBe(true);
			}
		}
	});
});
