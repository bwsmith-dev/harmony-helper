import fs from 'node:fs';
import path from 'node:path';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { AIProviderKind, AIProviderProfile, ReasoningEffort } from '#lib/types.ts';

export const PROVIDER_NAME = 'harmonyProvider';
export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_OPENROUTER_MODEL = 'deepseek/deepseek-v4.1-flash';

export const CHAT_MAX_OUTPUT_TOKENS = 4096;
export const COMPILE_MAX_OUTPUT_TOKENS = 4096;
export const TEST_MAX_OUTPUT_TOKENS = 64;

export const CHAT_TIMEOUT_MS = 45_000;
export const COMPILE_TIMEOUT_MS = 60_000;

export function createRequestAbortSignal(
	requestSignal: AbortSignal | undefined,
	timeoutMs: number
): AbortSignal {
	const timeoutSignal = AbortSignal.timeout(timeoutMs);
	if (requestSignal && typeof AbortSignal.any === 'function') {
		return AbortSignal.any([requestSignal, timeoutSignal]);
	}
	return timeoutSignal;
}

const EXPLICIT_REASONING_EFFORTS = new Set<Exclude<ReasoningEffort, 'default'>>([
	'low',
	'medium',
	'high'
]);

export interface ResolvedProviderConfig {
	baseURL: string;
	apiKey: string;
	model: string;
	reasoningEffort: ReasoningEffort;
}

export function normalizeReasoningEffort(
	effort?: string | null,
	kind: AIProviderKind = 'openrouter'
): ReasoningEffort {
	if (effort === 'default' || effort === 'low' || effort === 'medium' || effort === 'high') {
		return effort;
	}
	return kind === 'local' ? 'default' : 'low';
}

export function buildProviderOptions(
	effort?: ReasoningEffort | string | null
): Record<string, { reasoningEffort: Exclude<ReasoningEffort, 'default'> }> | undefined {
	if (
		effort &&
		effort !== 'default' &&
		EXPLICIT_REASONING_EFFORTS.has(effort as Exclude<ReasoningEffort, 'default'>)
	) {
		return {
			[PROVIDER_NAME]: {
				reasoningEffort: effort as Exclude<ReasoningEffort, 'default'>
			}
		};
	}
	return undefined;
}

/**
 * Reads optional server environment variables from `process.env`, falling back to
 * a local `.env` file if present (supports both `vite dev` and standalone Node runs).
 */
