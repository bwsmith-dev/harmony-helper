import fs from 'node:fs/promises';
import path from 'node:path';
import { deriveWorksheetTitle, parseFrontmatter } from '#lib/engine/music.ts';
import type { LibraryFileNode, LibraryFolderNode, LibraryNode } from '#lib/types.ts';
import {
	ensureWorksheetsRoot,
	resolveSafeWorksheetPath,
	toPosixRelPath,
	WORKSHEETS_ROOT
} from './paths';

export { ensureWorksheetsRoot, resolveSafeWorksheetPath, toPosixRelPath, WORKSHEETS_ROOT };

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
