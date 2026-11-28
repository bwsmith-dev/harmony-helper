import { SvelteSet } from 'svelte/reactivity';
import { WebMidi, type ControlChangeMessageEvent, type Input, type NoteMessageEvent } from 'webmidi';
import type { CaptureConfig, MidiDeviceInfo } from '../types';
import { audioEngine } from './audio';
import { evaluateWindowMatch, isExactChordMatch } from './matcher';
import { DEFAULT_MAX_MIDI, DEFAULT_MIN_MIDI, midiToLabel, wrapMidi } from './music';

export const captureConfig = $state<CaptureConfig>({
	mode: 'held',
	windowMs: 300,
	mouseLatch: false
});

export const rawDown = new SvelteSet<number>();
export const sustained = new SvelteSet<number>();

class MidiStore {
	status = $state<'initializing' | 'ready' | 'unavailable'>('initializing');
	statusDetail = $state<string>('Checking Web MIDI...');
	inputs = $state<MidiDeviceInfo[]>([]);
	outputs = $state<MidiDeviceInfo[]>([]);
	selectedInputId = $state<string>('all');
	selectedOutputId = $state<string>('synth');
	sustainPedalDown = $state<boolean>(false);

	activeMinMidi = $state<number>(DEFAULT_MIN_MIDI);
	activeMaxMidi = $state<number>(DEFAULT_MAX_MIDI);

	private recentHits = new Map<number, number>();
	private boundInputs = new Map<string, Input>();
	private initialized = false;
	private matchLocked = false;
	private targetProvider: (() => ReadonlySet<number> | null) | null = null;
	private onMatchHandler: (() => void) | null = null;

	liveWrappedNotes = $derived.by(() => {
		const wrapped = new Set<number>();
		for (const n of rawDown) {
			wrapped.add(wrapMidi(n, this.activeMinMidi, this.activeMaxMidi));
		}
		for (const n of sustained) {
			wrapped.add(wrapMidi(n, this.activeMinMidi, this.activeMaxMidi));
		}
		return wrapped;
	});

	liveNoteLabels = $derived.by(() => {
		return [...this.liveWrappedNotes].sort((a, b) => a - b).map(midiToLabel);
	});

	setActiveRange(minMidi: number, maxMidi: number): void {
		this.activeMinMidi = minMidi;
		this.activeMaxMidi = maxMidi;
	}

	registerMatcher(
		getTarget: () => ReadonlySet<number> | null,
		onMatch: () => void
	): void {
		this.targetProvider = getTarget;
		this.onMatchHandler = onMatch;
	}

	setMatchLocked(locked: boolean): void {
		this.matchLocked = locked;
		if (locked) {
			this.recentHits.clear();
		}
	}

	clearRecentHits(): void {
		this.recentHits.clear();
	}

	async init(): Promise<void> {
		if (this.initialized || typeof navigator === 'undefined') return;
		this.initialized = true;

		if (typeof navigator.requestMIDIAccess !== 'function') {
			this.status = 'unavailable';
			this.statusDetail = 'MIDI unavailable · Click keys to play';
			return;
		}

		try {
			await WebMidi.enable();
			this.status = 'ready';
			this.refreshDevices();

			if (this.inputs.length > 0) {
				captureConfig.mouseLatch = false;
			}

			WebMidi.addListener('connected', this.handlePortChange);
			WebMidi.addListener('disconnected', this.handlePortChange);
		} catch {
			this.status = 'unavailable';
			this.statusDetail = 'MIDI unavailable · Click keys to play';
		}
	}

	dispose(): void {
		this.unbindAllInputs();
		if (WebMidi.enabled) {
			WebMidi.removeListener('connected', this.handlePortChange);
			WebMidi.removeListener('disconnected', this.handlePortChange);
		}
		this.clearAllNotes();
		audioEngine.stopAll();
	}

	private handlePortChange = (): void => {
		this.refreshDevices();
	};

	refreshDevices(): void {
		if (!WebMidi.enabled) return;

		this.inputs = WebMidi.inputs.map((inp) => ({
			id: inp.id,
			name: inp.name || `MIDI Input (${inp.id})`
		}));
		this.outputs = WebMidi.outputs.map((out) => ({
			id: out.id,
			name: out.name || `MIDI Output (${out.id})`
		}));

		if (
			this.selectedInputId !== 'all' &&
			!this.inputs.some((i) => i.id === this.selectedInputId)
		) {
			this.selectedInputId = 'all';
		}

		if (
			this.selectedOutputId !== 'synth' &&
			!this.outputs.some((o) => o.id === this.selectedOutputId)
		) {
			this.selectOutput('synth');
		}

		if (this.inputs.length === 0) {
			this.statusDetail = 'No MIDI keyboard · Click keys to play';
		} else {
			this.statusDetail = `${this.inputs.length} MIDI input${this.inputs.length === 1 ? '' : 's'} connected`;
		}

		this.bindSelectedInputs();
	}

