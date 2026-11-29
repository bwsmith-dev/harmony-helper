import fs from 'node:fs/promises';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { deriveWorksheetTitle, parseFrontmatter } from '#lib/engine/music.ts';
import type { LibraryFileNode, LibraryFolderNode, LibraryNode } from '#lib/types.ts';

export const WORKSHEETS_ROOT = path.resolve(process.cwd(), 'library', 'worksheets');

export function toPosixRelPath(absPath: string): string {
	return path.relative(WORKSHEETS_ROOT, absPath).split(path.sep).join('/');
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

export async function ensureWorksheetsRoot(): Promise<void> {
	await fs.mkdir(WORKSHEETS_ROOT, { recursive: true });
}

export async function buildFileMetadata(absPath: string): Promise<LibraryFileNode> {
	const [content, stat] = await Promise.all([
		fs.readFile(absPath, 'utf-8'),
		fs.stat(absPath)
	]);
	const fm = parseFrontmatter(content);
	const name = path.basename(absPath);
	return {
		type: 'file',
		name,
		title: deriveWorksheetTitle(content, name),
		path: toPosixRelPath(absPath),
		tags: fm.tags,
		updatedAt: stat.mtime.toISOString()
	};
}

export async function scanWorksheetsTree(dir = WORKSHEETS_ROOT): Promise<LibraryNode[]> {
	await ensureWorksheetsRoot();
	const entries = await fs.readdir(dir, { withFileTypes: true });

	const folders: LibraryFolderNode[] = [];
	const files: LibraryFileNode[] = [];

	for (const entry of entries) {
		if (entry.name.startsWith('.')) continue;
		const fullPath = path.join(dir, entry.name);

		if (entry.isDirectory()) {
			const children = await scanWorksheetsTree(fullPath);
			folders.push({
				type: 'folder',
				name: entry.name,
				path: toPosixRelPath(fullPath),
				children
			});
		} else if (entry.isFile() && /\.md$/i.test(entry.name)) {
			files.push(await buildFileMetadata(fullPath));
		}
	}

	folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
	files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

	return [...folders, ...files];
}
