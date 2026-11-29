import fs from 'node:fs/promises';
import { error, json } from '@sveltejs/kit';
import { resolveSafeChatPath } from '#lib/server/paths.ts';
import type { SavedChatRecord } from '#lib/types.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => {
	const targetPath = resolveSafeChatPath(params.id);

	try {
		const raw = await fs.readFile(targetPath, 'utf-8');
		const chat = JSON.parse(raw) as SavedChatRecord;
		return json({ chat });
	} catch (err: unknown) {
		if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
			throw error(404, 'Chat not found');
		}
		throw err;
	}
};

export const DELETE: RequestHandler = async ({ params }) => {
	const targetPath = resolveSafeChatPath(params.id);

	try {
		await fs.unlink(targetPath);
		return json({ deleted: params.id });
	} catch (err: unknown) {
		if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
			throw error(404, 'Chat not found');
		}
		throw err;
	}
};
