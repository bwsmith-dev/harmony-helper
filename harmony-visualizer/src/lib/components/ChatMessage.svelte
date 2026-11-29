<script lang="ts">
	import SvelteMarkdown from '@humanspeak/svelte-markdown';
	import type { UIMessage } from 'ai';
	import ChordbookCard from '#lib/components/ChordbookCard.svelte';
	import { parseAssistantText } from '#lib/engine/chatParser.ts';
	import { chatStore } from '#lib/engine/chats.svelte.ts';
	import { segmentMarkdown } from '#lib/engine/music.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';
	import type { CompetencyLevel, TagSuggestion } from '#lib/types.ts';

	interface Props {
		message: UIMessage;
		isLatestAssistant?: boolean;
		isStreaming?: boolean;
		onRetry?: () => void;
		onOpenSettings?: () => void;
	}

	let {
		message,
		isLatestAssistant = false,
		isStreaming = false,
		onRetry,
		onOpenSettings
	}: Props = $props();

	let reasoningExpanded = $state(false);

	// Extract raw text & native AI SDK reasoning parts
	const extracted = $derived.by(() => {
		const nativeReasoning: string[] = [];
		const textParts: string[] = [];
		let hasStreamingReasoningPart = false;

		if (Array.isArray(message.parts)) {
			for (const part of message.parts) {
				if (!part) continue;
				if (part.type === 'reasoning' && typeof part.text === 'string') {
					if (part.text.trim()) nativeReasoning.push(part.text.trim());
					if (part.state === 'streaming') hasStreamingReasoningPart = true;
				} else if (part.type === 'text' && typeof part.text === 'string') {
					textParts.push(part.text);
				}
			}
		}

		const joinedText = textParts.join('\n');
		if (message.role === 'user') {
			return {
				reasoningText: '',
				isThinkingStreaming: false,
				visibleMarkdown: joinedText,
				tagSuggestions: [] as TagSuggestion[]
			};
		}

		const parsed = parseAssistantText(joinedText);
		const allReasoning = [...nativeReasoning, ...parsed.thinkBlocks].filter(Boolean).join('\n\n');
		return {
			reasoningText: allReasoning,
			isThinkingStreaming: isStreaming && (hasStreamingReasoningPart || parsed.isThinkingOpen),
			visibleMarkdown: parsed.visibleText,
			tagSuggestions: parsed.tagSuggestions
		};
	});

	const segments = $derived(
		message.role === 'assistant'
			? segmentMarkdown(extracted.visibleMarkdown, { streaming: isStreaming })
			: []
	);

	// Only surface tag suggestions on the latest assistant message when level differs from current profile
	const actionableSuggestions = $derived.by(() => {
		if (!isLatestAssistant || isStreaming) return [];
		return extracted.tagSuggestions.filter((s) => {
			if (chatStore.isSuggestionDismissed(message.id, s.topic)) return false;
			const current = preferences.competency[s.topic] ?? 'unseen';
			return current !== s.level;
		});
	});

	function formatLevelLabel(level: CompetencyLevel): string {
		if (level === 'confident') return 'Confident';
		if (level === 'learning') return 'Learning';
		return 'Unseen';
	}

	function handleApplySuggestion(s: TagSuggestion) {
		preferences.setTopicLevel(s.topic, s.level);
		chatStore.dismissSuggestion(message.id, s.topic);
	}

	function handleDismissSuggestion(s: TagSuggestion) {
		chatStore.dismissSuggestion(message.id, s.topic);
	}
</script>