	selectInput(id: string): void {
		this.selectedInputId = id;
		this.bindSelectedInputs();
	}

	selectOutput(id: string): void {
		this.selectedOutputId = id;
		audioEngine.setOutputDevice(id);
	}

	private unbindAllInputs(): void {
		for (const input of this.boundInputs.values()) {
			input.removeListener('noteon', this.handleMidiNoteOn);
			input.removeListener('noteoff', this.handleMidiNoteOff);
			input.removeListener('controlchange', this.handleMidiControlChange);
		}
		this.boundInputs.clear();
	}

	private bindSelectedInputs(): void {
		this.unbindAllInputs();
		if (!WebMidi.enabled) return;

		const targets =
			this.selectedInputId === 'all'
				? WebMidi.inputs
				: WebMidi.inputs.filter((i) => i.id === this.selectedInputId);

		for (const input of targets) {
			input.addListener('noteon', this.handleMidiNoteOn);
			input.addListener('noteoff', this.handleMidiNoteOff);
			input.addListener('controlchange', this.handleMidiControlChange);
			this.boundInputs.set(input.id, input);
		}
	}

	private handleMidiNoteOn = (e: NoteMessageEvent): void => {
		const velocity = Math.round((e.note.attack ?? 0.75) * 127);
		if (velocity === 0) {
			this.noteOff(e.note.number, 'midi');
			return;
		}
		this.noteOn(e.note.number, velocity, 'midi');
	};

	private handleMidiNoteOff = (e: NoteMessageEvent): void => {
		this.noteOff(e.note.number, 'midi');
	};

	private handleMidiControlChange = (e: ControlChangeMessageEvent): void => {
		const rawVal =
			typeof e.rawValue === 'number'
				? e.rawValue
				: typeof e.value === 'number'
					? Math.round(e.value * 127)
					: 0;
		this.onControlChange(e.controller.number, rawVal);
	};

	noteOn(rawMidi: number, velocity = 96, source: 'midi' | 'pointer' = 'midi'): void {
		// Mouse Latch toggle in held mode: clicking an already-held key releases it
		if (source === 'pointer' && captureConfig.mouseLatch && captureConfig.mode === 'held') {
			if (rawDown.has(rawMidi)) {
				rawDown.delete(rawMidi);
				sustained.delete(rawMidi);
				audioEngine.noteOff(rawMidi);
				this.evaluateHeldMatch();
				return;
			}
		}

		rawDown.add(rawMidi);
		sustained.delete(rawMidi);
		audioEngine.noteOn(rawMidi, velocity);

		if (captureConfig.mode === 'held') {
			this.evaluateHeldMatch();
		} else {
			this.evaluateWindow(rawMidi);
		}
	}

	noteOff(rawMidi: number, source: 'midi' | 'pointer' = 'midi'): void {
		// In mouseLatch + held mode, pointer release keeps the key latched
		if (source === 'pointer' && captureConfig.mouseLatch && captureConfig.mode === 'held') {
			return;
		}

		rawDown.delete(rawMidi);

		if (this.sustainPedalDown && source === 'midi') {
			sustained.add(rawMidi);
		} else {
			audioEngine.noteOff(rawMidi);
		}

		if (captureConfig.mode === 'held') {
			this.evaluateHeldMatch();
		}
	}

	onControlChange(cc: number, rawValue: number): void {
		if (cc !== 64) return;
		const isDown = rawValue >= 64;
		this.sustainPedalDown = isDown;

		if (!isDown) {
			for (const n of sustained) {
				if (!rawDown.has(n)) {
					audioEngine.noteOff(n);
				}
			}
			sustained.clear();
			if (captureConfig.mode === 'held') {
				this.evaluateHeldMatch();
			}
		}
	}

	clearAllNotes(): void {
		for (const n of rawDown) {
			audioEngine.noteOff(n);
		}
		for (const n of sustained) {
			audioEngine.noteOff(n);
		}
		rawDown.clear();
		sustained.clear();
		this.recentHits.clear();
		this.sustainPedalDown = false;
	}

	private evaluateHeldMatch(): void {
		if (this.matchLocked || !this.targetProvider || !this.onMatchHandler) return;
		const target = this.targetProvider();
		if (!target || target.size === 0) return;

		if (isExactChordMatch(this.liveWrappedNotes, target)) {
			this.recentHits.clear();
			this.onMatchHandler();
		}
	}

	private evaluateWindow(rawMidi: number): void {
		if (this.matchLocked || !this.targetProvider || !this.onMatchHandler) return;
		const target = this.targetProvider();
		if (!target || target.size === 0) return;

		const wrapped = wrapMidi(rawMidi, this.activeMinMidi, this.activeMaxMidi);
		const matched = evaluateWindowMatch(
			this.recentHits,
			wrapped,
			target,
			performance.now(),
			captureConfig.windowMs
		);
		if (matched) {
			this.onMatchHandler();
		}
	}
}

export const midiStore = new MidiStore();
