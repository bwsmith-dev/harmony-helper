<script lang="ts">
	import { audioEngine, SOUND_PRESET_OPTIONS } from '#lib/engine/audio.ts';
	import { captureConfig, midiStore, rawDown } from '#lib/engine/midi.svelte.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';
	import type { SoundPreset } from '#lib/types.ts';

	let audioPopoverOpen = $state(false);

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
		const cardEl = worksheetStore.getCardElement(worksheetStore.activeIndex);
		if (cardEl) {
			const rect = cardEl.getBoundingClientRect();
			const inView = rect.top >= 70 && rect.bottom <= window.innerHeight;
			if (!inView) {
				cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
				return;
			}
		}
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	const midiConnected = $derived(midiStore.status === 'ready' && midiStore.inputs.length > 0);
	const progressPercent = $derived(
		worksheetStore.totalExercises > 0
			? Math.round((worksheetStore.completedCount / worksheetStore.totalExercises) * 100)
			: 0
	);
	const allDone = $derived(
		worksheetStore.totalExercises > 0 &&
			worksheetStore.completedCount === worksheetStore.totalExercises
	);
</script>

<header
	class="sticky top-0 z-30 bg-[#FFFDF8]/95 backdrop-blur-sm border-b-2 border-[#1C1917] px-3 sm:px-4 py-2"
