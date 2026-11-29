import fs from 'node:fs/promises';
import path from 'node:path';
import { error, json } from '@sveltejs/kit';
import { deriveWorksheetTitle, parseFrontmatter } from '#lib/engine/music.ts';
import { resolveSafeWorksheetPath, toPosixRelPath } from '#lib/server/libraryFs.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => {
	const targetPath = resolveSafeWorksheetPath(params.path);
	if (!/\.md$/i.test(targetPath)) {
		throw error(400, 'Only .md worksheet files are supported');
	}

	try {
		const content = await fs.readFile(targetPath, 'utf-8');
		const fm = parseFrontmatter(content);
		const name = path.basename(targetPath);
		return json({
			path: toPosixRelPath(targetPath),
			title: deriveWorksheetTitle(content, name),
			tags: fm.tags,
			content
		});
	} catch (err: unknown) {
		if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
			throw error(404, 'Worksheet not found');
		}
		throw err;
	}
};

export const DELETE: RequestHandler = async ({ params }) => {
	const targetPath = resolveSafeWorksheetPath(params.path);
	if (!/\.md$/i.test(targetPath)) {
		throw error(400, 'Only .md worksheet files can be deleted');
	}

	try {
		await fs.unlink(targetPath);
		return json({ deleted: toPosixRelPath(targetPath) });
	} catch (err: unknown) {
		if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
			throw error(404, 'Worksheet not found');
		}
		throw err;
	}
};
