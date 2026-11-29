<script lang="ts">
	import { CHORDBOOK_SPEC } from '#lib/chordbookSpec.ts';
	import { chatStore } from '#lib/engine/chats.svelte.ts';
	import { libraryStore } from '#lib/engine/library.svelte.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';
	import type { LibraryFileNode, LibraryNode, SavedChatSummary } from '#lib/types.ts';

	let fileInputEl = $state<HTMLInputElement | null>(null);
	let creatingFolder = $state(false);
	let newFolderName = $state('');
	let confirmDeletePath = $state<string | null>(null);
	let confirmDeleteChatId = $state<string | null>(null);
	let copiedSpec = $state(false);

	const activeTab = $derived(preferences.activeWorkspace === 'chat' ? 'chats' : 'worksheets');

	function switchTab(tab: 'worksheets' | 'chats') {
		confirmDeletePath = null;
		confirmDeleteChatId = null;
		preferences.setActiveWorkspace(tab === 'chats' ? 'chat' : 'worksheet');
	}

	function triggerImport() {
		fileInputEl?.click();
	}

	async function handleFileSelected(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		await libraryStore.importMarkdownFile(file);
		preferences.setActiveWorkspace('worksheet');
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
		libraryStore.recentlyCompiledPath = null;
		await libraryStore.openWorksheet(file.path);
		preferences.setActiveWorkspace('worksheet');
		if (typeof window !== 'undefined' && window.innerWidth < 900) {
			preferences.setSidebarOpen(false);
		}
	}

	async function handleConfirmDeleteWorksheet(relPath: string, e: MouseEvent) {
		e.stopPropagation();
		confirmDeletePath = null;
		await libraryStore.deleteWorksheet(relPath);
	}

	function handleNewChat() {
		confirmDeleteChatId = null;
		chatStore.createNewChat();
		if (typeof window !== 'undefined' && window.innerWidth < 900) {
			preferences.setSidebarOpen(false);
		}
	}

	async function handleOpenChat(chat: SavedChatSummary) {
		confirmDeleteChatId = null;
		await chatStore.openChat(chat.id);
		if (typeof window !== 'undefined' && window.innerWidth < 900) {
			preferences.setSidebarOpen(false);
		}
	}

	async function handleConfirmDeleteChat(id: string, e: MouseEvent) {
		e.stopPropagation();
		confirmDeleteChatId = null;
		await chatStore.deleteChat(id);
	}

	async function handleCopyDslSpec() {
		try {
			await navigator.clipboard.writeText(CHORDBOOK_SPEC);
			copiedSpec = true;
			setTimeout(() => {
				copiedSpec = false;
			}, 1800);
		} catch {
			// Ignore clipboard failures
		}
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

	function formatRelativeTime(iso: string): string {
		const ms = Date.now() - Date.parse(iso);
		if (!Number.isFinite(ms) || ms < 0) return 'just now';
		const mins = Math.floor(ms / 60_000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins}m ago`;
		const hrs = Math.floor(mins / 60);
		if (hrs < 24) return `${hrs}h ago`;
		const days = Math.floor(hrs / 24);
		if (days < 7) return `${days}d ago`;
		return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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
						? 'bg-[var(--paper-blush)] text-[var(--ink)]'
						: 'text-[var(--ink-muted)] hover:bg-[var(--card-muted)] hover:text-[var(--ink)]'}"
					style="padding-left: {8 + depth * 12}px"
				>
					<span class="flex items-center gap-1.5 min-w-0 truncate">
						<span class="font-code text-[10px] w-3 text-center text-[var(--ink-muted)]">
							{isExpanded ? '▾' : '▸'}
						</span>
						<span class="truncate">{node.name}</span>
					</span>
					<span class="font-code text-[10px] text-[var(--ink-muted)] shrink-0">
						{node.children.length}
					</span>
				</button>

				{#if isExpanded}
					<div class="mt-0.5 space-y-0.5">
						{#if node.children.length === 0}
							<div
								class="font-ui text-[11px] italic text-[var(--ink-muted)]/75 py-1"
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
			{@const isCurrent =
				preferences.activeWorkspace === 'worksheet' && libraryStore.activePath === node.path}
			{@const isNewlyCompiled = libraryStore.recentlyCompiledPath === node.path}
			{@const badge = getProgressBadge(node.path)}
			<div
				class="group relative flex items-center justify-between gap-1 rounded transition-colors {isCurrent
					? 'bg-[var(--card-bg)] border border-[var(--border-ink)] shadow-[2px_2px_0px_var(--card-shadow)]'
					: 'hover:bg-[var(--card-muted)] border border-transparent'}"
				style="margin-left: {depth * 10}px"
			>
				<button
					type="button"
					onclick={() => handleOpenFile(node)}
					class="flex-1 min-w-0 flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-left cursor-pointer"
				>
					<span
						class="font-ui text-xs truncate {isCurrent
							? 'font-semibold text-[var(--ink)]'
							: 'text-[var(--ink)]/90'}"
						title={node.title}
					>
						{node.title}
					</span>

					<span class="flex items-center gap-1 shrink-0">
						{#if isNewlyCompiled}
							<span
								class="font-ui text-[9px] font-semibold uppercase tracking-wide px-1 py-0.25 rounded bg-[var(--accent-scarlet-soft)] text-[var(--accent-scarlet)] border border-[var(--accent-scarlet)]/40"
							>
								New
							</span>
						{/if}
						{#if badge}
							<span
								class="font-code text-[10px] font-semibold px-1.5 py-0.25 rounded {badge.done
									? 'bg-[var(--match-bg)] text-[var(--match-fg)] border border-[var(--match-fg)]/40'
									: 'bg-[var(--card-muted)] text-[var(--ink-muted)] border border-[var(--border-soft)]'}"
							>
								{badge.label}
							</span>
						{/if}
					</span>
				</button>

				{#if confirmDeletePath === node.path}
					<div class="flex items-center gap-1 pr-1.5 shrink-0">
						<button
							type="button"
							onclick={(e) => handleConfirmDeleteWorksheet(node.path, e)}
							class="font-ui text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] cursor-pointer"
						>
							Del
						</button>
						<button
							type="button"
							onclick={(e) => {
								e.stopPropagation();
								confirmDeletePath = null;
							}}
							class="font-ui text-[10px] px-1 py-0.5 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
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
						class="opacity-0 group-hover:opacity-100 focus:opacity-100 pr-2 text-xs text-[var(--ink-muted)] hover:text-[var(--accent-scarlet)] transition-opacity cursor-pointer"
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
		class="fixed inset-0 z-[24] bg-black/30 md:hidden"
	></div>

	<aside
		aria-label="Library Sidebar"
		class="fixed md:sticky top-[var(--topbar-height,57px)] left-0 z-[25] h-[calc(100dvh-var(--topbar-height,57px))] w-[268px] shrink-0 bg-[var(--paper-bg)] border-r-2 border-[var(--border-ink)] flex flex-col"
	>
		<!-- Two-Tab Header: Worksheets | Chats -->
		<div class="px-3 pt-3 pb-2.5 border-b border-[var(--border-soft)]">
			<div class="flex items-center justify-between gap-2 mb-2.5">
				<div
					class="grid grid-cols-2 flex-1 rounded border border-[var(--border-ink)] overflow-hidden bg-[var(--card-muted)]"
					role="tablist"
				>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === 'worksheets'}
						onclick={() => switchTab('worksheets')}
						class="relative font-ui text-xs font-semibold px-2.5 py-1.5 transition-colors cursor-pointer {activeTab ===
						'worksheets'
							? 'bg-[var(--ink)] text-[var(--ink-inverse)]'
							: 'text-[var(--ink)] hover:bg-[var(--paper-blush)]'}"
					>
						Worksheets
						{#if libraryStore.recentlyCompiledPath && activeTab !== 'worksheets'}
							<span
								class="inline-block w-1.5 h-1.5 rounded-full bg-[var(--accent-scarlet)] ml-1 align-middle"
								title="New compiled worksheet"
							></span>
						{/if}
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === 'chats'}
						onclick={() => switchTab('chats')}
						class="font-ui text-xs font-semibold px-2.5 py-1.5 border-l border-[var(--border-ink)] transition-colors cursor-pointer {activeTab ===
						'chats'
							? 'bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)]'
							: 'text-[var(--ink)] hover:bg-[var(--paper-blush)]'}"
					>
						Chats{#if chatStore.summaries.length > 0}
							<span class="ml-1 opacity-75 font-code text-[10px]">({chatStore.summaries.length})</span>
						{/if}
					</button>
				</div>
				<button
					type="button"
					onclick={() => preferences.setSidebarOpen(false)}
					title="Collapse sidebar"
					aria-label="Collapse sidebar"
					class="md:hidden font-ui text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] px-1.5 py-0.5 cursor-pointer"
				>
					✕
				</button>
			</div>

			{#if activeTab === 'worksheets'}
				<!-- Worksheet Actions: + Folder & Import .md -->
				<div class="flex items-center gap-1.5">
					<button
						type="button"
						onclick={() => (creatingFolder = !creatingFolder)}
						class="flex-1 font-ui text-xs font-semibold px-2 py-1 rounded border border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] transition-colors cursor-pointer"
					>
						+ Folder
					</button>
					<button
						type="button"
						onclick={triggerImport}
						class="flex-1 font-ui text-xs font-semibold px-2 py-1 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] transition-colors cursor-pointer"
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
							class="flex-1 min-w-0 font-ui text-xs px-2 py-1 rounded border border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] focus:outline-none"
						/>
						<button
							type="submit"
							class="font-ui text-xs font-semibold px-2 py-1 rounded border border-[var(--border-ink)] bg-[var(--ink)] text-[var(--ink-inverse)] cursor-pointer"
						>
							Add
						</button>
					</form>
				{/if}

				{#if libraryStore.selectedFolder}
					<div class="mt-1.5 font-ui text-[10px] text-[var(--ink-muted)] truncate">
						Import target: <span class="font-medium text-[var(--ink)]">{libraryStore.selectedFolder}</span>
					</div>
				{/if}
			{:else}
				<!-- Chats Actions: + New Chat -->
				<button
					type="button"
					onclick={handleNewChat}
					class="w-full font-ui text-xs font-semibold px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] transition-colors cursor-pointer"
				>
					+ New Chat
				</button>
			{/if}
		</div>

		<!-- Scrollable Content List -->
		<nav class="flex-1 overflow-y-auto px-2 py-2.5 space-y-1">
			{#if activeTab === 'worksheets'}
				{#if libraryStore.loading && libraryStore.tree.length === 0}
					<div class="px-2 py-4 font-ui text-xs text-[var(--ink-muted)]">Loading library…</div>
				{:else if libraryStore.tree.length === 0}
					<div class="px-2 py-4 font-ui text-xs text-[var(--ink-muted)]">
						No worksheets found. Click <strong>Import .md</strong> to add one.
					</div>
				{:else}
					{@render renderNodes(libraryStore.tree, 0)}
				{/if}

				{#if libraryStore.errorMessage}
					<div class="mt-2 px-2 py-1.5 rounded bg-[var(--accent-scarlet-soft)] text-[11px] text-[var(--accent-scarlet)]">
						{libraryStore.errorMessage}
					</div>
				{/if}
			{:else}
				{#if chatStore.loading && chatStore.summaries.length === 0}
					<div class="px-2 py-4 font-ui text-xs text-[var(--ink-muted)]">Loading saved chats…</div>
				{:else if chatStore.summaries.length === 0}
					<div class="px-2.5 py-5 text-center space-y-1.5">
						<p class="font-editorial text-sm text-[var(--ink)]">No saved chats yet</p>
						<p class="font-ui text-[11px] text-[var(--ink-muted)] leading-relaxed">
							Start a tutor conversation to practice harmony interactively and compile lessons into worksheets.
						</p>
					</div>
				{:else}
					<div class="space-y-1">
						{#each chatStore.summaries as chat (chat.id)}
							{@const isCurrent =
								preferences.activeWorkspace === 'chat' && chatStore.activeChatId === chat.id}
							<div
								class="group relative flex items-start justify-between gap-1 rounded transition-colors {isCurrent
									? 'bg-[var(--card-bg)] border border-[var(--border-ink)] shadow-[2px_2px_0px_var(--card-shadow)]'
									: 'hover:bg-[var(--card-muted)] border border-transparent'}"
							>
								<button
									type="button"
									onclick={() => handleOpenChat(chat)}
									class="flex-1 min-w-0 px-2.5 py-2 text-left cursor-pointer"
								>
									<div
										class="font-ui text-xs truncate {isCurrent
											? 'font-semibold text-[var(--ink)]'
											: 'text-[var(--ink)]/90'}"
										title={chat.title}
									>
										{chat.title}
									</div>
									<div class="mt-0.5 flex flex-wrap items-center gap-1.5 font-ui text-[10px] text-[var(--ink-muted)]">
										<span class="font-code">{chat.messageCount} msgs</span>
										<span>·</span>
										<span>{formatRelativeTime(chat.updatedAt)}</span>
										{#if chat.compiledWorksheetPath}
											<span
												class="px-1 py-0.25 rounded bg-[var(--match-bg)] text-[var(--match-fg)] border border-[var(--match-fg)]/35 font-semibold"
												title="Compiled to {chat.compiledWorksheetPath}"
											>
												Worksheet saved
											</span>
										{/if}
									</div>
								</button>

								{#if confirmDeleteChatId === chat.id}
									<div class="flex items-center gap-1 pr-1.5 pt-2 shrink-0">
										<button
											type="button"
											onclick={(e) => handleConfirmDeleteChat(chat.id, e)}
											class="font-ui text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] cursor-pointer"
										>
											Del
										</button>
										<button
											type="button"
											onclick={(e) => {
												e.stopPropagation();
												confirmDeleteChatId = null;
											}}
											class="font-ui text-[10px] px-1 py-0.5 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
										>
											✕
										</button>
									</div>
								{:else}
									<button
										type="button"
										onclick={(e) => {
											e.stopPropagation();
											confirmDeleteChatId = chat.id;
										}}
										title="Delete chat"
										aria-label="Delete {chat.title}"
										class="opacity-0 group-hover:opacity-100 focus:opacity-100 pr-2 pt-2 text-xs text-[var(--ink-muted)] hover:text-[var(--accent-scarlet)] transition-opacity cursor-pointer"
									>
										×
									</button>
								{/if}
							</div>
						{/each}
					</div>
				{/if}

				{#if chatStore.errorMessage}
					<div class="mt-2 px-2 py-1.5 rounded bg-[var(--accent-scarlet-soft)] text-[11px] text-[var(--accent-scarlet)]">
						{chatStore.errorMessage}
					</div>
				{/if}
			{/if}
		</nav>

		<!-- Storage Mode & Copy DSL Spec Footer -->
		<div
			class="px-3 py-2 border-t border-[var(--border-soft)] bg-[var(--card-muted)]/70 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]"
		>
			<span class="inline-flex items-center gap-1.5 font-ui truncate">
				<span
					class="w-1.5 h-1.5 rounded-full shrink-0 {(activeTab === 'chats'
						? chatStore.storageMode
						: libraryStore.storageMode) === 'disk'
						? 'bg-[#16A34A]'
						: 'bg-[#EA580C]'}"
				></span>
				{(activeTab === 'chats' ? chatStore.storageMode : libraryStore.storageMode) === 'disk'
					? 'Local Folder'
					: 'Browser Session'}
			</span>
			<div class="flex items-center gap-1.5 shrink-0">
				<button
					type="button"
					onclick={handleCopyDslSpec}
					title="Copy CHORDBOOK_SPEC.md to clipboard for any external LLM"
					class="font-ui text-[10px] font-semibold px-1.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--card-bg)] text-[var(--ink-muted)] hover:border-[var(--border-ink)] hover:text-[var(--ink)] transition-colors cursor-pointer"
				>
					{copiedSpec ? 'Copied!' : 'Copy DSL Spec'}
				</button>
				<button
					type="button"
					onclick={() =>
						activeTab === 'chats' ? chatStore.refreshList() : libraryStore.refreshTree()}
					title="Refresh list"
					class="font-ui text-[11px] hover:text-[var(--ink)] cursor-pointer"
				>
					↻
				</button>
			</div>
		</div>
	</aside>
{/if}
