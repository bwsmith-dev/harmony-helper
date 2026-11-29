import { SvelteSet } from 'svelte/reactivity';
import { WebMidi, type ControlChangeMessageEvent, type Input, type NoteMessageEvent } from 'webmidi';
import type { CaptureConfig, ChordAlternative, MatchPolicy, MidiDeviceInfo } from '../types';
import { audioEngine } from './audio';
import { detectChordFromMidi, evaluateWindowStepMatch, isStepMatch } from './matcher';
import { DEFAULT_MAX_MIDI, DEFAULT_MIN_MIDI, midiToLabel, wrapMidi } from './music';
import { preferences } from './preferences.svelte';

export interface ActiveMatchTarget {
	alternatives: readonly ChordAlternative[];
	policy: MatchPolicy;
}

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
	private targetProvider: (() => ActiveMatchTarget | null) | null = null;
	private onMatchHandler: ((matched: ChordAlternative) => void) | null = null;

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

	detectedChord = $derived.by(() => {
		const combined: number[] = [];
		for (const n of rawDown) combined.push(n);
		for (const n of sustained) combined.push(n);
		return detectChordFromMidi(combined);
	});

	distinctLivePitchClassCount = $derived.by(() => {
		const pcs = new Set<number>();
		for (const n of rawDown) pcs.add(((n % 12) + 12) % 12);
		for (const n of sustained) pcs.add(((n % 12) + 12) % 12);
		return pcs.size;
	});

	setActiveRange(minMidi: number, maxMidi: number): void {
		this.activeMinMidi = minMidi;
		this.activeMaxMidi = maxMidi;
	}

	registerMatcher(
		getTarget: () => ActiveMatchTarget | null,
		onMatch: (matched: ChordAlternative) => void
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
		await this.connectWebMidi();
	}

	async reconnect(): Promise<void> {
		if (typeof navigator === 'undefined') return;
		this.status = 'initializing';
		this.statusDetail = 'Reconnecting Web MIDI...';
		await this.connectWebMidi();
	}

	private async connectWebMidi(): Promise<void> {
		if (typeof navigator.requestMIDIAccess !== 'function') {
			this.status = 'unavailable';
			this.statusDetail = 'MIDI unavailable · Click keys to play';
			return;
		}

		try {
			if (!WebMidi.enabled) {
				await WebMidi.enable();
			}
			this.status = 'ready';
			this.refreshDevices();

			if (this.inputs.length > 0) {
				captureConfig.mouseLatch = false;
			}

			WebMidi.removeListener('connected', this.handlePortChange);
			WebMidi.removeListener('disconnected', this.handlePortChange);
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
			this.noteOff(e.note.number, 'midi-in');
			return;
		}
		// Preserve natural incoming hardware MIDI velocity
		this.noteOn(e.note.number, velocity, 'midi-in');
	};

	private handleMidiNoteOff = (e: NoteMessageEvent): void => {
		this.noteOff(e.note.number, 'midi-in');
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

	noteOn(rawMidi: number, velocity?: number, source: 'midi-in' | 'pointer' = 'midi-in'): void {
		const effectiveVel =
			source === 'pointer'
				? preferences.outputVelocity
				: (velocity ?? preferences.outputVelocity);

		// Mouse Latch toggle in held mode: clicking an already-held key releases it
		if (source === 'pointer' && captureConfig.mouseLatch && captureConfig.mode === 'held') {
			if (rawDown.has(rawMidi)) {
				rawDown.delete(rawMidi);
				sustained.delete(rawMidi);
				audioEngine.noteOff(rawMidi, 'pointer');
				this.evaluateHeldMatch();
				return;
			}
		}

		rawDown.add(rawMidi);
		sustained.delete(rawMidi);
		audioEngine.noteOn(rawMidi, effectiveVel, source);

		if (captureConfig.mode === 'held') {
			this.evaluateHeldMatch();
		} else {
			this.evaluateWindow(rawMidi);
		}
	}

	noteOff(rawMidi: number, source: 'midi-in' | 'pointer' = 'midi-in'): void {
		// In mouseLatch + held mode, pointer release keeps the key latched
		if (source === 'pointer' && captureConfig.mouseLatch && captureConfig.mode === 'held') {
			return;
		}

		rawDown.delete(rawMidi);

		if (this.sustainPedalDown && source === 'midi-in') {
			sustained.add(rawMidi);
		} else {
			audioEngine.noteOff(rawMidi, source);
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
					audioEngine.noteOff(n, 'midi-in');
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
			audioEngine.noteOff(n, 'pointer');
		}
		for (const n of sustained) {
			audioEngine.noteOff(n, 'midi-in');
		}
		rawDown.clear();
		sustained.clear();
		this.recentHits.clear();
		this.sustainPedalDown = false;
	}

	private evaluateHeldMatch(): void {
		if (this.matchLocked || !this.targetProvider || !this.onMatchHandler) return;
		const target = this.targetProvider();
		if (!target || target.alternatives.length === 0) return;

		const matched = isStepMatch(this.liveWrappedNotes, target.alternatives, target.policy);
		if (matched) {
			this.recentHits.clear();
			this.onMatchHandler(matched);
		}
	}

	private evaluateWindow(rawMidi: number): void {
		if (this.matchLocked || !this.targetProvider || !this.onMatchHandler) return;
		const target = this.targetProvider();
		if (!target || target.alternatives.length === 0) return;

		const wrapped = wrapMidi(rawMidi, this.activeMinMidi, this.activeMaxMidi);
		const matched = evaluateWindowStepMatch(
			this.recentHits,
			wrapped,
			target.alternatives,
			target.policy,
			performance.now(),
			captureConfig.windowMs
		);
		if (matched) {
			this.onMatchHandler(matched);
		}
	}
}

export const midiStore = new MidiStore();
