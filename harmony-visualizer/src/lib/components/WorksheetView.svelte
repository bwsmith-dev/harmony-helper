<script lang="ts">
	import SvelteMarkdown from '@humanspeak/svelte-markdown';
	import ChordbookCard from '#lib/components/ChordbookCard.svelte';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';

	interface Props {
		markdown: string;
	}

	let { markdown }: Props = $props();

	// Keep decoupled: if a caller passes a new markdown string directly (e.g. Phase 3 streaming),
	// sync it into worksheetStore cleanly.
	$effect(() => {
		if (markdown !== worksheetStore.markdownSource) {
			worksheetStore.loadMarkdown(markdown, { path: '', fileName: null });
		}
	});
</script>

<main class="max-w-3xl mx-auto px-4 sm:px-6 py-7 sm:py-9">
	{#if worksheetStore.segments.length === 0}
		<div
			class="my-12 rounded-md border border-[#D6D0C4] bg-[#FFFDF8] p-8 text-center"
		>
			<p class="font-editorial text-xl text-[#1C1917] mb-2">Select a worksheet from the library</p>
			<p class="font-ui text-sm text-[#57534E]">
				Choose a lesson in the sidebar or import a <code>.md</code> chordbook file to begin.
			</p>
		</div>
	{:else}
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
	{/if}
</main>
