export interface ChordStep {
	symbol: string;
	midiNotes: number[];
}

export type CardMode = 'tutor' | 'user' | 'both';

export interface ChordbookSpecOk {
	ok: true;
	title?: string;
	minMidi: number;
	maxMidi: number;
	tempo: number;
	tutor: ChordStep[];
	user: ChordStep[];
	mode: CardMode;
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
	| { kind: 'chordbook'; id: string; cardIndex: number; spec: ChordbookSpec };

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

export interface WorksheetFixture {
	id: string;
	title: string;
	subtitle: string;
	markdown: string;
}
