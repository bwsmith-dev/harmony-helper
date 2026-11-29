<script lang="ts">
	import { untrack } from 'svelte';
	import Piano2Octave from '#lib/components/Piano2Octave.svelte';
	import { chatStore } from '#lib/engine/chats.svelte.ts';
	import { captureConfig, midiStore, rawDown } from '#lib/engine/midi.svelte.ts';
	import { formatChordLabel } from '#lib/engine/music.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';
	import type { ChordbookSpec, UserChordStep } from '#lib/types.ts';
	import { hashSeed, roughRectPaths } from '#lib/utils/rough.ts';
	import { resolveScaleTheme } from '#lib/utils/scaleTheme.ts';

	interface Props {
		index: number;
		spec: ChordbookSpec;
		cardKey?: string;
		messageId?: string;
		chatMode?: boolean;
	}

	let { index, spec, cardKey, messageId, chatMode = false }: Props = $props();

	const effectiveKey = $derived(cardKey ?? String(index));

	let cardEl = $state<HTMLElement | null>(null);
	let perchEl = $state<HTMLElement | null>(null);
	let cardWidth = $state(0);
	let cardHeight = $state(0);

	$effect(() => {
		if (!chatMode) return;
		const key = effectiveKey;
		const msgId = messageId ?? '';
		const idx = index;
		const okSpec = spec.ok ? spec : null;
		untrack(() => {
			chatStore.registerCardSpec(key, msgId, idx, okSpec);
		});
		return () => {
			untrack(() => {
				chatStore.registerCardSpec(key, msgId, idx, null);
			});
		};
	});

	$effect(() => {
		const el = cardEl;
		if (chatMode) {
			const key = effectiveKey;
			untrack(() => chatStore.registerCardElement(key, el));
			return () => {
				untrack(() => chatStore.registerCardElement(key, null));
			};
		} else {
			const idx = index;
			untrack(() => worksheetStore.registerCardElement(idx, el));
			return () => {
				untrack(() => worksheetStore.registerCardElement(idx, null));
			};
		}
	});

	$effect(() => {
		const el = perchEl;
		if (chatMode) {
			const key = effectiveKey;
			untrack(() => chatStore.registerPerchElement(key, el));
			return () => {
				untrack(() => chatStore.registerPerchElement(key, null));
			};
		} else {
			const idx = index;
			untrack(() => worksheetStore.registerPerchElement(idx, el));
			return () => {
				untrack(() => worksheetStore.registerPerchElement(idx, null));
			};
		}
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

	const isActive = $derived(
		chatMode ? chatStore.activeCardKey === effectiveKey : worksheetStore.activeIndex === index
	);
	const phase = $derived(
		chatMode ? chatStore.getCardPhase(effectiveKey) : worksheetStore.getCardPhase(index)
	);
	const isSkipped = $derived(chatMode ? chatStore.skippedKeys.has(effectiveKey) : false);
	const isCompleted = $derived(
		chatMode
			? phase === 'completed' || chatStore.completedKeys.has(effectiveKey) || isSkipped
			: phase === 'completed' || worksheetStore.completed.has(index)
	);
	const isCelebrating = $derived(
		chatMode
			? chatStore.celebratingCardKey === effectiveKey
			: worksheetStore.celebratingCardIndex === index
	);
	const isTutorPlaying = $derived(
		chatMode
			? phase === 'tutor-playing' || chatStore.tutorPlayingCardKey === effectiveKey
			: phase === 'tutor-playing' || worksheetStore.tutorPlayingCardIndex === index
	);
	const isListened = $derived(
		chatMode ? chatStore.listenedKeys.has(effectiveKey) : worksheetStore.listenedCards.has(index)
	);
	const currentStepIdx = $derived(
		chatMode ? chatStore.getStepIndex(effectiveKey) : worksheetStore.getStepIndex(index)
	);
	const isRevealed = $derived(
		chatMode ? chatStore.isStepRevealed(effectiveKey) : worksheetStore.isStepRevealed(index)
	);
	const tutorStepIndex = $derived(
		chatMode ? chatStore.tutorStepIndex : worksheetStore.tutorStepIndex
	);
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
		return new Set(chatMode ? chatStore.celebratingNotes : worksheetStore.celebratingNotes);
	});

	const liveNotes = $derived.by((): ReadonlySet<number> => {
		if (!isActive) return new Set();
		if (isTutorPlaying) {
			return new Set(chatMode ? chatStore.tutorPlayingNotes : worksheetStore.tutorPlayingNotes);
		}
		const combined = new Set<number>(midiStore.liveWrappedNotes);
		if (isCelebrating) {
			const notes = chatMode ? chatStore.celebratingNotes : worksheetStore.celebratingNotes;
			for (const n of notes) {
				combined.add(n);
			}
		}
		return combined;
	});

	const rootPitchClass = $derived.by((): number | null => {
		if (!spec.ok) return null;
		if (isTutorPlaying) {
			return chatMode ? chatStore.tutorRootPc : worksheetStore.tutorRootPc;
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

	const scaleTheme = $derived(
		spec.ok && spec.scale ? resolveScaleTheme(spec.scale.name) : null
	);

	const scaleBadgeColor = $derived(
		scaleTheme
			? preferences.theme === 'dark'
				? scaleTheme.blackStroke
				: scaleTheme.whiteStroke
			: null
	);

	const cardSeedNumber = $derived(hashSeed(`card-frame-${effectiveKey}`));

	const sketchyFramePaths = $derived.by(() => {
		if (uiStyle !== 'sketchy' || cardWidth <= 4 || cardHeight <= 4) return [];
		return roughRectPaths(2, 2, cardWidth - 4, cardHeight - 4, cardSeedNumber, {
			roughness: isActive ? 1.05 : 0.85,
			bowing: 0.9,
			strokeWidth: isActive ? 2.1 : 1.35,
			stroke: '#1C1917'
		});
	});

	function formatUserStepLabel(step: UserChordStep, stepIndex: number): string {
		const stepDone = isCompleted || stepIndex < currentStepIdx;
		const stepCurrent = !isCompleted && stepIndex === currentStepIdx;
		if (step.blind && !stepDone && !(stepCurrent && isRevealed)) {
			return step.promptLabel ? `${step.promptLabel}?` : '?';
		}
		if (step.alternatives.length > 1) {
			return step.alternatives.map((a) => formatChordLabel(a.symbol)).join(' / ');
		}
		return formatChordLabel(step.alternatives[0]?.symbol ?? step.raw);
	}

	function handleCardClick() {
		if (!isActive) {
			if (chatMode) {
				chatStore.focusCard(effectiveKey);
			} else {
				worksheetStore.focusCard(index);
			}
		}
	}

	function handleKeyDown(midi: number) {
		if (!isActive) {
			if (chatMode) {
				chatStore.focusCard(effectiveKey);
			} else {
				worksheetStore.focusCard(index);
			}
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
			if (chatMode) chatStore.stopTutor();
			else worksheetStore.stopTutor();
		} else {
			if (chatMode) void chatStore.playTutor(effectiveKey, spec);
			else void worksheetStore.playTutor(index, spec);
		}
	}

	function handleSkipDemo(e: MouseEvent) {
		e.stopPropagation();
		if (chatMode) chatStore.skipDemo(effectiveKey);
		else worksheetStore.skipDemo(index);
	}

	function handleSkipCard(e: MouseEvent) {
		e.stopPropagation();
		if (chatMode) chatStore.skipCard(effectiveKey);
	}

	function handleToggleHint(e: MouseEvent) {
		e.stopPropagation();
		if (chatMode) chatStore.toggleHint(effectiveKey);
		else worksheetStore.toggleHint(index);
	}

	function handleResetCard(e: MouseEvent) {
		e.stopPropagation();
		if (chatMode) chatStore.resetCard(effectiveKey);
		else worksheetStore.resetCard(index);
	}

	function handleClearLatched(e: MouseEvent) {
		e.stopPropagation();
		midiStore.clearAllNotes();
	}
</script>

{#if !spec.ok}
	<section
		bind:this={cardEl}
		class="my-5 rounded-md border-2 border-[var(--border-ink)] bg-[var(--card-bg)] p-4 shadow-[3px_3px_0px_var(--card-shadow)]"
	>
		<div class="flex items-center justify-between gap-2 mb-2">
			<span class="font-code text-xs font-semibold uppercase tracking-wider text-[var(--target-fg)]">
				Chordbook Syntax Warning
			</span>
			<span class="font-code text-xs text-[var(--ink-muted)]">Card #{index + 1}</span>
		</div>
		<ul class="list-disc pl-5 text-sm text-[var(--ink)] space-y-1 mb-3">
			{#each spec.errors as err}
				<li>{err}</li>
			{/each}
		</ul>
		<pre
			class="font-code text-xs bg-[var(--card-muted)] border border-[var(--border-soft)] rounded p-2.5 overflow-x-auto text-[var(--ink-muted)]">{spec.raw}</pre>
	</section>
{:else}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<section
		bind:this={cardEl}
		onclick={handleCardClick}
		class="relative my-5 scroll-mt-[calc(var(--topbar-height,57px)+5rem)] rounded-md p-4 sm:p-5 {uiStyle === 'sketchy'
			? isActive
				? 'card-sketchy-active'
				: 'card-sketchy-inactive cursor-pointer'
			: isActive
				? 'card-active'
				: 'card-inactive cursor-pointer'}"
	>
		<!-- Seeded RoughJS hand-drawn card border in sketchy mode (dynamic theme stroke) -->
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
						stroke={isActive ? 'var(--border-ink)' : 'var(--border-soft)'}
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
			data-bird-perch={effectiveKey}
			class="pointer-events-none absolute -top-3.5 right-4 w-6 h-6 flex items-center justify-center"
			aria-hidden="true"
		>
			{#if isStaticMascot && isActive}
				<span
					class="w-2.5 h-2.5 rounded-full bg-[var(--accent-scarlet)] border border-[var(--border-ink)]"
					title="Focused card"
				></span>
			{/if}
		</div>

		<!-- Header Row -->
		<div class="relative flex flex-wrap items-center justify-between gap-2 mb-3">
			<div class="flex flex-wrap items-center gap-2 min-w-0">
				<h3 class="font-editorial text-lg sm:text-xl font-semibold text-[var(--ink)] leading-snug">
					{spec.title ?? `Exercise #${index + 1}`}
				</h3>
				<span
					class="font-ui text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--card-muted)] text-[var(--ink-muted)] shrink-0"
				>
					{modeLabel}
				</span>
				{#if spec.voicing === 'smooth'}
					<span
						class="font-ui text-[11px] font-medium px-1.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink-muted)]"
					>
						Smooth Voicing
					</span>
				{/if}
				{#if spec.match === 'pcset' && spec.user.length > 0}
					<span
						class="font-ui text-[11px] font-medium px-1.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink-muted)]"
					>
						Any Inversion
					</span>
				{/if}
				{#if spec.scale && scaleBadgeColor}
					<span
						class="inline-flex items-center gap-1.5 font-ui text-[11px] font-medium px-2 py-0.5 rounded border bg-[var(--paper-bg)] text-[var(--ink)]"
						style="border-color: {scaleBadgeColor};"
					>
						<span
							class="w-2.5 h-2.5 rounded-[2px] border shrink-0"
							style="border-color: {scaleBadgeColor}; background: repeating-linear-gradient(-45deg, {scaleBadgeColor} 0 1.5px, transparent 1.5px 4px);"
							aria-hidden="true"
						></span>
						Scale: {formatChordLabel(spec.scale.name)}
					</span>
				{/if}
			</div>

			<div class="flex items-center gap-2 shrink-0">
				{#if spec.detect && isActive}
					<span
						class="font-chord text-xs font-semibold px-2.5 py-0.5 rounded border border-[var(--border-ink)] bg-[var(--paper-blush)] text-[var(--ink)]"
						aria-live="polite"
					>
						Detected: {formatChordLabel(midiStore.detectedChord)}
					</span>
				{/if}

				{#if chatMode && isActive && spec.user.length > 0 && !isCompleted && (phase === 'awaiting-demo' || phase === 'user-awaiting')}
					<button
						type="button"
						onclick={handleSkipCard}
						title="Skip this exercise and stage it for the tutor"
						class="font-ui text-xs font-medium px-2 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--card-bg)] text-[var(--ink-muted)] hover:border-[var(--border-ink)] hover:text-[var(--ink)] transition-colors cursor-pointer"
					>
						Skip
					</button>
				{/if}

				{#if spec.user.length > 0 && (isCompleted || currentStepIdx > 0 || phase === 'user-awaiting')}
					<button
						type="button"
						onclick={handleResetCard}
						class="font-ui text-xs font-medium px-2 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--card-bg)] text-[var(--ink-muted)] hover:border-[var(--border-ink)] hover:text-[var(--ink)] transition-colors cursor-pointer"
					>
						Reset
					</button>
				{/if}

				{#if isSkipped}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--card-muted)] text-[var(--ink-muted)]"
					>
						Skipped
					</span>
				{:else if isCompleted}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[var(--match-fg)] bg-[var(--match-bg)] text-[var(--match-fg)]"
					>
						Completed ✓
					</span>
				{:else if spec.mode === 'free'}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--paper-blush)] text-[var(--ink)]"
					>
						{isActive ? 'Free Play' : 'Click to play'}
					</span>
				{:else if spec.tutor.length > 0 && spec.user.length === 0 && isListened}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[var(--live-fg)]/40 bg-[var(--live-bg)] text-[var(--live-fg)]"
					>
						Listened ✓
					</span>
				{:else if isActive}
					<span
						class="font-ui text-xs font-semibold px-2.5 py-0.5 rounded border border-[var(--border-ink)] bg-[var(--ink)] text-[var(--ink-inverse)] flex items-center gap-1.5"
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
					<span class="font-ui text-xs text-[var(--ink-muted)] px-2 py-0.5">
						Click to focus
					</span>
				{/if}
			</div>
		</div>

		<!-- Flow B Gated Call-to-Action Banner for awaiting-demo -->
		{#if spec.tutor.length > 0 && phase === 'awaiting-demo'}
			<div
				class="mb-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded border border-[var(--border-soft)] bg-[var(--paper-blush)] px-3 py-2"
			>
				<div class="flex flex-wrap items-center gap-2">
					<button
						type="button"
						onclick={handleToggleTutor}
						class="font-ui text-xs font-semibold px-3 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] transition-colors cursor-pointer"
					>
						▶ Play Demo
					</button>
					<span class="font-ui text-xs text-[var(--ink-muted)]">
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
						class="font-ui text-xs font-medium text-[var(--ink-muted)] underline underline-offset-2 hover:text-[var(--ink)] cursor-pointer"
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
								class="font-ui text-xs font-semibold px-2.5 py-1 rounded border border-[var(--border-ink)] transition-colors cursor-pointer shrink-0 {isTutorPlaying
									? 'bg-[#2563EB] text-white border-[#1D4ED8]'
									: 'bg-[var(--card-bg)] text-[var(--ink)] hover:bg-[var(--live-bg)]'}"
							>
								{isTutorPlaying ? '■ Stop' : '↻ Replay Demo'}
							</button>
						{/if}
						<span class="font-ui text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
							Tutor:
						</span>
						<div class="flex flex-wrap items-center gap-1.5">
							{#each spec.tutor as step, i}
								{@const playingThis = isTutorPlaying && tutorStepIndex === i}
								{#if i > 0}
									<span class="text-[var(--ink-muted)] text-xs select-none">→</span>
								{/if}
								<span
									class="font-chord text-sm font-semibold px-2.5 py-0.5 rounded border transition-colors {playingThis
										? 'bg-[var(--live-bg)] text-[var(--live-fg)] border-[var(--live-fg)] font-bold'
										: 'bg-[var(--card-bg)] text-[var(--ink)] border-[var(--border-soft)]'}"
								>
									{formatChordLabel(step.symbol)}
								</span>
							{/each}
						</div>
					</div>
				{/if}

				{#if spec.user.length > 0}
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="flex flex-wrap items-center gap-2">
							<span class="font-ui text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
								Play:
							</span>
							<div class="flex flex-wrap items-center gap-1.5">
								{#each spec.user as step, i}
									{@const stepDone = (isCompleted && !isSkipped) || i < currentStepIdx}
									{@const stepCurrent = !isCompleted && i === currentStepIdx}
									{@const stepLocked = phase === 'awaiting-demo' || phase === 'tutor-playing'}
									{@const stepFlash = isCelebrating && stepCurrent}
									{#if i > 0}
										<span class="text-[var(--ink-muted)] text-xs select-none">→</span>
									{/if}
									<span
										class="font-chord text-sm font-semibold px-2.5 py-0.5 rounded transition-colors {stepDone ||
										stepFlash
											? 'bg-[var(--match-bg)] text-[var(--match-fg)] border border-[var(--match-fg)]'
											: stepCurrent && !stepLocked
												? 'bg-[var(--target-bg)] text-[var(--target-fg)] border-2 border-[var(--target-fg)] font-bold'
												: 'bg-[var(--card-bg)] text-[var(--ink-muted)] border border-[var(--border-soft)] opacity-75'}"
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
									? 'border-[var(--target-fg)] bg-[var(--target-bg)] text-[var(--target-fg)]'
									: 'border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] hover:bg-[var(--paper-blush)]'}"
							>
								{isRevealed ? 'Hide Hint' : 'Hint / Reveal'}
							</button>
						{/if}
					</div>
				{/if}
			</div>
		{/if}

		<!-- Interactive 2-Octave Multi-Layer Piano -->
		<div class="rounded border border-[var(--border-ink)] bg-[var(--piano-frame)] p-1 overflow-hidden">
			<Piano2Octave
				{targetNotes}
				{liveNotes}
				{matchedFlashNotes}
				{scalePitchClasses}
				scaleName={spec.scale?.name ?? null}
				{rootPitchClass}
				minMidi={spec.minMidi}
				{uiStyle}
				cardSeed={cardSeedNumber % 10000}
				onNoteOn={handleKeyDown}
				onNoteOff={handleKeyUp}
			/>
		</div>

		<!-- Footer Legend -->
		<div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
			<div class="flex flex-wrap items-center gap-3.5">
				{#if spec.mode !== 'free'}
					<span class="inline-flex items-center gap-1.5">
						<span class="w-2.5 h-2.5 rounded-full bg-[#FB923C] border border-[var(--border-ink)]"></span>
						Target
					</span>
				{/if}
				<span class="inline-flex items-center gap-1.5">
					<span class="w-2.5 h-2.5 rounded-full bg-[#3B82F6] border border-[var(--border-ink)]"></span>
					Played / Demo
				</span>
				{#if spec.mode !== 'free'}
					<span class="inline-flex items-center gap-1.5">
						<span class="w-2.5 h-2.5 rounded-full bg-[#16A34A] border border-[var(--border-ink)]"></span>
						Matched
					</span>
				{/if}
				<span class="inline-flex items-center gap-1.5">
					<span class="w-2.5 h-2.5 rounded-full border-2 border-[var(--border-ink)] bg-transparent"></span>
					Root
				</span>
				{#if spec.scale && scaleBadgeColor}
					<span class="inline-flex items-center gap-1.5">
						<span
							class="w-3 h-3 rounded-[2px] border shrink-0"
							style="border-color: {scaleBadgeColor}; background: repeating-linear-gradient(-45deg, {scaleBadgeColor} 0 1.5px, transparent 1.5px 4px);"
						></span>
						In Scale
					</span>
				{/if}
			</div>

			{#if isActive && captureConfig.mouseLatch && captureConfig.mode === 'held'}
				<div class="flex items-center gap-2">
					<span class="text-[var(--ink-muted)]">Latch ON · Click Clear or complete chord to release</span>
					{#if rawDown.size > 0}
						<button
							type="button"
							onclick={handleClearLatched}
							class="font-ui text-xs font-semibold px-2 py-0.5 rounded border border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] cursor-pointer"
						>
							Clear ({rawDown.size})
						</button>
					{/if}
				</div>
			{/if}
		</div>
	</section>
{/if}
