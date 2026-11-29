<script lang="ts">
	import { audioEngine, SOUND_PRESET_OPTIONS } from '#lib/engine/audio.ts';
	import { chatStore } from '#lib/engine/chats.svelte.ts';
	import { captureConfig, midiStore, rawDown } from '#lib/engine/midi.svelte.ts';
	import { formatChordLabel } from '#lib/engine/music.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';
	import type { SoundPreset } from '#lib/types.ts';

	let audioPopoverOpen = $state(false);
	let headerEl = $state<HTMLElement | null>(null);
	let audioPopoverContainerEl = $state<HTMLDivElement | null>(null);

	$effect(() => {
		const el = headerEl;
		if (!el || typeof document === 'undefined') return;

		const syncHeaderHeight = () => {
			const h = Math.ceil(el.getBoundingClientRect().height);
			if (h > 0) {
				document.documentElement.style.setProperty('--topbar-height', `${h}px`);
			}
		};

		syncHeaderHeight();

		if (typeof ResizeObserver === 'undefined') return;
		const ro = new ResizeObserver(syncHeaderHeight);
		ro.observe(el);
		return () => ro.disconnect();
	});

	function handleWindowClick(e: MouseEvent) {
		if (!audioPopoverOpen || !audioPopoverContainerEl) return;
		if (!audioPopoverContainerEl.contains(e.target as Node)) {
			audioPopoverOpen = false;
		}
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if (audioPopoverOpen && e.key === 'Escape') {
			audioPopoverOpen = false;
		}
	}

	function handleSoundPresetChange(e: Event) {
		const target = e.currentTarget as HTMLSelectElement;
		audioEngine.setSoundPreset(target.value as SoundPreset);
	}

	function handleVelocityInput(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		preferences.setOutputVelocity(Number(target.value));
	}

	function handleInputDeviceChange(e: Event) {
		const target = e.currentTarget as HTMLSelectElement;
		midiStore.selectInput(target.value);
	}

	function handleOutputDeviceChange(e: Event) {
		const target = e.currentTarget as HTMLSelectElement;
		midiStore.selectOutput(target.value);
	}

	function setCaptureMode(mode: 'held' | 'window') {
		captureConfig.mode = mode;
		midiStore.clearRecentHits();
	}

	function toggleMouseLatch() {
		captureConfig.mouseLatch = !captureConfig.mouseLatch;
		if (!captureConfig.mouseLatch) {
			midiStore.clearAllNotes();
		}
	}

	function handleLogoClick() {
		const cardEl =
			preferences.activeWorkspace === 'chat'
				? chatStore.getCardElement(chatStore.activeCardKey)
				: worksheetStore.getCardElement(worksheetStore.activeIndex);
		if (cardEl) {
			const headerHeight = headerEl?.getBoundingClientRect().height ?? 57;
			const rect = cardEl.getBoundingClientRect();
			const inView = rect.top >= headerHeight + 12 && rect.bottom <= window.innerHeight;
			if (!inView) {
				cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
				return;
			}
		}
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	const midiConnected = $derived(midiStore.status === 'ready' && midiStore.inputs.length > 0);
	const hardwareMidiOutSelected = $derived(midiStore.selectedOutputId !== 'synth');
	const progressPercent = $derived(
		worksheetStore.totalExercises > 0
			? Math.round((worksheetStore.completedCount / worksheetStore.totalExercises) * 100)
			: 0
	);
	const allDone = $derived(
		worksheetStore.totalExercises > 0 &&
			worksheetStore.completedCount === worksheetStore.totalExercises
	);
	const formattedLiveNotes = $derived(
		midiStore.liveNoteLabels.length > 0
			? midiStore.liveNoteLabels.map(formatChordLabel).join(' ')
			: '—'
	);
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

<header
	bind:this={headerEl}
	class="sticky top-0 z-30 bg-[var(--card-bg)]/95 backdrop-blur-sm border-b-2 border-[var(--border-ink)] px-3 sm:px-4 py-2"
>
	<div class="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
		<!-- Left: Sidebar Toggle + Scarlet Bird Logo Perch + Wordmark -->
		<div class="flex items-center gap-2 shrink-0">
			<button
				type="button"
				onclick={() => preferences.toggleSidebar()}
				title={preferences.sidebarOpen ? 'Hide library sidebar' : 'Show library sidebar'}
				aria-label={preferences.sidebarOpen ? 'Hide library sidebar' : 'Show library sidebar'}
				aria-expanded={preferences.sidebarOpen}
				class="w-7 h-7 flex items-center justify-center rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] transition-colors cursor-pointer"
			>
				<svg viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
					<path d="M2.5 4.5h13M2.5 9h13M2.5 13.5h13" />
				</svg>
			</button>

			<button
				type="button"
				onclick={handleLogoClick}
				class="flex items-center gap-1.5 group cursor-pointer focus:outline-none"
				title="Harmony Helper — scroll to active exercise"
			>
				<!-- Scarlet Bird Home Logo Perch -->
				<span class="w-6 h-6 flex items-center justify-center shrink-0">
					<svg viewBox="0 0 28 28" width="24" height="24" class="block" aria-hidden="true">
						<path d="M4 19 L9.5 16.5 L8 21 Z" fill="var(--accent-scarlet)" stroke="#1C1917" stroke-width="1.3" stroke-linejoin="round" />
						<path
							d="M8.5 17.5 C9 12, 13.5 8.5, 18 9 C21 9.3, 22.5 12, 21.5 15.5 C20.5 19.5, 16.5 21.5, 12.5 21 C10 20.6, 8.5 19.5, 8.5 17.5 Z"
							fill="var(--accent-scarlet)"
							stroke="#1C1917"
							stroke-width="1.35"
							stroke-linejoin="round"
						/>
						<path
							d="M11 16 C13 13.5, 16.5 13.5, 18 16 C16 18.2, 12.5 18.2, 11 16 Z"
							fill="#FDE8E5"
							stroke="#1C1917"
							stroke-width="1.2"
							stroke-linejoin="round"
						/>
						<path d="M21.5 11.4 L25 12.2 L21.5 13.4 Z" fill="#1C1917" />
						<circle cx="19" cy="11.8" r="1.05" fill="#1C1917" />
					</svg>
				</span>
				<span class="font-editorial text-lg sm:text-xl font-bold tracking-tight text-[var(--ink)]">
					Harmony Helper
				</span>
			</button>
		</div>

		<!-- Center: Sticky Worksheet Title + Progress OR Tutor Chat Indicator -->
		<div class="flex items-center gap-2.5 flex-1 min-w-[160px] max-w-md mx-auto">
			{#if preferences.activeWorkspace === 'chat'}
				<span
					class="font-ui text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded border border-[var(--accent-scarlet)]/40 bg-[var(--accent-scarlet-soft)] text-[var(--accent-scarlet)] shrink-0"
				>
					AI Tutor
				</span>
				<span
					class="font-editorial text-sm font-semibold text-[var(--ink)] truncate"
					title={chatStore.activeTitle}
				>
					{chatStore.activeTitle}
				</span>
			{:else}
				<span
					class="font-editorial text-sm font-semibold text-[var(--ink)] truncate max-w-[180px] hidden lg:inline"
					title={worksheetStore.worksheetTitle}
				>
					{worksheetStore.worksheetTitle}
				</span>

				{#if worksheetStore.totalExercises > 0}
					<div class="flex items-center gap-2 flex-1 min-w-[120px]">
						<span class="font-code text-[11px] font-semibold text-[var(--ink)] whitespace-nowrap">
							{worksheetStore.completedCount} / {worksheetStore.totalExercises}
						</span>
						<div
							class="flex-1 h-2 rounded-full bg-[var(--card-muted)] border border-[var(--border-ink)] overflow-hidden"
							role="progressbar"
							aria-valuenow={worksheetStore.completedCount}
							aria-valuemin={0}
							aria-valuemax={worksheetStore.totalExercises}
							aria-label="Worksheet progress"
						>
							<div
								class="h-full transition-all duration-300 {allDone
									? 'bg-[#15803D]'
									: 'bg-[var(--accent-scarlet)]'}"
								style="width: {progressPercent}%"
							></div>
						</div>
						<button
							type="button"
							onclick={() => worksheetStore.resetProgress()}
							title="Reset worksheet progress"
							aria-label="Reset worksheet progress"
							class="font-ui text-xs px-1.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink-muted)] hover:border-[var(--border-ink)] hover:text-[var(--ink)] transition-colors cursor-pointer"
						>
							↺
						</button>
					</div>
				{/if}
			{/if}
		</div>

		<!-- Right: Sound Preset + Velocity + MIDI + Capture + Auto-Advance + Theme + Style Toggle -->
		<div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
			<!-- Sound Preset Selector -->
			<select
				aria-label="Sound Preset"
				value={preferences.soundPreset}
				onchange={handleSoundPresetChange}
				class="font-ui text-xs bg-[var(--paper-bg)] border border-[var(--border-ink)] rounded px-2 py-1 text-[var(--ink)] max-w-[140px] truncate cursor-pointer"
			>
				{#each SOUND_PRESET_OPTIONS as preset (preset.id)}
					<option value={preset.id}>{preset.label}</option>
				{/each}
			</select>

			<!-- Global Output Velocity Slider (default 80) -->
			<label
				class="inline-flex items-center gap-1 font-code text-[11px] text-[var(--ink-muted)] bg-[var(--paper-bg)] border border-[var(--border-soft)] rounded px-2 py-1"
				title="Output velocity for demos, clicks, and MIDI Out (1–127)"
			>
				<span class="font-ui text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">Vel</span>
				<input
					type="range"
					min="20"
					max="127"
					step="1"
					value={preferences.outputVelocity}
					oninput={handleVelocityInput}
					aria-label="Output velocity"
					class="w-12 accent-[var(--accent-scarlet)] cursor-pointer"
				/>
				<span class="w-6 text-right text-[var(--ink)] font-semibold">{preferences.outputVelocity}</span>
			</label>

			<!-- Compact MIDI & Capture Popover Toggle on smaller screens, inline on 2xl -->
			<div class="relative" bind:this={audioPopoverContainerEl}>
				<button
					type="button"
					onclick={() => (audioPopoverOpen = !audioPopoverOpen)}
					aria-expanded={audioPopoverOpen}
					aria-haspopup="true"
					class="2xl:hidden font-ui text-xs font-semibold px-2 py-1 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
				>
					<span
						class="w-2 h-2 rounded-full {midiConnected ? 'bg-[#16A34A]' : 'bg-amber-500'}"
					></span>
					MIDI / Controls
				</button>

				<div
					class="{audioPopoverOpen
						? 'flex flex-col gap-2 absolute right-0 top-full mt-1.5 z-40 w-72 max-w-[calc(100vw-1.5rem)] p-3 rounded-md border-2 border-[var(--border-ink)] bg-[var(--card-bg)] shadow-[4px_4px_0px_var(--card-shadow)]'
						: 'hidden'} 2xl:flex 2xl:static 2xl:mt-0 2xl:flex-row 2xl:items-center 2xl:gap-1.5 2xl:w-auto 2xl:max-w-none 2xl:p-0 2xl:border-0 2xl:bg-transparent 2xl:shadow-none"
				>
					<!-- MIDI Input -->
					<div class="inline-flex items-center gap-1">
						<span
							class="w-2 h-2 rounded-full shrink-0 {midiConnected ? 'bg-[#16A34A]' : 'bg-amber-500'}"
							title={midiStore.statusDetail}
						></span>
						{#if midiStore.status === 'unavailable'}
							<button
								type="button"
								onclick={() => midiStore.reconnect()}
								title="Retry Web MIDI connection"
								class="font-ui text-[11px] px-2 py-1 rounded border border-[var(--border-soft)] bg-[var(--card-muted)] text-[var(--ink-muted)] hover:border-[var(--border-ink)] hover:text-[var(--ink)] cursor-pointer"
							>
								MIDI Off · Retry
							</button>
						{:else}
							<select
								aria-label="MIDI Input Device"
								value={midiStore.selectedInputId}
								onchange={handleInputDeviceChange}
								class="font-ui text-xs bg-[var(--paper-bg)] border border-[var(--border-soft)] hover:border-[var(--border-ink)] rounded px-1.5 py-1 text-[var(--ink)] max-w-[125px] truncate cursor-pointer"
							>
								<option value="all">
									{midiStore.inputs.length > 0
										? `MIDI In (${midiStore.inputs.length})`
										: 'No MIDI In'}
								</option>
								{#each midiStore.inputs as inp (inp.id)}
									<option value={inp.id}>{inp.name}</option>
								{/each}
							</select>
						{/if}
					</div>

					<!-- MIDI Output -->
					{#if midiStore.outputs.length > 0}
						<select
							aria-label="MIDI Output Device"
							value={midiStore.selectedOutputId}
							onchange={handleOutputDeviceChange}
							class="font-ui text-xs bg-[var(--paper-bg)] border border-[var(--border-soft)] hover:border-[var(--border-ink)] rounded px-1.5 py-1 text-[var(--ink)] max-w-[130px] truncate cursor-pointer"
						>
							<option value="synth">Built-in Audio</option>
							{#each midiStore.outputs as out (out.id)}
								<option value={out.id}>MIDI: {out.name}</option>
							{/each}
						</select>
					{/if}

					<!-- MIDI Thru Toggle (shown when hardware MIDI out is selected) -->
					{#if hardwareMidiOutSelected}
						<button
							type="button"
							onclick={() => preferences.toggleMidiThru()}
							title="MIDI Thru: echo hardware MIDI input back to hardware MIDI output (keep OFF if your keyboard has Local Control ON)"
							class="font-ui text-xs font-semibold px-2 py-1 rounded border transition-colors cursor-pointer shrink-0 {preferences.midiThru
								? 'border-[var(--target-fg)] bg-[var(--target-bg)] text-[var(--target-fg)]'
								: 'border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink-muted)] hover:border-[var(--border-ink)] hover:text-[var(--ink)]'}"
						>
							Thru {preferences.midiThru ? 'ON' : 'OFF'}
						</button>
					{/if}

					<!-- Capture Mode: Held | Window -->
					<div
						class="inline-flex rounded border border-[var(--border-ink)] overflow-hidden bg-[var(--paper-bg)] shrink-0"
						role="group"
						aria-label="Capture mode"
					>
						<button
							type="button"
							onclick={() => setCaptureMode('held')}
							class="font-ui text-xs font-semibold px-2 py-1 transition-colors cursor-pointer {captureConfig.mode ===
							'held'
								? 'bg-[var(--ink)] text-[var(--ink-inverse)]'
								: 'text-[var(--ink)] hover:bg-[var(--card-muted)]'}"
						>
							Held
						</button>
						<button
							type="button"
							onclick={() => setCaptureMode('window')}
							class="font-ui text-xs font-semibold px-2 py-1 border-l border-[var(--border-ink)] transition-colors cursor-pointer {captureConfig.mode ===
							'window'
								? 'bg-[var(--ink)] text-[var(--ink-inverse)]'
								: 'text-[var(--ink)] hover:bg-[var(--card-muted)]'}"
						>
							Window
						</button>
					</div>

					{#if captureConfig.mode === 'window'}
						<label class="inline-flex items-center gap-1 font-code text-[11px] text-[var(--ink-muted)]">
							<input
								type="range"
								min="100"
								max="600"
								step="25"
								bind:value={captureConfig.windowMs}
								class="w-12 accent-[var(--accent-scarlet)] cursor-pointer"
							/>
							<span class="w-10 text-right">{captureConfig.windowMs}ms</span>
						</label>
					{/if}

					<!-- Mouse Latch -->
					<button
						type="button"
						onclick={toggleMouseLatch}
						title="Toggle Mouse Latch to build chords with sequential mouse clicks in Held mode"
						class="font-ui text-xs font-semibold px-2 py-1 rounded border transition-colors cursor-pointer shrink-0 {captureConfig.mouseLatch
							? 'border-[var(--target-fg)] bg-[var(--target-bg)] text-[var(--target-fg)]'
							: 'border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink-muted)] hover:border-[var(--border-ink)] hover:text-[var(--ink)]'}"
					>
						Latch {captureConfig.mouseLatch ? 'ON' : 'OFF'}
					</button>

					{#if captureConfig.mouseLatch && rawDown.size > 0}
						<button
							type="button"
							onclick={() => midiStore.clearAllNotes()}
							class="font-ui text-xs font-medium px-2 py-1 rounded border border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] cursor-pointer"
						>
							Clear
						</button>
					{/if}

					<!-- Auto-Advance Toggle -->
					<button
						type="button"
						onclick={() => preferences.toggleAutoAdvance()}
						aria-pressed={preferences.autoAdvance}
						title="Auto-advance & smooth scroll to the next uncompleted exercise after completion"
						class="font-ui text-xs font-semibold px-2 py-1 rounded border transition-colors cursor-pointer shrink-0 {preferences.autoAdvance
							? 'border-[var(--match-fg)] bg-[var(--match-bg)] text-[var(--match-fg)]'
							: 'border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink-muted)] hover:border-[var(--border-ink)] hover:text-[var(--ink)]'}"
					>
						Auto-advance {preferences.autoAdvance ? 'ON' : 'OFF'}
					</button>
				</div>
			</div>

			<!-- Live Note Pill -->
			<div
				class="font-chord text-xs font-semibold px-2 py-1 rounded border border-[var(--border-ink)] bg-[var(--card-muted)] text-[var(--ink)] min-w-[70px] text-center hidden sm:block"
				aria-live="polite"
				title="Currently sounding notes (wrapped to active range)"
			>
				{formattedLiveNotes}
			</div>

			<!-- Warm Dark / Light Theme Toggle -->
			<button
				type="button"
				onclick={() => preferences.toggleTheme()}
				title={preferences.theme === 'dark' ? 'Switch to light editorial paper' : 'Switch to warm dark mode'}
				aria-label={preferences.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
				class="w-7 h-7 flex items-center justify-center rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] transition-colors cursor-pointer shrink-0"
			>
				{#if preferences.theme === 'dark'}
					<!-- Sun icon -->
					<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
						<circle cx="10" cy="10" r="3.5" />
						<path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4" />
					</svg>
				{:else}
					<!-- Moon icon -->
					<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<path d="M16.5 12.2A6.8 6.8 0 0 1 7.8 3.5a6.8 6.8 0 1 0 8.7 8.7Z" />
					</svg>
				{/if}
			</button>

			<!-- Sketchy | Clean Style Toggle -->
			<div
				class="inline-flex rounded border border-[var(--border-ink)] overflow-hidden bg-[var(--paper-bg)] shrink-0"
				role="group"
				aria-label="Visual style"
			>
				<button
					type="button"
					onclick={() => preferences.setUiStyle('sketchy')}
					class="font-ui text-xs font-semibold px-2 py-1 transition-colors cursor-pointer {preferences.uiStyle ===
					'sketchy'
						? 'bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)]'
						: 'text-[var(--ink)] hover:bg-[var(--card-muted)]'}"
				>
					Sketchy
				</button>
				<button
					type="button"
					onclick={() => preferences.setUiStyle('clean')}
					class="font-ui text-xs font-semibold px-2 py-1 border-l border-[var(--border-ink)] transition-colors cursor-pointer {preferences.uiStyle ===
					'clean'
						? 'bg-[var(--ink)] text-[var(--ink-inverse)]'
						: 'text-[var(--ink)] hover:bg-[var(--card-muted)]'}"
				>
					Clean
				</button>
			</div>
		</div>
	</div>
</header>
