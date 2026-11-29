import type { OpenAICompatibleChatLanguageModel } from '@ai-sdk/openai-compatible';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHORDBOOK_SPEC } from '../chordbookSpec';
import {
	createDefaultAIProfiles,
	migrateStoredAIProfiles
} from '../engine/preferences.svelte';
import {
	CHAT_MAX_OUTPUT_TOKENS,
	COMPILE_MAX_OUTPUT_TOKENS,
	PROVIDER_NAME,
	TEST_MAX_OUTPUT_TOKENS,
	buildProviderOptions,
	createLanguageModel,
	normalizeReasoningEffort
} from './ai';
import { buildCompilerPrompt, buildTutorPrompt } from './prompts';

const mockStreamText = vi.fn();
const mockGenerateText = vi.fn();

vi.mock('ai', async (importOriginal) => {
	const actual = await importOriginal<typeof import('ai')>();
	return {
		...actual,
		streamText: (...args: unknown[]) => mockStreamText(...args),
		generateText: (...args: unknown[]) => mockGenerateText(...args)
	};
});

import { POST as testPOST } from '../../routes/api/ai/test/+server';
import { POST as usagePOST } from '../../routes/api/ai/usage/+server';
import { POST as chatPOST } from '../../routes/api/chat/+server';
import { POST as compilePOST } from '../../routes/api/compile/+server';
import { formatUsd } from '../engine/aiUsage.svelte';

describe('AI Provider Options & Reasoning Effort', () => {
	it('keys buildProviderOptions under exact PROVIDER_NAME and omits default/invalid values', () => {
		expect(buildProviderOptions('low')).toEqual({
			[PROVIDER_NAME]: { reasoningEffort: 'low' }
		});
		expect(buildProviderOptions('medium')).toEqual({
			[PROVIDER_NAME]: { reasoningEffort: 'medium' }
		});
		expect(buildProviderOptions('high')).toEqual({
			[PROVIDER_NAME]: { reasoningEffort: 'high' }
		});
		expect(buildProviderOptions('default')).toBeUndefined();
		expect(buildProviderOptions('none')).toBeUndefined();
		expect(buildProviderOptions(undefined)).toBeUndefined();
	});

	it('defaults reasoningEffort to low for OpenRouter/server-env and default for Local', () => {
		expect(normalizeReasoningEffort(undefined, 'openrouter')).toBe('low');
		expect(normalizeReasoningEffort(undefined, 'server-env')).toBe('low');
		expect(normalizeReasoningEffort(undefined, 'local')).toBe('default');
		expect(normalizeReasoningEffort('none', 'openrouter')).toBe('low');
	});

	it('serializes reasoning_effort into the outgoing Chat Completions request with no sampling params', async () => {
		const { model, providerOptions } = createLanguageModel({
			kind: 'openrouter',
			baseURL: 'https://openrouter.ai/api/v1',
			apiKey: 'sk-test-key',
			model: 'anthropic/claude-haiku-5.5',
			reasoningEffort: 'low'
		});

		const chatModel = model as unknown as OpenAICompatibleChatLanguageModel;
		const { body, warnings } = await chatModel.prepareRequest({
			prompt: [{ role: 'user', content: [{ type: 'text', text: 'Reply with OK.' }] }],
			maxOutputTokens: TEST_MAX_OUTPUT_TOKENS,
			providerOptions
		});

		expect(warnings).toEqual([]);
		expect(body.reasoning_effort).toBe('low');
		expect(body.max_tokens).toBe(64);
		expect(body.temperature).toBeUndefined();
		expect(body.top_p).toBeUndefined();
		expect('top_k' in body).toBe(false);
	});

	it('omits reasoning_effort when reasoningEffort is default', async () => {
		const { model, providerOptions } = createLanguageModel({
			kind: 'local',
			baseURL: 'http://localhost:1234/v1',
			apiKey: '',
			model: 'local-qwen',
			reasoningEffort: 'default'
		});

		expect(providerOptions).toBeUndefined();

		const chatModel = model as unknown as OpenAICompatibleChatLanguageModel;
		const { body } = await chatModel.prepareRequest({
			prompt: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }],
			maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
			providerOptions
		});

		expect('reasoning_effort' in body).toBe(false);
	});
});

