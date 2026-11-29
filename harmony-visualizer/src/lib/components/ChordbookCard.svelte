<script lang="ts">
	import Piano2Octave from '#lib/components/Piano2Octave.svelte';
	import { captureConfig, midiStore, rawDown } from '#lib/engine/midi.svelte.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';
	import type { ChordbookSpec, UserChordStep } from '#lib/types.ts';
	import { hashSeed, roughRectPaths } from '#lib/utils/rough.ts';

	interface Props {
		index: number;
		spec: ChordbookSpec;
	}

	let { index, spec }: Props = $props();

	let cardEl = $state<HTMLElement | null>(null);
	let perchEl = $state<HTMLElement | null>(null);
	let cardWidth = $state(0);
	let cardHeight = $state(0);

	$effect(() => {
		worksheetStore.registerCardElement(index, cardEl);
		return () => {
			worksheetStore.registerCardElement(index, null);
		};
	});

	$effect(() => {
		worksheetStore.registerPerchElement(index, perchEl);
		return () => {
			worksheetStore.registerPerchElement(index, null);
		};
	});

	$effect(() => {
		if (!cardEl || typeof ResizeObserver === 'undefined') return;
		const ro = new ResizeObserver((entries) => {
			for (const entry of entries) {
				cardWidth = Math.round(entry.contentRect.width);
				cardHeight = Math.round(entry.contentRect.height);
			}
		});
		ro.observe(cardEl);
		return () => ro.disconnect();
	});

	const isActive = $derived(worksheetStore.activeIndex === index);
	const phase = $derived(worksheetStore.getCardPhase(index));
	const isCompleted = $derived(phase === 'completed' || worksheetStore.completed.has(index));
	const isCelebrating = $derived(worksheetStore.celebratingCardIndex === index);
	const isTutorPlaying = $derived(
		phase === 'tutor-playing' || worksheetStore.tutorPlayingCardIndex === index
	);
	const isListened = $derived(worksheetStore.listenedCards.has(index));
	const currentStepIdx = $derived(worksheetStore.getStepIndex(index));
	const isRevealed = $derived(worksheetStore.isStepRevealed(index));
	const uiStyle = $derived(preferences.uiStyle);
	const isStaticMascot = $derived(uiStyle === 'clean' || preferences.prefersReducedMotion);

	const currentUserStep = $derived.by((): UserChordStep | null => {
		if (!spec.ok || spec.user.length === 0) return null;
		return spec.user[currentStepIdx] ?? null;
	});

	const modeLabel = $derived.by(() => {
		if (!spec.ok) return 'Error';
		if (spec.mode === 'free') return 'Sandbox';
		if (spec.tutor.length > 0 && spec.user.length > 0) return 'Call & Response';
		if (spec.tutor.length > 0) return 'Demo';
		return 'Practice';
	});

	// Strict Flow B visibility: targets stay hidden during awaiting-demo, tutor-playing,
	// free-play, completed, or blind && !revealed.
	const isTargetVisible = $derived.by(() => {
		if (!spec.ok || spec.mode === 'free' || spec.user.length === 0) return false;
		if (phase !== 'user-awaiting') return false;
		const step = currentUserStep;
		if (!step) return false;
		if (step.blind && !isRevealed) return false;
		return true;
	});

	const targetNotes = $derived.by((): ReadonlySet<number> => {
		if (!isTargetVisible || !currentUserStep) return new Set();
		const primary = currentUserStep.alternatives[0];
		return primary ? new Set(primary.midiNotes) : new Set();
	});

	const matchedFlashNotes = $derived.by((): ReadonlySet<number> => {
		if (!isCelebrating) return new Set();
		return new Set(worksheetStore.celebratingNotes);
	});

	const liveNotes = $derived.by((): ReadonlySet<number> => {
		if (!isActive) return new Set();
		if (isTutorPlaying) {
			// During tutor playback, highlight ONLY the sounding tutor chord in blue
			return new Set(worksheetStore.tutorPlayingNotes);
		}
		const combined = new Set<number>(midiStore.liveWrappedNotes);
		if (isCelebrating) {
			for (const n of worksheetStore.celebratingNotes) {
				combined.add(n);
			}
		}
		return combined;
	});

	const rootPitchClass = $derived.by((): number | null => {
		if (!spec.ok) return null;
		if (isTutorPlaying) {
			return worksheetStore.tutorRootPc;
		}
		if (isTargetVisible && currentUserStep) {
			return currentUserStep.alternatives[0]?.rootPc ?? null;
		}
		return null;
	});

	const scalePitchClasses = $derived.by((): ReadonlySet<number> => {
		if (!spec.ok || !spec.scale) return new Set();
		return new Set(spec.scale.pitchClasses);
	});

	const sketchyFramePaths = $derived.by(() => {
		if (uiStyle !== 'sketchy' || cardWidth <= 4 || cardHeight <= 4) return [];
		return roughRectPaths(2, 2, cardWidth - 4, cardHeight - 4, hashSeed(`card-frame-${index}`), {
			roughness: isActive ? 1.05 : 0.85,
			bowing: 0.9,
			strokeWidth: isActive ? 2.1 : 1.35,
			stroke: isActive ? '#1C1917' : '#A8A29E'
		});
	});

	function formatUserStepLabel(step: UserChordStep, stepIndex: number): string {
		const stepDone = isCompleted || stepIndex < currentStepIdx;
		const stepCurrent = !isCompleted && stepIndex === currentStepIdx;
		if (step.blind && !stepDone && !(stepCurrent && isRevealed)) {
			return step.promptLabel ? `${step.promptLabel}?` : '?';
		}
		if (step.alternatives.length > 1) {
			return step.alternatives.map((a) => a.symbol).join(' / ');
		}
		return step.alternatives[0]?.symbol ?? step.raw;
	}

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
		midiStore.noteOn(midi, undefined, 'pointer');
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

	function handleSkipDemo(e: MouseEvent) {
		e.stopPropagation();
		worksheetStore.skipDemo(index);
	}

	function handleToggleHint(e: MouseEvent) {
		e.stopPropagation();
		worksheetStore.toggleHint(index);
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
		class="relative my-6 rounded-md p-4 sm:p-5 {uiStyle === 'sketchy'
			? isActive
				? 'card-sketchy-active'
				: 'card-sketchy-inactive cursor-pointer'
			: isActive
				? 'card-active'
				: 'card-inactive cursor-pointer'}"
	>
		<!-- Seeded RoughJS hand-drawn card border in sketchy mode -->
		{#if uiStyle === 'sketchy' && sketchyFramePaths.length > 0}
			<svg
				class="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
				width={cardWidth}
				height={cardHeight}
				viewBox="0 0 {cardWidth} {cardHeight}"
				aria-hidden="true"
			>
				{#each sketchyFramePaths as p}
					<path
						d={p.d}
						fill="none"
						stroke={p.stroke}
						stroke-width={p.strokeWidth}
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				{/each}
			</svg>
		{/if}

		<!-- Bird Mascot Perch Anchor (top-right corner of card) -->
		<div
			bind:this={perchEl}
			data-bird-perch={index}
			class="pointer-events-none absolute -top-3.5 right-4 w-6 h-6 flex items-center justify-center"
			aria-hidden="true"
		>
			{#if isStaticMascot && isActive}
				<span
					class="w-2.5 h-2.5 rounded-full bg-[var(--accent-scarlet)] border border-[#1C1917]"
					title="Focused card"
				></span>
			{/if}
		</div>

		<!-- Header Row -->
		<div class="relative flex flex-wrap items-center justify-between gap-2 mb-3">
			<div class="flex flex-wrap items-center gap-2 min-w-0">
				<h3 class="font-editorial text-lg sm:text-xl font-semibold text-[#1C1917] leading-snug">
					{spec.title ?? `Exercise #${index + 1}`}
				</h3>
				<span
					class="font-ui text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border border-[#292524]/30 bg-[#F3EFE4] text-[#57534E] shrink-0"
				>
					{modeLabel}
				</span>
				{#if spec.voicing === 'smooth'}
					<span
						class="font-ui text-[11px] font-medium px-1.5 py-0.5 rounded border border-[#D6D0C4] bg-[#FAF7F0] text-[#57534E]"
					>
						Smooth Voicing
					</span>
				{/if}
				{#if spec.match === 'pcset' && spec.user.length > 0}
					<span
						class="font-ui text-[11px] font-medium px-1.5 py-0.5 rounded border border-[#D6D0C4] bg-[#FAF7F0] text-[#57534E]"
					>
						Any Inversion
					</span>
				{/if}
				{#if spec.scale}
					<span
						class="font-ui text-[11px] font-medium px-1.5 py-0.5 rounded border border-[#D6D0C4] bg-[#FAF7F0] text-[#57534E]"
					>
						Scale: {spec.scale.name}
					</span>
				{/if}
			</div>

			<div class="flex items-center gap-2 shrink-0">
				{#if spec.detect && isActive}
					<span
						class="font-chord text-xs font-semibold px-2.5 py-0.5 rounded border border-[#292524] bg-[#F7EFE8] text-[#1C1917]"
						aria-live="polite"
					>
						Detected: {midiStore.detectedChord}
					</span>
				{/if}

				{#if spec.user.length > 0 && (isCompleted || currentStepIdx > 0 || phase === 'user-awaiting')}
					<button
						type="button"
						onclick={handleResetCard}
						class="font-ui text-xs font-medium px-2 py-0.5 rounded border border-[#D6D0C4] bg-[#FFFDF8] text-[#57534E] hover:border-[#1C1917] hover:text-[#1C1917] transition-colors cursor-pointer"
					>
						Reset
					</button>
				{/if}

				{#if isCompleted}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[#15803D] bg-[#DCFCE7] text-[#15803D]"
					>
						Completed ✓
					</span>
				{:else if spec.mode === 'free'}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[#292524]/40 bg-[#F7EFE8] text-[#1C1917]"
					>
						{isActive ? 'Free Play' : 'Click to play'}
					</span>
				{:else if spec.tutor.length > 0 && spec.user.length === 0 && isListened}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[#2563EB]/40 bg-[#DBEAFE] text-[#2563EB]"
					>
						Listened ✓
					</span>
				{:else if isActive}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[#1C1917] bg-[#1C1917] text-[#FFFDF8] flex items-center gap-1.5"
					>
						<span
							class="inline-block w-1.5 h-1.5 rounded-full {phase === 'user-awaiting'
								? 'bg-[#60A5FA]'
								: 'bg-[var(--accent-scarlet)]'}"
						></span>
						{#if phase === 'tutor-playing'}
							Playing Demo…
						{:else if phase === 'awaiting-demo'}
							Listen First
						{:else if phase === 'user-awaiting'}
							Listening
						{:else}
							Active
						{/if}
					</span>
				{:else}
					<span class="font-ui text-xs text-[#57534E] px-2 py-0.5">
						Click to focus
					</span>
				{/if}
			</div>
		</div>

		<!-- Flow B Gated Call-to-Action Banner for awaiting-demo -->
		{#if spec.tutor.length > 0 && phase === 'awaiting-demo'}
			<div
				class="mb-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded border border-[#D6D0C4] bg-[#F7EFE8] px-3 py-2"
			>
				<div class="flex flex-wrap items-center gap-2">
					<button
						type="button"
						onclick={handleToggleTutor}
						class="font-ui text-xs font-semibold px-3 py-1.5 rounded border border-[#1C1917] bg-[var(--accent-scarlet)] text-[#FFFDF8] hover:bg-[var(--accent-scarlet-hover)] transition-colors cursor-pointer"
					>
						▶ Play Demo
					</button>
					<span class="font-ui text-xs text-[#57534E]">
						{#if spec.user.length > 0}
							Listen to the demo first — targets unlock as soon as playback finishes.
						{:else}
							Press Play Demo to hear and watch this progression.
						{/if}
					</span>
				</div>
				{#if spec.user.length > 0}
					<button
						type="button"
						onclick={handleSkipDemo}
						class="font-ui text-xs font-medium text-[#57534E] underline underline-offset-2 hover:text-[#1C1917] cursor-pointer"
					>
						Skip Demo
					</button>
				{/if}
			</div>
		{/if}

		<!-- Progression Strips -->
		{#if spec.tutor.length > 0 || spec.user.length > 0}
			<div class="space-y-2 mb-4">
				{#if spec.tutor.length > 0}
					<div class="flex flex-wrap items-center gap-2">
						{#if phase !== 'awaiting-demo'}
							<button
								type="button"
								onclick={handleToggleTutor}
								class="font-ui text-xs font-semibold px-2.5 py-1 rounded border border-[#1C1917] transition-colors cursor-pointer shrink-0 {isTutorPlaying
									? 'bg-[#2563EB] text-white border-[#1D4ED8]'
									: 'bg-[#FFFDF8] text-[#1C1917] hover:bg-[#DBEAFE]'}"
							>
								{isTutorPlaying ? '■ Stop' : '↻ Replay Demo'}
							</button>
						{/if}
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
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="flex flex-wrap items-center gap-2">
							<span class="font-ui text-xs font-semibold uppercase tracking-wider text-[#57534E]">
								Play:
							</span>
							<div class="flex flex-wrap items-center gap-1.5">
								{#each spec.user as step, i}
									{@const stepDone = isCompleted || i < currentStepIdx}
									{@const stepCurrent = !isCompleted && i === currentStepIdx}
									{@const stepLocked = phase === 'awaiting-demo' || phase === 'tutor-playing'}
									{@const stepFlash = isCelebrating && stepCurrent}
									{#if i > 0}
										<span class="text-[#57534E] text-xs select-none">→</span>
									{/if}
									<span
										class="font-chord text-xs sm:text-sm font-medium px-2.5 py-0.5 rounded transition-colors {stepDone ||
										stepFlash
											? 'bg-[#DCFCE7] text-[#15803D] border border-[#15803D] font-semibold'
											: stepCurrent && !stepLocked
												? 'bg-[#FFEDD5] text-[#EA580C] border-2 border-[#EA580C] font-bold'
												: 'bg-[#FFFDF8] text-[#57534E] border border-[#D6D0C4] opacity-75'}"
									>
										{#if stepDone}✓ {/if}{formatUserStepLabel(step, i)}
									</span>
								{/each}
							</div>
						</div>

						{#if phase === 'user-awaiting' && currentUserStep?.blind}
							<button
								type="button"
								onclick={handleToggleHint}
								class="font-ui text-xs font-semibold px-2.5 py-1 rounded border transition-colors cursor-pointer {isRevealed
									? 'border-[#EA580C] bg-[#FFEDD5] text-[#EA580C]'
									: 'border-[#1C1917] bg-[#FFFDF8] text-[#1C1917] hover:bg-[#F7EFE8]'}"
							>
								{isRevealed ? 'Hide Hint' : 'Hint / Reveal'}
							</button>
						{/if}
					</div>
				{/if}
			</div>
		{/if}

		<!-- Interactive 2-Octave Multi-Layer Piano -->
		<div class="rounded border border-[#1C1917] bg-[#1C1917] p-1 overflow-hidden">
			<Piano2Octave
				{targetNotes}
				{liveNotes}
				{matchedFlashNotes}
				{scalePitchClasses}
				{rootPitchClass}
				minMidi={spec.minMidi}
				{uiStyle}
				cardSeed={index + 1}
				onNoteOn={handleKeyDown}
				onNoteOff={handleKeyUp}
			/>
		</div>

		<!-- Footer Legend -->
		<div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
			<div class="flex flex-wrap items-center gap-3.5">
				{#if spec.mode !== 'free'}
					<span class="inline-flex items-center gap-1.5">
						<span class="w-2.5 h-2.5 rounded-full bg-[#FB923C] border border-[#1C1917]"></span>
						Target
					</span>
				{/if}
				<span class="inline-flex items-center gap-1.5">
					<span class="w-2.5 h-2.5 rounded-full bg-[#3B82F6] border border-[#1C1917]"></span>
					Played / Demo
				</span>
				{#if spec.mode !== 'free'}
					<span class="inline-flex items-center gap-1.5">
						<span class="w-2.5 h-2.5 rounded-full bg-[#16A34A] border border-[#1C1917]"></span>
						Matched
					</span>
				{/if}
				<span class="inline-flex items-center gap-1.5">
					<span class="w-2.5 h-2.5 rounded-full border-2 border-[#1C1917] bg-transparent"></span>
					Root
				</span>
				{#if spec.scale}
					<span class="inline-flex items-center gap-1.5">
						<span class="w-2 h-2 rounded-full bg-[#78716C]/70"></span>
						In Scale
					</span>
				{/if}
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