>
	<div class="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
		<!-- Left: Sidebar Toggle + Scarlet Bird Logo Perch + Wordmark -->
		<div class="flex items-center gap-2 shrink-0">
			<button
				type="button"
				onclick={() => preferences.toggleSidebar()}
				title={preferences.sidebarOpen ? 'Hide library sidebar' : 'Show library sidebar'}
				aria-label={preferences.sidebarOpen ? 'Hide library sidebar' : 'Show library sidebar'}
				aria-expanded={preferences.sidebarOpen}
				class="w-7 h-7 flex items-center justify-center rounded border border-[#292524] bg-[#FAF7F0] text-[#1C1917] hover:bg-[#F3EFE4] transition-colors cursor-pointer"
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
				<span class="font-editorial text-lg sm:text-xl font-bold tracking-tight text-[#1C1917]">
					Harmony Helper
				</span>
			</button>
		</div>

		<!-- Center: Sticky Worksheet Title + Slim Progress Bar + Reset -->
		<div class="flex items-center gap-2.5 flex-1 min-w-[200px] max-w-md mx-auto">
			<span
				class="font-editorial text-sm font-semibold text-[#1C1917] truncate max-w-[180px] hidden lg:inline"
				title={worksheetStore.worksheetTitle}
			>
				{worksheetStore.worksheetTitle}
			</span>

			{#if worksheetStore.totalExercises > 0}
				<div class="flex items-center gap-2 flex-1 min-w-[120px]">
					<span class="font-chord text-[11px] font-semibold text-[#1C1917] whitespace-nowrap">
						{worksheetStore.completedCount} / {worksheetStore.totalExercises}
					</span>
					<div
						class="flex-1 h-2 rounded-full bg-[#F3EFE4] border border-[#1C1917] overflow-hidden"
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
						class="font-ui text-xs px-1.5 py-0.5 rounded border border-[#D6D0C4] bg-[#FAF7F0] text-[#57534E] hover:border-[#1C1917] hover:text-[#1C1917] transition-colors cursor-pointer"
					>
						↺
					</button>
				</div>
			{/if}
		</div>

		<!-- Right: Sound Preset + Velocity + MIDI + Capture + Style Toggle -->
		<div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
			<!-- Sound Preset Selector -->
			<select
				aria-label="Sound Preset"
				value={preferences.soundPreset}
				onchange={handleSoundPresetChange}
				class="font-ui text-xs bg-[#FAF7F0] border border-[#292524] rounded px-2 py-1 text-[#1C1917] max-w-[145px] truncate cursor-pointer"
			>
				{#each SOUND_PRESET_OPTIONS as preset (preset.id)}
					<option value={preset.id}>{preset.label}</option>
				{/each}
			</select>

			<!-- Global Output Velocity Slider (default 80) -->
			<label
				class="inline-flex items-center gap-1 font-chord text-[11px] text-[#57534E] bg-[#FAF7F0] border border-[#D6D0C4] rounded px-2 py-1"
				title="Output velocity for demos, clicks, and MIDI Out (1–127)"
			>
				<span class="font-ui text-[10px] uppercase tracking-wider text-[#57534E]">Vel</span>
				<input
					type="range"
					min="20"
					max="127"
					step="1"
					value={preferences.outputVelocity}
					oninput={handleVelocityInput}
					aria-label="Output velocity"
					class="w-14 accent-[var(--accent-scarlet)] cursor-pointer"
				/>
				<span class="w-6 text-right text-[#1C1917] font-semibold">{preferences.outputVelocity}</span>
			</label>

			<!-- Compact MIDI & Capture Popover Toggle on smaller screens, inline on xl -->
			<div class="relative">
				<button
					type="button"
					onclick={() => (audioPopoverOpen = !audioPopoverOpen)}
					class="xl:hidden font-ui text-xs font-semibold px-2 py-1 rounded border border-[#292524] bg-[#FAF7F0] text-[#1C1917] inline-flex items-center gap-1.5 cursor-pointer"
				>
					<span
						class="w-2 h-2 rounded-full {midiConnected ? 'bg-[#16A34A]' : 'bg-amber-500'}"
					></span>
					MIDI / Capture
				</button>

				<div
					class="{audioPopoverOpen
						? 'flex flex-col gap-2 absolute right-0 top-10 z-40 w-72 p-3 rounded-md border-2 border-[#1C1917] bg-[#FFFDF8] shadow-[4px_4px_0px_#1C1917]'
						: 'hidden'} xl:flex xl:static xl:flex-row xl:items-center xl:gap-1.5 xl:w-auto xl:p-0 xl:border-0 xl:bg-transparent xl:shadow-none"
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
								class="font-ui text-[11px] px-2 py-1 rounded border border-[#D6D0C4] bg-[#F3EFE4] text-[#57534E] hover:border-[#1C1917] hover:text-[#1C1917] cursor-pointer"
							>
								MIDI Off · Retry
							</button>
						{:else}
							<select
								aria-label="MIDI Input Device"
								value={midiStore.selectedInputId}
								onchange={handleInputDeviceChange}
								class="font-ui text-xs bg-[#FAF7F0] border border-[#D6D0C4] hover:border-[#1C1917] rounded px-1.5 py-1 text-[#1C1917] max-w-[130px] truncate cursor-pointer"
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
							class="font-ui text-xs bg-[#FAF7F0] border border-[#D6D0C4] hover:border-[#1C1917] rounded px-1.5 py-1 text-[#1C1917] max-w-[135px] truncate cursor-pointer"
						>
							<option value="synth">Built-in Audio</option>
							{#each midiStore.outputs as out (out.id)}
								<option value={out.id}>MIDI: {out.name}</option>
							{/each}
						</select>
					{/if}

					<!-- Capture Mode: Held | Window -->
					<div
						class="inline-flex rounded border border-[#1C1917] overflow-hidden bg-[#FAF7F0] shrink-0"
						role="group"
						aria-label="Capture mode"
					>
						<button
							type="button"
							onclick={() => setCaptureMode('held')}
							class="font-ui text-xs font-semibold px-2 py-1 transition-colors cursor-pointer {captureConfig.mode ===
							'held'
								? 'bg-[#1C1917] text-[#FFFDF8]'
								: 'text-[#1C1917] hover:bg-[#F3EFE4]'}"
						>
							Held
						</button>
						<button
							type="button"
							onclick={() => setCaptureMode('window')}
							class="font-ui text-xs font-semibold px-2 py-1 border-l border-[#1C1917] transition-colors cursor-pointer {captureConfig.mode ===
							'window'
								? 'bg-[#1C1917] text-[#FFFDF8]'
								: 'text-[#1C1917] hover:bg-[#F3EFE4]'}"
						>
							Window
						</button>
					</div>

					{#if captureConfig.mode === 'window'}
						<label class="inline-flex items-center gap-1 font-chord text-[11px] text-[#57534E]">
							<input
								type="range"
								min="100"
								max="600"
								step="25"
								bind:value={captureConfig.windowMs}
								class="w-14 accent-[#1C1917] cursor-pointer"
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
							? 'border-[#EA580C] bg-[#FFEDD5] text-[#EA580C]'
							: 'border-[#D6D0C4] bg-[#FAF7F0] text-[#57534E] hover:border-[#1C1917] hover:text-[#1C1917]'}"
					>
						Latch {captureConfig.mouseLatch ? 'ON' : 'OFF'}
					</button>

					{#if captureConfig.mouseLatch && rawDown.size > 0}
						<button
							type="button"
							onclick={() => midiStore.clearAllNotes()}
							class="font-ui text-xs font-medium px-2 py-1 rounded border border-[#1C1917] bg-[#FFFDF8] text-[#1C1917] hover:bg-[#F3EFE4] cursor-pointer"
						>
							Clear
						</button>
					{/if}
				</div>
			</div>

			<!-- Live Note Pill -->
			<div
				class="font-chord text-xs px-2 py-1 rounded border border-[#292524] bg-[#F3EFE4] text-[#1C1917] min-w-[74px] text-center hidden sm:block"
				aria-live="polite"
				title="Currently sounding notes (wrapped to active range)"
			>
				{midiStore.liveNoteLabels.length > 0 ? midiStore.liveNoteLabels.join(' ') : '—'}
			</div>

			<!-- Sketchy | Clean Style Toggle -->
			<div
				class="inline-flex rounded border border-[#1C1917] overflow-hidden bg-[#FAF7F0] shrink-0"
				role="group"
				aria-label="Visual style"
			>
				<button
					type="button"
					onclick={() => preferences.setUiStyle('sketchy')}
					class="font-ui text-xs font-semibold px-2 py-1 transition-colors cursor-pointer {preferences.uiStyle ===
					'sketchy'
						? 'bg-[var(--accent-scarlet)] text-[#FFFDF8]'
						: 'text-[#1C1917] hover:bg-[#F3EFE4]'}"
				>
					Sketchy
				</button>
				<button
					type="button"
					onclick={() => preferences.setUiStyle('clean')}
					class="font-ui text-xs font-semibold px-2 py-1 border-l border-[#1C1917] transition-colors cursor-pointer {preferences.uiStyle ===
					'clean'
						? 'bg-[#1C1917] text-[#FFFDF8]'
						: 'text-[#1C1917] hover:bg-[#F3EFE4]'}"
				>
					Clean
				</button>
			</div>
		</div>
	</div>
</header>
