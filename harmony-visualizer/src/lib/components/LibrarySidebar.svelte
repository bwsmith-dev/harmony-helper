<script lang="ts">
	import { libraryStore } from '#lib/engine/library.svelte.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';
	import type { LibraryFileNode, LibraryNode } from '#lib/types.ts';

	let fileInputEl = $state<HTMLInputElement | null>(null);
	let creatingFolder = $state(false);
	let newFolderName = $state('');
	let confirmDeletePath = $state<string | null>(null);

	function triggerImport() {
		fileInputEl?.click();
	}

	async function handleFileSelected(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		await libraryStore.importMarkdownFile(file);
		input.value = '';
	}

	async function handleCreateFolder(e: SubmitEvent) {
		e.preventDefault();
		const trimmed = newFolderName.trim();
		if (!trimmed) return;
		await libraryStore.createFolder(trimmed);
		newFolderName = '';
		creatingFolder = false;
	}

	async function handleOpenFile(file: LibraryFileNode) {
		confirmDeletePath = null;
		await libraryStore.openWorksheet(file.path);
		if (typeof window !== 'undefined' && window.innerWidth < 900) {
			preferences.setSidebarOpen(false);
		}
	}

	async function handleConfirmDelete(relPath: string, e: MouseEvent) {
		e.stopPropagation();
		confirmDeletePath = null;
		await libraryStore.deleteWorksheet(relPath);
	}

	function getProgressBadge(filePath: string): { label: string; done: boolean } | null {
		const summary = worksheetStore.progressByPath[filePath];
		if (!summary || summary.total === 0) return null;
		const done = summary.completed >= summary.total;
		return {
			label: done ? '✓' : `${summary.completed}/${summary.total}`,
			done
		};
	}
</script>

