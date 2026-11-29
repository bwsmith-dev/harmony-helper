<script lang="ts">
	import Piano2Octave from '#lib/components/Piano2Octave.svelte';
	import { captureConfig, midiStore, rawDown } from '#lib/engine/midi.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';
	import type { ChordbookSpec } from '#lib/types.ts';

	interface Props {
		index: number;
		spec: ChordbookSpec;
	}

	let { index, spec }: Props = $props();

	let cardEl = $state<HTMLElement | null>(null);

	$effect(() => {
		worksheetStore.registerCardElement(index, cardEl);
		return () => {
			worksheetStore.registerCardElement(index, null);
		};
	});

	const isActive = $derived(worksheetStore.activeIndex === index);
	const isCompleted = $derived(worksheetStore.completed.has(index));
	const isCelebrating = $derived(worksheetStore.celebratingCardIndex === index);
	const isTutorPlaying = $derived(worksheetStore.tutorPlayingCardIndex === index);
	const currentStepIdx = $derived(worksheetStore.getStepIndex(index));

	const modeLabel = $derived.by(() => {
		if (!spec.ok) return 'Error';
		if (spec.mode === 'both') return 'Call & Response';
		if (spec.mode === 'tutor') return 'Demo';
		return 'Practice';
	});

	const targetNotes = $derived.by((): ReadonlySet<number> => {
		if (!spec.ok) return new Set();
		if (isCelebrating) return new Set(worksheetStore.celebratingNotes);
		if (spec.user.length > 0 && !isCompleted) {
			const step = spec.user[currentStepIdx];
			return step ? new Set(step.midiNotes) : new Set();
		}
		return new Set();
	});

	const liveNotes = $derived.by((): ReadonlySet<number> => {
		if (!isActive) return new Set();
		const combined = new Set<number>(midiStore.liveWrappedNotes);
		if (isTutorPlaying) {
			for (const n of worksheetStore.tutorPlayingNotes) {
				combined.add(n);
			}
		}
		if (isCelebrating) {
			for (const n of worksheetStore.celebratingNotes) {
				combined.add(n);
			}
		}
		return combined;
	});

	function handleCardClick() {
		if (!isActive) {
			worksheetStore.focusCard(index);
		}
	}

	function handleKeyDown(midi: number) {
		if (!isActive) {
			worksheetStore.focusCard(index);
			return;
		}
		midiStore.noteOn(midi, 96, 'pointer');
	}

	function handleKeyUp(midi: number) {
		if (!isActive) return;
		midiStore.noteOff(midi, 'pointer');
	}

	function handleToggleTutor(e: MouseEvent) {
		e.stopPropagation();
		if (!spec.ok) return;
		if (isTutorPlaying) {
			worksheetStore.stopTutor();
		} else {
			void worksheetStore.playTutor(index, spec);
		}
	}

	function handleResetCard(e: MouseEvent) {
		e.stopPropagation();
		worksheetStore.resetCard(index);
	}

	function handleClearLatched(e: MouseEvent) {
		e.stopPropagation();
		midiStore.clearAllNotes();
	}
</script>

