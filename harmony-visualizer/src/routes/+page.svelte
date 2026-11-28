<script lang="ts">
	import TopBar from '#lib/components/TopBar.svelte';
	import WorksheetView from '#lib/components/WorksheetView.svelte';
	import { midiStore } from '#lib/engine/midi.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';

	$effect(() => {
		void midiStore.init();

		const handleBeforeUnload = () => {
			worksheetStore.stopTutor();
			midiStore.dispose();
		};

		window.addEventListener('beforeunload', handleBeforeUnload);

		return () => {
			window.removeEventListener('beforeunload', handleBeforeUnload);
			worksheetStore.stopTutor();
			midiStore.dispose();
		};
	});
</script>

<div class="min-h-screen flex flex-col">
	<TopBar />
	<div class="flex-1">
		<WorksheetView markdown={worksheetStore.markdownSource} />
	</div>
</div>
