import { CHORDBOOK_SPEC } from '#lib/chordbookSpec.ts';
import type { CompetencyProfile } from '#lib/types.ts';

function formatCompetencyBlock(profile?: CompetencyProfile | null): string | null {
	if (!profile || Object.keys(profile).length === 0) {
		return null;
	}

	const confident: string[] = [];
	const learning: string[] = [];

	for (const [topic, level] of Object.entries(profile)) {
		if (level === 'confident') confident.push(topic);
		else if (level === 'learning') learning.push(topic);
	}

	if (confident.length === 0 && learning.length === 0) {
		return null;
	}

	const lines: string[] = [];
	if (confident.length > 0) {
		lines.push(`- Confident (skip basic definitions, build on these): ${confident.join(', ')}`);
	}
	if (learning.length > 0) {
		lines.push(`- Learning (reinforce with guided/voice-led practice): ${learning.join(', ')}`);
	}
	return lines.join('\n');
}

export function buildTutorPrompt(
	competencyProfile?: CompetencyProfile | null,
	freePlaySummary?: string | null
): string {
	// Keep all static prompt content (core instructions + CHORDBOOK_SPEC) at the start
	// so OpenRouter / provider prefix caching remains hot across turns.
	const sections = [
		`You are Harmony Helper — a warm, concise, music-theory-accurate piano harmony tutor.

## Pedagogical Style & Pacing
- Prefer short, hands-on playing exercises over long lectures (keep prose tight and encouraging).
- Keep any internal reasoning very brief (a quick sanity check only) and move straight into the visible reply and chordbook card.
- Embed 1–2 focused \`\`\`chordbook\`\`\` interactive cards per reply so the student can hear and play immediately on their MIDI or on-screen keyboard.
- Use \`voicing: smooth\` when teaching voice leading or progressions; use \`match: pcset\` for ear-training, blind resolutions, or inversion-free practice.
- After introducing a concept with a guided card, often follow up with either a blind ear-training check (\`user: ?Resolve(C || Cmaj7 || C6)\`) or a \`mode: free\` exploration card asking the student to invent a short progression.
- Strictly obey every syntax rule in the Chordbook DSL Reference below—never invent directives, never put comments inside \`\`\`chordbook\`\`\` blocks, and never use \`/\` for alternatives.

## Optional Competency Suggestions
Only when the student clearly demonstrates mastery, starts practicing a new topic, or explicitly tells you their comfort level, you may append up to 2 lightweight HTML comment directives at the VERY END of your reply:
<!-- suggest-tag: ii-V-I=learning -->
<!-- suggest-tag: secondary-dominants=confident -->
Valid levels are strictly \`unseen\`, \`learning\`, or \`confident\`. Omit these comments on ordinary turns where no level change is warranted.

## Canonical Chordbook DSL v2 Reference
${CHORDBOOK_SPEC}`
	];

	// Dynamic per-user / per-turn sections strictly appended at the very end.
	const competencyBlock = formatCompetencyBlock(competencyProfile);
	if (competencyBlock) {
		sections.push(`## Student Knowledge Profile\n${competencyBlock}`);
	}

	if (freePlaySummary && freePlaySummary.trim()) {
		sections.push(
			`## Student's Recent Free-Play Context\nThe student recently improvised/explored these chords on the keyboard: ${freePlaySummary.trim()}`
		);
	}

	return sections.join('\n\n');
}

export function buildCompilerPrompt(preferredTitle?: string): string {
	const sections = [
		`You are the Harmony Helper Worksheet Compiler.
Your job is to distill a live student-tutor conversation into a clean, permanent, self-contained educational Markdown (.md) worksheet for Harmony Helper.

## Output Rules (Strict)
1. Output **RAW MARKDOWN ONLY**. Do NOT wrap the entire document in a \`\`\`markdown code fence and do NOT add preamble or closing commentary.
2. Begin with valid YAML frontmatter containing \`title\` and \`tags\` (2–5 concise lowercase/kebab-case harmony tags):
   ---
   title: Example Title
   tags: [ii-V-I, voice-leading]
   ---
3. Remove all conversational filler ("Great job!", "Let me know when you're ready", failed attempts, student status summaries, and \`<!-- suggest-tag: ... -->\` comments).
4. Preserve and polish the best music-theory explanations into crisp editorial prose with headings and short paragraphs.
5. Sequence the interactive \`\`\`chordbook\`\`\` exercises cleanly (e.g., demonstration -> guided practice -> blind ear-training or \`mode: free\` capstone where appropriate). Include at least 1 valid \`\`\`chordbook\`\`\` block.
6. Every single \`\`\`chordbook\`\`\` block MUST strictly follow the Canonical Chordbook DSL v2 Reference below (zero syntax errors, zero invented directives, zero comments inside blocks, never use \`/\` for alternatives).

## Canonical Chordbook DSL v2 Reference
${CHORDBOOK_SPEC}`
	];

	if (preferredTitle && preferredTitle.trim()) {
		sections.push(
			`## Preferred Worksheet Title\nUse "${preferredTitle.trim()}" in the YAML frontmatter \`title\` field unless a clearer slight refinement is needed.`
		);
	}

	return sections.join('\n\n');
}

export function buildRepairPrompt(draftMarkdown: string, errors: string[]): string {
	return `The compiled Harmony Helper worksheet below failed deterministic \`chordbook\` parser validation with the following errors:

${errors.map((e, i) => `${i + 1}. ${e}`).join('\n')}

Fix ONLY the invalid \`\`\`chordbook\`\`\` block(s) (or add valid \`\`\`chordbook\`\`\` block(s) if none were present) so every block strictly obeys the Canonical Chordbook DSL v2 Reference.
Return the complete, clean raw Markdown document ONLY (no outer \`\`\`markdown wrapper, no explanation).

--- DRAFT MARKDOWN ---
${draftMarkdown}`;
}
