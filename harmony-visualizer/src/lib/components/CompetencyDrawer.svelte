<script lang="ts">
	import {
		DEFAULT_COMPETENCY_TOPICS,
		preferences
	} from '#lib/engine/preferences.svelte.ts';
	import type { CompetencyLevel } from '#lib/types.ts';

	interface Props {
		open: boolean;
		onClose: () => void;
	}

	let { open, onClose }: Props = $props();
	let customTopic = $state('');

	const defaultTopicSet = new Set<string>(DEFAULT_COMPETENCY_TOPICS);
	const topicEntries = $derived(Object.entries(preferences.competency));

	function handleAddTopic(e: SubmitEvent) {
		e.preventDefault();
		if (!customTopic.trim()) return;
		preferences.addCustomTopic(customTopic);
		customTopic = '';
	}

	function levelBadge(level: CompetencyLevel): { label: string; classes: string } {
		if (level === 'confident') {
			return {
				label: 'Confident',
				classes:
					'border-[var(--match-fg)] bg-[var(--match-bg)] text-[var(--match-fg)]'
			};
		}
		if (level === 'learning') {
			return {
				label: 'Learning',
				classes:
					'border-[var(--target-fg)] bg-[var(--target-bg)] text-[var(--target-fg)]'
			};
		}
		return {
			label: 'Unseen',
			classes:
				'border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink-muted)]'
		};
	}

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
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
		onclick={onClose}
		class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex justify-end"
	>
		<div
			onclick={(e) => e.stopPropagation()}
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			aria-label="Knowledge Profile"
			class="w-full max-w-md h-full bg-[var(--card-bg)] border-l-2 border-[var(--border-ink)] text-[var(--ink)] flex flex-col shadow-xl"
		>
			<div class="px-5 py-4 border-b border-[var(--border-soft)] flex items-start justify-between gap-3">
				<div>
					<h2 class="font-editorial text-xl font-semibold text-[var(--ink)]">
						Knowledge Profile
					</h2>
					<p class="font-ui text-xs text-[var(--ink-muted)] mt-0.5">
						Click any topic to cycle <strong>Unseen → Learning → Confident</strong>. Sent to your tutor so lessons match your current level.
					</p>
				</div>
				<button
					type="button"
					onclick={onClose}
					aria-label="Close Knowledge Profile"
					class="font-ui text-sm px-2 py-0.5 rounded border border-[var(--border-soft)] hover:border-[var(--border-ink)] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
				>
					✕
				</button>
			</div>

			<!-- Summary Strip -->
			<div class="px-5 py-2.5 bg-[var(--paper-blush)] border-b border-[var(--border-soft)] flex items-center gap-3 font-ui text-xs">
				<span class="font-semibold text-[var(--match-fg)]">
					{preferences.competencyCounts.confident} Confident
				</span>
				<span class="text-[var(--ink-muted)]">·</span>
				<span class="font-semibold text-[var(--target-fg)]">
					{preferences.competencyCounts.learning} Learning
				</span>
				<span class="text-[var(--ink-muted)]">·</span>
				<span class="text-[var(--ink-muted)]">
					{preferences.competencyCounts.unseen} Unseen
				</span>
			</div>

			<!-- Topic Pills -->
			<div class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
				<div class="flex flex-wrap gap-2">
					{#each topicEntries as [topic, level] (topic)}
						{@const badge = levelBadge(level)}
						{@const isCustom = !defaultTopicSet.has(topic)}
						<div class="inline-flex items-center rounded-md border overflow-hidden {badge.classes}">
							<button
								type="button"
								onclick={() => preferences.cycleTopic(topic)}
								title="Click to cycle mastery level for {topic}"
								class="px-2.5 py-1.5 font-ui text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:opacity-90"
							>
								<span>{topic}</span>
								<span class="text-[10px] uppercase tracking-wider opacity-80">
									· {badge.label}
								</span>
							</button>
							{#if isCustom}
								<button
									type="button"
									onclick={() => preferences.removeCustomTopic(topic)}
									title="Remove custom topic"
									aria-label="Remove {topic}"
									class="px-1.5 py-1.5 text-xs border-l border-current/25 hover:bg-black/10 cursor-pointer"
								>
									×
								</button>
							{/if}
						</div>
					{/each}
				</div>

				<!-- Add Custom Topic -->
				<form onsubmit={handleAddTopic} class="pt-3 border-t border-[var(--border-soft)]">
					<label class="block font-ui text-xs font-semibold text-[var(--ink)] mb-1.5" for="new-topic-input">
						+ Add topic
					</label>
					<div class="flex items-center gap-2">
						<input
							id="new-topic-input"
							type="text"
							bind:value={customTopic}
							placeholder="e.g., quartal-voicings, backdoor-cadence"
							class="flex-1 min-w-0 font-ui text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] focus:outline-none"
						/>
						<button
							type="submit"
							class="font-ui text-xs font-semibold px-3 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--ink)] text-[var(--ink-inverse)] cursor-pointer"
						>
							Add
						</button>
					</div>
				</form>
			</div>
		</div>
	</div>
{/if}
