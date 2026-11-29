import { SvelteSet } from 'svelte/reactivity';
import type {
	CardCompleteEvent,
	CardPhase,
	ChordAlternative,
	ChordbookSpecOk,
	SavedCardState,
	SavedChatRecord,
	SavedChatSummary
} from '../types';
import { audioEngine } from './audio';
import { type ActiveMatchTarget, captureConfig, midiStore } from './midi.svelte';
import { DEFAULT_MAX_MIDI, DEFAULT_MIN_MIDI } from './music';
import { preferences } from './preferences.svelte';

const BROWSER_CHATS_KEY = 'harmony-helper:chats';
const MAX_FREE_PLAY_TRAIL = 12;

export interface StagedCardEvent {
	cardKey: string;
	title: string;
	status: 'completed' | 'skipped';
	hintsUsed: number;
}

interface RegisteredChatCard {
	cardKey: string;
	messageId: string;
	localIndex: number;
	spec: ChordbookSpecOk;
}

function generateChatId(): string {
	return `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function initialPhaseForSpec(spec: ChordbookSpecOk): CardPhase {
	if (spec.mode === 'free') return 'free-play';
	if (spec.tutor.length > 0) return 'awaiting-demo';
	return 'user-awaiting';
}

function readBrowserChats(): Record<string, SavedChatRecord> {
	if (typeof window === 'undefined') return {};
	try {
		const raw = window.localStorage.getItem(BROWSER_CHATS_KEY);
		if (!raw) return {};
		const parsed = JSON.parse(raw) as Record<string, SavedChatRecord>;
		return parsed && typeof parsed === 'object' ? parsed : {};
	} catch {
		return {};
	}
}

function writeBrowserChats(map: Record<string, SavedChatRecord>): void {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(BROWSER_CHATS_KEY, JSON.stringify(map));
	} catch {
		// Ignore quota errors
	}
}

function toSummary(rec: SavedChatRecord): SavedChatSummary {
	return {
		id: rec.id,
		title: rec.title || 'New Tutor Chat',
		createdAt: rec.createdAt,
		updatedAt: rec.updatedAt,
		messageCount: Array.isArray(rec.messages) ? rec.messages.length : 0,
		compiledWorksheetPath: rec.compiledWorksheetPath
	};
}

class ChatStore {
	// Saved chats list & active chat metadata
	summaries = $state<SavedChatSummary[]>([]);
	storageMode = $state<'disk' | 'browser'>('disk');
	loading = $state<boolean>(false);
	errorMessage = $state<string | null>(null);

	activeChatId = $state<string>(generateChatId());
	activeChatCreatedAt = $state<string>(new Date().toISOString());
	activeTitle = $state<string>('New Tutor Chat');
	activeMessages = $state<unknown[]>([]);
	activeCompiledWorksheetPath = $state<string | undefined>(undefined);
	sessionNonce = $state<number>(0); // Bumps when switching/resetting chats to re-sync UI Chat instance

	// Live interactive card state keyed by `${messageId}:${localIndex}`
	activeCardKey = $state<string | null>(null);
	completedKeys = new SvelteSet<string>();
	skippedKeys = new SvelteSet<string>();
	listenedKeys = new SvelteSet<string>();
	stepIndices = $state<Record<string, number>>({});
	cardPhases = $state<Record<string, CardPhase>>({});
	revealedSteps = $state<Record<string, boolean>>({});
	hintsUsed = $state<Record<string, number>>({});

	// Celebration & Tutor playback state
	celebratingCardKey = $state<string | null>(null);
	celebratingNotes = $state<number[]>([]);
	tutorPlayingCardKey = $state<string | null>(null);
	tutorStepIndex = $state<number>(-1);
	tutorPlayingNotes = new SvelteSet<number>();
	tutorRootPc = $state<number | null>(null);

	// Latest-turn staged context & free-play chord trail
	latestAssistantMessageId = $state<string | null>(null);
	stagedCardEvents = $state<Record<string, StagedCardEvent>>({});
	freePlayTrail = $state<string[]>([]);
	dismissedSuggestions = new SvelteSet<string>();

	// Perch change counter for BirdMascot (non-reactive backing counter avoids effect loops)
	perchRevision = $state<number>(0);
	private perchCounter = 0;

	private celebrationTimer: ReturnType<typeof setTimeout> | null = null;
	private cardRegistry = new Map<string, RegisteredChatCard>();
	private cardElements = new Map<string, HTMLElement>();
	private perchElements = new Map<string, HTMLElement>();
	private phaseBeforeReplay = new Map<string, CardPhase>();
	private savedCardStates: Record<string, SavedCardState> = {};
	private initialized = false;
	private completeListeners = new Set<(event: CardCompleteEvent) => void>();

	stagedEventsList = $derived(Object.values(this.stagedCardEvents));

	isLatestTurnFreePlayActive = $derived.by(() => {
		if (!this.activeCardKey || !this.latestAssistantMessageId) return false;
		const reg = this.cardRegistry.get(this.activeCardKey);
		if (!reg) return false;
		return reg.messageId === this.latestAssistantMessageId && reg.spec.mode === 'free';
	});

	hasStagedContext = $derived(
		this.stagedEventsList.length > 0 ||
			(preferences.captureFreePlay && this.freePlayTrail.length > 0)
	);

	async init(): Promise<void> {
		if (this.initialized) return;
		this.initialized = true;
		await this.refreshList();
	}

	async refreshList(): Promise<void> {
		this.loading = true;
		this.errorMessage = null;
		try {
			const res = await fetch('/api/library/chats');
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { chats: SavedChatSummary[] };
			this.summaries = data.chats ?? [];
			this.storageMode = 'disk';
		} catch {
			this.storageMode = 'browser';
			const stored = readBrowserChats();
			this.summaries = Object.values(stored)
				.map(toSummary)
				.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
		} finally {
			this.loading = false;
		}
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

	private resetInteractiveCardRuntime(initialCardStates: Record<string, SavedCardState> = {}): void {
		this.clearCelebration();
		this.stopTutor();
		midiStore.clearAllNotes();

		this.cardRegistry.clear();
		this.cardElements.clear();
		this.perchElements.clear();
		this.phaseBeforeReplay.clear();
		this.savedCardStates = { ...initialCardStates };

		this.activeCardKey = null;
		this.completedKeys.clear();
		this.skippedKeys.clear();
		this.listenedKeys.clear();
		this.stepIndices = {};
		this.cardPhases = {};
		this.revealedSteps = {};
		this.hintsUsed = {};
		this.stagedCardEvents = {};
		this.freePlayTrail = [];
		this.dismissedSuggestions.clear();

		for (const [key, state] of Object.entries(initialCardStates)) {
			if (state.status === 'completed') {
				this.completedKeys.add(key);
				this.cardPhases = { ...this.cardPhases, [key]: 'completed' };
			} else if (state.status === 'skipped') {
				this.skippedKeys.add(key);
				this.cardPhases = { ...this.cardPhases, [key]: 'completed' };
			}
			if (state.hintsUsed > 0) {
				this.hintsUsed = { ...this.hintsUsed, [key]: state.hintsUsed };
			}
		}

		this.perchRevision = ++this.perchCounter;
	}

	createNewChat(): void {
		this.activeChatId = generateChatId();
		this.activeChatCreatedAt = new Date().toISOString();
		this.activeTitle = 'New Tutor Chat';
		this.activeMessages = [];
		this.activeCompiledWorksheetPath = undefined;
		this.latestAssistantMessageId = null;
		this.resetInteractiveCardRuntime({});
		this.sessionNonce++;
		preferences.setActiveWorkspace('chat');
	}

	async openChat(id: string): Promise<void> {
		this.errorMessage = null;
		let record: SavedChatRecord | null = null;

		if (this.storageMode === 'disk') {
			try {
				const res = await fetch(`/api/library/chats/${encodeURIComponent(id)}`);
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const data = (await res.json()) as { chat: SavedChatRecord };
				record = data.chat;
			} catch {
				// Fall through to browser storage
			}
		}

		if (!record) {
			const stored = readBrowserChats();
			record = stored[id] ?? null;
		}

		if (!record) {
			this.errorMessage = 'Could not open saved chat.';
			return;
		}

		this.activeChatId = record.id;
		this.activeChatCreatedAt = record.createdAt || new Date().toISOString();
		this.activeTitle = record.title || 'Tutor Chat';
		this.activeMessages = Array.isArray(record.messages) ? record.messages : [];
		this.activeCompiledWorksheetPath = record.compiledWorksheetPath;

		// Track latest assistant message ID
		let lastAssistantId: string | null = null;
		for (const m of this.activeMessages) {
			const msg = m as { id?: string; role?: string };
			if (msg.role === 'assistant' && typeof msg.id === 'string') {
				lastAssistantId = msg.id;
			}
		}
		this.latestAssistantMessageId = lastAssistantId;

		this.resetInteractiveCardRuntime(record.cardStates ?? {});
		this.sessionNonce++;
		preferences.setActiveWorkspace('chat');
	}

	buildCardStatesRecord(): Record<string, SavedCardState> {
		const out: Record<string, SavedCardState> = { ...this.savedCardStates };
		for (const key of this.completedKeys) {
			out[key] = { status: 'completed', hintsUsed: this.hintsUsed[key] ?? 0 };
		}
		for (const key of this.skippedKeys) {
			out[key] = { status: 'skipped', hintsUsed: this.hintsUsed[key] ?? 0 };
		}
		return out;
	}

	async saveActiveChat(messages?: unknown[]): Promise<void> {
		if (messages) {
			this.activeMessages = messages;
		}
		if (this.activeMessages.length === 0) return;

		// Auto-derive title from first user message if still default
		if (this.activeTitle === 'New Tutor Chat') {
			const firstUser = this.activeMessages.find(
				(m) => (m as { role?: string }).role === 'user'
			) as { parts?: Array<{ type?: string; text?: string }> } | undefined;
			const firstText = firstUser?.parts?.find((p) => p.type === 'text')?.text?.trim();
			if (firstText) {
				const clean = firstText.replace(/\s+/g, ' ').slice(0, 48);
				this.activeTitle = clean.length === 48 ? `${clean}…` : clean;
			}
		}

		const now = new Date().toISOString();
		const record: SavedChatRecord = {
			id: this.activeChatId,
			title: this.activeTitle,
			createdAt: this.activeChatCreatedAt,
			updatedAt: now,
			messages: this.activeMessages,
			cardStates: this.buildCardStatesRecord(),
			...(this.activeCompiledWorksheetPath
				? { compiledWorksheetPath: this.activeCompiledWorksheetPath }
				: {})
		};

		if (this.storageMode === 'disk') {
			try {
				const res = await fetch('/api/library/chats', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(record)
				});
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const data = (await res.json()) as { summary: SavedChatSummary };
				this.upsertSummary(data.summary);
				return;
			} catch {
				this.storageMode = 'browser';
			}
		}

		const stored = readBrowserChats();
		stored[record.id] = record;
		writeBrowserChats(stored);
		this.upsertSummary(toSummary(record));
	}

	private upsertSummary(summary: SavedChatSummary): void {
		const filtered = this.summaries.filter((s) => s.id !== summary.id);
		this.summaries = [summary, ...filtered].sort(
			(a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
		);
	}

	async deleteChat(id: string): Promise<void> {
		this.errorMessage = null;
		if (this.storageMode === 'disk') {
			try {
				const res = await fetch(`/api/library/chats/${encodeURIComponent(id)}`, {
					method: 'DELETE'
				});
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
			} catch {
				this.errorMessage = 'Could not delete chat.';
				return;
			}
		} else {
			const stored = readBrowserChats();
			delete stored[id];
			writeBrowserChats(stored);
		}

		this.summaries = this.summaries.filter((s) => s.id !== id);
		if (this.activeChatId === id) {
			this.createNewChat();
		}
	}

	setActiveTitle(title: string): void {
		const clean = title.trim();
		if (!clean) return;
		this.activeTitle = clean;
		if (this.activeMessages.length > 0) {
			void this.saveActiveChat();
		}
	}

	setCompiledWorksheetPath(relPath: string): void {
		this.activeCompiledWorksheetPath = relPath;
		if (this.activeMessages.length > 0) {
			void this.saveActiveChat();
		}
	}

	// ---- Card Registration & Focus ----

	registerCardSpec(
		cardKey: string,
		messageId: string,
		localIndex: number,
		spec: ChordbookSpecOk | null
	): void {
		if (!spec) {
			this.cardRegistry.delete(cardKey);
			return;
		}
		const existing = this.cardRegistry.get(cardKey);
		if (existing && existing.spec.raw === spec.raw) return;

		this.cardRegistry.set(cardKey, { cardKey, messageId, localIndex, spec });

		if (!(cardKey in this.cardPhases)) {
			const saved = this.savedCardStates[cardKey];
			if (saved) {
				if (saved.status === 'completed') this.completedKeys.add(cardKey);
				if (saved.status === 'skipped') this.skippedKeys.add(cardKey);
				this.cardPhases = { ...this.cardPhases, [cardKey]: 'completed' };
			} else {
				this.cardPhases = { ...this.cardPhases, [cardKey]: initialPhaseForSpec(spec) };
			}
		}
	}

	registerCardElement(cardKey: string, el: HTMLElement | null): void {
		const existing = this.cardElements.get(cardKey) ?? null;
		if (existing === el) return;
		if (el) {
			this.cardElements.set(cardKey, el);
		} else {
			this.cardElements.delete(cardKey);
		}
	}

	registerPerchElement(cardKey: string, el: HTMLElement | null): void {
		const existing = this.perchElements.get(cardKey) ?? null;
		if (existing === el) return;
		if (el) {
			this.perchElements.set(cardKey, el);
		} else {
			this.perchElements.delete(cardKey);
		}
		this.perchRevision = ++this.perchCounter;
	}

	getPerchElement(cardKey: string | null): HTMLElement | null {
		if (!cardKey) return null;
		return this.perchElements.get(cardKey) ?? null;
	}

	getCardElement(cardKey: string | null): HTMLElement | null {
		if (!cardKey) return null;
		return this.cardElements.get(cardKey) ?? null;
	}

	private getCardSpec(cardKey: string | null): ChordbookSpecOk | null {
		if (!cardKey) return null;
		return this.cardRegistry.get(cardKey)?.spec ?? null;
	}

	private syncActiveRange(): void {
		const spec = this.getCardSpec(this.activeCardKey);
		if (spec) {
			midiStore.setActiveRange(spec.minMidi, spec.maxMidi);
		} else {
			midiStore.setActiveRange(DEFAULT_MIN_MIDI, DEFAULT_MAX_MIDI);
		}
	}

	getCardPhase(cardKey: string): CardPhase {
		const existing = this.cardPhases[cardKey];
		if (existing) return existing;
		const spec = this.getCardSpec(cardKey);
		return spec ? initialPhaseForSpec(spec) : 'user-awaiting';
	}

	getStepIndex(cardKey: string): number {
		return this.stepIndices[cardKey] ?? 0;
	}

	isStepRevealed(cardKey: string): boolean {
		return Boolean(this.revealedSteps[cardKey]);
	}

	getHintsUsed(cardKey: string): number {
		return this.hintsUsed[cardKey] ?? 0;
	}

	toggleHint(cardKey: string): void {
		const currentlyRevealed = Boolean(this.revealedSteps[cardKey]);
		if (!currentlyRevealed) {
			this.hintsUsed = {
				...this.hintsUsed,
				[cardKey]: (this.hintsUsed[cardKey] ?? 0) + 1
			};
		}
		this.revealedSteps = {
			...this.revealedSteps,
			[cardKey]: !currentlyRevealed
		};
	}

	focusCard(cardKey: string): void {
		if (this.activeCardKey === cardKey) return;
		if (this.tutorPlayingCardKey !== null && this.tutorPlayingCardKey !== cardKey) {
			this.stopTutor();
		}
		this.clearCelebration();
		midiStore.clearRecentHits();
		this.activeCardKey = cardKey;
		this.syncActiveRange();
		this.perchRevision = ++this.perchCounter;
	}

	focusFirstCardOfMessage(messageId: string): void {
		const cards = [...this.cardRegistry.values()]
			.filter((c) => c.messageId === messageId)
			.sort((a, b) => a.localIndex - b.localIndex);

		if (cards.length === 0) return;

		const firstInteractive =
			cards.find((c) => c.spec.user.length > 0 && !this.completedKeys.has(c.cardKey) && !this.skippedKeys.has(c.cardKey)) ??
			cards[0];

		if (firstInteractive) {
			this.focusCard(firstInteractive.cardKey);
			const el = this.cardElements.get(firstInteractive.cardKey);
			if (el) {
				el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
			}
		}
	}

	skipDemo(cardKey: string): void {
		const spec = this.getCardSpec(cardKey);
		if (!spec || spec.user.length === 0) return;

		if (this.tutorPlayingCardKey === cardKey) {
			this.stopTutor();
		}
		this.activeCardKey = cardKey;
		this.syncActiveRange();
		this.cardPhases = { ...this.cardPhases, [cardKey]: 'user-awaiting' };
		midiStore.setMatchLocked(false);
		midiStore.clearRecentHits();
	}

	skipCard(cardKey: string): void {
		const reg = this.cardRegistry.get(cardKey);
		if (!reg || reg.spec.user.length === 0) return;

		if (this.tutorPlayingCardKey === cardKey) {
			this.stopTutor();
		}
		this.clearCelebration();
		midiStore.clearRecentHits();

		this.skippedKeys.add(cardKey);
		this.completedKeys.delete(cardKey);
		this.cardPhases = { ...this.cardPhases, [cardKey]: 'completed' };

		const title = reg.spec.title ?? `Exercise #${reg.localIndex + 1}`;
		const hints = this.getHintsUsed(cardKey);
		const event: CardCompleteEvent = {
			cardIndex: reg.localIndex,
			cardKey,
			title,
			status: 'skipped',
			hintsUsed: hints
		};
		this.emitCardComplete(event);

		if (reg.messageId === this.latestAssistantMessageId) {
			this.stagedCardEvents = {
				...this.stagedCardEvents,
				[cardKey]: { cardKey, title, status: 'skipped', hintsUsed: hints }
			};
		}

		void this.saveActiveChat();

		if (preferences.autoAdvance) {
			this.advanceToNextUncompletedInTurn(cardKey, reg.messageId);
		}
	}

	resetCard(cardKey: string): void {
		const spec = this.getCardSpec(cardKey);
		this.clearCelebration();
		if (this.tutorPlayingCardKey === cardKey) {
			this.stopTutor();
		}
		midiStore.clearRecentHits();
		this.completedKeys.delete(cardKey);
		this.skippedKeys.delete(cardKey);
		this.stepIndices = { ...this.stepIndices, [cardKey]: 0 };
		this.revealedSteps = { ...this.revealedSteps, [cardKey]: false };
		this.hintsUsed = { ...this.hintsUsed, [cardKey]: 0 };
		if (spec) {
			this.cardPhases = { ...this.cardPhases, [cardKey]: initialPhaseForSpec(spec) };
		}
		if (cardKey in this.stagedCardEvents) {
			const next = { ...this.stagedCardEvents };
			delete next[cardKey];
			this.stagedCardEvents = next;
		}
		this.activeCardKey = cardKey;
		this.syncActiveRange();
		this.perchRevision = ++this.perchCounter;
	}

	async playTutor(cardKey: string, spec: ChordbookSpecOk): Promise<void> {
		if (spec.tutor.length === 0) return;

		if (this.activeCardKey !== cardKey) {
			this.activeCardKey = cardKey;
			this.syncActiveRange();
			this.perchRevision = ++this.perchCounter;
		}

		const prevPhase = this.getCardPhase(cardKey);
		if (prevPhase !== 'tutor-playing') {
			this.phaseBeforeReplay.set(cardKey, prevPhase);
		}

		this.stopTutor();
		midiStore.setMatchLocked(true);
		midiStore.clearRecentHits();

		this.tutorPlayingCardKey = cardKey;
		this.tutorStepIndex = 0;
		this.cardPhases = { ...this.cardPhases, [cardKey]: 'tutor-playing' };

		await audioEngine.playTutorSequence(spec.tutor, spec.tempo, {
			onStep: (stepIdx, step) => {
				this.tutorPlayingCardKey = cardKey;
				this.tutorStepIndex = stepIdx;
				this.tutorRootPc = step.rootPc;
				this.tutorPlayingNotes.clear();
				for (const n of step.midiNotes) {
					this.tutorPlayingNotes.add(n);
				}
			},
			onDone: (aborted) => {
				this.tutorPlayingCardKey = null;
				this.tutorStepIndex = -1;
				this.tutorRootPc = null;
				this.tutorPlayingNotes.clear();
				midiStore.clearRecentHits();
				midiStore.setMatchLocked(false);

				const prior = this.phaseBeforeReplay.get(cardKey) ?? 'awaiting-demo';
				this.phaseBeforeReplay.delete(cardKey);

				const isDone = this.completedKeys.has(cardKey) || this.skippedKeys.has(cardKey);

				if (aborted) {
					this.cardPhases = { ...this.cardPhases, [cardKey]: isDone ? 'completed' : prior };
					return;
				}

				this.listenedKeys.add(cardKey);
				if (spec.user.length > 0) {
					this.cardPhases = {
						...this.cardPhases,
						[cardKey]: isDone ? 'completed' : 'user-awaiting'
					};
				} else {
					this.cardPhases = { ...this.cardPhases, [cardKey]: 'awaiting-demo' };
				}
			}
		});
	}

	stopTutor(): void {
		audioEngine.stopTutor();
		this.tutorPlayingCardKey = null;
		this.tutorStepIndex = -1;
		this.tutorRootPc = null;
		this.tutorPlayingNotes.clear();
	}

	private clearCelebration(): void {
		if (this.celebrationTimer) {
			clearTimeout(this.celebrationTimer);
			this.celebrationTimer = null;
		}
		this.celebratingCardKey = null;
		this.celebratingNotes = [];
		midiStore.setMatchLocked(false);
	}

	getActiveMatchTarget(): ActiveMatchTarget | null {
		if (!this.activeCardKey) return null;
		const spec = this.getCardSpec(this.activeCardKey);
		if (!spec || spec.mode === 'free' || spec.user.length === 0) return null;

		const phase = this.getCardPhase(this.activeCardKey);
		if (phase !== 'user-awaiting') return null;

		const stepIdx = this.getStepIndex(this.activeCardKey);
		const step = spec.user[stepIdx];
		if (!step || step.alternatives.length === 0) return null;

		return {
			alternatives: step.alternatives,
			policy: spec.match
		};
	}

	private handleChordMatched(matchedAlt: ChordAlternative): void {
		const cardKey = this.activeCardKey;
		if (!cardKey) return;
		const reg = this.cardRegistry.get(cardKey);
		if (!reg || reg.spec.user.length === 0) return;
		if (this.getCardPhase(cardKey) !== 'user-awaiting') return;

		const stepIdx = this.getStepIndex(cardKey);
		const step = reg.spec.user[stepIdx];
		if (!step) return;

		midiStore.setMatchLocked(true);
		midiStore.clearRecentHits();

		this.cardPhases = { ...this.cardPhases, [cardKey]: 'step-matched' };
		this.celebratingCardKey = cardKey;
		this.celebratingNotes = [...matchedAlt.midiNotes];

		this.celebrationTimer = setTimeout(() => {
			this.celebrationTimer = null;
			this.celebratingCardKey = null;
			this.celebratingNotes = [];

			if (captureConfig.mouseLatch) {
				midiStore.clearAllNotes();
			}

			const nextStep = stepIdx + 1;
			if (nextStep < reg.spec.user.length) {
				this.stepIndices = { ...this.stepIndices, [cardKey]: nextStep };
				this.revealedSteps = { ...this.revealedSteps, [cardKey]: false };
				this.cardPhases = { ...this.cardPhases, [cardKey]: 'user-awaiting' };
			} else {
				this.completedKeys.add(cardKey);
				this.skippedKeys.delete(cardKey);
				this.cardPhases = { ...this.cardPhases, [cardKey]: 'completed' };

				const title = reg.spec.title ?? `Exercise #${reg.localIndex + 1}`;
				const hints = this.getHintsUsed(cardKey);
				this.emitCardComplete({
					cardIndex: reg.localIndex,
					cardKey,
					title,
					status: 'completed',
					hintsUsed: hints
				});

				if (reg.messageId === this.latestAssistantMessageId) {
					this.stagedCardEvents = {
						...this.stagedCardEvents,
						[cardKey]: { cardKey, title, status: 'completed', hintsUsed: hints }
					};
				}

				void this.saveActiveChat();

				if (preferences.autoAdvance) {
					this.advanceToNextUncompletedInTurn(cardKey, reg.messageId);
				}
			}

			midiStore.setMatchLocked(false);
		}, 350);
	}

	private advanceToNextUncompletedInTurn(fromCardKey: string, messageId: string): void {
		const turnCards = [...this.cardRegistry.values()]
			.filter((c) => c.messageId === messageId && c.spec.user.length > 0)
			.sort((a, b) => a.localIndex - b.localIndex);

		const fromIdx = turnCards.findIndex((c) => c.cardKey === fromCardKey);
		const nextAfter = turnCards.find(
			(c, i) => i > fromIdx && !this.completedKeys.has(c.cardKey) && !this.skippedKeys.has(c.cardKey)
		);
		const nextAny =
			nextAfter ??
			turnCards.find(
				(c) => !this.completedKeys.has(c.cardKey) && !this.skippedKeys.has(c.cardKey)
			);

		if (nextAny && nextAny.cardKey !== fromCardKey) {
			this.focusCard(nextAny.cardKey);
			const el = this.cardElements.get(nextAny.cardKey);
			if (el) {
				el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
			}
		}
	}

	// ---- Latest-Turn Staged Context & Free-Play Trail ----

	setLatestAssistantMessageId(messageId: string | null): void {
		if (this.latestAssistantMessageId === messageId) return;
		this.latestAssistantMessageId = messageId;
		this.stagedCardEvents = {};
		this.freePlayTrail = [];
	}

	appendFreePlayChord(chordLabel: string): void {
		const clean = chordLabel.trim();
		if (!clean || clean === '—' || clean.includes('·')) return;
		const prev = this.freePlayTrail[this.freePlayTrail.length - 1];
		if (prev === clean) return;
		const next = [...this.freePlayTrail, clean];
		this.freePlayTrail =
			next.length > MAX_FREE_PLAY_TRAIL ? next.slice(next.length - MAX_FREE_PLAY_TRAIL) : next;
	}

	clearFreePlayTrail(): void {
		this.freePlayTrail = [];
	}

	clearStagedTurnContext(): void {
		this.stagedCardEvents = {};
		this.freePlayTrail = [];
	}

	dismissSuggestion(messageId: string, topic: string): void {
		this.dismissedSuggestions.add(`${messageId}:${topic.toLowerCase()}`);
	}

	isSuggestionDismissed(messageId: string, topic: string): boolean {
		return this.dismissedSuggestions.has(`${messageId}:${topic.toLowerCase()}`);
	}

	buildStagedSummaryText(): string {
		const parts: string[] = [];
		for (const ev of this.stagedEventsList) {
			if (ev.status === 'completed') {
				parts.push(
					`Completed "${ev.title}" (${ev.hintsUsed} ${ev.hintsUsed === 1 ? 'hint' : 'hints'})`
				);
			} else {
				parts.push(`Skipped "${ev.title}"`);
			}
		}
		if (preferences.captureFreePlay && this.freePlayTrail.length > 0) {
			parts.push(`Free-play chords: ${this.freePlayTrail.join(' → ')}`);
		}
		return parts.join('; ');
	}
}

export const chatStore = new ChatStore();
