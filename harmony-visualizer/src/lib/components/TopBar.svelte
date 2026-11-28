<script lang="ts">
	import { captureConfig, midiStore, rawDown } from '#lib/engine/midi.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';
	import { BUILTIN_FIXTURES } from '#lib/fixtures/index.ts';

	let fileInputEl = $state<HTMLInputElement | null>(null);

	function handleFixtureChange(e: Event) {
		const target = e.currentTarget as HTMLSelectElement;
		if (target.value !== 'custom') {
			worksheetStore.selectFixture(target.value);
		}
	}

	function triggerUpload() {
		fileInputEl?.click();
	}

	async function handleFileSelected(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		await worksheetStore.uploadFile(file);
		input.value = '';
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

	const midiConnected = $derived(midiStore.status === 'ready' && midiStore.inputs.length > 0);
</script>

<header
	class="sticky top-0 z-30 bg-[#FFFDF8]/95 backdrop-blur-sm border-b-2 border-[#1C1917] px-4 py-2.5"
>
	<div class="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
		<!-- Left: Wordmark + Worksheet Picker + Upload -->
		<div class="flex flex-wrap items-center gap-2.5">
			<span class="font-editorial text-xl font-bold tracking-tight text-[#1C1917] pr-1">
				Harmony Helper
			</span>

			<select
				aria-label="Select worksheet"
				value={worksheetStore.currentFixtureId}
				onchange={handleFixtureChange}
				class="font-ui text-xs font-medium bg-[#FAF7F0] border border-[#292524] rounded px-2.5 py-1.5 text-[#1C1917] max-w-[210px] truncate cursor-pointer"
			>
				{#each BUILTIN_FIXTURES as fixture (fixture.id)}
					<option value={fixture.id}>{fixture.title}</option>
				{/each}
				{#if worksheetStore.customFileName}
					<option value="custom">Uploaded: {worksheetStore.customFileName}</option>
				{/if}
			</select>

			<button
				type="button"
				onclick={triggerUpload}
				class="font-ui text-xs font-semibold px-2.5 py-1.5 rounded border border-[#1C1917] bg-[#FFFDF8] text-[#1C1917] hover:bg-[#1C1917] hover:text-[#FFFDF8] transition-colors cursor-pointer"
			>
				Upload .md
			</button>
			<input
				bind:this={fileInputEl}
				type="file"
				accept=".md,.markdown,text/markdown"
				onchange={handleFileSelected}
				class="hidden"
			/>
		</div>

		<!-- Center: MIDI I/O -->
		<div class="flex flex-wrap items-center gap-2">
			{#if midiStore.status === 'unavailable'}
				<span
					class="font-ui text-xs px-2.5 py-1 rounded border border-[#D6D0C4] bg-[#F3EFE4] text-[#57534E] inline-flex items-center gap-1.5"
				>
					<span class="w-2 h-2 rounded-full bg-amber-500"></span>
					{midiStore.statusDetail}
				</span>
			{:else}
				<div class="inline-flex items-center gap-1.5">
					<span
						class="w-2 h-2 rounded-full shrink-0 {midiConnected ? 'bg-[#16A34A]' : 'bg-amber-500'}"
						title={midiStore.statusDetail}
					></span>
					<select
						aria-label="MIDI Input Device"
						value={midiStore.selectedInputId}
						onchange={handleInputDeviceChange}
						class="font-ui text-xs bg-[#FAF7F0] border border-[#D6D0C4] hover:border-[#1C1917] rounded px-2 py-1 text-[#1C1917] max-w-[165px] truncate cursor-pointer"
					>
						<option value="all">
							{midiStore.inputs.length > 0
								? `All MIDI Inputs (${midiStore.inputs.length})`
								: 'MIDI: Click keys to play'}
						</option>
						{#each midiStore.inputs as inp (inp.id)}
							<option value={inp.id}>{inp.name}</option>
						{/each}
					</select>
				</div>
			{/if}

			<select
				aria-label="Audio Output Device"
				value={midiStore.selectedOutputId}
				onchange={handleOutputDeviceChange}
				class="font-ui text-xs bg-[#FAF7F0] border border-[#D6D0C4] hover:border-[#1C1917] rounded px-2 py-1 text-[#1C1917] max-w-[175px] truncate cursor-pointer"
			>
				<option value="synth">Grand Piano (Built-in)</option>
				{#each midiStore.outputs as out (out.id)}
					<option value={out.id}>MIDI Out: {out.name}</option>
				{/each}
			</select>
		</div>

		<!-- Right: Capture Mode + Window Slider + Latch + Live Note Readout -->
		<div class="flex flex-wrap items-center gap-2">
			<!-- Segmented Capture Mode -->
			<div
				class="inline-flex rounded border border-[#1C1917] overflow-hidden bg-[#FAF7F0]"
				role="group"
				aria-label="Capture mode"
			>
				<button
					type="button"
					onclick={() => setCaptureMode('held')}
					class="font-ui text-xs font-semibold px-2.5 py-1 transition-colors cursor-pointer {captureConfig.mode ===
					'held'
						? 'bg-[#1C1917] text-[#FFFDF8]'
						: 'text-[#1C1917] hover:bg-[#F3EFE4]'}"
				>
					Held
				</button>
				<button
					type="button"
					onclick={() => setCaptureMode('window')}
					class="font-ui text-xs font-semibold px-2.5 py-1 border-l border-[#1C1917] transition-colors cursor-pointer {captureConfig.mode ===
					'window'
						? 'bg-[#1C1917] text-[#FFFDF8]'
						: 'text-[#1C1917] hover:bg-[#F3EFE4]'}"
				>
					Window
				</button>
			</div>

			{#if captureConfig.mode === 'window'}
				<label class="inline-flex items-center gap-1.5 font-chord text-[11px] text-[#57534E]">
					<input
						type="range"
						min="100"
						max="600"
						step="25"
						bind:value={captureConfig.windowMs}
						class="w-16 accent-[#1C1917] cursor-pointer"
					/>
					<span class="w-11 text-right">{captureConfig.windowMs}ms</span>
				</label>
			{/if}

			<!-- Mouse Latch Toggle -->
			<button
				type="button"
				onclick={toggleMouseLatch}
				title="Toggle Mouse Latch to build chords with sequential mouse clicks in Held mode"
				class="font-ui text-xs font-semibold px-2.5 py-1 rounded border transition-colors cursor-pointer {captureConfig.mouseLatch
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

			<!-- Live Monospace Note Readout -->
			<div
				class="font-chord text-xs px-2.5 py-1 rounded border border-[#292524] bg-[#F3EFE4] text-[#1C1917] min-w-[96px] text-center"
				aria-live="polite"
				title="Currently sounding notes (wrapped to C3–B4)"
			>
				{midiStore.liveNoteLabels.length > 0 ? midiStore.liveNoteLabels.join(' ') : '—'}
			</div>
		</div>
	</div>
</header>
