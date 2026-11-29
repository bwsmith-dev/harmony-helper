import { json } from '@sveltejs/kit';
import { convertToModelMessages, streamText, type UIMessage } from 'ai';
import {
	CHAT_MAX_OUTPUT_TOKENS,
	CHAT_TIMEOUT_MS,
	createLanguageModel,
	createRequestAbortSignal,
	formatAIError
} from '#lib/server/ai.ts';
import { buildTutorPrompt } from '#lib/server/prompts.ts';
import type { AIProviderProfile, CompetencyProfile } from '#lib/types.ts';
import type { RequestHandler } from './$types';

interface ChatRequestBody {
	messages?: UIMessage[];
	provider?: Partial<AIProviderProfile>;
	competencyProfile?: CompetencyProfile;
	freePlaySummary?: string;
}

export const POST: RequestHandler = async ({ request }) => {
	let body: ChatRequestBody;
	try {
		body = (await request.json()) as ChatRequestBody;
	} catch {
		return json({ error: 'Invalid JSON request body.' }, { status: 400 });
	}

	const messages = Array.isArray(body.messages) ? body.messages : [];
	if (messages.length === 0) {
		return json({ error: 'At least one message is required.' }, { status: 400 });
	}

	try {
		const { model, providerOptions } = createLanguageModel(body.provider);
		const system = buildTutorPrompt(body.competencyProfile, body.freePlaySummary);
		const modelMessages = await convertToModelMessages(messages);

		const result = streamText({
			model,
			system,
			messages: modelMessages,
			maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
			abortSignal: createRequestAbortSignal(request.signal, CHAT_TIMEOUT_MS),
			...(providerOptions ? { providerOptions } : {})
		});

		return result.toUIMessageStreamResponse({
			sendReasoning: true,
			onError: (err) => formatAIError(err)
		});
	} catch (err) {
		return json({ error: formatAIError(err) }, { status: 400 });
	}
};
