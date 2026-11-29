import type {
	AIProviderKind,
	AIProviderProfile,
	CompetencyLevel,
	CompetencyProfile,
	ReasoningEffort,
	SoundPreset,
	ThemeMode,
	UIStyle,
	WorkspaceView
} from '../types';

const PREFS_STORAGE_KEY = 'harmony-helper:prefs:v2';
const AI_PROFILES_STORAGE_KEY = 'harmony-helper:ai-profiles';
const COMPETENCY_STORAGE_KEY = 'harmony-helper:competency';

export const DEFAULT_COMPETENCY_TOPICS = [
	'triads',
	'7th-chords',
	'inversions',
	'voice-leading',
	'diatonic-functions',
	'ii-V-I',
	'secondary-dominants',
	'modal-interchange',
	'tritone-substitution',
	'extended-chords'
] as const;

export const DEFAULT_OPENROUTER_MODEL = 'deepseek/deepseek-v4.1-flash';
export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

const LEGACY_DEFAULT_OPENROUTER_MODEL = 'google/gemini-2.5-flash';
const VALID_REASONING_EFFORTS: readonly ReasoningEffort[] = ['default', 'low', 'medium', 'high'];

export function defaultReasoningEffortForKind(kind: AIProviderKind): ReasoningEffort {
	return kind === 'local' ? 'default' : 'low';
}

export function normalizeStoredReasoningEffort(
	effort: unknown,
	kind: AIProviderKind
): ReasoningEffort {
	if (typeof effort === 'string' && VALID_REASONING_EFFORTS.includes(effort as ReasoningEffort)) {
		return effort as ReasoningEffort;
	}
	return defaultReasoningEffortForKind(kind);
}

export function createDefaultAIProfiles(defaultModel = DEFAULT_OPENROUTER_MODEL): AIProviderProfile[] {
	return [
		{
			id: 'server-env',
			label: 'Server Default (.env)',
			kind: 'server-env',
			baseURL: DEFAULT_OPENROUTER_BASE_URL,
			apiKey: '',
			model: defaultModel,
			reasoningEffort: 'low'
		},
		{
			id: 'openrouter-deepseek',
			label: 'DeepSeek V4.1 Flash (Cheapest)',
			kind: 'openrouter',
			baseURL: DEFAULT_OPENROUTER_BASE_URL,
			apiKey: '',
			model: 'deepseek/deepseek-v4.1-flash',
			reasoningEffort: 'low'
		},
		{
			id: 'openrouter-haiku',
			label: 'Claude Haiku 5.5 (Recommended)',
			kind: 'openrouter',
			baseURL: DEFAULT_OPENROUTER_BASE_URL,
			apiKey: '',
			model: 'anthropic/claude-haiku-5.5',
			reasoningEffort: 'low'
		},
		{
			id: 'openrouter-terra',
			label: 'GPT-6.1 Terra (Mid-tier)',
			kind: 'openrouter',
			baseURL: DEFAULT_OPENROUTER_BASE_URL,
			apiKey: '',
			model: 'openai/gpt-6.1-terra',
			reasoningEffort: 'low'
		},
		{
			id: 'openrouter-sonnet',
			label: 'Claude Sonnet 5.5 (Demo / Compile)',
			kind: 'openrouter',
			baseURL: DEFAULT_OPENROUTER_BASE_URL,
			apiKey: '',
			model: 'anthropic/claude-sonnet-5.5',
			reasoningEffort: 'medium'
		},
		{
			id: 'local',
			label: 'Local (LM Studio)',
			kind: 'local',
			baseURL: 'http://localhost:1234/v1',
			apiKey: '',
			model: '',
			reasoningEffort: 'default'
		}
	];
}

