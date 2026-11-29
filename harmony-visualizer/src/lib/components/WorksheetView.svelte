<script lang="ts">
	import SvelteMarkdown from '@humanspeak/svelte-markdown';
	import ChordbookCard from '#lib/components/ChordbookCard.svelte';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';

	interface Props {
		markdown: string;
	}

	let { markdown }: Props = $props();

	$effect(() => {
		if (markdown !== worksheetStore.markdownSource) {
			worksheetStore.loadMarkdown(markdown, { path: '', fileName: null });
		}
	});
</script>

<main class="max-w-3xl mx-auto px-4 sm:px-6 py-7 sm:py-9">
	{#if worksheetStore.segments.length === 0}
		<div
			class="my-12 rounded-md border border-[var(--border-soft)] bg-[var(--card-bg)] p-8 text-center"
		>
			<p class="font-editorial text-xl text-[var(--ink)] mb-2">Select a worksheet from the library</p>
			<p class="font-ui text-sm text-[var(--ink-muted)]">
				Choose a lesson in the sidebar or import a <code class="font-code">.md</code> chordbook file to begin.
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
				{:else if seg.kind === 'chordbook'}
					<ChordbookCard index={seg.cardIndex} spec={seg.spec} />
				{/if}
			{/each}
		</article>
	{/if}
</main>
