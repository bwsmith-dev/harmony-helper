import { CacheStorage, SplendidGrandPiano } from 'smplr';
import { WebMidi } from 'webmidi';
import type { ChordStep } from '../types';

class AudioEngine {
	private ctx: AudioContext | null = null;
	private piano: ReturnType<typeof SplendidGrandPiano> | null = null;
	private pianoReady = false;
	private pianoInitPromise: Promise<void> | null = null;
	private selectedOutputId = 'synth';
	private activeSynthNotes = new Set<number>();

	private tutorTimers: ReturnType<typeof setTimeout>[] = [];
	private tutorSoundingNotes = new Set<number>();
	private tutorOnDone: (() => void) | null = null;

	getOutputDevice(): string {
		return this.selectedOutputId;
	}

	setOutputDevice(id: string): void {
		if (this.selectedOutputId !== id) {
			this.stopAll();
			this.selectedOutputId = id;
		}
	}

	async ensureReady(): Promise<void> {
		if (typeof window === 'undefined') return;
		if (!this.ctx) {
			const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
			this.ctx = new AudioCtx();
		}
		if (this.ctx.state === 'suspended') {
			await this.ctx.resume();
		}
		if (!this.piano && this.ctx) {
			const storage = typeof caches !== 'undefined' ? CacheStorage('harmony-helper-piano') : undefined;
			this.piano = SplendidGrandPiano(this.ctx, storage ? { storage, volume: 105 } : { volume: 105 });
			this.pianoInitPromise = this.piano.ready
				.then(() => {
					this.pianoReady = true;
				})
				.catch((err) => {
					console.warn('[Harmony Helper] Failed to load piano samples:', err);
				});
		}
		if (this.pianoInitPromise) {
			await this.pianoInitPromise;
		}
	}

	noteOn(midi: number, velocity = 96): void {
		if (this.selectedOutputId !== 'synth') {
			try {
				if (WebMidi.enabled) {
					const out = WebMidi.getOutputById(this.selectedOutputId);
					out?.playNote(midi, { rawAttack: Math.max(1, Math.min(127, Math.round(velocity))) });
				}
			} catch (err) {
				console.warn('[Harmony Helper] MIDI out noteOn error:', err);
			}
			return;
		}

		this.activeSynthNotes.add(midi);

		if (this.piano && this.pianoReady && this.ctx && this.ctx.state === 'running') {
			this.piano.start({ note: midi, velocity, stopId: midi });
			return;
		}

		void this.ensureReady().then(() => {
			if (this.piano && this.pianoReady && this.activeSynthNotes.has(midi)) {
				this.piano.start({ note: midi, velocity, stopId: midi });
			}
		});
	}

	noteOff(midi: number): void {
		this.activeSynthNotes.delete(midi);

		if (this.selectedOutputId !== 'synth') {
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

		if (this.piano && this.pianoReady) {
			this.piano.stop(midi);
		}
	}

	stopAll(): void {
		this.stopTutor();
		this.activeSynthNotes.clear();
		if (this.piano && this.pianoReady) {
			this.piano.stop();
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
			onStep: (stepIndex: number, midiNotes: number[]) => void;
			onDone: () => void;
		}
	): Promise<void> {
		this.stopTutor();
		if (steps.length === 0) {
			callbacks.onDone();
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
				callbacks.onStep(idx, step.midiNotes);
				for (const midi of step.midiNotes) {
					this.tutorSoundingNotes.add(midi);
					this.noteOn(midi, 88);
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
			done?.();
		}, steps.length * stepMs);
		this.tutorTimers.push(finishTimer);
	}

	stopTutor(): void {
		for (const t of this.tutorTimers) {
			clearTimeout(t);
		}
		this.tutorTimers = [];
		this.stopTutorNotes();
		const done = this.tutorOnDone;
		this.tutorOnDone = null;
		done?.();
	}

	private stopTutorNotes(): void {
		for (const midi of this.tutorSoundingNotes) {
			this.noteOff(midi);
		}
		this.tutorSoundingNotes.clear();
	}
}

export const audioEngine = new AudioEngine();
