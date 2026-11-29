import { CacheStorage, ElectricPiano, Soundfont, SplendidGrandPiano } from 'smplr';
import { WebMidi } from 'webmidi';
import type { ChordStep, NoteOrigin, SoundPreset } from '../types';
import { preferences } from './preferences.svelte';
import { VaSynth } from './vaSynth';

interface SmplrInstrumentLike {
	ready: Promise<unknown>;
	start: (note: { note: number; velocity?: number; stopId?: number | string }) => unknown;
	stop: (stopId?: number | string) => void;
}

export const SOUND_PRESET_OPTIONS: { id: SoundPreset; label: string; shortLabel: string }[] = [
	{ id: 'piano', label: 'Grand Piano', shortLabel: 'Grand Piano' },
	{ id: 'ep', label: 'Electric Piano', shortLabel: 'Electric Piano' },
	{ id: 'organ', label: 'Drawbar Organ', shortLabel: 'Organ' },
	{ id: 'pad', label: 'Warm Pad', shortLabel: 'Warm Pad' },
	{ id: 'va-synth', label: 'Warm Synth (Offline)', shortLabel: 'Warm Synth' }
];

/**
 * Pure routing decision to prevent hardware MIDI-in -> MIDI-out note doubling.
 * - `tutor` and `pointer` always route to the selected output (`local-synth` or `midi-out`).
 * - `midi-in` routes to `local-synth` when Built-in Audio is selected, and NEVER echoes
 *   back to hardware `midi-out` unless `midiThru` is explicitly enabled.
 */
export function resolveAudioRoute(
	source: NoteOrigin,
	selectedOutputId: string,
	midiThru: boolean
): 'local-synth' | 'midi-out' | 'none' {
	if (selectedOutputId === 'synth') {
		return 'local-synth';
	}
	if (source === 'tutor' || source === 'pointer') {
		return 'midi-out';
	}
	return midiThru ? 'midi-out' : 'none';
}

class AudioEngine {
	private ctx: AudioContext | null = null;
	private vaSynth: VaSynth | null = null;
	private smplrCache = new Map<SoundPreset, SmplrInstrumentLike>();
	private smplrReady = new Set<SoundPreset>();
	private smplrFailed = new Set<SoundPreset>();
	private smplrPromises = new Map<SoundPreset, Promise<void>>();

	private selectedOutputId = 'synth';
	private activePreset: SoundPreset = preferences.soundPreset;
	private activeSynthNotes = new Set<number>();

	private tutorTimers: ReturnType<typeof setTimeout>[] = [];
	private tutorSoundingNotes = new Set<number>();
	private tutorOnDone: ((aborted: boolean) => void) | null = null;

	getOutputDevice(): string {
		return this.selectedOutputId;
	}

	setOutputDevice(id: string): void {
		if (this.selectedOutputId !== id) {
			this.stopAll();
			this.selectedOutputId = id;
		}
	}

	getSoundPreset(): SoundPreset {
		return this.activePreset;
	}

	setSoundPreset(preset: SoundPreset): void {
		if (this.activePreset !== preset) {
			this.stopAll();
			this.activePreset = preset;
			preferences.setSoundPreset(preset);
			// Pre-warm if AudioContext is already active
			if (this.ctx && preset !== 'va-synth') {
				void this.ensureReady();
			}
		}
	}

