import { SvelteSet } from 'svelte/reactivity';
import type {
	CardCompleteEvent,
	CardPhase,
	ChordAlternative,
	ChordbookSpecOk,
	Segment
} from '../types';
import { audioEngine } from './audio';
import { type ActiveMatchTarget, captureConfig, midiStore } from './midi.svelte';
import {
	DEFAULT_MAX_MIDI,
	DEFAULT_MIN_MIDI,
	deriveWorksheetTitle,
	segmentMarkdown
} from './music';
import { preferences } from './preferences.svelte';

const PROGRESS_STORAGE_KEY = 'harmony-helper:progress:v2';

export interface WorksheetProgressSummary {
	completed: number;
	total: number;
}

function readProgressMap(): Record<string, WorksheetProgressSummary> {
	if (typeof window === 'undefined') return {};
	try {
		const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
		if (!raw) return {};
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === 'object' ? parsed : {};
	} catch {
		return {};
	}
}

function writeProgressMap(map: Record<string, WorksheetProgressSummary>): void {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
	} catch {
		// Ignore storage quota errors
	}
}

function initialPhaseForSpec(spec: ChordbookSpecOk): CardPhase {
	if (spec.mode === 'free') return 'free-play';
	if (spec.tutor.length > 0) return 'awaiting-demo';
	return 'user-awaiting';
}

class WorksheetStore {
	currentPath = $state<string>('');
	currentFileName = $state<string | null>(null);
	markdownSource = $state<string>('');

	activeIndex = $state<number>(0);
	completed = new SvelteSet<number>();
	listenedCards = new SvelteSet<number>();
	stepIndices = $state<Record<number, number>>({});
	cardPhases = $state<Record<number, CardPhase>>({});
	revealedSteps = $state<Record<number, boolean>>({});
	hintsUsed = $state<Record<number, number>>({});
	progressByPath = $state<Record<string, WorksheetProgressSummary>>(readProgressMap());

	// Celebratory confirmation state (~300ms green hold after a chord match)
	celebratingCardIndex = $state<number | null>(null);
	celebratingNotes = $state<number[]>([]);

	// Tutor playback state
	tutorPlayingCardIndex = $state<number | null>(null);
	tutorStepIndex = $state<number>(-1);
	tutorPlayingNotes = new SvelteSet<number>();
	tutorRootPc = $state<number | null>(null);

	// Perch change counter to trigger BirdMascot coordinate updates
	perchRevision = $state<number>(0);
	private perchCounter = 0;

	private celebrationTimer: ReturnType<typeof setTimeout> | null = null;
	private cardElements = new Map<number, HTMLElement>();
	private perchElements = new Map<number, HTMLElement>();
	private phaseBeforeReplay = new Map<number, CardPhase>();
	private completeListeners = new Set<(event: CardCompleteEvent) => void>();

	segments = $derived<Segment[]>(segmentMarkdown(this.markdownSource));

	worksheetTitle = $derived<string>(
		deriveWorksheetTitle(this.markdownSource, this.currentFileName ?? undefined)
	);

	chordbookSegments = $derived(
		this.segments.filter(
			(s): s is Extract<Segment, { kind: 'chordbook' }> => s.kind === 'chordbook'
		)
	);

	// Free-play cards and tutor-only cards are excluded from worksheet completion totals
	exerciseCardIndices = $derived(
		this.chordbookSegments
			.filter((s) => s.spec.ok && s.spec.mode === 'guided' && s.spec.user.length > 0)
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
		this.activateMatcher();
	}

	activateMatcher(): void {
		midiStore.registerMatcher(
			() => this.getActiveMatchTarget(),
			(matchedAlt) => this.handleChordMatched(matchedAlt)
		);
		this.syncActiveRange();
	}

	onCardComplete(listener: (event: CardCompleteEvent) => void): () => void {
		this.completeListeners.add(listener);
		return () => {
			this.completeListeners.delete(listener);
		};
	}

	private emitCardComplete(event: CardCompleteEvent): void {
		for (const listener of this.completeListeners) {
			try {
				listener(event);
			} catch {
				// Ignore listener errors
			}
		}
	}

	registerCardElement(cardIndex: number, el: HTMLElement | null): void {
		if (el) {
			this.cardElements.set(cardIndex, el);
		} else {
			this.cardElements.delete(cardIndex);
		}
	}

	registerPerchElement(cardIndex: number, el: HTMLElement | null): void {
		const existing = this.perchElements.get(cardIndex) ?? null;
		if (existing === el) return;
		if (el) {
			this.perchElements.set(cardIndex, el);
		} else {
			this.perchElements.delete(cardIndex);
		}
		this.perchRevision = ++this.perchCounter;
	}

	getPerchElement(cardIndex: number): HTMLElement | null {
		return this.perchElements.get(cardIndex) ?? null;
	}

	getCardElement(cardIndex: number): HTMLElement | null {
		return this.cardElements.get(cardIndex) ?? null;
	}