{#if !spec.ok}
	<section
		bind:this={cardEl}
		class="my-6 rounded-md border-2 border-[#1C1917] bg-[#FFFDF8] p-4 shadow-[3px_3px_0px_#1C1917]"
	>
		<div class="flex items-center justify-between gap-2 mb-2">
			<span class="font-chord text-xs font-semibold uppercase tracking-wider text-[#EA580C]">
				Chordbook Syntax Warning
			</span>
			<span class="font-chord text-xs text-[#57534E]">Card #{index + 1}</span>
		</div>
		<ul class="list-disc pl-5 text-sm text-[#1C1917] space-y-1 mb-3">
			{#each spec.errors as err}
				<li>{err}</li>
			{/each}
		</ul>
		<pre
			class="font-chord text-xs bg-[#F3EFE4] border border-[#D6D0C4] rounded p-2.5 overflow-x-auto text-[#57534E]">{spec.raw}</pre>
	</section>
{:else}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<section
		bind:this={cardEl}
		onclick={handleCardClick}
		class="my-6 rounded-md p-4 sm:p-5 {isActive ? 'card-active' : 'card-inactive cursor-pointer'}"
	>
		<!-- Header Row -->
		<div class="flex flex-wrap items-center justify-between gap-2 mb-3">
			<div class="flex items-center gap-2.5 min-w-0">
				<h3 class="font-editorial text-lg sm:text-xl font-semibold text-[#1C1917] leading-snug truncate">
					{spec.title ?? `Exercise #${index + 1}`}
				</h3>
				<span
					class="font-ui text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border border-[#292524]/30 bg-[#F3EFE4] text-[#57534E] shrink-0"
				>
					{modeLabel}
				</span>
			</div>

			<div class="flex items-center gap-2 shrink-0">
				{#if spec.user.length > 0 && (isCompleted || currentStepIdx > 0)}
					<button
						type="button"
						onclick={handleResetCard}
						class="font-ui text-xs font-medium px-2 py-0.5 rounded border border-[#D6D0C4] bg-[#FFFDF8] text-[#57534E] hover:border-[#1C1917] hover:text-[#1C1917] transition-colors cursor-pointer"
					>
						Reset Card
					</button>
				{/if}

				{#if isCompleted}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[#15803D] bg-[#DCFCE7] text-[#15803D]"
					>
						Completed ✓
					</span>
				{:else if isActive}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[#1C1917] bg-[#1C1917] text-[#FFFDF8] flex items-center gap-1.5"
					>
						<span class="inline-block w-1.5 h-1.5 rounded-full bg-[#60A5FA]"></span>
						{spec.user.length > 0 ? 'Active · Listening' : 'Active'}
					</span>
				{:else}
					<span class="font-ui text-xs text-[#57534E] px-2 py-0.5">
						Click to focus
					</span>
				{/if}
			</div>
		</div>

		<!-- Progression Strips -->
		<div class="space-y-2 mb-4">
			{#if spec.tutor.length > 0}
				<div class="flex flex-wrap items-center gap-2">
					<button
						type="button"
						onclick={handleToggleTutor}
						class="font-ui text-xs font-semibold px-2.5 py-1 rounded border border-[#1C1917] transition-colors cursor-pointer shrink-0 {isTutorPlaying
							? 'bg-[#2563EB] text-white border-[#1D4ED8]'
							: 'bg-[#FFFDF8] text-[#1C1917] hover:bg-[#DBEAFE]'}"
					>
						{isTutorPlaying ? '■ Stop' : '▶ Play Demo'}
					</button>
					<span class="font-ui text-xs font-semibold uppercase tracking-wider text-[#57534E]">
						Tutor:
					</span>
					<div class="flex flex-wrap items-center gap-1.5">
						{#each spec.tutor as step, i}
							{@const playingThis = isTutorPlaying && worksheetStore.tutorStepIndex === i}
							{#if i > 0}
								<span class="text-[#57534E] text-xs select-none">→</span>
							{/if}
							<span
								class="font-chord text-xs sm:text-sm font-medium px-2 py-0.5 rounded border transition-colors {playingThis
									? 'bg-[#DBEAFE] text-[#2563EB] border-[#2563EB] font-bold'
									: 'bg-[#FFFDF8] text-[#1C1917] border-[#D6D0C4]'}"
							>
								{step.symbol}
							</span>
						{/each}
					</div>
				</div>
			{/if}

			{#if spec.user.length > 0}
				<div class="flex flex-wrap items-center gap-2">
					<span class="font-ui text-xs font-semibold uppercase tracking-wider text-[#57534E]">
						Play:
					</span>
					<div class="flex flex-wrap items-center gap-1.5">
						{#each spec.user as step, i}
							{@const stepDone = isCompleted || i < currentStepIdx}
							{@const stepCurrent = !isCompleted && i === currentStepIdx}
							{@const stepFlash = isCelebrating && stepCurrent}
							{#if i > 0}
								<span class="text-[#57534E] text-xs select-none">→</span>
							{/if}
							<span
								class="font-chord text-xs sm:text-sm font-medium px-2.5 py-0.5 rounded transition-colors {stepDone ||
								stepFlash
									? 'bg-[#DCFCE7] text-[#15803D] border border-[#15803D] font-semibold'
									: stepCurrent
										? 'bg-[#FFEDD5] text-[#EA580C] border-2 border-[#EA580C] font-bold'
										: 'bg-[#FFFDF8] text-[#57534E] border border-[#D6D0C4]'}"
							>
								{#if stepDone}✓ {/if}{step.symbol}
							</span>
						{/each}
					</div>
				</div>
			{/if}
		</div>

		<!-- Interactive 2-Octave Piano -->
		<div class="rounded border border-[#1C1917] bg-[#1C1917] p-1 overflow-hidden">
			<Piano2Octave
				{targetNotes}
				{liveNotes}
				minMidi={spec.minMidi}
				onNoteOn={handleKeyDown}
				onNoteOff={handleKeyUp}
			/>
		</div>

		<!-- Footer Legend -->
		<div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
			<div class="flex flex-wrap items-center gap-3.5">
				<span class="inline-flex items-center gap-1.5">
					<span class="w-2.5 h-2.5 rounded-full bg-[#FB923C] border border-[#1C1917]"></span>
					Target
				</span>
				<span class="inline-flex items-center gap-1.5">
					<span class="w-2.5 h-2.5 rounded-full bg-[#3B82F6] border border-[#1C1917]"></span>
					Played / Demo
				</span>
				<span class="inline-flex items-center gap-1.5">
					<span class="w-2.5 h-2.5 rounded-full bg-[#16A34A] border border-[#1C1917]"></span>
					Matched
				</span>
			</div>

			{#if isActive && captureConfig.mouseLatch && captureConfig.mode === 'held'}
				<div class="flex items-center gap-2">
					<span class="text-[#57534E]">Latch ON · Click Clear or complete chord to release</span>
					{#if rawDown.size > 0}
						<button
							type="button"
							onclick={handleClearLatched}
							class="font-ui text-xs font-semibold px-2 py-0.5 rounded border border-[#1C1917] bg-[#FFFDF8] text-[#1C1917] hover:bg-[#F3EFE4] cursor-pointer"
						>
							Clear ({rawDown.size})
						</button>
					{/if}
				</div>
			{/if}
		</div>
	</section>
{/if}
