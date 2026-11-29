import fs from 'node:fs/promises';
import path from 'node:path';
import { error, json } from '@sveltejs/kit';
import { CHATS_ROOT, ensureChatsRoot, resolveSafeChatPath } from '#lib/server/paths.ts';
import type { SavedChatRecord, SavedChatSummary } from '#lib/types.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	await ensureChatsRoot();
	const entries = await fs.readdir(CHATS_ROOT, { withFileTypes: true });
	const summaries: SavedChatSummary[] = [];

	for (const entry of entries) {
		if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
		const fullPath = path.join(CHATS_ROOT, entry.name);
		try {
			const raw = await fs.readFile(fullPath, 'utf-8');
			const parsed = JSON.parse(raw) as Partial<SavedChatRecord>;
			const id = typeof parsed.id === 'string' ? parsed.id : entry.name.replace(/\.json$/i, '');
			const messages = Array.isArray(parsed.messages) ? parsed.messages : [];
			const stat = await fs.stat(fullPath);
			summaries.push({
				id,
				title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : 'Untitled Chat',
				createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : stat.birthtime.toISOString(),
				updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : stat.mtime.toISOString(),
				messageCount: messages.length,
				compiledWorksheetPath:
					typeof parsed.compiledWorksheetPath === 'string' && parsed.compiledWorksheetPath
						? parsed.compiledWorksheetPath
						: undefined
			});
		} catch {
			// Skip unreadable/corrupted JSON files gracefully
		}
	}

	summaries.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
	return json({ chats: summaries });
};

export const POST: RequestHandler = async ({ request }) => {
	let body: Partial<SavedChatRecord>;
	try {
		body = (await request.json()) as Partial<SavedChatRecord>;
	} catch {
		throw error(400, 'Invalid JSON body');
	}

	const id = typeof body.id === 'string' ? body.id.trim() : '';
	const targetPath = resolveSafeChatPath(id);
	await ensureChatsRoot();

	const now = new Date().toISOString();
	const record: SavedChatRecord = {
		id,
		title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'New Tutor Chat',
		createdAt: typeof body.createdAt === 'string' ? body.createdAt : now,
		updatedAt: now,
		messages: Array.isArray(body.messages) ? body.messages : [],
		cardStates: body.cardStates && typeof body.cardStates === 'object' ? body.cardStates : {},
		...(typeof body.compiledWorksheetPath === 'string' && body.compiledWorksheetPath
			? { compiledWorksheetPath: body.compiledWorksheetPath }
			: {})
	};

	await fs.writeFile(targetPath, JSON.stringify(record, null, 2), 'utf-8');

	const summary: SavedChatSummary = {
		id: record.id,
		title: record.title,
		createdAt: record.createdAt,
		updatedAt: record.updatedAt,
		messageCount: record.messages.length,
		compiledWorksheetPath: record.compiledWorksheetPath
	};

	return json({ chat: record, summary });
};
