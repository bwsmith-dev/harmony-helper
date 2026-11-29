import { SvelteSet } from 'svelte/reactivity';
import { BUILTIN_FIXTURES } from '#lib/fixtures/index.ts';
import type { ChordbookSpecOk, Segment } from '../types';
import { audioEngine } from './audio';
import { captureConfig, midiStore } from './midi.svelte';
import { DEFAULT_MAX_MIDI, DEFAULT_MIN_MIDI, segmentMarkdown } from './music';

class WorksheetStore {
	currentFixtureId = $state<string>(BUILTIN_FIXTURES[0].id);
	customFileName = $state<string | null>(null);
	markdownSource = $state<string>(BUILTIN_FIXTURES[0].markdown);

	activeIndex = $state<number>(0);
	completed = new SvelteSet<number>();
	stepIndices = $state<Record<number, number>>({});

	// Celebratory confirmation state (~300ms green lock after a chord match)
	celebratingCardIndex = $state<number | null>(null);
	celebratingNotes = $state<number[]>([]);

	// Tutor playback state
	tutorPlayingCardIndex = $state<number | null>(null);
	tutorStepIndex = $state<number>(-1);
	tutorPlayingNotes = new SvelteSet<number>();

	private celebrationTimer: ReturnType<typeof setTimeout> | null = null;
	private cardElements = new Map<number, HTMLElement>();

	segments = $derived<Segment[]>(segmentMarkdown(this.markdownSource));

	chordbookSegments = $derived(
		this.segments.filter(
			(s): s is Extract<Segment, { kind: 'chordbook' }> => s.kind === 'chordbook'
		)
	);

	exerciseCardIndices = $derived(
		this.chordbookSegments
			.filter((s) => s.spec.ok && s.spec.user.length > 0)
			.map((s) => s.cardIndex)
	);

	completedCount = $derived.by(() => {
		let count = 0;
		for (const idx of this.exerciseCardIndices) {
			if (this.completed.has(idx)) count++;
		}
		return count;
	});

	totalExercises = $derived(this.exerciseCardIndices.length);

	constructor() {
		this.activeIndex = this.findInitialActiveIndex();
		this.syncActiveRange();
		midiStore.registerMatcher(
			() => this.getActiveTargetNotes(),
			() => this.handleChordMatched()
		);
	}

	registerCardElement(cardIndex: number, el: HTMLElement | null): void {
		if (el) {
			this.cardElements.set(cardIndex, el);
		} else {
			this.cardElements.delete(cardIndex);
		}
	}

	private findInitialActiveIndex(): number {
		const firstExercise = this.exerciseCardIndices[0];
		return firstExercise !== undefined ? firstExercise : 0;
	}

	private getCardSpec(cardIndex: number): ChordbookSpecOk | null {
		const seg = this.chordbookSegments.find((s) => s.cardIndex === cardIndex);
		if (!seg || !seg.spec.ok) return null;
		return seg.spec;
	}

	private syncActiveRange(): void {
		const spec = this.getCardSpec(this.activeIndex);
		if (spec) {
			midiStore.setActiveRange(spec.minMidi, spec.maxMidi);
		} else {
			midiStore.setActiveRange(DEFAULT_MIN_MIDI, DEFAULT_MAX_MIDI);
		}
	}

	getStepIndex(cardIndex: number): number {
		return this.stepIndices[cardIndex] ?? 0;
	}

	getActiveTargetNotes(): ReadonlySet<number> | null {
		const spec = this.getCardSpec(this.activeIndex);
		if (!spec || spec.user.length === 0) return null;
		if (this.completed.has(this.activeIndex)) return null;

		const stepIdx = this.getStepIndex(this.activeIndex);
		const step = spec.user[stepIdx];
		if (!step) return null;
		return new Set(step.midiNotes);
	}

	loadMarkdown(
		source: string,
		options?: { fixtureId?: string; fileName?: string | null }
	): void {
		this.clearCelebration();
		this.stopTutor();
		midiStore.clearAllNotes();

		this.markdownSource = source;
		this.currentFixtureId = options?.fixtureId ?? 'custom';
		this.customFileName = options?.fileName ?? null;
		this.completed.clear();
		this.stepIndices = {};
		this.activeIndex = this.findInitialActiveIndex();
		this.syncActiveRange();
	}

	selectFixture(fixtureId: string): void {
		const fixture = BUILTIN_FIXTURES.find((f) => f.id === fixtureId);
		if (!fixture) return;
		this.loadMarkdown(fixture.markdown, { fixtureId: fixture.id, fileName: null });
	}

