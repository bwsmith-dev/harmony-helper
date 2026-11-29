import { json } from '@sveltejs/kit';
import { generateText } from 'ai';
import { TEST_MAX_OUTPUT_TOKENS, createLanguageModel, formatAIError } from '#lib/server/ai.ts';
import type { AIProviderProfile } from '#lib/types.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	let body: { provider?: Partial<AIProviderProfile> };
	try {
		body = (await request.json()) as typeof body;
	} catch {
		return json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
	}

	try {
		const { model, config, providerOptions } = createLanguageModel(body.provider);
		const result = await generateText({
			model,
			prompt: 'Reply with OK.',
			maxOutputTokens: TEST_MAX_OUTPUT_TOKENS,
			...(providerOptions ? { providerOptions } : {})
		});

		return json({
			ok: true,
			reply: (result.text || 'OK').trim(),
			model: config.model,
			baseURL: config.baseURL
		});
	} catch (err) {
		return json(
			{
				ok: false,
				error: formatAIError(err)
			},
			{ status: 400 }
		);
	}
};