{#if message.role === 'user'}
	<div class="flex justify-end my-4">
		<div
			class="max-w-[85%] sm:max-w-[78%] rounded-md border border-[var(--border-ink)] bg-[var(--paper-blush)] px-4 py-2.5 text-[var(--ink)] shadow-[2px_2px_0px_var(--card-shadow)]"
		>
			<div class="font-ui text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1">
				You
			</div>
			<div class="font-ui text-sm leading-relaxed whitespace-pre-wrap break-words">
				{extracted.visibleMarkdown}
			</div>
		</div>
	</div>
{:else if message.role === 'assistant'}
	<article class="my-5">
		<div class="flex items-center gap-2 mb-1.5">
			<span
				class="w-2 h-2 rounded-full bg-[var(--accent-scarlet)] {isStreaming ? 'animate-pulse' : ''}"
			></span>
			<span class="font-ui text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
				Harmony Tutor
			</span>
		</div>

		<!-- Collapsible Reasoning / Thinking Disclosure -->
		{#if extracted.reasoningText}
			<div class="mb-3 rounded border border-[var(--border-soft)] bg-[var(--card-muted)]/60 overflow-hidden">
				<button
					type="button"
					onclick={() => (reasoningExpanded = !reasoningExpanded)}
					aria-expanded={reasoningExpanded}
					class="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left font-ui text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
				>
					<span class="inline-flex items-center gap-1.5 font-medium">
						<span class="font-code text-[10px]">{reasoningExpanded ? '▾' : '▸'}</span>
						{#if extracted.isThinkingStreaming}
							<span class="inline-block w-1.5 h-1.5 rounded-full bg-[var(--accent-scarlet)] animate-pulse"></span>
							<span>Thinking…</span>
						{:else}
							<span>Thought process</span>
						{/if}
					</span>
					<span class="font-code text-[10px] opacity-70">
						{reasoningExpanded ? 'Hide' : 'Show'}
					</span>
				</button>
				{#if reasoningExpanded}
					<div
						class="px-3 py-2.5 border-t border-[var(--border-soft)] font-ui text-xs leading-relaxed text-[var(--ink-muted)] whitespace-pre-wrap max-h-64 overflow-y-auto bg-[var(--paper-bg)]/70"
					>
						{extracted.reasoningText}
					</div>
				{/if}
			</div>
		{/if}

		<!-- Interleaved Markdown Prose + Streaming Skeleton + Interactive Chordbook Cards -->
		<div class="space-y-2">
			{#each segments as seg (seg.id)}
				{#if seg.kind === 'markdown'}
					<div class="prose-editorial my-3">
						<SvelteMarkdown source={seg.content} />
					</div>
				{:else if seg.kind === 'chordbook-pending'}
					<!-- Calm, fixed-height placeholder while ```chordbook streams -->
					<div
						class="my-5 rounded-md p-5 h-[280px] flex flex-col justify-between {preferences.uiStyle ===
						'sketchy'
							? 'border-2 border-dashed border-[var(--border-soft)] bg-[var(--card-bg)]'
							: 'border-2 border-[var(--border-soft)] bg-[var(--card-bg)]'}"
						aria-live="polite"
					>
						<div class="flex items-center justify-between gap-2">
							<div class="flex items-center gap-2">
								<span class="w-2.5 h-2.5 rounded-full bg-[var(--accent-scarlet)] animate-pulse"></span>
								<span class="font-editorial text-base font-medium text-[var(--ink)]">
									Composing interactive card…
								</span>
							</div>
							<span class="font-ui text-[11px] text-[var(--ink-muted)] uppercase tracking-wider">
								Chordbook
							</span>
						</div>

						<div class="flex items-center gap-2">
							<div class="h-6 w-20 rounded bg-[var(--card-muted)] animate-pulse"></div>
							<div class="h-6 w-16 rounded bg-[var(--card-muted)] animate-pulse"></div>
							<div class="h-6 w-24 rounded bg-[var(--card-muted)] animate-pulse"></div>
						</div>

						<div
							class="h-[155px] rounded border border-[var(--border-soft)] bg-[var(--card-muted)]/70 flex items-center justify-center animate-pulse"
						>
							<span class="font-ui text-xs text-[var(--ink-muted)]">
								Preparing 2-octave keyboard…
							</span>
						</div>
					</div>
				{:else if seg.kind === 'chordbook'}
					<ChordbookCard
						index={seg.cardIndex}
						spec={seg.spec}
						cardKey={`${message.id}:${seg.cardIndex}`}
						messageId={message.id}
						chatMode={true}
					/>
				{/if}
			{/each}

			{#if isStreaming && segments.length === 0 && !extracted.reasoningText}
				<div class="flex items-center gap-2 py-2 font-ui text-xs text-[var(--ink-muted)]">
					<span class="w-2 h-2 rounded-full bg-[var(--accent-scarlet)] animate-pulse"></span>
					<span>Composing response…</span>
				</div>
			{:else if !isStreaming && segments.length === 0 && extracted.reasoningText}
				<div
					role="alert"
					class="my-2 rounded-md border border-[var(--accent-scarlet)] bg-[var(--accent-scarlet-soft)] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
				>
					<span class="font-ui text-xs text-[var(--ink)]">
						The model stopped while thinking before writing a visible reply (likely hit its reasoning budget).
					</span>
					<div class="flex items-center gap-1.5 shrink-0">
						{#if onRetry}
							<button
								type="button"
								onclick={onRetry}
								class="font-ui text-xs font-semibold px-2.5 py-1 rounded border border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] cursor-pointer"
							>
								Retry
							</button>
						{/if}
						{#if onOpenSettings}
							<button
								type="button"
								onclick={onOpenSettings}
								class="font-ui text-xs font-semibold px-2.5 py-1 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] cursor-pointer"
							>
								Switch Model
							</button>
						{/if}
					</div>
				</div>
			{/if}
		</div>

		<!-- Lightweight Competency Tag Suggestion Pills (Latest Assistant Turn Only) -->
		{#if actionableSuggestions.length > 0}
			<div class="mt-3 flex flex-wrap items-center gap-2">
				{#each actionableSuggestions as s (s.topic)}
					<div
						class="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--paper-blush)] px-3 py-1 font-ui text-xs text-[var(--ink)]"
					>
						<span>
							Mark <strong class="font-semibold">"{s.topic}"</strong> as
							<strong class="font-semibold">{formatLevelLabel(s.level)}</strong>?
						</span>
						<button
							type="button"
							onclick={() => handleApplySuggestion(s)}
							class="font-ui text-[11px] font-semibold px-2 py-0.5 rounded-full border border-[var(--match-fg)] bg-[var(--match-bg)] text-[var(--match-fg)] hover:opacity-90 cursor-pointer"
						>
							Apply
						</button>
						<button
							type="button"
							onclick={() => handleDismissSuggestion(s)}
							aria-label="Dismiss suggestion for {s.topic}"
							class="font-ui text-xs px-1 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
						>
							×
						</button>
					</div>
				{/each}
			</div>
		{/if}
	</article>
{/if}
