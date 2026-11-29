<script lang="ts">
	import { untrack } from 'svelte';
	import BirdMascot from '#lib/components/BirdMascot.svelte';
	import ChatView from '#lib/components/ChatView.svelte';
	import LibrarySidebar from '#lib/components/LibrarySidebar.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import WorksheetView from '#lib/components/WorksheetView.svelte';
	import { chatStore } from '#lib/engine/chats.svelte.ts';
	import { libraryStore } from '#lib/engine/library.svelte.ts';
	import { midiStore } from '#lib/engine/midi.svelte.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';

	$effect(() => {
		preferences.syncDomStyle();
	});

	// Switch MIDI matcher & clean up sounding demos whenever workspace switches
	$effect(() => {
		const workspace = preferences.activeWorkspace;
		untrack(() => {
			worksheetStore.stopTutor();
			chatStore.stopTutor();
			midiStore.clearAllNotes();
			if (workspace === 'chat') {
				chatStore.activateMatcher();
			} else {
				worksheetStore.activateMatcher();
			}
		});
	});

	$effect(() => {
		untrack(() => {
			void midiStore.init();
			void libraryStore.init();
			void chatStore.init();
			void preferences.initServerStatus();
		});

		const handleBeforeUnload = () => {
			worksheetStore.stopTutor();
			chatStore.stopTutor();
			midiStore.dispose();
		};

		window.addEventListener('beforeunload', handleBeforeUnload);

		return () => {
			window.removeEventListener('beforeunload', handleBeforeUnload);
			worksheetStore.stopTutor();
			chatStore.stopTutor();
			midiStore.dispose();
		};
	});
</script>

<!-- Optional ultra-subtle paper grain texture in sketchy mode (2.5% opacity, zero pointer interference) -->
{#if preferences.uiStyle === 'sketchy'}
	<svg
		class="pointer-events-none fixed inset-0 w-full h-full z-40 opacity-[0.025]"
		aria-hidden="true"
	>
		<filter id="paper-grain">
			<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch" />
		</filter>
		<rect width="100%" height="100%" filter="url(#paper-grain)" />
	</svg>
{/if}

<div class="relative min-h-screen flex flex-col">
	<TopBar />

	<div class="flex flex-1 min-h-0">
		<LibrarySidebar />

		<div class="flex-1 min-w-0">
			{#if preferences.activeWorkspace === 'chat'}
				<ChatView />
			{:else}
				<WorksheetView markdown={worksheetStore.markdownSource} />
			{/if}
		</div>
	</div>

	<BirdMascot />
</div>
