<script lang="ts">
	import { untrack } from 'svelte';
	import type { UIMessage } from 'ai';
	import { aiUsageStore } from '#lib/engine/aiUsage.svelte.ts';
	import { chatStore } from '#lib/engine/chats.svelte.ts';
	import { libraryStore } from '#lib/engine/library.svelte.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';

	interface Props {
		open: boolean;
		messages: UIMessage[];
		onClose: () => void;
	}

	let { open, messages, onClose }: Props = $props();

	let title = $state('');
	let selectedFolder = $state('');
	let useNewFolder = $state(false);
	let customFolder = $state('');
	let filename = $state('');
	let filenameEdited = $state(false);

	let stage = $state<'idle' | 'compiling' | 'validating' | 'done' | 'error'>('idle');
	let statusText = $state('');
	let errorMessage = $state('');
	let validationWarnings = $state<string[]>([]);
	let repaired = $state(false);
	let savedRelPath = $state<string | null>(null);

	function slugify(input: string): string {
		const slug = input
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 64);
		return slug ? `${slug}.md` : 'compiled-lesson.md';
	}

	$effect(() => {
		if (!open) return;
		untrack(() => {
			const initialTitle = chatStore.activeTitle || 'Harmony Lesson';
			title = initialTitle;
			selectedFolder =
				libraryStore.selectedFolder || libraryStore.folderPaths[0] || 'Tutor Lessons';
			useNewFolder = false;
			customFolder = '';
			filename = slugify(initialTitle);
			filenameEdited = false;
			stage = 'idle';
			statusText = '';
			errorMessage = '';
			validationWarnings = [];
			repaired = false;
			savedRelPath = null;
		});
	});

	function handleTitleInput(e: Event) {
		title = (e.currentTarget as HTMLInputElement).value;
		if (!filenameEdited) {
			filename = slugify(title);
		}
	}

	function handleFilenameInput(e: Event) {
		filename = (e.currentTarget as HTMLInputElement).value;
		filenameEdited = true;
	}

	async function handleCompile(e: SubmitEvent) {
		e.preventDefault();
		const targetFolder = useNewFolder ? customFolder.trim() : selectedFolder.trim();
		const cleanFilename = filename.trim() || slugify(title);
		const mdFilename = /\.md$/i.test(cleanFilename) ? cleanFilename : `${cleanFilename}.md`;

		stage = 'compiling';
		statusText = 'Compiling transcript into a clean worksheet…';
		errorMessage = '';
		validationWarnings = [];
		repaired = false;
		savedRelPath = null;

		const stageTimer = setTimeout(() => {
			if (stage === 'compiling') {
				stage = 'validating';
				statusText = 'Validating chordbook blocks (and repairing if needed)…';
			}
		}, 1800);

		try {
			const res = await fetch('/api/compile', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					messages,
					title: title.trim() || 'Harmony Lesson',
					folder: targetFolder,
					filename: mdFilename,
					provider: preferences.activeAIProfile
				})
			});
			clearTimeout(stageTimer);

			const data = (await res.json()) as {
				content?: string;
				validationWarnings?: string[];
				repaired?: boolean;
				savedPath?: string | null;
				error?: string;
			};

			if (!res.ok || data.error || typeof data.content !== 'string') {
				stage = 'error';
				errorMessage = data.error || `Compilation failed (HTTP ${res.status}).`;
				return;
			}

			repaired = Boolean(data.repaired);
			validationWarnings = Array.isArray(data.validationWarnings) ? data.validationWarnings : [];

			const finalPath = await libraryStore.saveCompiledWorksheet(
				targetFolder,
				mdFilename,
				data.content,
				data.savedPath ?? null
			);

			chatStore.setCompiledWorksheetPath(finalPath);
			savedRelPath = finalPath;
			stage = 'done';
			statusText = repaired
				? 'Saved! (1 chordbook block was auto-repaired during validation.)'
				: 'Saved! All chordbook blocks passed validation.';
			aiUsageStore.scheduleRefresh(600);
		} catch (err) {
			clearTimeout(stageTimer);
			stage = 'error';
			errorMessage = err instanceof Error ? err.message : 'Network error during compilation.';
		}
	}

	async function handleOpenCompiledWorksheet() {
		if (!savedRelPath) return;
		await libraryStore.openWorksheet(savedRelPath);
		preferences.setActiveWorkspace('worksheet');
		onClose();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape' && stage !== 'compiling' && stage !== 'validating') {
			onClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<!-- Backdrop -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		onclick={() => {
			if (stage !== 'compiling' && stage !== 'validating') onClose();
		}}
		class="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
	>
		<div
			onclick={(e) => e.stopPropagation()}
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			aria-label="Save Chat as Worksheet"
			class="w-full max-w-lg rounded-md border-2 border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] shadow-[6px_6px_0px_var(--card-shadow)] p-5"
		>
			<div class="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-[var(--border-soft)]">
				<div>
					<h2 class="font-editorial text-xl font-semibold text-[var(--ink)]">
						Save as Worksheet
					</h2>
					<p class="font-ui text-xs text-[var(--ink-muted)] mt-0.5">
						Distill this conversation into a polished, validated <code class="font-code">.md</code> worksheet in your library.
					</p>
				</div>
				<button
					type="button"
					onclick={onClose}
					disabled={stage === 'compiling' || stage === 'validating'}
					aria-label="Close Compile Modal"
					class="font-ui text-sm px-2 py-0.5 rounded border border-[var(--border-soft)] hover:border-[var(--border-ink)] text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40 cursor-pointer"
				>
					✕
				</button>
			</div>

			<form onsubmit={handleCompile} class="space-y-3.5">
				<div>
					<label class="block font-ui text-xs font-semibold text-[var(--ink)] mb-1" for="compile-title">
						Worksheet Title
					</label>
					<input
						id="compile-title"
						type="text"
						value={title}
						oninput={handleTitleInput}
						disabled={stage === 'compiling' || stage === 'validating'}
						required
						class="w-full font-ui text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] focus:outline-none"
					/>
				</div>

				<div>
					<div class="flex items-center justify-between mb-1">
						<label class="font-ui text-xs font-semibold text-[var(--ink)]" for="compile-folder">
							Destination Folder
						</label>
						<button
							type="button"
							onclick={() => (useNewFolder = !useNewFolder)}
							class="font-ui text-[11px] font-medium text-[var(--accent-scarlet)] hover:underline cursor-pointer"
						>
							{useNewFolder ? 'Choose existing folder' : '+ New folder'}
						</button>
					</div>
					{#if useNewFolder}
						<input
							id="compile-folder"
							type="text"
							bind:value={customFolder}
							placeholder="e.g., Tutor Lessons"
							disabled={stage === 'compiling' || stage === 'validating'}
							class="w-full font-ui text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] focus:outline-none"
						/>
					{:else}
						<select
							id="compile-folder"
							bind:value={selectedFolder}
							disabled={stage === 'compiling' || stage === 'validating'}
							class="w-full font-ui text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] cursor-pointer"
						>
							{#each libraryStore.folderPaths as folderPath (folderPath)}
								<option value={folderPath}>{folderPath}</option>
							{/each}
							{#if !libraryStore.folderPaths.includes('Tutor Lessons')}
								<option value="Tutor Lessons">Tutor Lessons</option>
							{/if}
						</select>
					{/if}
				</div>

				<div>
					<label class="block font-ui text-xs font-semibold text-[var(--ink)] mb-1" for="compile-filename">
						Filename (.md)
					</label>
					<input
						id="compile-filename"
						type="text"
						value={filename}
						oninput={handleFilenameInput}
						disabled={stage === 'compiling' || stage === 'validating'}
						required
						class="w-full font-code text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] focus:outline-none"
					/>
				</div>

				{#if stage === 'compiling' || stage === 'validating'}
					<div class="rounded border border-[var(--border-soft)] bg-[var(--paper-blush)] px-3 py-2.5 flex items-center gap-2 font-ui text-xs text-[var(--ink)]">
						<span class="inline-block w-2 h-2 rounded-full bg-[var(--accent-scarlet)] animate-pulse"></span>
						<span>{statusText}</span>
					</div>
				{:else if stage === 'error'}
					<div class="rounded border border-[var(--accent-scarlet)] bg-[var(--accent-scarlet-soft)] px-3 py-2.5 font-ui text-xs text-[var(--accent-scarlet)]">
						{errorMessage}
					</div>
				{:else if stage === 'done'}
					<div class="rounded border border-[var(--match-fg)] bg-[var(--match-bg)] px-3 py-2.5 space-y-1 font-ui text-xs text-[var(--match-fg)]">
						<div class="font-semibold">{statusText}</div>
						{#if savedRelPath}
							<div class="font-code text-[11px] opacity-90">{savedRelPath}</div>
						{/if}
					</div>
					{#if validationWarnings.length > 0}
						<div class="rounded border border-[var(--target-fg)] bg-[var(--target-bg)] px-3 py-2 font-ui text-xs text-[var(--target-fg)] space-y-1">
							<div class="font-semibold">Minor validation notes:</div>
							<ul class="list-disc pl-4 space-y-0.5">
								{#each validationWarnings as w}
									<li>{w}</li>
								{/each}
							</ul>
						</div>
					{/if}
				{/if}

				<div class="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-soft)]">
					{#if stage === 'done' && savedRelPath}
						<button
							type="button"
							onclick={onClose}
							class="font-ui text-xs font-medium px-3 py-1.5 rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink)] hover:border-[var(--border-ink)] cursor-pointer"
						>
							Stay in Chat
						</button>
						<button
							type="button"
							onclick={handleOpenCompiledWorksheet}
							class="font-ui text-xs font-semibold px-3.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] cursor-pointer"
						>
							Open Worksheet →
						</button>
					{:else}
						<button
							type="button"
							onclick={onClose}
							disabled={stage === 'compiling' || stage === 'validating'}
							class="font-ui text-xs font-medium px-3 py-1.5 rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink)] hover:border-[var(--border-ink)] disabled:opacity-40 cursor-pointer"
						>
							Cancel
						</button>
						<button
							type="submit"
							disabled={stage === 'compiling' || stage === 'validating'}
							class="font-ui text-xs font-semibold px-3.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] disabled:opacity-50 cursor-pointer"
						>
							{stage === 'compiling' || stage === 'validating' ? 'Compiling…' : 'Compile & Save'}
						</button>
					{/if}
				</div>
			</form>
		</div>
	</div>
{/if}
