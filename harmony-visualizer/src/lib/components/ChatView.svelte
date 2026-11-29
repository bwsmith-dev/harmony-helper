<script lang="ts">
	import { Chat } from '@ai-sdk/svelte';
	import { DefaultChatTransport, type UIMessage } from 'ai';
	import { untrack } from 'svelte';
	import AISettingsModal from '#lib/components/AISettingsModal.svelte';
	import ChatMessage from '#lib/components/ChatMessage.svelte';
	import CompetencyDrawer from '#lib/components/CompetencyDrawer.svelte';
	import CompileModal from '#lib/components/CompileModal.svelte';
	import OpenRouterUsageBadge from '#lib/components/OpenRouterUsageBadge.svelte';
	import { aiUsageStore } from '#lib/engine/aiUsage.svelte.ts';
	import { chatStore } from '#lib/engine/chats.svelte.ts';
	import { midiStore } from '#lib/engine/midi.svelte.ts';
	import { formatChordLabel } from '#lib/engine/music.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';

	const STARTER_PROMPTS = [
		'Teach me smooth ii–V–I voice leading in C major with a playable exercise.',
		'Quiz my ear on resolving a dominant 7th chord with a blind cadence card.',
		'Introduce modal interchange from C minor into C major, then give me a free-play sandbox.'
	];

	let draftInput = $state('');
	let settingsOpen = $state(false);
	let competencyOpen = $state(false);
	let compileOpen = $state(false);
	let editingTitle = $state(false);
	let titleDraft = $state('');
	let pendingFreePlaySummary: string | undefined = undefined;
	let scrollAnchorEl = $state<HTMLElement | null>(null);

	function createChatInstance(): Chat<UIMessage> {
		return new Chat<UIMessage>({
			id: chatStore.activeChatId,
			messages: (chatStore.activeMessages as UIMessage[]) ?? [],
			transport: new DefaultChatTransport({
				api: '/api/chat',
				prepareSendMessagesRequest: ({ messages, body }) => ({
					body: {
						...(body ?? {}),
						messages,
						provider: preferences.activeAIProfile,
						competencyProfile: preferences.competency,
						...(pendingFreePlaySummary ? { freePlaySummary: pendingFreePlaySummary } : {})
					}
				})
			}),
			onFinish: ({ message, messages, isError }) => {
				pendingFreePlaySummary = undefined;
				if (!isError && message.role === 'assistant') {
					chatStore.setLatestAssistantMessageId(message.id);
					void chatStore.saveActiveChat(messages);
					if (preferences.autoAdvance) {
						requestAnimationFrame(() => {
							chatStore.focusFirstCardOfMessage(message.id);
						});
					}
				} else if (messages.length > 0) {
					void chatStore.saveActiveChat(messages);
				}
				aiUsageStore.scheduleRefresh(600);
			}
		});
	}

	let syncedNonce = chatStore.sessionNonce;
	let chat = $state<Chat<UIMessage>>(createChatInstance());

	// Recreate Chat instance cleanly when user switches saved chats or clicks "+ New Chat"
	$effect(() => {
		const nonce = chatStore.sessionNonce;
		if (nonce !== syncedNonce) {
			syncedNonce = nonce;
			untrack(() => {
				void chat.stop();
				chat = createChatInstance();
			});
		}
	});

	// Refresh OpenRouter usage badge when ChatView mounts or active profile credentials change
	$effect(() => {
		const prof = preferences.activeAIProfile;
		const _deps = [prof.id, prof.kind, prof.baseURL, prof.apiKey, preferences.hasServerKey];
		void _deps;
		untrack(() => {
			void aiUsageStore.refresh(prof);
		});
	});

	// Debounced (400ms) free-play chord trail capture on active `mode: free` card in latest turn
	$effect(() => {
		const enabled = preferences.captureFreePlay;
		const freeActive = chatStore.isLatestTurnFreePlayActive;
		const pcCount = midiStore.distinctLivePitchClassCount;
		const detected = midiStore.detectedChord;

		if (!enabled || !freeActive || pcCount < 3 || !detected || detected === '—' || detected.includes('·')) {
			return;
		}

		const timer = setTimeout(() => {
			chatStore.appendFreePlayChord(detected);
		}, 400);

		return () => clearTimeout(timer);
	});

	const isBusy = $derived(chat.status === 'submitted' || chat.status === 'streaming');

	const latestAssistantId = $derived.by(() => {
		for (let i = chat.messages.length - 1; i >= 0; i--) {
			if (chat.messages[i].role === 'assistant') {
				return chat.messages[i].id;
			}
		}
		return null;
	});

	const errorText = $derived.by(() => {
		if (!chat.error) return null;
		const raw = chat.error.message || 'The AI request failed.';
		try {
			const parsed = JSON.parse(raw) as { error?: string; message?: string };
			return parsed.error || parsed.message || raw;
		} catch {
			return raw;
		}
	});

	function scrollToBottom() {
		requestAnimationFrame(() => {
			scrollAnchorEl?.scrollIntoView({ behavior: 'smooth', block: 'end' });
		});
	}

	async function sendUserMessage(text: string) {
		const trimmed = text.trim();
		if (!trimmed || isBusy) return;

		const stagedSummary = chatStore.buildStagedSummaryText();
		const freePlay =
			preferences.captureFreePlay && chatStore.freePlayTrail.length > 0
				? chatStore.freePlayTrail.join(' → ')
				: undefined;

		let finalText = trimmed;
		if (stagedSummary) {
			finalText = `[Exercise update: ${stagedSummary}]\n\n${trimmed}`;
		}

		pendingFreePlaySummary = freePlay;
		chatStore.clearStagedTurnContext();
		chat.clearError();
		draftInput = '';
		scrollToBottom();

		await chat.sendMessage({ text: finalText });
	}

	async function handleContinue() {
		if (isBusy) return;
		const stagedSummary = chatStore.buildStagedSummaryText();
		if (!stagedSummary) return;

		const freePlay =
			preferences.captureFreePlay && chatStore.freePlayTrail.length > 0
				? chatStore.freePlayTrail.join(' → ')
				: undefined;

		const messageText = `I just finished practicing: ${stagedSummary}. Please give brief feedback and guide me to the next step.`;
		pendingFreePlaySummary = freePlay;
		chatStore.clearStagedTurnContext();
		chat.clearError();
		scrollToBottom();

		await chat.sendMessage({ text: messageText });
	}

	function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		void sendUserMessage(draftInput);
	}

	function handleTextareaKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			void sendUserMessage(draftInput);
		}
	}

	function handleRetry() {
		chat.clearError();
		void chat.regenerate();
	}

	function handleProviderChange(e: Event) {
		const id = (e.currentTarget as HTMLSelectElement).value;
		preferences.selectAIProfile(id);
	}

	function startTitleEdit() {
		titleDraft = chatStore.activeTitle;
		editingTitle = true;
	}

	function commitTitleEdit() {
		if (titleDraft.trim()) {
			chatStore.setActiveTitle(titleDraft.trim());
		}
		editingTitle = false;
	}
