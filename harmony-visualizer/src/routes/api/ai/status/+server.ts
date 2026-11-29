import { json } from '@sveltejs/kit';
import { getServerAIStatus } from '#lib/server/ai.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	return json(getServerAIStatus());
};