function readServerEnvVar(name: string): string {
	const direct = process.env[name]?.trim();
	if (direct) return direct;

	try {
		const envPath = path.resolve(process.cwd(), '.env');
		if (!fs.existsSync(envPath)) return '';
		const raw = fs.readFileSync(envPath, 'utf-8');
		for (const line of raw.split(/\r?\n/)) {
			const trimmed = line.trim();
			if (!trimmed || trimmed.startsWith('#')) continue;
			const eqIdx = trimmed.indexOf('=');
			if (eqIdx === -1) continue;
			const key = trimmed.slice(0, eqIdx).trim();
			if (key !== name) continue;
			return trimmed
				.slice(eqIdx + 1)
				.trim()
				.replace(/^["']|["']$/g, '');
		}
	} catch {
		// Ignore unreadable .env
	}
	return '';
}

export function getServerAIStatus(): { hasServerKey: boolean; defaultModel: string } {
	return {
		hasServerKey: Boolean(readServerEnvVar('OPENROUTER_API_KEY')),
		defaultModel: readServerEnvVar('OPENROUTER_MODEL') || DEFAULT_OPENROUTER_MODEL
	};
}

export function resolveOpenRouterKeyConfig(
	profile?: Partial<AIProviderProfile> | null
): { supported: true; baseURL: string; apiKey: string } | { supported: false; reason?: string } {
	const kind = profile?.kind ?? 'server-env';
	if (kind === 'local') {
		return { supported: false };
	}

	const envKey = readServerEnvVar('OPENROUTER_API_KEY');
	const envBase = readServerEnvVar('OPENROUTER_BASE_URL') || DEFAULT_OPENROUTER_BASE_URL;

	if (kind === 'server-env') {
		if (!envBase.toLowerCase().includes('openrouter.ai')) {
			return { supported: false };
		}
		if (!envKey) {
			return { supported: false, reason: 'No server OPENROUTER_API_KEY configured.' };
		}
		return { supported: true, baseURL: envBase, apiKey: envKey };
	}

	const baseURL = profile?.baseURL?.trim() || DEFAULT_OPENROUTER_BASE_URL;
	if (!baseURL.toLowerCase().includes('openrouter.ai')) {
		return { supported: false };
	}

	const effectiveKey = profile?.apiKey?.trim() || envKey;
	if (!effectiveKey) {
		return { supported: false, reason: 'OpenRouter API key is not configured.' };
	}

	return { supported: true, baseURL, apiKey: effectiveKey };
}

export function resolveProviderConfig(
	profile?: Partial<AIProviderProfile> | null
): ResolvedProviderConfig {
	const envKey = readServerEnvVar('OPENROUTER_API_KEY');
	const envBase = readServerEnvVar('OPENROUTER_BASE_URL') || DEFAULT_OPENROUTER_BASE_URL;
	const envModel = readServerEnvVar('OPENROUTER_MODEL') || DEFAULT_OPENROUTER_MODEL;

	const kind = profile?.kind ?? 'server-env';
	const reasoningEffort = normalizeReasoningEffort(profile?.reasoningEffort, kind);

	if (kind === 'server-env') {
		if (!envKey) {
			throw new Error(
				'No server OPENROUTER_API_KEY found in .env. Switch to OpenRouter (BYOK) or Local in AI Settings.'
			);
		}
		return {
			baseURL: envBase,
			apiKey: envKey,
			model: profile?.model?.trim() || envModel,
			reasoningEffort
		};
	}

	if (kind === 'local') {
		const baseURL = profile?.baseURL?.trim() || 'http://localhost:1234/v1';
		const model = profile?.model?.trim();
		if (!model) {
			throw new Error('Local provider requires a Model ID (e.g., qwen2.5-7b-instruct or llama3.2).');
		}
		return {
			baseURL,
			apiKey: profile?.apiKey?.trim() || 'not-needed',
			model,
			reasoningEffort
		};
	}

	// OpenRouter (BYOK) or custom OpenAI-compatible remote
	const baseURL = profile?.baseURL?.trim() || DEFAULT_OPENROUTER_BASE_URL;
	const isOpenRouter = baseURL.toLowerCase().includes('openrouter.ai');
	const suppliedKey = profile?.apiKey?.trim() ?? '';
	const effectiveKey = suppliedKey || (isOpenRouter ? envKey : '');

	if (!effectiveKey && isOpenRouter) {
		throw new Error(
			'OpenRouter API key is missing. Add your key in AI Settings or switch to a Local provider.'
		);
	}

	const model = profile?.model?.trim() || envModel;
	if (!model) {
		throw new Error('Model ID is required.');
	}

	return {
		baseURL,
		apiKey: effectiveKey || 'not-needed',
		model,
		reasoningEffort
	};
}

export function createLanguageModel(profile?: Partial<AIProviderProfile> | null) {
	const config = resolveProviderConfig(profile);
	const isOpenRouter = config.baseURL.toLowerCase().includes('openrouter.ai');

	const provider = createOpenAICompatible({
		name: PROVIDER_NAME,
		baseURL: config.baseURL,
		apiKey: config.apiKey,
		headers: isOpenRouter
			? {
					'HTTP-Referer': 'http://localhost:5173',
					'X-Title': 'Harmony Helper'
				}
			: undefined
	});

	const providerOptions = buildProviderOptions(config.reasoningEffort);

	return {
		model: provider(config.model),
		config,
		providerOptions
	};
}

export function formatAIError(err: unknown): string {
	if (!err) return 'Unknown AI provider error.';

	const raw =
		err instanceof Error
			? err.message
			: typeof err === 'string'
				? err
				: JSON.stringify(err);

	const lower = raw.toLowerCase();
	if (
		(err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) ||
		lower.includes('timed out') ||
		lower.includes('timeout') ||
		lower.includes('aborted')
	) {
		return 'The model timed out before finishing (it may have looped while thinking). Click Retry or switch to Claude Haiku 5.5 in AI Settings.';
	}
	if (lower.includes('econnrefused') || lower.includes('fetch failed') || lower.includes('enotfound')) {
		return `Could not reach the AI endpoint (${raw}). Check that your local server is running or verify the Base URL.`;
	}
	if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('invalid api key')) {
		return 'Authentication failed (401). Please check your API key in AI Settings.';
	}
	if (lower.includes('429') || lower.includes('rate limit')) {
		return 'Rate limit reached (429). Retry shortly or switch to another provider/model.';
	}
	if (lower.includes('404') || lower.includes('model not found') || lower.includes('not a valid model')) {
		return `Model or endpoint not found (404): ${raw}`;
	}

	return raw.length > 260 ? `${raw.slice(0, 257)}…` : raw;
}