{#snippet renderNodes(nodes: LibraryNode[], depth: number)}
	{#each nodes as node (node.path)}
		{#if node.type === 'folder'}
			{@const isExpanded = libraryStore.expandedFolders.has(node.path)}
			{@const isSelected = libraryStore.selectedFolder === node.path}
			<div class="mb-1">
				<button
					type="button"
					onclick={() => libraryStore.toggleFolder(node.path)}
					class="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded text-left font-ui text-xs font-semibold transition-colors cursor-pointer {isSelected
						? 'bg-[#F7EFE8] text-[#1C1917]'
						: 'text-[#57534E] hover:bg-[#F3EFE4] hover:text-[#1C1917]'}"
					style="padding-left: {8 + depth * 12}px"
				>
					<span class="flex items-center gap-1.5 min-w-0 truncate">
						<span class="font-chord text-[10px] w-3 text-center text-[#57534E]">
							{isExpanded ? '▾' : '▸'}
						</span>
						<span class="truncate">{node.name}</span>
					</span>
					<span class="font-chord text-[10px] text-[#57534E] shrink-0">
						{node.children.length}
					</span>
				</button>

				{#if isExpanded}
					<div class="mt-0.5 space-y-0.5">
						{#if node.children.length === 0}
							<div
								class="font-ui text-[11px] italic text-[#57534E]/75 py-1"
								style="padding-left: {24 + depth * 12}px"
							>
								Empty folder
							</div>
						{:else}
							{@render renderNodes(node.children, depth + 1)}
						{/if}
					</div>
				{/if}
			</div>
		{:else}
			{@const isCurrent = libraryStore.activePath === node.path}
			{@const badge = getProgressBadge(node.path)}
			<div
				class="group relative flex items-center justify-between gap-1 rounded transition-colors {isCurrent
					? 'bg-[#FFFDF8] border border-[#1C1917] shadow-[2px_2px_0px_#1C1917]'
					: 'hover:bg-[#F3EFE4] border border-transparent'}"
				style="margin-left: {depth * 10}px"
			>
				<button
					type="button"
					onclick={() => handleOpenFile(node)}
					class="flex-1 min-w-0 flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-left cursor-pointer"
				>
					<span
						class="font-ui text-xs truncate {isCurrent
							? 'font-semibold text-[#1C1917]'
							: 'text-[#292524]'}"
						title={node.title}
					>
						{node.title}
					</span>

					{#if badge}
						<span
							class="font-chord text-[10px] font-semibold px-1.5 py-0.25 rounded shrink-0 {badge.done
								? 'bg-[#DCFCE7] text-[#15803D] border border-[#15803D]/40'
								: 'bg-[#F3EFE4] text-[#57534E] border border-[#D6D0C4]'}"
						>
							{badge.label}
						</span>
					{/if}
				</button>

				{#if confirmDeletePath === node.path}
					<div class="flex items-center gap-1 pr-1.5 shrink-0">
						<button
							type="button"
							onclick={(e) => handleConfirmDelete(node.path, e)}
							class="font-ui text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-scarlet)] text-white cursor-pointer"
						>
							Del
						</button>
						<button
							type="button"
							onclick={(e) => {
								e.stopPropagation();
								confirmDeletePath = null;
							}}
							class="font-ui text-[10px] px-1 py-0.5 text-[#57534E] hover:text-[#1C1917] cursor-pointer"
						>
							✕
						</button>
					</div>
				{:else}
					<button
						type="button"
						onclick={(e) => {
							e.stopPropagation();
							confirmDeletePath = node.path;
						}}
						title="Delete worksheet"
						aria-label="Delete {node.title}"
						class="opacity-0 group-hover:opacity-100 focus:opacity-100 pr-2 text-xs text-[#57534E] hover:text-[var(--accent-scarlet)] transition-opacity cursor-pointer"
					>
						×
					</button>
				{/if}
			</div>
		{/if}
	{/each}
{/snippet}

{#if preferences.sidebarOpen}
	<!-- Mobile backdrop -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		onclick={() => preferences.setSidebarOpen(false)}
		class="fixed inset-0 z-20 bg-[#1C1917]/20 md:hidden"
	></div>

	<aside
		aria-label="Worksheet Library"
		class="fixed md:sticky top-[57px] left-0 z-20 h-[calc(100vh-57px)] w-[260px] shrink-0 bg-[#FAF7F0] border-r-2 border-[#1C1917] flex flex-col"
	>
		<!-- Tab Strip (architecturally ready for Phase 3 Chats tab) -->
		<div class="px-3 pt-3 pb-2 border-b border-[#D6D0C4]">
			<div class="flex items-center justify-between gap-2 mb-2.5">
				<div class="inline-flex items-center gap-1" role="tablist">
					<button
						type="button"
						role="tab"
						aria-selected="true"
						class="font-ui text-xs font-semibold px-2.5 py-1 rounded border border-[#1C1917] bg-[#1C1917] text-[#FFFDF8]"
					>
						Worksheets
					</button>
				</div>
				<button
					type="button"
					onclick={() => preferences.setSidebarOpen(false)}
					title="Collapse sidebar"
					aria-label="Collapse sidebar"
					class="md:hidden font-ui text-xs text-[#57534E] hover:text-[#1C1917] px-1.5 py-0.5 cursor-pointer"
				>
					✕
				</button>
			</div>

			<!-- Actions: + Folder & Import .md -->
			<div class="flex items-center gap-1.5">
				<button
					type="button"
					onclick={() => (creatingFolder = !creatingFolder)}
					class="flex-1 font-ui text-xs font-semibold px-2 py-1 rounded border border-[#292524] bg-[#FFFDF8] text-[#1C1917] hover:bg-[#F3EFE4] transition-colors cursor-pointer"
				>
					+ Folder
				</button>
				<button
					type="button"
					onclick={triggerImport}
					class="flex-1 font-ui text-xs font-semibold px-2 py-1 rounded border border-[#1C1917] bg-[var(--accent-scarlet)] text-[#FFFDF8] hover:bg-[var(--accent-scarlet-hover)] transition-colors cursor-pointer"
				>
					Import .md
				</button>
				<input
					bind:this={fileInputEl}
					type="file"
					accept=".md,.markdown,text/markdown"
					onchange={handleFileSelected}
					class="hidden"
				/>
			</div>

			{#if creatingFolder}
				<form onsubmit={handleCreateFolder} class="mt-2 flex items-center gap-1.5">
					<input
						type="text"
						bind:value={newFolderName}
						placeholder="Folder name..."
						class="flex-1 min-w-0 font-ui text-xs px-2 py-1 rounded border border-[#1C1917] bg-[#FFFDF8] text-[#1C1917] focus:outline-none"
					/>
					<button
						type="submit"
						class="font-ui text-xs font-semibold px-2 py-1 rounded border border-[#1C1917] bg-[#1C1917] text-[#FFFDF8] cursor-pointer"
					>
						Add
					</button>
				</form>
			{/if}

			{#if libraryStore.selectedFolder}
				<div class="mt-1.5 font-ui text-[10px] text-[#57534E] truncate">
					Import target: <span class="font-medium text-[#1C1917]">{libraryStore.selectedFolder}</span>
				</div>
			{/if}
		</div>

		<!-- Scrollable Folder Tree -->
		<nav class="flex-1 overflow-y-auto px-2 py-2.5 space-y-1">
			{#if libraryStore.loading && libraryStore.tree.length === 0}
				<div class="px-2 py-4 font-ui text-xs text-[#57534E]">Loading library...</div>
			{:else if libraryStore.tree.length === 0}
				<div class="px-2 py-4 font-ui text-xs text-[#57534E]">
					No worksheets found. Click <strong>Import .md</strong> to add one.
				</div>
			{:else}
				{@render renderNodes(libraryStore.tree, 0)}
			{/if}

			{#if libraryStore.errorMessage}
				<div class="mt-2 px-2 py-1.5 rounded bg-[#FDE8E5] text-[11px] text-[var(--accent-scarlet)]">
					{libraryStore.errorMessage}
				</div>
			{/if}
		</nav>

		<!-- Subtle Storage Mode Footer -->
		<div
			class="px-3 py-2 border-t border-[#D6D0C4] bg-[#F3EFE4]/70 flex items-center justify-between text-[11px] text-[#57534E]"
		>
			<span class="inline-flex items-center gap-1.5 font-ui">
				<span
					class="w-1.5 h-1.5 rounded-full {libraryStore.storageMode === 'disk'
						? 'bg-[#16A34A]'
						: 'bg-[#EA580C]'}"
				></span>
				{libraryStore.storageMode === 'disk' ? 'Local Folder' : 'Browser Session'}
			</span>
			<button
				type="button"
				onclick={() => libraryStore.refreshTree()}
				title="Refresh library"
				class="font-ui text-[11px] hover:text-[#1C1917] cursor-pointer"
			>
				↻
			</button>
		</div>
	</aside>
{/if}