export function migrateStoredAIProfiles(
	storedProfiles: Array<Partial<AIProviderProfile>>,
	activeProfileId?: string,
	defaultModel = DEFAULT_OPENROUTER_MODEL
): { profiles: AIProviderProfile[]; activeProfileId: string } {
	const defaults = createDefaultAIProfiles(defaultModel);
	const normalizedExisting: AIProviderProfile[] = [];
	let remappedActiveId = activeProfileId;

	for (const raw of storedProfiles) {
		if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) continue;
		const kind: AIProviderKind =
			raw.kind === 'server-env' || raw.kind === 'local' || raw.kind === 'openrouter'
				? raw.kind
				: 'openrouter';
		const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey : '';
		const rawModel = typeof raw.model === 'string' ? raw.model : '';

		// Replace untouched legacy OpenRouter placeholder (no saved key, old default model)
		if (
			raw.id === 'openrouter' &&
			!apiKey.trim() &&
			(!rawModel.trim() || rawModel.trim() === LEGACY_DEFAULT_OPENROUTER_MODEL)
		) {
			if (remappedActiveId === 'openrouter') {
				remappedActiveId = 'openrouter-deepseek';
			}
			continue;
		}

		const upgradedModel =
			raw.id === 'server-env' && rawModel.trim() === LEGACY_DEFAULT_OPENROUTER_MODEL
				? defaultModel
				: rawModel;

		normalizedExisting.push({
			id: raw.id,
			label: typeof raw.label === 'string' && raw.label.trim() ? raw.label : raw.id,
			kind,
			baseURL:
				typeof raw.baseURL === 'string' && raw.baseURL.trim()
					? raw.baseURL
					: kind === 'local'
						? 'http://localhost:1234/v1'
						: DEFAULT_OPENROUTER_BASE_URL,
			apiKey,
			model: upgradedModel,
			reasoningEffort: normalizeStoredReasoningEffort(raw.reasoningEffort, kind)
		});
	}

	const existingById = new Map(normalizedExisting.map((p) => [p.id, p]));
	const merged: AIProviderProfile[] = [];

	// Keep starter presets in canonical order, preferring user's saved copy if present
	for (const preset of defaults) {
		const saved = existingById.get(preset.id);
		if (saved) {
			merged.push(saved);
			existingById.delete(preset.id);
		} else {
			merged.push(preset);
		}
	}

	// Preserve all remaining custom / legacy user profiles with their saved keys/models
	for (const extra of existingById.values()) {
		merged.push(extra);
	}

	const resolvedActive =
		remappedActiveId && merged.some((p) => p.id === remappedActiveId)
			? remappedActiveId
			: merged[0].id;

	return {
		profiles: merged,
		activeProfileId: resolvedActive
	};
}

function createDefaultCompetency(): CompetencyProfile {
	const profile: CompetencyProfile = {};
	for (const topic of DEFAULT_COMPETENCY_TOPICS) {
		profile[topic] = 'unseen';
	}
	return profile;
}

interface StoredPrefs {
	uiStyle?: UIStyle;
	theme?: ThemeMode;
	soundPreset?: SoundPreset;
	outputVelocity?: number;
	sidebarOpen?: boolean;
	autoAdvance?: boolean;
	midiThru?: boolean;
	captureFreePlay?: boolean;
	activeWorkspace?: WorkspaceView;
}

interface StoredAIProfiles {
	activeProfileId?: string;
	userSelectedProfile?: boolean;
	profiles?: AIProviderProfile[];
}

function readJson<T>(key: string): T | null {
	if (typeof window === 'undefined') return null;
	try {
		const raw = window.localStorage.getItem(key);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as T;
		return parsed && typeof parsed === 'object' ? parsed : null;
	} catch {
		return null;
	}
}

function writeJson(key: string, value: unknown): void {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// Ignore storage quota / private browsing errors
	}
}

const VALID_PRESETS: SoundPreset[] = ['piano', 'ep', 'organ', 'pad', 'va-synth'];
const VALID_LEVELS: CompetencyLevel[] = ['unseen', 'learning', 'confident'];

class PreferencesStore {
	uiStyle = $state<UIStyle>('sketchy');
	theme = $state<ThemeMode>('light');
	soundPreset = $state<SoundPreset>('piano');
	outputVelocity = $state<number>(80);
	sidebarOpen = $state<boolean>(true);
	autoAdvance = $state<boolean>(true);
	midiThru = $state<boolean>(false);
	captureFreePlay = $state<boolean>(true);
	activeWorkspace = $state<WorkspaceView>('worksheet');
	prefersReducedMotion = $state<boolean>(false);

	// AI Provider profiles
	aiProfiles = $state<AIProviderProfile[]>(createDefaultAIProfiles());
	activeAIProfileId = $state<string>('openrouter-deepseek');
	hasServerKey = $state<boolean>(false);
	serverDefaultModel = $state<string>(DEFAULT_OPENROUTER_MODEL);
	private userSelectedProfile = false;
	private serverStatusChecked = false;

	// Knowledge / Competency profile
	competency = $state<CompetencyProfile>(createDefaultCompetency());

	activeAIProfile = $derived.by((): AIProviderProfile => {
		return (
			this.aiProfiles.find((p) => p.id === this.activeAIProfileId) ??
			this.aiProfiles[0] ??
			createDefaultAIProfiles()[0]
		);
	});

	competencyCounts = $derived.by(() => {
		let confident = 0;
		let learning = 0;
		let unseen = 0;
		for (const level of Object.values(this.competency)) {
			if (level === 'confident') confident++;
			else if (level === 'learning') learning++;
			else unseen++;
		}
		return { confident, learning, unseen };
	});