describe('API Routes: No Sampling Params, Output Ceilings & Reasoning Effort Forwarding', () => {
	beforeEach(() => {
		mockStreamText.mockReset();
		mockGenerateText.mockReset();
	});

	it('/api/chat forwards reasoningEffort, sets maxOutputTokens, abortSignal, and omits sampling params', async () => {
		mockStreamText.mockReturnValue({
			toUIMessageStreamResponse: () => new Response('ok', { status: 200 })
		});

		const req = new Request('http://localhost/api/chat', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Teach ii-V-I' }] }],
				provider: {
					kind: 'openrouter',
					baseURL: 'https://openrouter.ai/api/v1',
					apiKey: 'sk-test',
					model: 'anthropic/claude-haiku-5.5',
					reasoningEffort: 'low'
				}
			})
		});

		const res = await chatPOST({ request: req } as Parameters<typeof chatPOST>[0]);
		expect(res.status).toBe(200);
		expect(mockStreamText).toHaveBeenCalledTimes(1);

		const callArg = mockStreamText.mock.calls[0][0] as Record<string, unknown>;
		expect(callArg.maxOutputTokens).toBe(CHAT_MAX_OUTPUT_TOKENS);
		expect(callArg.abortSignal).toBeInstanceOf(AbortSignal);
		expect(callArg.providerOptions).toEqual({ [PROVIDER_NAME]: { reasoningEffort: 'low' } });
		expect('temperature' in callArg).toBe(false);
		expect('topP' in callArg).toBe(false);
		expect('topK' in callArg).toBe(false);
	});

	it('/api/ai/test forwards reasoningEffort, sets maxOutputTokens=64, and omits sampling params', async () => {
		mockGenerateText.mockResolvedValue({ text: 'OK' });

		const req = new Request('http://localhost/api/ai/test', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				provider: {
					kind: 'openrouter',
					baseURL: 'https://openrouter.ai/api/v1',
					apiKey: 'sk-test',
					model: 'deepseek/deepseek-v4.1-flash',
					reasoningEffort: 'low'
				}
			})
		});

		const res = await testPOST({ request: req } as Parameters<typeof testPOST>[0]);
		expect(res.status).toBe(200);
		expect(mockGenerateText).toHaveBeenCalledTimes(1);

		const callArg = mockGenerateText.mock.calls[0][0] as Record<string, unknown>;
		expect(callArg.maxOutputTokens).toBe(TEST_MAX_OUTPUT_TOKENS);
		expect(callArg.providerOptions).toEqual({ [PROVIDER_NAME]: { reasoningEffort: 'low' } });
		expect('temperature' in callArg).toBe(false);
		expect('topP' in callArg).toBe(false);
		expect('topK' in callArg).toBe(false);
	});

	it('/api/compile forwards reasoningEffort, sets maxOutputTokens=4096 on initial+repair, and omits sampling params', async () => {
		// First call returns invalid markdown (triggers 1x repair loop); second call also returns invalid to avoid writing valid fixture?
		// Better: mock fs? Or let it write to a temp filename and clean up — actually invalid path fails before LLM;
		// instead we return markdown with 0 chordbook blocks on first call and valid on second, and clean up the file if created.
		const fs = await import('node:fs/promises');
		const path = await import('node:path');

		mockGenerateText
			.mockResolvedValueOnce({ text: 'No chordbook blocks here.' })
			.mockResolvedValueOnce({
				text: '---\ntitle: Unit Test\ntags: [ii-V-I]\n---\n\n```chordbook\ntitle: Cadence\ntutor: Dm7 | G7\nuser: Cmaj7\n```'
			});

		const relTestFilename = '__vitest-compile-check__.md';
		const req = new Request('http://localhost/api/compile', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				title: 'Unit Test',
				folder: 'Getting Started',
				filename: relTestFilename,
				messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Teach ii-V-I' }] }],
				provider: {
					kind: 'openrouter',
					baseURL: 'https://openrouter.ai/api/v1',
					apiKey: 'sk-test',
					model: 'anthropic/claude-sonnet-5.5',
					reasoningEffort: 'medium'
				}
			})
		});

		try {
			const res = await compilePOST({ request: req } as Parameters<typeof compilePOST>[0]);
			expect(res.status).toBe(200);
			expect(mockGenerateText).toHaveBeenCalledTimes(2);

			for (const [callArg] of mockGenerateText.mock.calls as Array<[Record<string, unknown>]>) {
				expect(callArg.maxOutputTokens).toBe(COMPILE_MAX_OUTPUT_TOKENS);
				expect(callArg.providerOptions).toEqual({
					[PROVIDER_NAME]: { reasoningEffort: 'medium' }
				});
				expect('temperature' in callArg).toBe(false);
				expect('topP' in callArg).toBe(false);
				expect('topK' in callArg).toBe(false);
			}
		} finally {
			const cleanupPath = path.resolve(
				process.cwd(),
				'library',
				'worksheets',
				'Getting Started',
				relTestFilename
			);
			await fs.rm(cleanupPath, { force: true });
		}
	});
});

