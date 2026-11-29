import type { CompetencyLevel, TagSuggestion } from '../types';

export interface ParsedAssistantText {
	visibleText: string;
	thinkBlocks: string[];
	isThinkingOpen: boolean;
	tagSuggestions: TagSuggestion[];
}

const VALID_LEVELS = new Set<CompetencyLevel>(['unseen', 'learning', 'confident']);

/**
 * Extracts `<think>...</think>` blocks (including an unclosed trailing `<think>...` mid-stream)
 * from model text so chain-of-thought never leaks into visible Markdown prose.
 */
export function extractThinkBlocks(raw: string): {
	textWithoutThink: string;
	thinkBlocks: string[];
	isThinkingOpen: boolean;
} {
	if (!raw) {
		return { textWithoutThink: '', thinkBlocks: [], isThinkingOpen: false };
	}

	const thinkBlocks: string[] = [];
	let isThinkingOpen = false;

	// Strip all complete <think>...</think> blocks (case-insensitive)
	let remaining = raw.replace(/<think>([\s\S]*?)<\/think>/gi, (_match, inner: string) => {
		const trimmed = inner.trim();
		if (trimmed) thinkBlocks.push(trimmed);
		return '';
	});

	// Handle an unclosed trailing <think>... block while streaming
	const openMatch = remaining.match(/<think>([\s\S]*)$/i);
	if (openMatch && openMatch.index !== undefined) {
		isThinkingOpen = true;
		const partial = openMatch[1].trim();
		if (partial) thinkBlocks.push(partial);
		remaining = remaining.slice(0, openMatch.index);
	}

	return {
		textWithoutThink: remaining.trimStart(),
		thinkBlocks,
		isThinkingOpen
	};
}

/**
 * Strips `<!-- suggest-tag: topic=level -->` HTML comments from assistant Markdown
 * and returns the parsed, deduplicated tag suggestions (max 2 per reply).
 */
export function extractTagSuggestions(raw: string): {
	cleanedText: string;
	tagSuggestions: TagSuggestion[];
} {
	if (!raw) {
		return { cleanedText: '', tagSuggestions: [] };
	}

	const seen = new Map<string, TagSuggestion>();
	const cleanedText = raw
		.replace(/<!--\s*suggest-tag:\s*([a-zA-Z0-9 _-]+?)\s*=\s*(unseen|learning|confident)\s*-->/gi, (_m, topicRaw: string, levelRaw: string) => {
			const topic = topicRaw.trim();
			const level = levelRaw.trim().toLowerCase() as CompetencyLevel;
			if (topic && VALID_LEVELS.has(level)) {
				seen.set(topic.toLowerCase(), { topic, level });
			}
			return '';
		})
		.trimEnd();

	return {
		cleanedText,
		tagSuggestions: [...seen.values()].slice(0, 2)
	};
}

/**
 * Combines `<think>` extraction and `<!-- suggest-tag: ... -->` stripping for assistant messages.
 */
export function parseAssistantText(raw: string): ParsedAssistantText {
	const { textWithoutThink, thinkBlocks, isThinkingOpen } = extractThinkBlocks(raw);
	const { cleanedText, tagSuggestions } = extractTagSuggestions(textWithoutThink);
	return {
		visibleText: cleanedText,
		thinkBlocks,
		isThinkingOpen,
		tagSuggestions
	};
}
