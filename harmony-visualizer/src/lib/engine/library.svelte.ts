import { SvelteSet } from 'svelte/reactivity';
import type { LibraryFileNode, LibraryFolderNode, LibraryNode } from '../types';
import { deriveWorksheetTitle, parseFrontmatter } from './music';
import { worksheetStore } from './worksheet.svelte';

const BROWSER_STORAGE_KEY = 'harmony-helper:browser-library:v2';

interface BrowserLibraryStore {
	files: Record<string, string>; // relPath -> markdown content
	folders: string[];
}

// Vite bundled fallback for static deployments without a Node server
const BUNDLED_WORKSHEETS = import.meta.glob<string>('/library/worksheets/**/*.md', {
	query: '?raw',
	import: 'default',
	eager: true
});

function readBrowserStore(): BrowserLibraryStore {
	if (typeof window === 'undefined') return { files: {}, folders: [] };
	for (const storage of [window.localStorage, window.sessionStorage]) {
		try {
			const raw = storage.getItem(BROWSER_STORAGE_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as BrowserLibraryStore;
				if (parsed && typeof parsed === 'object') {
					return {
						files: parsed.files ?? {},
						folders: Array.isArray(parsed.folders) ? parsed.folders : []
					};
				}
			}
		} catch {
			// Try fallback storage
		}
	}
	return { files: {}, folders: [] };
}

function writeBrowserStore(data: BrowserLibraryStore): void {
	if (typeof window === 'undefined') return;
	const serialized = JSON.stringify(data);
	try {
		window.localStorage.setItem(BROWSER_STORAGE_KEY, serialized);
	} catch {
		try {
			window.sessionStorage.setItem(BROWSER_STORAGE_KEY, serialized);
		} catch {
			// Ignore if both are unavailable
		}
	}
}