	constructor() {
		const stored = readJson<StoredPrefs>(PREFS_STORAGE_KEY) ?? {};
		if (stored.uiStyle === 'sketchy' || stored.uiStyle === 'clean') {
			this.uiStyle = stored.uiStyle;
		}
		if (stored.theme === 'light' || stored.theme === 'dark') {
			this.theme = stored.theme;
		}
		if (stored.soundPreset && VALID_PRESETS.includes(stored.soundPreset)) {
			this.soundPreset = stored.soundPreset;
		}
		if (
			typeof stored.outputVelocity === 'number' &&
			Number.isFinite(stored.outputVelocity)
		) {
			this.outputVelocity = Math.max(1, Math.min(127, Math.round(stored.outputVelocity)));
		}
		if (typeof stored.sidebarOpen === 'boolean') {
			this.sidebarOpen = stored.sidebarOpen;
		}
		if (typeof stored.autoAdvance === 'boolean') {
			this.autoAdvance = stored.autoAdvance;
		}
		if (typeof stored.midiThru === 'boolean') {
			this.midiThru = stored.midiThru;
		}
		if (typeof stored.captureFreePlay === 'boolean') {
			this.captureFreePlay = stored.captureFreePlay;
		}
		if (stored.activeWorkspace === 'worksheet' || stored.activeWorkspace === 'chat') {
			this.activeWorkspace = stored.activeWorkspace;
		}

		// Hydrate AI profiles (preserving existing user-saved keys & custom profiles while backfilling defaults/reasoningEffort)
		const storedAI = readJson<StoredAIProfiles>(AI_PROFILES_STORAGE_KEY);
		if (storedAI?.profiles && Array.isArray(storedAI.profiles) && storedAI.profiles.length > 0) {
			const migrated = migrateStoredAIProfiles(
				storedAI.profiles,
				storedAI.activeProfileId,
				DEFAULT_OPENROUTER_MODEL
			);
			this.aiProfiles = migrated.profiles;
			this.activeAIProfileId = migrated.activeProfileId;
			this.userSelectedProfile = Boolean(storedAI.userSelectedProfile);
		}

		// Hydrate competency profile
		const storedComp = readJson<CompetencyProfile>(COMPETENCY_STORAGE_KEY);
		if (storedComp) {
			const merged = createDefaultCompetency();
			for (const [k, v] of Object.entries(storedComp)) {
				if (k.trim() && VALID_LEVELS.includes(v)) {
					merged[k.trim()] = v;
				}
			}
			this.competency = merged;
		}

		if (typeof window !== 'undefined') {
			this.syncDomStyle();
			const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
			this.prefersReducedMotion = mq.matches;
			mq.addEventListener?.('change', (e) => {
				this.prefersReducedMotion = e.matches;
			});
		}
	}

	async initServerStatus(): Promise<void> {
		if (this.serverStatusChecked || typeof fetch === 'undefined') return;
		this.serverStatusChecked = true;
		try {
			const res = await fetch('/api/ai/status');
			if (!res.ok) return;
			const data = (await res.json()) as { hasServerKey?: boolean; defaultModel?: string };
			this.hasServerKey = Boolean(data.hasServerKey);
			if (data.defaultModel) {
				this.serverDefaultModel = data.defaultModel;
				this.aiProfiles = this.aiProfiles.map((p) =>
					p.id === 'server-env' &&
					(!p.model ||
						p.model === DEFAULT_OPENROUTER_MODEL ||
						p.model === LEGACY_DEFAULT_OPENROUTER_MODEL)
						? { ...p, model: data.defaultModel! }
						: p
				);
			}
			if (!this.userSelectedProfile) {
				this.activeAIProfileId = this.hasServerKey ? 'server-env' : 'openrouter-deepseek';
				this.persistAIProfiles();
			}
		} catch {
			// Ignore if API unreachable
		}
	}

	private persistPrefs(): void {
		writeJson(PREFS_STORAGE_KEY, {
			uiStyle: this.uiStyle,
			theme: this.theme,
			soundPreset: this.soundPreset,
			outputVelocity: this.outputVelocity,
			sidebarOpen: this.sidebarOpen,
			autoAdvance: this.autoAdvance,
			midiThru: this.midiThru,
			captureFreePlay: this.captureFreePlay,
			activeWorkspace: this.activeWorkspace
		} satisfies StoredPrefs);
	}

	private persistAIProfiles(): void {
		writeJson(AI_PROFILES_STORAGE_KEY, {
			activeProfileId: this.activeAIProfileId,
			userSelectedProfile: this.userSelectedProfile,
			profiles: this.aiProfiles
		} satisfies StoredAIProfiles);
	}

	private persistCompetency(): void {
		writeJson(COMPETENCY_STORAGE_KEY, this.competency);
	}

	syncDomStyle(): void {
		if (typeof document !== 'undefined') {
			document.documentElement.dataset.uiStyle = this.uiStyle;
			document.documentElement.dataset.theme = this.theme;
		}
	}

