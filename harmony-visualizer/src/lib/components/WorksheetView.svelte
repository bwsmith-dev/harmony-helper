<script lang="ts">
	import SvelteMarkdown from '@humanspeak/svelte-markdown';
	import ChordbookCard from '#lib/components/ChordbookCard.svelte';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';

	interface Props {
		markdown: string;
	}

	let { markdown }: Props = $props();

	// Keep decoupled: if a caller passes a new markdown string directly (e.g. Phase 2 streaming),
	// sync it into worksheetStore cleanly.
	$effect(() => {
		if (markdown !== worksheetStore.markdownSource) {
			worksheetStore.loadMarkdown(markdown, { fixtureId: 'external', fileName: null });
		}
	});

	const progressPercent = $derived(
		worksheetStore.totalExercises > 0
			? Math.round((worksheetStore.completedCount / worksheetStore.totalExercises) * 100)
			: 0
	);
</script>

<main class="max-w-3xl mx-auto px-5 py-8">
	<!-- Worksheet Meta / Progress Strip -->
	{#if worksheetStore.totalExercises > 0}
		<div
			class="mb-7 rounded-md border border-[#D6D0C4] bg-[#FFFDF8] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
		>
			<div class="flex items-center gap-3 flex-1 min-w-[200px]">
				<span class="font-chord text-xs font-semibold text-[#1C1917] whitespace-nowrap">
					{worksheetStore.completedCount} / {worksheetStore.totalExercises} completed
				</span>
				<div class="flex-1 h-2 rounded-full bg-[#F3EFE4] border border-[#292524]/30 overflow-hidden">
					<div
						class="h-full bg-[#1C1917] transition-all duration-300"
						style="width: {progressPercent}%"
					></div>
				</div>
				{#if worksheetStore.completedCount === worksheetStore.totalExercises}
					<span class="font-ui text-xs font-semibold text-[#15803D] whitespace-nowrap">
						All done ✓
					</span>
				{/if}
			</div>

			<button
				type="button"
				onclick={() => worksheetStore.resetProgress()}
				class="font-ui text-xs font-medium px-2.5 py-1 rounded border border-[#292524] bg-[#FAF7F0] text-[#1C1917] hover:bg-[#1C1917] hover:text-[#FFFDF8] transition-colors cursor-pointer"
			>
				Reset Progress
			</button>
		</div>
	{/if}

	<!-- Interleaved Markdown Prose + Interactive Chordbook Cards -->
	<article class="space-y-2">
		{#each worksheetStore.segments as seg (seg.id)}
			{#if seg.kind === 'markdown'}
				<div class="prose-editorial my-4">
					<SvelteMarkdown source={seg.content} />
				</div>
			{:else}
				<ChordbookCard index={seg.cardIndex} spec={seg.spec} />
			{/if}
		{/each}
	</article>
</main>
