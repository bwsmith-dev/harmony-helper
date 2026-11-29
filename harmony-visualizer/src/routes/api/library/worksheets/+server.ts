import fs from 'node:fs/promises';
import path from 'node:path';
import { error, json } from '@sveltejs/kit';
import {
	buildFileMetadata,
	resolveSafeWorksheetPath,
	scanWorksheetsTree
} from '#lib/server/libraryFs.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	const tree = await scanWorksheetsTree();
	return json({ tree });
};

export const POST: RequestHandler = async ({ request }) => {
	let body: { folder?: string; filename?: string; content?: string };
	try {
		body = (await request.json()) as typeof body;
	} catch {
		throw error(400, 'Invalid JSON body');
	}

	const rawFolder = (body.folder ?? '').trim();
	const rawFilename = (body.filename ?? '').trim();
	const content = typeof body.content === 'string' ? body.content : '';

	if (!rawFilename) {
		throw error(400, 'filename is required');
	}

	// Ensure filename has no directory separators and ends with .md
	const baseName = path.basename(rawFilename.replace(/\\/g, '/'));
	if (!baseName || baseName === '.' || baseName === '..') {
		throw error(400, 'Invalid filename');
	}
	const mdFilename = /\.md$/i.test(baseName) ? baseName : `${baseName}.md`;

	const relPath = rawFolder ? `${rawFolder}/${mdFilename}` : mdFilename;
	const targetPath = resolveSafeWorksheetPath(relPath);

	await fs.mkdir(path.dirname(targetPath), { recursive: true });
	await fs.writeFile(targetPath, content, 'utf-8');

	const file = await buildFileMetadata(targetPath);
	return json({ file }, { status: 201 });
};
