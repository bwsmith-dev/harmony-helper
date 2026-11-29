import type { SoundPreset, UIStyle } from '../types';

const STORAGE_KEY = 'harmony-helper:prefs:v2';

interface StoredPrefs {
	uiStyle?: UIStyle;
	soundPreset?: SoundPreset;
	outputVelocity?: number;
	sidebarOpen?: boolean;
}

function readStoredPrefs(): StoredPrefs {
	if (typeof window === 'undefined') return {};
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return {};
		const parsed = JSON.parse(raw) as StoredPrefs;
		return parsed && typeof parsed === 'object' ? parsed : {};
	} catch {
		return {};
	}
}

function writeStoredPrefs(prefs: StoredPrefs): void {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
	} catch {
		// Ignore storage quota / private browsing errors
	}
}

const VALID_PRESETS: SoundPreset[] = ['piano', 'ep', 'organ', 'pad', 'va-synth'];

class PreferencesStore {
	uiStyle = $state<UIStyle>('sketchy');
	soundPreset = $state<SoundPreset>('piano');
	outputVelocity = $state<number>(80);
	sidebarOpen = $state<boolean>(true);
	prefersReducedMotion = $state<boolean>(false);

	constructor() {
		const stored = readStoredPrefs();
		if (stored.uiStyle === 'sketchy' || stored.uiStyle === 'clean') {
			this.uiStyle = stored.uiStyle;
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

		if (typeof window !== 'undefined') {
			this.syncDomStyle();
			const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
			this.prefersReducedMotion = mq.matches;
			mq.addEventListener?.('change', (e) => {
				this.prefersReducedMotion = e.matches;
			});
		}
	}

	private persist(): void {
		writeStoredPrefs({
			uiStyle: this.uiStyle,
			soundPreset: this.soundPreset,
			outputVelocity: this.outputVelocity,
			sidebarOpen: this.sidebarOpen
		});
	}

	syncDomStyle(): void {
		if (typeof document !== 'undefined') {
			document.documentElement.dataset.uiStyle = this.uiStyle;
		}
	}

	setUiStyle(style: UIStyle): void {
		this.uiStyle = style;
		this.syncDomStyle();
		this.persist();
	}

	setSoundPreset(preset: SoundPreset): void {
		this.soundPreset = preset;
		this.persist();
	}

	setOutputVelocity(vel: number): void {
		const clamped = Math.max(1, Math.min(127, Math.round(vel)));
		this.outputVelocity = clamped;
		this.persist();
	}

	setSidebarOpen(open: boolean): void {
		this.sidebarOpen = open;
		this.persist();
	}

	toggleSidebar(): void {
		this.setSidebarOpen(!this.sidebarOpen);
	}
}

export const preferences = new PreferencesStore();