	async uploadFile(file: File): Promise<void> {
		const text = await file.text();
		this.loadMarkdown(text, { fixtureId: 'custom', fileName: file.name });
	}

	focusCard(cardIndex: number): void {
		if (this.activeIndex === cardIndex) return;
		if (this.tutorPlayingCardIndex !== null && this.tutorPlayingCardIndex !== cardIndex) {
			this.stopTutor();
		}
		this.clearCelebration();
		midiStore.clearRecentHits();
		this.activeIndex = cardIndex;
		this.syncActiveRange();
	}

	resetProgress(): void {
		this.clearCelebration();
		this.stopTutor();
		midiStore.clearAllNotes();
		this.completed.clear();
		this.stepIndices = {};
		this.activeIndex = this.findInitialActiveIndex();
		this.syncActiveRange();
	}

	resetCard(cardIndex: number): void {
		this.clearCelebration();
		midiStore.clearRecentHits();
		this.completed.delete(cardIndex);
		this.stepIndices = { ...this.stepIndices, [cardIndex]: 0 };
		this.activeIndex = cardIndex;
		this.syncActiveRange();
	}

	async playTutor(cardIndex: number, spec: ChordbookSpecOk): Promise<void> {
		if (spec.tutor.length === 0) return;

		// Focus this card if another card was active
		if (this.activeIndex !== cardIndex) {
			this.activeIndex = cardIndex;
			this.syncActiveRange();
		}

		this.stopTutor();
		this.tutorPlayingCardIndex = cardIndex;
		this.tutorStepIndex = 0;

		await audioEngine.playTutorSequence(spec.tutor, spec.tempo, {
			onStep: (stepIdx, midiNotes) => {
				this.tutorPlayingCardIndex = cardIndex;
				this.tutorStepIndex = stepIdx;
				this.tutorPlayingNotes.clear();
				for (const n of midiNotes) {
					this.tutorPlayingNotes.add(n);
				}
			},
			onDone: () => {
				this.tutorPlayingCardIndex = null;
				this.tutorStepIndex = -1;
				this.tutorPlayingNotes.clear();
			}
		});
	}

	stopTutor(): void {
		audioEngine.stopTutor();
		this.tutorPlayingCardIndex = null;
		this.tutorStepIndex = -1;
		this.tutorPlayingNotes.clear();
	}

	private clearCelebration(): void {
		if (this.celebrationTimer) {
			clearTimeout(this.celebrationTimer);
			this.celebrationTimer = null;
		}
		this.celebratingCardIndex = null;
		this.celebratingNotes = [];
		midiStore.setMatchLocked(false);
	}

	private handleChordMatched(): void {
		const cardIdx = this.activeIndex;
		const spec = this.getCardSpec(cardIdx);
		if (!spec || spec.user.length === 0) return;

		const stepIdx = this.getStepIndex(cardIdx);
		const step = spec.user[stepIdx];
		if (!step) return;

		midiStore.setMatchLocked(true);
		this.celebratingCardIndex = cardIdx;
		this.celebratingNotes = [...step.midiNotes];

		this.celebrationTimer = setTimeout(() => {
			this.celebrationTimer = null;
			this.celebratingCardIndex = null;
			this.celebratingNotes = [];

			// Auto-release latched mouse notes on chord match
			if (captureConfig.mouseLatch) {
				midiStore.clearAllNotes();
			}

			const nextStep = stepIdx + 1;
			if (nextStep < spec.user.length) {
				this.stepIndices = { ...this.stepIndices, [cardIdx]: nextStep };
			} else {
				this.completed.add(cardIdx);
				this.advanceToNextUncompleted(cardIdx);
			}

			midiStore.setMatchLocked(false);
		}, 320);
	}

	private advanceToNextUncompleted(fromCardIndex: number): void {
		const nextAfter = this.exerciseCardIndices.find(
			(idx) => idx > fromCardIndex && !this.completed.has(idx)
		);
		const nextAny =
			nextAfter ??
			this.exerciseCardIndices.find((idx) => !this.completed.has(idx));

		if (nextAny !== undefined && nextAny !== fromCardIndex) {
			this.activeIndex = nextAny;
			this.syncActiveRange();
			const el = this.cardElements.get(nextAny);
			if (el) {
				const rect = el.getBoundingClientRect();
				const inView = rect.top >= 80 && rect.bottom <= window.innerHeight;
				if (!inView) {
					el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
				}
			}
		}
	}
}

export const worksheetStore = new WorksheetStore();