</script>

<div class="flex flex-col min-h-[calc(100dvh-var(--topbar-height,57px))]">
	<!-- Chat Sub-Header: Title, 1-Click Provider Switch, Knowledge Pill, Save as Worksheet -->
	<div
		class="sticky top-[var(--topbar-height,57px)] z-[22] border-b border-[var(--border-soft)] bg-[var(--paper-bg)]/95 backdrop-blur-sm px-4 sm:px-6 py-2.5"
	>
		<div class="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-2">
			<!-- Editable Chat Title -->
			<div class="flex items-center gap-2 min-w-0 flex-1">
				{#if editingTitle}
					<form
						onsubmit={(e) => {
							e.preventDefault();
							commitTitleEdit();
						}}
						class="flex items-center gap-1.5 flex-1 max-w-xs"
					>
						<input
							type="text"
							bind:value={titleDraft}
							onblur={commitTitleEdit}
							class="flex-1 min-w-0 font-editorial text-base font-semibold px-2 py-0.5 rounded border border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] focus:outline-none"
						/>
					</form>
				{:else}
					<button
						type="button"
						onclick={startTitleEdit}
						title="Click to rename chat"
						class="font-editorial text-base sm:text-lg font-semibold text-[var(--ink)] truncate hover:underline cursor-pointer text-left"
					>
						{chatStore.activeTitle}
					</button>
				{/if}
			</div>

			<!-- Controls: Provider Quick-Switch + Settings + Knowledge + Save as Worksheet -->
			<div class="flex flex-wrap items-center gap-1.5 shrink-0">
				<!-- 1-Click Provider Quick-Switch -->
				<div class="inline-flex items-center">
					<select
						aria-label="Active AI Provider Profile"
						value={preferences.activeAIProfileId}
						onchange={handleProviderChange}
						class="font-ui text-xs bg-[var(--card-bg)] border border-[var(--border-ink)] rounded-l px-2 py-1 text-[var(--ink)] max-w-[160px] truncate cursor-pointer"
					>
						{#each preferences.aiProfiles as prof (prof.id)}
							<option value={prof.id}>{prof.label}</option>
						{/each}
					</select>
					<button
						type="button"
						onclick={() => (settingsOpen = true)}
						title="AI Provider Settings & Copy DSL Spec"
						aria-label="Open AI Provider Settings"
						class="font-ui text-xs px-2 py-1 rounded-r border border-l-0 border-[var(--border-ink)] bg-[var(--card-muted)] text-[var(--ink)] hover:bg-[var(--paper-blush)] transition-colors cursor-pointer"
					>
						⚙
					</button>
				</div>

				<!-- OpenRouter Usage Monitor Pill + Popover -->
				<OpenRouterUsageBadge />

				<!-- Knowledge Profile Drawer Trigger -->
				<button
					type="button"
					onclick={() => (competencyOpen = true)}
					title="Open Knowledge Profile"
					class="font-ui text-xs font-semibold px-2.5 py-1 rounded-full border border-[var(--border-ink)] bg-[var(--paper-blush)] text-[var(--ink)] hover:bg-[var(--card-muted)] transition-colors cursor-pointer"
				>
					Knowledge
					<span class="ml-1 font-normal text-[var(--ink-muted)]">
						· {preferences.competencyCounts.confident} Confident · {preferences.competencyCounts.learning} Learning
					</span>
				</button>

				<!-- Save as Worksheet (Compiler) -->
				<button
					type="button"
					onclick={() => (compileOpen = true)}
					disabled={chat.messages.length === 0 || isBusy}
					title="Distill this conversation into a validated .md worksheet"
					class="font-ui text-xs font-semibold px-2.5 py-1 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] disabled:opacity-40 transition-colors cursor-pointer"
				>
					Save as Worksheet
				</button>
			</div>
		</div>
	</div>

	<!-- Message Stream -->
	<main class="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-6">
		{#if chat.messages.length === 0}
			<div
				class="my-8 rounded-md border-2 border-[var(--border-ink)] bg-[var(--card-bg)] p-6 sm:p-8 shadow-[4px_4px_0px_var(--card-shadow)]"
			>
				<h2 class="font-editorial text-2xl font-semibold text-[var(--ink)] mb-2">
					Interactive Harmony Tutor
				</h2>
				<p class="font-editorial text-base text-[var(--ink-muted)] mb-5 leading-relaxed">
					Ask for any progression, voice-leading drill, or ear-training challenge. Your tutor replies with playable two-octave piano cards right inside the thread—and you can compile any session into a permanent worksheet.
				</p>

				<div class="space-y-2 mb-5">
					<div class="font-ui text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
						Try a starter prompt
					</div>
					<div class="grid grid-cols-1 gap-2">
						{#each STARTER_PROMPTS as prompt}
							<button
								type="button"
								onclick={() => sendUserMessage(prompt)}
								class="text-left font-ui text-xs sm:text-sm px-3.5 py-2.5 rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink)] hover:border-[var(--border-ink)] hover:bg-[var(--paper-blush)] transition-colors cursor-pointer"
							>
								“{prompt}”
							</button>
						{/each}
					</div>
				</div>

				<div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-soft)] font-ui text-xs text-[var(--ink-muted)]">
					<span>
						Active model: <strong class="font-code text-[var(--ink)]">{preferences.activeAIProfile.model}</strong> ({preferences.activeAIProfile.label})
					</span>
					<button
						type="button"
						onclick={() => (settingsOpen = true)}
						class="font-semibold text-[var(--accent-scarlet)] hover:underline cursor-pointer"
					>
						Configure API key / Local server →
					</button>
				</div>
			</div>
		{:else}
			<div class="space-y-1">
				{#each chat.messages as msg, idx (msg.id)}
					{@const isLastMsg = idx === chat.messages.length - 1}
					<ChatMessage
						message={msg}
						isLatestAssistant={msg.id === latestAssistantId}
						isStreaming={isBusy && isLastMsg && msg.role === 'assistant'}
						onRetry={msg.id === latestAssistantId ? handleRetry : undefined}
						onOpenSettings={msg.id === latestAssistantId ? () => (settingsOpen = true) : undefined}
					/>
				{/each}
			</div>
		{/if}

		<!-- Graceful Inline Error Recovery Banner (§5.3) -->
		{#if errorText}
			<div
				role="alert"
				class="my-4 rounded-md border-2 border-[var(--accent-scarlet)] bg-[var(--accent-scarlet-soft)] p-3.5 flex flex-wrap items-center justify-between gap-3"
			>
				<div class="min-w-0 flex-1">
					<div class="font-ui text-xs font-semibold text-[var(--accent-scarlet)] mb-0.5">
						Provider Request Failed
					</div>
					<div class="font-ui text-xs text-[var(--ink)] break-words">
						{errorText}
					</div>
				</div>
				<div class="flex items-center gap-2 shrink-0">
					<button
						type="button"
						onclick={handleRetry}
						class="font-ui text-xs font-semibold px-2.5 py-1 rounded border border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] cursor-pointer"
					>
						Retry
					</button>
					<button
						type="button"
						onclick={() => (settingsOpen = true)}
						class="font-ui text-xs font-semibold px-2.5 py-1 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] cursor-pointer"
					>
						Switch Provider
					</button>
				</div>
			</div>
		{/if}

		<div bind:this={scrollAnchorEl} class="h-4"></div>
	</main>

	<!-- Sticky Bottom Area: Latest-Turn Staged Continue Bar + Composer -->
	<div
		class="sticky bottom-0 z-20 border-t-2 border-[var(--border-ink)] bg-[var(--card-bg)]/95 backdrop-blur-sm px-4 sm:px-6 py-3"
	>
		<div class="max-w-3xl mx-auto space-y-2.5">
			<!-- Staged Context Bar (Latest Turn Completed/Skipped Cards + Free-Play Chord Trail + Manual Continue) -->
			{#if chatStore.hasStagedContext && !isBusy}
				<div
					class="rounded-md border border-[var(--border-ink)] bg-[var(--paper-blush)] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
				>
					<div class="flex flex-wrap items-center gap-1.5 min-w-0">
						{#each chatStore.stagedEventsList as ev (ev.cardKey)}
							<span
								class="font-ui text-xs font-semibold px-2 py-0.5 rounded border {ev.status === 'completed'
									? 'border-[var(--match-fg)] bg-[var(--match-bg)] text-[var(--match-fg)]'
									: 'border-[var(--border-soft)] bg-[var(--card-muted)] text-[var(--ink-muted)]'}"
							>
								{#if ev.status === 'completed'}
									✓ {ev.title} ({ev.hintsUsed} {ev.hintsUsed === 1 ? 'hint' : 'hints'})
								{:else}
									↷ Skipped: {ev.title}
								{/if}
							</span>
						{/each}

						{#if preferences.captureFreePlay && chatStore.freePlayTrail.length > 0}
							<span
								class="inline-flex items-center gap-1.5 font-chord text-xs font-semibold px-2.5 py-0.5 rounded border border-[var(--live-fg)]/50 bg-[var(--live-bg)] text-[var(--live-fg)]"
							>
								<span>
									Played: {chatStore.freePlayTrail.map(formatChordLabel).join(' → ')}
								</span>
								<button
									type="button"
									onclick={() => chatStore.clearFreePlayTrail()}
									title="Clear captured free-play trail"
									aria-label="Clear captured free-play trail"
									class="ml-0.5 hover:opacity-75 cursor-pointer"
								>
									×
								</button>
							</span>
						{/if}
					</div>

					<button
						type="button"
						onclick={handleContinue}
						class="font-ui text-xs font-semibold px-3.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] transition-colors cursor-pointer shrink-0"
					>
						Continue →
					</button>
				</div>
			{/if}

			<!-- Message Composer -->
			<form onsubmit={handleSubmit} class="space-y-2">
				<div class="flex items-end gap-2">
					<textarea
						rows="2"
						bind:value={draftInput}
						onkeydown={handleTextareaKeydown}
						placeholder="Ask your harmony tutor a question, request a progression, or reflect on what you played…"
						class="flex-1 min-w-0 font-ui text-sm px-3 py-2 rounded-md border-2 border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] placeholder:text-[var(--ink-muted)]/75 resize-none focus:outline-none"
					></textarea>

					{#if isBusy}
						<button
							type="button"
							onclick={() => chat.stop()}
							class="font-ui text-xs font-semibold px-4 py-2.5 rounded-md border-2 border-[var(--border-ink)] bg-[var(--card-muted)] text-[var(--ink)] hover:bg-[var(--paper-blush)] cursor-pointer shrink-0"
						>
							■ Stop
						</button>
					{:else}
						<button
							type="submit"
							disabled={!draftInput.trim()}
							class="font-ui text-xs font-semibold px-4 py-2.5 rounded-md border-2 border-[var(--border-ink)] bg-[var(--ink)] text-[var(--ink-inverse)] hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0"
						>
							Send
						</button>
					{/if}
				</div>

				<!-- Composer Footer: Free-Play Capture Toggle + Keyboard Hint -->
				<div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-ui text-[var(--ink-muted)]">
					<div class="flex items-center gap-2">
						<button
							type="button"
							onclick={() => preferences.toggleCaptureFreePlay()}
							aria-pressed={preferences.captureFreePlay}
							title="Automatically capture stable chords (400ms, 3+ notes) when playing on a free-play sandbox card in the latest turn"
							class="font-ui text-[11px] font-semibold px-2 py-0.5 rounded border transition-colors cursor-pointer {preferences.captureFreePlay
								? 'border-[var(--live-fg)]/60 bg-[var(--live-bg)] text-[var(--live-fg)]'
								: 'border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink-muted)]'}"
						>
							Capture free-play: {preferences.captureFreePlay ? 'ON' : 'OFF'}
						</button>
						{#if chatStore.isLatestTurnFreePlayActive && preferences.captureFreePlay}
							<span class="text-[var(--live-fg)]">Listening on sandbox card…</span>
						{/if}
					</div>
					<span class="hidden sm:inline">Enter to send · Shift+Enter for newline</span>
				</div>
			</form>
		</div>
	</div>
</div>

<AISettingsModal open={settingsOpen} onClose={() => (settingsOpen = false)} />
<CompetencyDrawer open={competencyOpen} onClose={() => (competencyOpen = false)} />
<CompileModal open={compileOpen} messages={chat.messages} onClose={() => (compileOpen = false)} />
