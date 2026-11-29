import fs from 'node:fs/promises';
import { error, json } from '@sveltejs/kit';
import { resolveSafeWorksheetPath, toPosixRelPath } from '#lib/server/libraryFs.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	let body: { path?: string };
	try {
		body = (await request.json()) as typeof body;
	} catch {
		throw error(400, 'Invalid JSON body');
	}

	const folderPath = (body.path ?? '').trim();
	if (!folderPath) {
		throw error(400, 'Folder path is required');
	}

	const targetDir = resolveSafeWorksheetPath(folderPath);
	await fs.mkdir(targetDir, { recursive: true });

	return json({ path: toPosixRelPath(targetDir) }, { status: 201 });
};