	setUiStyle(style: UIStyle): void {
		this.uiStyle = style;
		this.syncDomStyle();
		this.persistPrefs();
	}

	setTheme(theme: ThemeMode): void {
		this.theme = theme;
		this.syncDomStyle();
		this.persistPrefs();
	}

	toggleTheme(): void {
		this.setTheme(this.theme === 'dark' ? 'light' : 'dark');
	}

	setSoundPreset(preset: SoundPreset): void {
		this.soundPreset = preset;
		this.persistPrefs();
	}

	setOutputVelocity(vel: number): void {
		const clamped = Math.max(1, Math.min(127, Math.round(vel)));
		this.outputVelocity = clamped;
		this.persistPrefs();
	}

	setSidebarOpen(open: boolean): void {
		this.sidebarOpen = open;
		this.persistPrefs();
	}

	toggleSidebar(): void {
		this.setSidebarOpen(!this.sidebarOpen);
	}

	setAutoAdvance(enabled: boolean): void {
		this.autoAdvance = enabled;
		this.persistPrefs();
	}

	toggleAutoAdvance(): void {
		this.setAutoAdvance(!this.autoAdvance);
	}

	setMidiThru(enabled: boolean): void {
		this.midiThru = enabled;
		this.persistPrefs();
	}

	toggleMidiThru(): void {
		this.setMidiThru(!this.midiThru);
	}

	setCaptureFreePlay(enabled: boolean): void {
		this.captureFreePlay = enabled;
		this.persistPrefs();
	}

	toggleCaptureFreePlay(): void {
		this.setCaptureFreePlay(!this.captureFreePlay);
	}

	setActiveWorkspace(view: WorkspaceView): void {
		this.activeWorkspace = view;
		this.persistPrefs();
	}

	// ---- AI Profile CRUD ----

	selectAIProfile(id: string): void {
		if (!this.aiProfiles.some((p) => p.id === id)) return;
		this.activeAIProfileId = id;
		this.userSelectedProfile = true;
		this.persistAIProfiles();
	}

	updateAIProfile(id: string, patch: Partial<Omit<AIProviderProfile, 'id'>>): void {
		this.aiProfiles = this.aiProfiles.map((p) => (p.id === id ? { ...p, ...patch } : p));
		this.persistAIProfiles();
	}

	addAIProfile(profile: Omit<AIProviderProfile, 'id'>): AIProviderProfile {
		const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
		const created: AIProviderProfile = { ...profile, id };
		this.aiProfiles = [...this.aiProfiles, created];
		this.activeAIProfileId = id;
		this.userSelectedProfile = true;
		this.persistAIProfiles();
		return created;
	}

	duplicateAIProfile(id: string): AIProviderProfile | null {
		const source = this.aiProfiles.find((p) => p.id === id);
		if (!source) return null;
		return this.addAIProfile({
			label: `${source.label} (Copy)`,
			kind: source.kind === 'server-env' ? 'openrouter' : source.kind,
			baseURL: source.baseURL,
			apiKey: source.apiKey,
			model: source.model,
			reasoningEffort: normalizeStoredReasoningEffort(source.reasoningEffort, source.kind)
		});
	}

	deleteAIProfile(id: string): void {
		if (this.aiProfiles.length <= 1) return;
		if (id === 'server-env' || id === 'local') return;
		this.aiProfiles = this.aiProfiles.filter((p) => p.id !== id);
		if (this.activeAIProfileId === id) {
			this.activeAIProfileId = this.aiProfiles[0].id;
		}
		this.persistAIProfiles();
	}

	// ---- Competency Profile ----

	cycleTopic(topic: string): void {
		const current = this.competency[topic] ?? 'unseen';
		const next: CompetencyLevel =
			current === 'unseen' ? 'learning' : current === 'learning' ? 'confident' : 'unseen';
		this.setTopicLevel(topic, next);
	}

	setTopicLevel(topic: string, level: CompetencyLevel): void {
		const key = topic.trim();
		if (!key) return;
		this.competency = { ...this.competency, [key]: level };
		this.persistCompetency();
	}

	addCustomTopic(rawTopic: string): void {
		const key = rawTopic
			.trim()
			.toLowerCase()
			.replace(/\s+/g, '-')
			.replace(/[^a-z0-9-_]/g, '');
		if (!key) return;
		if (!(key in this.competency)) {
			this.competency = { ...this.competency, [key]: 'learning' };
			this.persistCompetency();
		}
	}

	removeCustomTopic(topic: string): void {
		if ((DEFAULT_COMPETENCY_TOPICS as readonly string[]).includes(topic)) return;
		const next = { ...this.competency };
		delete next[topic];
		this.competency = next;
		this.persistCompetency();
	}
}

export const preferences = new PreferencesStore();
