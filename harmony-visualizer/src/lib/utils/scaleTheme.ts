export interface ScaleTheme {
	id: string;
	label: string;
	/** Diagonal hatch & dot stroke color on light/ivory white keys */
	whiteStroke: string;
	/** Diagonal hatch & dot stroke color on dark/obsidian black keys */
	blackStroke: string;
	/** Subtle tinted wash opacity on white keys */
	whiteTintOpacity: number;
	/** Subtle tinted wash opacity on black keys */
	blackTintOpacity: number;
	/** Hatch stroke opacity on white keys */
	whiteHatchOpacity: number;
	/** Hatch stroke opacity on black keys */
	blackHatchOpacity: number;
}

const DEFAULT_SCARLET_THEME: ScaleTheme = {
	id: 'scarlet',
	label: 'Major / Default',
	whiteStroke: '#D9463E',
	blackStroke: '#F5857E',
	whiteTintOpacity: 0.085,
	blackTintOpacity: 0.14,
	whiteHatchOpacity: 0.46,
	blackHatchOpacity: 0.48
};

const SCALE_THEMES: Record<string, ScaleTheme> = {
	scarlet: DEFAULT_SCARLET_THEME,
	lydian: {
		id: 'lydian',
		label: 'Lydian',
		whiteStroke: '#B8820B',
		blackStroke: '#F2C552',
		whiteTintOpacity: 0.1,
		blackTintOpacity: 0.14,
		whiteHatchOpacity: 0.48,
		blackHatchOpacity: 0.5
	},
	mixolydian: {
		id: 'mixolydian',
		label: 'Mixolydian',
		whiteStroke: '#0D7A72',
		blackStroke: '#4ED0C5',
		whiteTintOpacity: 0.09,
		blackTintOpacity: 0.14,
		whiteHatchOpacity: 0.46,
		blackHatchOpacity: 0.48
	},
	dorian: {
		id: 'dorian',
		label: 'Dorian',
		whiteStroke: '#4F46A5',
		blackStroke: '#A09AF5',
		whiteTintOpacity: 0.085,
		blackTintOpacity: 0.15,
		whiteHatchOpacity: 0.46,
		blackHatchOpacity: 0.48
	},
	minor: {
		id: 'minor',
		label: 'Minor',
		whiteStroke: '#7E3F98',
		blackStroke: '#CB92E3',
		whiteTintOpacity: 0.085,
		blackTintOpacity: 0.15,
		whiteHatchOpacity: 0.46,
		blackHatchOpacity: 0.48
	},
	phrygian: {
		id: 'phrygian',
		label: 'Phrygian / Dark',
		whiteStroke: '#8F244A',
		blackStroke: '#E8749B',
		whiteTintOpacity: 0.09,
		blackTintOpacity: 0.15,
		whiteHatchOpacity: 0.48,
		blackHatchOpacity: 0.5
	},
	blues: {
		id: 'blues',
		label: 'Blues / Pentatonic',
		whiteStroke: '#1D6F8A',
		blackStroke: '#66C7E6',
		whiteTintOpacity: 0.09,
		blackTintOpacity: 0.14,
		whiteHatchOpacity: 0.46,
		blackHatchOpacity: 0.48
	},
	symmetric: {
		id: 'symmetric',
		label: 'Symmetric / Altered',
		whiteStroke: '#6D4C5E',
		blackStroke: '#C8A3B7',
		whiteTintOpacity: 0.095,
		blackTintOpacity: 0.15,
		whiteHatchOpacity: 0.48,
		blackHatchOpacity: 0.5
	}
};

/**
 * Maps a scale name (e.g., "C major", "D dorian", "C phrygian", "F lydian") to a distinct
 * editorial guide palette, defaulting to the app's signature scarlet accent.
 */
export function resolveScaleTheme(scaleName?: string | null): ScaleTheme {
	if (!scaleName) return DEFAULT_SCARLET_THEME;
	const lower = scaleName.toLowerCase();

	if (/\blydian\b/.test(lower)) return SCALE_THEMES.lydian;
	if (/\bmixolydian\b|\bbebop\b/.test(lower)) return SCALE_THEMES.mixolydian;
	if (/\bdorian\b/.test(lower)) return SCALE_THEMES.dorian;
	if (/\bphrygian\b|\blocrian\b|\bflamenco\b|\bspanish\b/.test(lower)) {
		return SCALE_THEMES.phrygian;
	}
	if (/\bblues\b|\bpentatonic\b/.test(lower)) return SCALE_THEMES.blues;
	if (/\bwhole\s*tone\b|\bdiminished\b|\baltered\b|\bchromatic\b|\baugmented\b/.test(lower)) {
		return SCALE_THEMES.symmetric;
	}
	if (/\bminor\b|\baeolian\b/.test(lower)) return SCALE_THEMES.minor;
	if (/\bmajor\b|\bionian\b/.test(lower)) return DEFAULT_SCARLET_THEME;

	return DEFAULT_SCARLET_THEME;
}
