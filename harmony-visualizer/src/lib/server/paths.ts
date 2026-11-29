import fs from 'node:fs/promises';
import path from 'node:path';
import { error } from '@sveltejs/kit';

export const WORKSHEETS_ROOT = path.resolve(process.cwd(), 'library', 'worksheets');
export const CHATS_ROOT = path.resolve(process.cwd(), 'library', 'chats');

const SAFE_CHAT_ID_RE = /^[a-zA-Z0-9_-]{1,100}$/;

export function toPosixRelPath(absPath: string, root = WORKSHEETS_ROOT): string {
	return path.relative(root, absPath).split(path.sep).join('/');
}

/**
 * Resolves a relative path strictly inside WORKSHEETS_ROOT.
 * Rejects path traversal attempts with HTTP 400.
 */
export function resolveSafeWorksheetPath(relPath: string, allowRoot = false): string {
	if (typeof relPath !== 'string' || relPath.includes('\0')) {
		throw error(400, 'Invalid path');
	}

	const normalized = relPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	if (!normalized) {
		if (allowRoot) return WORKSHEETS_ROOT;
		throw error(400, 'Path must not be empty');
	}

	const segments = normalized.split('/');
	for (const seg of segments) {
		if (!seg || seg === '.' || seg === '..') {
			throw error(400, 'Path traversal is not allowed');
		}
	}

	const resolved = path.resolve(WORKSHEETS_ROOT, ...segments);
	const rootPrefix = WORKSHEETS_ROOT + path.sep;
	if (!resolved.startsWith(rootPrefix)) {
		throw error(400, 'Path escapes worksheets root');
	}

	return resolved;
}

/**
 * Validates and resolves a chat JSON path strictly inside CHATS_ROOT.
 * Enforces `/^[a-zA-Z0-9_-]+$/` on the chat ID to prevent path traversal.
 */
export function resolveSafeChatPath(chatId: string): string {
	if (typeof chatId !== 'string' || !SAFE_CHAT_ID_RE.test(chatId)) {
		throw error(400, 'Invalid chat ID (only letters, numbers, underscores, and hyphens allowed)');
	}

	const resolved = path.resolve(CHATS_ROOT, `${chatId}.json`);
	const rootPrefix = CHATS_ROOT + path.sep;
	if (!resolved.startsWith(rootPrefix)) {
		throw error(400, 'Chat path escapes chats root');
	}

	return resolved;
}

export async function ensureWorksheetsRoot(): Promise<void> {
	await fs.mkdir(WORKSHEETS_ROOT, { recursive: true });
}

export async function ensureChatsRoot(): Promise<void> {
	await fs.mkdir(CHATS_ROOT, { recursive: true });
}