describe('Prompt Cache Hygiene', () => {
	it('places static CHORDBOOK_SPEC.md before dynamic competency tags and free-play context', () => {
		const prompt = buildTutorPrompt(
			{
				triads: 'confident',
				'ii-V-I': 'learning',
				'modal-interchange': 'unseen'
			},
			'Dm7 → G7 → Cmaj7'
		);

		const specIdx = prompt.indexOf(CHORDBOOK_SPEC);
		const compIdx = prompt.indexOf('## Student Knowledge Profile');
		const freePlayIdx = prompt.indexOf("## Student's Recent Free-Play Context");

		expect(specIdx).toBeGreaterThan(0);
		expect(compIdx).toBeGreaterThan(specIdx);
		expect(freePlayIdx).toBeGreaterThan(compIdx);
		expect(prompt).toContain('triads');
		expect(prompt).toContain('ii-V-I');
		expect(prompt).not.toContain('modal-interchange');
		expect(prompt).not.toContain('- Unseen');
	});

	it('omits Student Knowledge Profile completely when no Confident/Learning tags exist and preserves identical static prefix', () => {
		const emptyPrompt = buildTutorPrompt({ triads: 'unseen', 'ii-V-I': 'unseen' });
		const populatedPrompt = buildTutorPrompt({ triads: 'confident', 'ii-V-I': 'learning' });

		expect(emptyPrompt).not.toContain('## Student Knowledge Profile');
		expect(populatedPrompt.startsWith(emptyPrompt)).toBe(true);
	});

	it('keeps static compiler instructions and CHORDBOOK_SPEC.md at the start of buildCompilerPrompt', () => {
		const base = buildCompilerPrompt();
		const titled = buildCompilerPrompt('Jazz Cadences');
		expect(titled.startsWith(base)).toBe(true);
		expect(titled.indexOf(CHORDBOOK_SPEC)).toBeLessThan(titled.indexOf('Jazz Cadences'));
	});
});

describe('Default AI Profiles & LocalStorage Migration', () => {
	it('ships all 6 starter profiles with valid reasoningEffort and zero :batch slugs', () => {
		const profiles = createDefaultAIProfiles();
		expect(profiles).toHaveLength(6);
		expect(profiles.map((p) => p.label)).toEqual([
			'Server Default (.env)',
			'DeepSeek V4.1 Flash (Cheapest)',
			'Claude Haiku 5.5 (Recommended)',
			'GPT-6.1 Terra (Mid-tier)',
			'Claude Sonnet 5.5 (Demo / Compile)',
			'Local (LM Studio)'
		]);
		for (const p of profiles) {
			expect(p.model).not.toContain(':batch');
			expect(['default', 'low', 'medium', 'high']).toContain(p.reasoningEffort);
		}
		expect(profiles.find((p) => p.id === 'openrouter-sonnet')?.reasoningEffort).toBe('medium');
		expect(profiles.find((p) => p.id === 'local')?.reasoningEffort).toBe('default');
	});

	it('preserves user-saved keys and custom profiles on migration while backfilling reasoningEffort', () => {
		const legacyStored = [
			{
				id: 'server-env',
				label: 'Server Default (.env)',
				kind: 'server-env' as const,
				baseURL: 'https://openrouter.ai/api/v1',
				apiKey: '',
				model: 'google/gemini-2.5-flash'
			},
			{
				id: 'openrouter',
				label: 'My Saved OpenRouter',
				kind: 'openrouter' as const,
				baseURL: 'https://openrouter.ai/api/v1',
				apiKey: 'sk-or-user-saved',
				model: 'openai/gpt-6.1-terra'
			},
			{
				id: 'local',
				label: 'Local (LM Studio)',
				kind: 'local' as const,
				baseURL: 'http://localhost:1234/v1',
				apiKey: '',
				model: 'qwen2.5-7b'
			}
		];

		const migrated = migrateStoredAIProfiles(legacyStored, 'openrouter');
		const savedOpenRouter = migrated.profiles.find((p) => p.id === 'openrouter');
		expect(savedOpenRouter?.apiKey).toBe('sk-or-user-saved');
		expect(savedOpenRouter?.reasoningEffort).toBe('low');

		const local = migrated.profiles.find((p) => p.id === 'local');
		expect(local?.model).toBe('qwen2.5-7b');
		expect(local?.reasoningEffort).toBe('default');

		// New starter presets are also available alongside preserved user profiles
		expect(migrated.profiles.some((p) => p.id === 'openrouter-haiku')).toBe(true);
		expect(migrated.profiles.some((p) => p.id === 'openrouter-deepseek')).toBe(true);
	});
});

