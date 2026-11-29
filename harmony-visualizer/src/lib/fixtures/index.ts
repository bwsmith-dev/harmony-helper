import iiViMarkdown from './ii-v-i.md?raw';
import seventhChordsMarkdown from './seventh-chords.md?raw';
import type { WorksheetFixture } from '../types';

export const BUILTIN_FIXTURES: WorksheetFixture[] = [
	{
		id: 'ii-v-i',
		title: 'ii–V–I Cadence in C Major',
		subtitle: 'Guide-tone voice leading & resolution',
		markdown: iiViMarkdown
	},
	{
		id: 'seventh-chords',
		title: 'Core Seventh Chords on C',
		subtitle: 'Cmaj7, C7, Cm7, and Cm7b5 comparison',
		markdown: seventhChordsMarkdown
	}
];
