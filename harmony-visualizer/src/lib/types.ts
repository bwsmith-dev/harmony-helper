export type VoicingMode = 'root' | 'smooth';
export type MatchPolicy = 'exact' | 'pcset';
export type CardMode = 'guided' | 'free';
export type CardPhase =
	| 'free-play'
	| 'awaiting-demo'
	| 'tutor-playing'
	| 'user-awaiting'
	| 'step-matched'
	| 'completed';

export type SoundPreset = 'piano' | 'ep' | 'organ' | 'pad' | 'va-synth';
export type UIStyle = 'sketchy' | 'clean';
export type ThemeMode = 'light' | 'dark';
export type WorkspaceView = 'worksheet' | 'chat';
export type NoteOrigin = 'midi-in' | 'pointer' | 'tutor';

export interface ChordAlternative {
	symbol: string;
	midiNotes: number[];
	rootPc: number | null;
	bassPc: number | null;
}

export interface ChordStep {
	symbol: string;
	midiNotes: number[];
	rootPc: number | null;
	bassPc: number | null;
}

export interface UserChordStep {
	raw: string;
	blind: boolean;
	promptLabel?: string;
	alternatives: ChordAlternative[];
}

export interface ScaleSpec {
	name: string;
	pitchClasses: number[];
}

export interface ChordbookSpecOk {
	ok: true;
	title?: string;
	minMidi: number;
	maxMidi: number;
	tempo: number;
	voicing: VoicingMode;
	match: MatchPolicy;
	scale?: ScaleSpec;
	mode: CardMode;
	detect: boolean;
	tutor: ChordStep[];
	user: UserChordStep[];
	raw: string;
}

export interface ChordbookSpecError {
	ok: false;
	errors: string[];
	raw: string;
}

export type ChordbookSpec = ChordbookSpecOk | ChordbookSpecError;

export type Segment =
	| { kind: 'markdown'; id: string; content: string }
	| { kind: 'chordbook'; id: string; cardIndex: number; spec: ChordbookSpec }
	| { kind: 'chordbook-pending'; id: string };

export type CaptureMode = 'held' | 'window';

export interface CaptureConfig {
	mode: CaptureMode;
	windowMs: number;
	mouseLatch: boolean;
}

export interface MidiDeviceInfo {
	id: string;
	name: string;
}

export interface CardCompleteEvent {
	cardIndex: number;
	cardKey?: string;
	title: string;
	status: 'completed' | 'skipped';
	hintsUsed: number;
}

export interface ParsedFrontmatter {
	title?: string;
	tags: string[];
	body: string;
}

export interface LibraryFileNode {
	type: 'file';
	name: string;
	title: string;
	path: string;
	tags: string[];
	updatedAt: string;
}

export interface LibraryFolderNode {
	type: 'folder';
	name: string;
	path: string;
	children: LibraryNode[];
}

export type LibraryNode = LibraryFolderNode | LibraryFileNode;

// ============================================================================
// Phase 3: AI Providers, Competency Profile & Saved Chats
// ============================================================================

export type AIProviderKind = 'openrouter' | 'local' | 'server-env';

export type ReasoningEffort = 'default' | 'low' | 'medium' | 'high';

export interface AIProviderProfile {
	id: string;
	label: string;
	kind: AIProviderKind;
	baseURL: string;
	apiKey: string;
	model: string;
	reasoningEffort: ReasoningEffort;
}

export type CompetencyLevel = 'unseen' | 'learning' | 'confident';

export type CompetencyProfile = Record<string, CompetencyLevel>;

export interface TagSuggestion {
	topic: string;
	level: CompetencyLevel;
}

export interface SavedCardState {
	status: 'completed' | 'skipped';
	hintsUsed: number;
}

export interface SavedChatRecord {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	messages: unknown[];
	cardStates: Record<string, SavedCardState>;
	compiledWorksheetPath?: string;
}

export interface SavedChatSummary {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	messageCount: number;
	compiledWorksheetPath?: string;
}

export interface OpenRouterUsageInfo {
	supported: boolean;
	usage: number | null;
	usageDaily: number | null;
	usageWeekly: number | null;
	usageMonthly: number | null;
	limit: number | null;
	limitRemaining: number | null;
	isFreeTier: boolean;
	label: string | null;
	checkedAt: number;
	error?: string;
}