	private ensureContext(): AudioContext | null {
		if (typeof window === 'undefined') return null;
		if (!this.ctx) {
			const AudioCtx =
				window.AudioContext ||
				(window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
			this.ctx = new AudioCtx();
		}
		if (!this.vaSynth && this.ctx) {
			this.vaSynth = new VaSynth(this.ctx);
		}
		return this.ctx;
	}

	private createSmplrInstrument(ctx: AudioContext, preset: SoundPreset): SmplrInstrumentLike | null {
		const storage =
			typeof caches !== 'undefined' ? CacheStorage('harmony-helper-samples') : undefined;
		switch (preset) {
			case 'piano':
				return SplendidGrandPiano(ctx, storage ? { storage, volume: 105 } : { volume: 105 });
			case 'ep':
				return ElectricPiano(
					ctx,
					storage
						? { instrument: 'WurlitzerEP200', storage, volume: 105 }
						: { instrument: 'WurlitzerEP200', volume: 105 }
				);
			case 'organ':
				return Soundfont(
					ctx,
					storage
						? { instrument: 'drawbar_organ', storage, volume: 100 }
						: { instrument: 'drawbar_organ', volume: 100 }
				);
			case 'pad':
				return Soundfont(
					ctx,
					storage
						? { instrument: 'pad_2_warm', storage, volume: 100 }
						: { instrument: 'pad_2_warm', volume: 100 }
				);
			case 'va-synth':
				return null;
		}
	}

	async ensureReady(): Promise<void> {
		const ctx = this.ensureContext();
		if (!ctx) return;

		if (ctx.state === 'suspended') {
			await ctx.resume();
		}

		const preset = this.activePreset;
		if (preset === 'va-synth' || this.smplrFailed.has(preset)) {
			return;
		}

		if (!this.smplrCache.has(preset)) {
			try {
				const inst = this.createSmplrInstrument(ctx, preset);
				if (!inst) return;
				this.smplrCache.set(preset, inst);
				const promise = inst.ready
					.then(() => {
						this.smplrReady.add(preset);
					})
					.catch((err) => {
						console.warn(
							`[Harmony Helper] Failed to load "${preset}" samples, falling back to offline Warm Synth:`,
							err
						);
						this.smplrFailed.add(preset);
					});
				this.smplrPromises.set(preset, promise);
			} catch (err) {
				console.warn(`[Harmony Helper] Error initializing "${preset}":`, err);
				this.smplrFailed.add(preset);
				return;
			}
		}

		const pending = this.smplrPromises.get(preset);
		if (pending) {
			await pending;
		}
	}

	noteOn(midi: number, velocity?: number, source: NoteOrigin = 'pointer'): void {
		const route = resolveAudioRoute(source, this.selectedOutputId, preferences.midiThru);
		if (route === 'none') {
			return;
		}

		const clampedVel = Math.max(
			1,
			Math.min(127, Math.round(velocity ?? preferences.outputVelocity))
		);

		if (route === 'midi-out') {
			try {
				if (WebMidi.enabled) {
					const out = WebMidi.getOutputById(this.selectedOutputId);
					out?.playNote(midi, { rawAttack: clampedVel });
				}
			} catch (err) {
				console.warn('[Harmony Helper] MIDI out noteOn error:', err);
			}
			return;
		}

		this.activeSynthNotes.add(midi);
		const ctx = this.ensureContext();
		if (!ctx) return;

		const preset = this.activePreset;

		// Use offline VA synth directly if selected or if sample preset failed offline
		if (preset === 'va-synth' || this.smplrFailed.has(preset)) {
			if (ctx.state === 'suspended') {
				void ctx.resume().then(() => {
					if (this.activeSynthNotes.has(midi)) {
						this.vaSynth?.noteOn(midi, clampedVel);
					}
				});
			} else {
				this.vaSynth?.noteOn(midi, clampedVel);
			}
			return;
		}

		const inst = this.smplrCache.get(preset);
		if (inst && this.smplrReady.has(preset) && ctx.state === 'running') {
			inst.start({ note: midi, velocity: clampedVel, stopId: midi });
			return;
		}

		void this.ensureReady().then(() => {
			if (!this.activeSynthNotes.has(midi)) return;
			if (this.activePreset !== preset) return;
			if (this.smplrFailed.has(preset)) {
				this.vaSynth?.noteOn(midi, clampedVel);
				return;
			}
			const readyInst = this.smplrCache.get(preset);
			if (readyInst && this.smplrReady.has(preset)) {
				readyInst.start({ note: midi, velocity: clampedVel, stopId: midi });
			}
		});
	}

	noteOff(midi: number, source: NoteOrigin = 'pointer'): void {
		const route = resolveAudioRoute(source, this.selectedOutputId, preferences.midiThru);
		if (route === 'none') {
			return;
		}

		if (route === 'midi-out') {
			try {
				if (WebMidi.enabled) {
					const out = WebMidi.getOutputById(this.selectedOutputId);
					out?.stopNote(midi);
				}
			} catch (err) {
				console.warn('[Harmony Helper] MIDI out noteOff error:', err);
			}
			return;
		}

		this.activeSynthNotes.delete(midi);
		this.vaSynth?.noteOff(midi);
		const inst = this.smplrCache.get(this.activePreset);
		if (inst && this.smplrReady.has(this.activePreset)) {
			inst.stop(midi);
		}
	}

	stopAll(): void {
		this.stopTutor();
		this.activeSynthNotes.clear();
		this.vaSynth?.stopAll();
		for (const [preset, inst] of this.smplrCache) {
			if (this.smplrReady.has(preset)) {
				inst.stop();
			}
		}
		if (this.selectedOutputId !== 'synth') {
			try {
				if (WebMidi.enabled) {
					const out = WebMidi.getOutputById(this.selectedOutputId);
					out?.sendAllNotesOff();
				}
			} catch {
				// Ignore MIDI shutdown errors
			}
		}
	}

	async playTutorSequence(
		steps: ChordStep[],
		tempo: number,
		callbacks: {
			onStep: (stepIndex: number, step: ChordStep) => void;
			onDone: (aborted: boolean) => void;
		}
	): Promise<void> {
		this.stopTutor();
		if (steps.length === 0) {
			callbacks.onDone(false);
			return;
		}

		if (this.selectedOutputId === 'synth') {
			await this.ensureReady();
		}

		const safeTempo = Math.max(20, Math.min(300, tempo || 90));
		const stepMs = (60 / safeTempo) * 2 * 1000;
		const soundMs = Math.max(150, stepMs * 0.88);
		this.tutorOnDone = callbacks.onDone;

		steps.forEach((step, idx) => {
			const startAt = idx * stepMs;
			const startTimer = setTimeout(() => {
				this.stopTutorNotes();
				callbacks.onStep(idx, step);
				const vel = preferences.outputVelocity;
				for (const midi of step.midiNotes) {
					this.tutorSoundingNotes.add(midi);
					this.noteOn(midi, vel, 'tutor');
				}
			}, startAt);
			this.tutorTimers.push(startTimer);

			const stopTimer = setTimeout(() => {
				this.stopTutorNotes();
			}, startAt + soundMs);
			this.tutorTimers.push(stopTimer);
		});

		const finishTimer = setTimeout(() => {
			this.stopTutorNotes();
			this.tutorTimers = [];
			const done = this.tutorOnDone;
			this.tutorOnDone = null;
			done?.(false);
		}, steps.length * stepMs);
		this.tutorTimers.push(finishTimer);
	}

	stopTutor(): void {
		const hadActive = this.tutorTimers.length > 0 || this.tutorOnDone !== null;
		for (const t of this.tutorTimers) {
			clearTimeout(t);
		}
		this.tutorTimers = [];
		this.stopTutorNotes();
		const done = this.tutorOnDone;
		this.tutorOnDone = null;
		if (hadActive) {
			done?.(true);
		}
	}

	private stopTutorNotes(): void {
		for (const midi of this.tutorSoundingNotes) {
			this.noteOff(midi, 'tutor');
		}
		this.tutorSoundingNotes.clear();
	}
}

export const audioEngine = new AudioEngine();