	private findInitialActiveIndex(): number {
		const firstExercise = this.exerciseCardIndices[0];
		if (firstExercise !== undefined) return firstExercise;
		const firstCard = this.chordbookSegments[0]?.cardIndex;
		return firstCard ?? 0;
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

	private initCardPhases(): void {
		const nextPhases: Record<number, CardPhase> = {};
		for (const seg of this.chordbookSegments) {
			if (seg.spec.ok) {
				nextPhases[seg.cardIndex] = initialPhaseForSpec(seg.spec);
			}
		}
		this.cardPhases = nextPhases;
	}

	private persistCurrentProgress(): void {
		if (!this.currentPath) return;
		const next = {
			...this.progressByPath,
			[this.currentPath]: {
				completed: this.completedCount,
				total: this.totalExercises
			}
		};
		this.progressByPath = next;
		writeProgressMap(next);
	}

	getCardPhase(cardIndex: number): CardPhase {
		const existing = this.cardPhases[cardIndex];
		if (existing) return existing;
		const spec = this.getCardSpec(cardIndex);
		return spec ? initialPhaseForSpec(spec) : 'user-awaiting';
	}

	getStepIndex(cardIndex: number): number {
		return this.stepIndices[cardIndex] ?? 0;
	}

	isStepRevealed(cardIndex: number): boolean {
		return Boolean(this.revealedSteps[cardIndex]);
	}

	getHintsUsed(cardIndex: number): number {
		return this.hintsUsed[cardIndex] ?? 0;
	}

	toggleHint(cardIndex: number): void {
		const currentlyRevealed = Boolean(this.revealedSteps[cardIndex]);
		if (!currentlyRevealed) {
			this.hintsUsed = {
				...this.hintsUsed,
				[cardIndex]: (this.hintsUsed[cardIndex] ?? 0) + 1
			};
		}
		this.revealedSteps = {
			...this.revealedSteps,
			[cardIndex]: !currentlyRevealed
		};
	}

	/**
	 * Strict Flow B gating: matching is ONLY enabled when the active card is in `user-awaiting`.
	 */
	getActiveMatchTarget(): ActiveMatchTarget | null {
		const spec = this.getCardSpec(this.activeIndex);
		if (!spec || spec.mode === 'free' || spec.user.length === 0) return null;

		const phase = this.getCardPhase(this.activeIndex);
		if (phase !== 'user-awaiting') return null;

		const stepIdx = this.getStepIndex(this.activeIndex);
		const step = spec.user[stepIdx];
		if (!step || step.alternatives.length === 0) return null;

		return {
			alternatives: step.alternatives,
			policy: spec.match
		};
	}

	loadMarkdown(
		source: string,
		options?: { path?: string; fileName?: string | null }
	): void {
		this.clearCelebration();
		this.stopTutor();
		midiStore.clearAllNotes();

		this.markdownSource = source;
		this.currentPath = options?.path ?? '';
		this.currentFileName = options?.fileName ?? null;
		this.completed.clear();
		this.listenedCards.clear();
		this.stepIndices = {};
		this.revealedSteps = {};
		this.hintsUsed = {};
		this.phaseBeforeReplay.clear();
		this.initCardPhases();
		this.activeIndex = this.findInitialActiveIndex();
		this.syncActiveRange();
		this.perchRevision++;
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
		this.perchRevision++;
	}

	skipDemo(cardIndex: number): void {
		const spec = this.getCardSpec(cardIndex);
		if (!spec || spec.user.length === 0) return;

		if (this.tutorPlayingCardIndex === cardIndex) {
			this.stopTutor();
		}
		this.activeIndex = cardIndex;
		this.syncActiveRange();
		this.cardPhases = { ...this.cardPhases, [cardIndex]: 'user-awaiting' };
		midiStore.setMatchLocked(false);
		midiStore.clearRecentHits();
	}

	resetProgress(): void {
		this.clearCelebration();
		this.stopTutor();
		midiStore.clearAllNotes();
		this.completed.clear();
		this.listenedCards.clear();
		this.stepIndices = {};
		this.revealedSteps = {};
		this.hintsUsed = {};
		this.phaseBeforeReplay.clear();
		this.initCardPhases();
		this.activeIndex = this.findInitialActiveIndex();
		this.syncActiveRange();
		this.persistCurrentProgress();
		this.perchRevision++;
	}

	resetCard(cardIndex: number): void {
		const spec = this.getCardSpec(cardIndex);
		this.clearCelebration();
		if (this.tutorPlayingCardIndex === cardIndex) {
			this.stopTutor();
		}
		midiStore.clearRecentHits();
		this.completed.delete(cardIndex);
		this.stepIndices = { ...this.stepIndices, [cardIndex]: 0 };
		this.revealedSteps = { ...this.revealedSteps, [cardIndex]: false };
		this.hintsUsed = { ...this.hintsUsed, [cardIndex]: 0 };
		if (spec) {
			this.cardPhases = { ...this.cardPhases, [cardIndex]: initialPhaseForSpec(spec) };
		}
		this.activeIndex = cardIndex;
		this.syncActiveRange();
		this.persistCurrentProgress();
		this.perchRevision++;
	}

	async playTutor(cardIndex: number, spec: ChordbookSpecOk): Promise<void> {
		if (spec.tutor.length === 0) return;

		if (this.activeIndex !== cardIndex) {
			this.activeIndex = cardIndex;
			this.syncActiveRange();
		}

		// Remember phase before playback (e.g. Replay Demo from user-awaiting or completed)
		const prevPhase = this.getCardPhase(cardIndex);
		if (prevPhase !== 'tutor-playing') {
			this.phaseBeforeReplay.set(cardIndex, prevPhase);
		}

		this.stopTutor();
		midiStore.setMatchLocked(true);
		midiStore.clearRecentHits();

		this.tutorPlayingCardIndex = cardIndex;
		this.tutorStepIndex = 0;
		this.cardPhases = { ...this.cardPhases, [cardIndex]: 'tutor-playing' };

		await audioEngine.playTutorSequence(spec.tutor, spec.tempo, {
			onStep: (stepIdx, step) => {
				this.tutorPlayingCardIndex = cardIndex;
				this.tutorStepIndex = stepIdx;
				this.tutorRootPc = step.rootPc;
				this.tutorPlayingNotes.clear();
				for (const n of step.midiNotes) {
					this.tutorPlayingNotes.add(n);
				}
			},
			onDone: (aborted) => {
				this.tutorPlayingCardIndex = null;
				this.tutorStepIndex = -1;
				this.tutorRootPc = null;
				this.tutorPlayingNotes.clear();
				midiStore.clearRecentHits();
				midiStore.setMatchLocked(false);

				const prior = this.phaseBeforeReplay.get(cardIndex) ?? 'awaiting-demo';
				this.phaseBeforeReplay.delete(cardIndex);

				if (aborted) {
					if (this.completed.has(cardIndex)) {
						this.cardPhases = { ...this.cardPhases, [cardIndex]: 'completed' };
					} else {
						this.cardPhases = { ...this.cardPhases, [cardIndex]: prior };
					}
					return;
				}

				this.listenedCards.add(cardIndex);
				if (spec.user.length > 0) {
					if (this.completed.has(cardIndex)) {
						this.cardPhases = { ...this.cardPhases, [cardIndex]: 'completed' };
					} else {
						this.cardPhases = { ...this.cardPhases, [cardIndex]: 'user-awaiting' };
					}
				} else {
					this.cardPhases = { ...this.cardPhases, [cardIndex]: 'awaiting-demo' };
				}
			}
		});
	}

	stopTutor(): void {
		audioEngine.stopTutor();
		this.tutorPlayingCardIndex = null;
		this.tutorStepIndex = -1;
		this.tutorRootPc = null;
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

	private handleChordMatched(matchedAlt: ChordAlternative): void {
		const cardIdx = this.activeIndex;
		const spec = this.getCardSpec(cardIdx);
		if (!spec || spec.user.length === 0) return;
		if (this.getCardPhase(cardIdx) !== 'user-awaiting') return;

		const stepIdx = this.getStepIndex(cardIdx);
		const step = spec.user[stepIdx];
		if (!step) return;

		midiStore.setMatchLocked(true);
		midiStore.clearRecentHits();

		this.cardPhases = { ...this.cardPhases, [cardIdx]: 'step-matched' };
		this.celebratingCardIndex = cardIdx;
		this.celebratingNotes = [...matchedAlt.midiNotes];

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
				this.revealedSteps = { ...this.revealedSteps, [cardIdx]: false };
				this.cardPhases = { ...this.cardPhases, [cardIdx]: 'user-awaiting' };
			} else {
				this.completed.add(cardIdx);
				this.cardPhases = { ...this.cardPhases, [cardIdx]: 'completed' };
				this.persistCurrentProgress();
				this.emitCardComplete({
					cardIndex: cardIdx,
					title: spec.title ?? `Exercise #${cardIdx + 1}`,
					status: 'completed',
					hintsUsed: this.getHintsUsed(cardIdx)
				});
				if (preferences.autoAdvance) {
					this.advanceToNextUncompleted(cardIdx);
				}
			}

			midiStore.setMatchLocked(false);
		}, 350);
	}

	private advanceToNextUncompleted(fromCardIndex: number): void {
		const nextAfter = this.exerciseCardIndices.find(
			(idx) => idx > fromCardIndex && !this.completed.has(idx)
		);
		const nextAny =
			nextAfter ?? this.exerciseCardIndices.find((idx) => !this.completed.has(idx));

		if (nextAny !== undefined && nextAny !== fromCardIndex) {
			this.activeIndex = nextAny;
			this.syncActiveRange();
			this.perchRevision = ++this.perchCounter;
			const el = this.cardElements.get(nextAny);
			if (el) {
				el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
			}
		}
	}
}

export const worksheetStore = new WorksheetStore();