function getBundledFilesMap(): Record<string, string> {
	const map: Record<string, string> = {};
	for (const [fullKey, content] of Object.entries(BUNDLED_WORKSHEETS)) {
		const rel = fullKey.replace(/^\/library\/worksheets\//, '');
		map[rel] = content;
	}
	return map;
}

function buildTreeFromFlat(
	filesMap: Record<string, string>,
	extraFolders: string[]
): LibraryNode[] {
	const rootFolders = new Map<string, LibraryFolderNode>();
	const rootFiles: LibraryFileNode[] = [];

	const ensureFolder = (folderPath: string): LibraryFolderNode => {
		const parts = folderPath.split('/').filter(Boolean);
		let currentMap = rootFolders;
		let parent: LibraryFolderNode | null = null;
		let accPath = '';

		for (const part of parts) {
			accPath = accPath ? `${accPath}/${part}` : part;
			let node: LibraryFolderNode | undefined;

			if (!parent) {
				node = currentMap.get(part);
				if (!node) {
					node = { type: 'folder', name: part, path: accPath, children: [] };
					currentMap.set(part, node);
				}
			} else {
				node = parent.children.find(
					(c): c is LibraryFolderNode => c.type === 'folder' && c.name === part
				);
				if (!node) {
					node = { type: 'folder', name: part, path: accPath, children: [] };
					parent.children.push(node);
				}
			}
			parent = node;
		}
		return parent!;
	};

	for (const f of extraFolders) {
		if (f.trim()) ensureFolder(f.trim());
	}

	for (const [relPath, content] of Object.entries(filesMap)) {
		const parts = relPath.split('/').filter(Boolean);
		const fileName = parts[parts.length - 1];
		const fm = parseFrontmatter(content);
		const fileNode: LibraryFileNode = {
			type: 'file',
			name: fileName,
			title: deriveWorksheetTitle(content, fileName),
			path: relPath,
			tags: fm.tags,
			updatedAt: new Date().toISOString()
		};

		if (parts.length === 1) {
			rootFiles.push(fileNode);
		} else {
			const folderPath = parts.slice(0, -1).join('/');
			const folder = ensureFolder(folderPath);
			folder.children.push(fileNode);
		}
	}

	const sortNodes = (nodes: LibraryNode[]): LibraryNode[] => {
		const folders = nodes.filter((n): n is LibraryFolderNode => n.type === 'folder');
		const files = nodes.filter((n): n is LibraryFileNode => n.type === 'file');
		folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
		files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
		for (const folder of folders) {
			folder.children = sortNodes(folder.children);
		}
		return [...folders, ...files];
	};

	return sortNodes([...rootFolders.values(), ...rootFiles]);
}

function findFirstFile(nodes: LibraryNode[]): LibraryFileNode | null {
	for (const node of nodes) {
		if (node.type === 'file') return node;
		const nested = findFirstFile(node.children);
		if (nested) return nested;
	}
	return null;
}

function collectFolderPaths(nodes: LibraryNode[], out: string[] = []): string[] {
	for (const node of nodes) {
		if (node.type === 'folder') {
			out.push(node.path);
			collectFolderPaths(node.children, out);
		}
	}
	return out;
}

class LibraryStore {
	tree = $state<LibraryNode[]>([]);
	activePath = $state<string>('');
	selectedFolder = $state<string>('Getting Started');
	storageMode = $state<'disk' | 'browser'>('disk');
	loading = $state<boolean>(false);
	errorMessage = $state<string | null>(null);
	expandedFolders = new SvelteSet<string>(['Getting Started', 'Intermediate']);
	recentlyCompiledPath = $state<string | null>(null);

	folderPaths = $derived(collectFolderPaths(this.tree));

	private initialized = false;

	async init(): Promise<void> {
		if (this.initialized) return;
		this.initialized = true;
		await this.refreshTree();

		const first = findFirstFile(this.tree);
		if (first) {
			await this.openWorksheet(first.path);
		}
	}

	async refreshTree(): Promise<void> {
		this.loading = true;
		this.errorMessage = null;
		try {
			const res = await fetch('/api/library/worksheets');
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { tree: LibraryNode[] };
			this.tree = data.tree ?? [];
			this.storageMode = 'disk';
		} catch {
			// Fallback to bundled defaults + browser storage
			this.storageMode = 'browser';
			const browserStore = readBrowserStore();
			const merged = { ...getBundledFilesMap(), ...browserStore.files };
			this.tree = buildTreeFromFlat(merged, browserStore.folders);
		} finally {
			this.loading = false;
			for (const fp of collectFolderPaths(this.tree)) {
				this.expandedFolders.add(fp);
			}
		}
	}

	toggleFolder(folderPath: string): void {
		if (this.expandedFolders.has(folderPath)) {
			this.expandedFolders.delete(folderPath);
		} else {
			this.expandedFolders.add(folderPath);
		}
		this.selectedFolder = folderPath;
	}

	selectFolder(folderPath: string): void {
		this.selectedFolder = folderPath;
		this.expandedFolders.add(folderPath);
	}

	async openWorksheet(relPath: string): Promise<void> {
		this.errorMessage = null;
		const parts = relPath.split('/');
		if (parts.length > 1) {
			this.selectedFolder = parts.slice(0, -1).join('/');
		}

		if (this.storageMode === 'disk') {
			try {
				const encoded = relPath
					.split('/')
					.map((seg) => encodeURIComponent(seg))
					.join('/');
				const res = await fetch(`/api/library/worksheets/${encoded}`);
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const data = (await res.json()) as { path: string; content: string };
				this.activePath = data.path;
				worksheetStore.loadMarkdown(data.content, {
					path: data.path,
					fileName: parts[parts.length - 1]
				});
				return;
			} catch {
				// Fall through to browser lookup if disk became unavailable
			}
		}

		const browserStore = readBrowserStore();
		const merged = { ...getBundledFilesMap(), ...browserStore.files };
		const content = merged[relPath];
		if (content !== undefined) {
			this.activePath = relPath;
			worksheetStore.loadMarkdown(content, {
				path: relPath,
				fileName: parts[parts.length - 1]
			});
		}
	}

	async importMarkdownFile(file: File, folder = this.selectedFolder): Promise<void> {
		const content = await file.text();
		const filename = /\.md$/i.test(file.name) ? file.name : `${file.name}.md`;
		this.errorMessage = null;

		if (this.storageMode === 'disk') {
			try {
				const res = await fetch('/api/library/worksheets', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ folder, filename, content })
				});
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const data = (await res.json()) as { file: LibraryFileNode };
				await this.refreshTree();
				if (folder) this.expandedFolders.add(folder);
				await this.openWorksheet(data.file.path);
				return;
			} catch (err) {
				console.warn('[Harmony Helper] Disk save failed, falling back to browser storage:', err);
				this.storageMode = 'browser';
			}
		}

		const browserStore = readBrowserStore();
		const relPath = folder ? `${folder}/${filename}` : filename;
		browserStore.files[relPath] = content;
		if (folder && !browserStore.folders.includes(folder)) {
			browserStore.folders.push(folder);
		}
		writeBrowserStore(browserStore);
		await this.refreshTree();
		await this.openWorksheet(relPath);
	}

	async createFolder(folderName: string): Promise<void> {
		const clean = folderName.trim().replace(/^\/+|\/+$/g, '');
		if (!clean) return;
		this.errorMessage = null;

		if (this.storageMode === 'disk') {
			try {
				const res = await fetch('/api/library/folders', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ path: clean })
				});
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				await this.refreshTree();
				this.selectedFolder = clean;
				this.expandedFolders.add(clean);
				return;
			} catch {
				this.storageMode = 'browser';
			}
		}

		const browserStore = readBrowserStore();
		if (!browserStore.folders.includes(clean)) {
			browserStore.folders.push(clean);
		}
		writeBrowserStore(browserStore);
		await this.refreshTree();
		this.selectedFolder = clean;
		this.expandedFolders.add(clean);
	}

	async saveCompiledWorksheet(
		folder: string,
		filename: string,
		content: string,
		diskSavedPath: string | null
	): Promise<string> {
		const mdFilename = /\.md$/i.test(filename) ? filename : `${filename}.md`;
		const cleanFolder = folder.trim().replace(/^\/+|\/+$/g, '');
		const relPath = diskSavedPath ?? (cleanFolder ? `${cleanFolder}/${mdFilename}` : mdFilename);

		if (!diskSavedPath) {
			const browserStore = readBrowserStore();
			browserStore.files[relPath] = content;
			if (cleanFolder && !browserStore.folders.includes(cleanFolder)) {
				browserStore.folders.push(cleanFolder);
			}
			writeBrowserStore(browserStore);
		}

		this.recentlyCompiledPath = relPath;
		await this.refreshTree();
		if (cleanFolder) {
			this.expandedFolders.add(cleanFolder);
		}
		return relPath;
	}

	async deleteWorksheet(relPath: string): Promise<void> {
		this.errorMessage = null;

		if (this.storageMode === 'disk') {
			try {
				const encoded = relPath
					.split('/')
					.map((seg) => encodeURIComponent(seg))
					.join('/');
				const res = await fetch(`/api/library/worksheets/${encoded}`, {
					method: 'DELETE'
				});
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
			} catch (err) {
				this.errorMessage = 'Could not delete worksheet';
				console.warn(err);
				return;
			}
		} else {
			const browserStore = readBrowserStore();
			delete browserStore.files[relPath];
			writeBrowserStore(browserStore);
		}

		await this.refreshTree();
		if (this.activePath === relPath) {
			const next = findFirstFile(this.tree);
			if (next) {
				await this.openWorksheet(next.path);
			} else {
				this.activePath = '';
				worksheetStore.loadMarkdown('', { path: '', fileName: null });
			}
		}
	}
}

export const libraryStore = new LibraryStore();
