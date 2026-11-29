import fs from 'node:fs/promises';
import path from 'node:path';
import { json } from '@sveltejs/kit';
import { generateText, type UIMessage } from 'ai';
import { extractTagSuggestions, extractThinkBlocks } from '#lib/engine/chatParser.ts';
import { segmentMarkdown } from '#lib/engine/music.ts';
import {
	COMPILE_MAX_OUTPUT_TOKENS,
	COMPILE_TIMEOUT_MS,
	createLanguageModel,
	createRequestAbortSignal,
	formatAIError
} from '#lib/server/ai.ts';
import { buildFileMetadata } from '#lib/server/libraryFs.ts';
import { resolveSafeWorksheetPath, toPosixRelPath } from '#lib/server/paths.ts';
import { buildCompilerPrompt, buildRepairPrompt } from '#lib/server/prompts.ts';
import type { AIProviderProfile } from '#lib/types.ts';
import type { RequestHandler } from './$types';

interface CompileRequestBody {
	messages?: UIMessage[];
	title?: string;
	folder?: string;
	filename?: string;
	provider?: Partial<AIProviderProfile>;
}

function stripOuterMarkdownFence(raw: string): string {
	const trimmed = raw.trim();
	const match = trimmed.match(/^```(?:markdown|md)?\r?\n([\s\S]*?)\r?\n```\s*$/i);
	if (match) {
		return match[1].trim();
	}
	return trimmed;
}

function formatCleanTranscript(messages: UIMessage[]): string {
	const lines: string[] = [];

	for (const msg of messages) {
		if (msg.role !== 'user' && msg.role !== 'assistant') continue;
		const textChunks: string[] = [];

		if (Array.isArray(msg.parts)) {
			for (const part of msg.parts) {
				if (part && part.type === 'text' && typeof part.text === 'string') {
					const { textWithoutThink } = extractThinkBlocks(part.text);
					const { cleanedText } = extractTagSuggestions(textWithoutThink);
					if (cleanedText.trim()) {
						textChunks.push(cleanedText.trim());
					}
				}
			}
		}

		const joined = textChunks.join('\n\n').trim();
		if (!joined) continue;

		const speaker = msg.role === 'user' ? 'Student' : 'Tutor';
		lines.push(`### ${speaker}\n${joined}`);
	}

	return lines.join('\n\n---\n\n');
}

function validateCompiledMarkdown(markdown: string): string[] {
	const segments = segmentMarkdown(markdown);
	const errors: string[] = [];
	let chordbookCount = 0;

	for (const seg of segments) {
		if (seg.kind === 'chordbook') {
			chordbookCount++;
			if (!seg.spec.ok) {
				errors.push(
					`Chordbook block #${seg.cardIndex + 1} failed validation: ${seg.spec.errors.join('; ')}`
				);
			}
		}
	}

	if (chordbookCount === 0) {
		errors.push('Worksheet contains zero ```chordbook``` blocks; include at least one valid exercise.');
	}

	return errors;
}

export const POST: RequestHandler = async ({ request }) => {
	let body: CompileRequestBody;
	try {
		body = (await request.json()) as CompileRequestBody;
	} catch {
		return json({ error: 'Invalid JSON request body.' }, { status: 400 });
	}

	const messages = Array.isArray(body.messages) ? body.messages : [];
	if (messages.length === 0) {
		return json({ error: 'Cannot compile an empty conversation.' }, { status: 400 });
	}

	const title = (body.title ?? '').trim() || 'Compiled Harmony Lesson';
	const rawFolder = (body.folder ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	const rawFilename = (body.filename ?? '').trim();
	const baseName = path.basename(rawFilename.replace(/\\/g, '/'));

	if (!baseName || baseName === '.' || baseName === '..') {
		return json({ error: 'A valid filename is required.' }, { status: 400 });
	}
	const mdFilename = /\.md$/i.test(baseName) ? baseName : `${baseName}.md`;
	const relPath = rawFolder ? `${rawFolder}/${mdFilename}` : mdFilename;

	// Validate path safety upfront before spending LLM tokens
	let targetPath: string;
	try {
		targetPath = resolveSafeWorksheetPath(relPath);
	} catch {
		return json({ error: 'Invalid folder or filename path.' }, { status: 400 });
	}

	const transcript = formatCleanTranscript(messages);
	if (!transcript) {
		return json({ error: 'No text content found in conversation transcript.' }, { status: 400 });
	}

	try {
		const { model, providerOptions } = createLanguageModel(body.provider);
		const system = buildCompilerPrompt(title);

		const initial = await generateText({
			model,
			system,
			prompt: `Distill this Harmony Helper tutor session into a polished worksheet titled "${title}":\n\n${transcript}`,
			maxOutputTokens: COMPILE_MAX_OUTPUT_TOKENS,
			abortSignal: createRequestAbortSignal(request.signal, COMPILE_TIMEOUT_MS),
			...(providerOptions ? { providerOptions } : {})
		});

		let content = stripOuterMarkdownFence(initial.text || '');
		let validationWarnings = validateCompiledMarkdown(content);
		let repaired = false;

		// Deterministic 1x repair loop if any chordbook block failed validation
		if (validationWarnings.length > 0) {
			repaired = true;
			const repairResult = await generateText({
				model,
				system,
				prompt: buildRepairPrompt(content, validationWarnings),
				maxOutputTokens: COMPILE_MAX_OUTPUT_TOKENS,
				abortSignal: createRequestAbortSignal(request.signal, COMPILE_TIMEOUT_MS),
				...(providerOptions ? { providerOptions } : {})
			});
			const repairedContent = stripOuterMarkdownFence(repairResult.text || '');
			if (repairedContent) {
				content = repairedContent;
				validationWarnings = validateCompiledMarkdown(content);
			}
		}

		let savedPath: string | null = null;
		let file = null;
		try {
			await fs.mkdir(path.dirname(targetPath), { recursive: true });
			await fs.writeFile(targetPath, content, 'utf-8');
			savedPath = toPosixRelPath(targetPath);
			file = await buildFileMetadata(targetPath);
		} catch (fsErr) {
			// Graceful fallback for read-only / serverless deployments: return content for browser storage
			console.warn('[Harmony Helper] Could not write compiled worksheet to disk:', fsErr);
		}

		return json({
			content,
			validationWarnings,
			repaired,
			savedPath,
			file
		});
	} catch (err) {
		return json({ error: formatAIError(err) }, { status: 400 });
	}
};