describe('OpenRouter Usage Monitor (/api/ai/usage)', () => {
	it('returns supported=false without calling upstream for Local providers', async () => {
		const mockFetch = vi.fn();
		const req = new Request('http://localhost/api/ai/usage', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				provider: {
					kind: 'local',
					baseURL: 'http://localhost:1234/v1',
					model: 'qwen2.5-7b'
				}
			})
		});

		const res = await usagePOST({
			request: req,
			fetch: mockFetch
		} as unknown as Parameters<typeof usagePOST>[0]);

		expect(res.status).toBe(200);
		expect(mockFetch).not.toHaveBeenCalled();
		const body = (await res.json()) as { supported: boolean; usage: number | null };
		expect(body.supported).toBe(false);
		expect(body.usage).toBeNull();
	});

	it('fetches OpenRouter /api/v1/key with Bearer auth and parses spend and limits', async () => {
		const mockFetch = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					data: {
						label: 'sk-or-v1-demo',
						usage: 0.0042,
						usage_daily: 0.0021,
						usage_weekly: 0.0042,
						usage_monthly: 0.0042,
						limit: 10,
						limit_remaining: 9.9958,
						is_free_tier: false
					}
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			)
		);

		const req = new Request('http://localhost/api/ai/usage', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				provider: {
					kind: 'openrouter',
					baseURL: 'https://openrouter.ai/api/v1',
					apiKey: 'sk-or-test-key',
					model: 'anthropic/claude-haiku-5.5'
				}
			})
		});

		const res = await usagePOST({
			request: req,
			fetch: mockFetch
		} as unknown as Parameters<typeof usagePOST>[0]);

		expect(res.status).toBe(200);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(mockFetch.mock.calls[0][0]).toBe('https://openrouter.ai/api/v1/key');
		expect((mockFetch.mock.calls[0][1] as RequestInit).headers).toEqual({
			Authorization: 'Bearer sk-or-test-key'
		});

		const body = (await res.json()) as {
			supported: boolean;
			usage: number;
			usageDaily: number;
			limit: number;
			limitRemaining: number;
			label: string;
		};
		expect(body.supported).toBe(true);
		expect(body.usage).toBeCloseTo(0.0042);
		expect(body.usageDaily).toBeCloseTo(0.0021);
		expect(body.limit).toBe(10);
		expect(body.limitRemaining).toBeCloseTo(9.9958);
		expect(body.label).toBe('sk-or-v1-demo');
	});

	it('returns formatted error status when OpenRouter rejects the key', async () => {
		const mockFetch = vi.fn().mockResolvedValue(
			new Response(JSON.stringify({ error: { message: '401 Unauthorized' } }), {
				status: 401,
				headers: { 'Content-Type': 'application/json' }
			})
		);

		const req = new Request('http://localhost/api/ai/usage', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				provider: {
					kind: 'openrouter',
					baseURL: 'https://openrouter.ai/api/v1',
					apiKey: 'sk-or-bad-key'
				}
			})
		});

		const res = await usagePOST({
			request: req,
			fetch: mockFetch
		} as unknown as Parameters<typeof usagePOST>[0]);

		expect(res.status).toBe(401);
		const body = (await res.json()) as { supported: boolean; error?: string };
		expect(body.supported).toBe(true);
		expect(body.error).toContain('Authentication failed (401)');
	});

	it('formats micro-dollar and dollar USD amounts cleanly', () => {
		expect(formatUsd(0, true)).toBe('$0.00');
		expect(formatUsd(0.0021, true)).toBe('$0.0021');
		expect(formatUsd(0.125, true)).toBe('$0.125');
		expect(formatUsd(10, true)).toBe('$10.00');
		expect(formatUsd(null)).toBe('—');
	});
});
