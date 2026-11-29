<script lang="ts">
	import {
		DEFAULT_MIN_MIDI,
		formatChordLabel,
		midiToChroma,
		midiToLabel,
		midiToPitchClass
	} from '#lib/engine/music.ts';
	import type { UIStyle } from '#lib/types.ts';
	import { roughRectPaths } from '#lib/utils/rough.ts';
	import { resolveScaleTheme } from '#lib/utils/scaleTheme.ts';

	interface Props {
		targetNotes: ReadonlySet<number>;
		liveNotes: ReadonlySet<number>;
		matchedFlashNotes?: ReadonlySet<number>;
		scalePitchClasses?: ReadonlySet<number>;
		scaleName?: string | null;
		rootPitchClass?: number | null;
		minMidi?: number;
		uiStyle?: UIStyle;
		cardSeed?: number;
		onNoteOn?: (midi: number) => void;
		onNoteOff?: (midi: number) => void;
	}

	let {
		targetNotes,
		liveNotes,
		matchedFlashNotes = new Set<number>(),
		scalePitchClasses = new Set<number>(),
		scaleName = null,
		rootPitchClass = null,
		minMidi = DEFAULT_MIN_MIDI,
		uiStyle = 'sketchy',
		cardSeed = 1,
		onNoteOn,
		onNoteOff
	}: Props = $props();

	interface KeyGeom {
		midi: number;
		pc: number;
		isBlack: boolean;
		x: number;
		width: number;
		height: number;
		pitchClass: string;
		fullLabel: string;
	}

	const WHITE_WIDTH = 50;
	const WHITE_HEIGHT = 176;
	const BLACK_WIDTH = 30;
	const BLACK_HEIGHT = 108;

	// Realistic acoustic piano black-key x-offsets relative to each 350px octave
	const BLACK_OFFSETS: Record<number, number> = {
		1: 32, // C#
		3: 88, // D#
		6: 181, // F#
		8: 235, // G#
		10: 289 // A#
	};

	const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);
	const scaleTheme = $derived(resolveScaleTheme(scaleName));
	const whiteHatchPatternId = $derived(`scale-hatch-w-${cardSeed}-${minMidi}-${scaleTheme.id}`);
	const blackHatchPatternId = $derived(`scale-hatch-b-${cardSeed}-${minMidi}-${scaleTheme.id}`);

	const keys = $derived.by(() => {
		const whites: KeyGeom[] = [];
		const blacks: KeyGeom[] = [];
		let whiteIndex = 0;

		for (let i = 0; i < 24; i++) {
			const midi = minMidi + i;
			const pc = midiToChroma(midi);
			const octaveOffset = Math.floor(i / 12) * (7 * WHITE_WIDTH);
			const isBlack = !WHITE_PCS.has(pc);
			const pitchClass = formatChordLabel(midiToPitchClass(midi));
			const fullLabel = midiToLabel(midi);

			if (!isBlack) {
				whites.push({
					midi,
					pc,
					isBlack: false,
					x: whiteIndex * WHITE_WIDTH,
					width: WHITE_WIDTH,
					height: WHITE_HEIGHT,
					pitchClass,
					fullLabel
				});
				whiteIndex++;
			} else {
				const offset = BLACK_OFFSETS[pc] ?? 0;
				blacks.push({
					midi,
					pc,
					isBlack: true,
					x: octaveOffset + offset,
					width: BLACK_WIDTH,
					height: BLACK_HEIGHT,
					pitchClass,
					fullLabel
				});
			}
		}

		return { whites, blacks };
	});

	// Deterministic seeded roughjs paths for sketchy mode (never jitter on state updates)
	const sketchyPaths = $derived.by(() => {
		if (uiStyle !== 'sketchy') return { whites: [], blacks: [] };
		const whites = keys.whites.map((k) => ({
			midi: k.midi,
			paths: roughRectPaths(k.x + 1, 2.5, k.width - 2, k.height - 1, k.midi * 31 + cardSeed, {
				roughness: 0.9,
				bowing: 0.8,
				strokeWidth: 1.45,
				stroke: '#1C1917'
			})
		}));
		const blacks = keys.blacks.map((k) => ({
			midi: k.midi,
			paths: roughRectPaths(k.x + 0.5, 2.5, k.width - 1, k.height - 1, k.midi * 31 + cardSeed + 7, {
				roughness: 0.85,
				bowing: 0.75,
				strokeWidth: 1.45,
				stroke: '#1C1917'
			})
		}));
		return { whites, blacks };
	});

	const activePointers = new Map<number, number>();

	function handlePointerDown(e: PointerEvent, midi: number) {
		if (e.button !== 0 && e.pointerType === 'mouse') return;
		e.preventDefault();
		if (activePointers.has(e.pointerId)) {
			const prev = activePointers.get(e.pointerId)!;
			if (prev !== midi) {
				onNoteOff?.(prev);
			}
		}
		activePointers.set(e.pointerId, midi);
		onNoteOn?.(midi);
	}

	function releasePointer(e: PointerEvent, midi: number) {
		const held = activePointers.get(e.pointerId);
		if (held === midi) {
			activePointers.delete(e.pointerId);
			onNoteOff?.(midi);
		}
	}

	function releaseAllPointers() {
		if (activePointers.size === 0) return;
		const toRelease = [...activePointers.values()];
		activePointers.clear();
		for (const midi of toRelease) {
			onNoteOff?.(midi);
		}
	}

	function keyState(midi: number): 'matched' | 'live' | 'target' | 'idle' {
		const isTarget = targetNotes.has(midi);
		const isLive = liveNotes.has(midi);
		const isFlash = matchedFlashNotes.has(midi);
		if (isFlash || (isTarget && isLive)) return 'matched';
		if (isLive) return 'live';
		if (isTarget) return 'target';
		return 'idle';
	}

	function keyFill(midi: number, isBlack: boolean): string {
		const state = keyState(midi);
		if (state === 'matched') return isBlack ? '#22C55E' : '#16A34A';
		if (state === 'live') return isBlack ? '#60A5FA' : '#3B82F6';
		if (state === 'target') return isBlack ? '#EA580C' : '#FB923C';
		return isBlack ? 'var(--key-black)' : 'var(--key-white)';
	}
</script>

<svelte:window onblur={releaseAllPointers} />

<svg
	viewBox="0 0 700 180"
	class="w-full h-auto block select-none"
	style="touch-action: none;"
	role="group"
	aria-label="Two-octave piano keyboard"
>
	<defs>
		<!-- Layer 2 (Scale Context Overlay): visible yet balanced diagonal hatch for white & black keys -->
		<pattern
			id={whiteHatchPatternId}
			width="8"
			height="8"
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(45)"
		>
			<line
				x1="0"
				y1="0"
				x2="0"
				y2="8"
				stroke={scaleTheme.whiteStroke}
				stroke-width="2.1"
				stroke-opacity={scaleTheme.whiteHatchOpacity}
			/>
		</pattern>
		<pattern
			id={blackHatchPatternId}
			width="7"
			height="7"
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(45)"
		>
			<line
				x1="0"
				y1="0"
				x2="0"
				y2="7"
				stroke={scaleTheme.blackStroke}
				stroke-width="1.9"
				stroke-opacity={scaleTheme.blackHatchOpacity}
			/>
		</pattern>
	</defs>

	<!-- ============================================================ -->
	<!-- LAYER 1 + 2 + 3: White Keys (Fills, Scale Hatch/Dot, Root Ring, Labels) -->
	<!-- ============================================================ -->
	{#each keys.whites as key (key.midi)}
		{@const state = keyState(key.midi)}
		{@const inScale = scalePitchClasses.has(key.pc)}
		{@const isRoot = rootPitchClass !== null && rootPitchClass === key.pc}
		{@const isC = key.pc === 0}
		<g class="pointer-events-none">
			<!-- Layer 1: Base fill -->
			<rect
				x={key.x + 0.75}
				y="2"
				width={key.width - 1.5}
				height={key.height}
				rx={uiStyle === 'clean' ? 3 : 2}
				fill={keyFill(key.midi, false)}
				stroke={uiStyle === 'clean' ? 'var(--key-stroke)' : 'none'}
				stroke-width={uiStyle === 'clean' ? 1.5 : 0}
			/>

			<!-- Layer 2: Scale soft tint + diagonal hatch on neutral keys + corner dot on all scale keys -->
			{#if inScale}
				{#if state === 'idle'}
					<rect
						x={key.x + 2}
						y="3"
						width={key.width - 4}
						height={key.height - 2}
						rx="2"
						fill={scaleTheme.whiteStroke}
						fill-opacity={scaleTheme.whiteTintOpacity}
					/>
					<rect
						x={key.x + 2}
						y="3"
						width={key.width - 4}
						height={key.height - 2}
						rx="2"
						fill="url(#{whiteHatchPatternId})"
					/>
				{/if}
				<circle
					cx={key.x + key.width - 9}
					cy="167"
					r={state === 'idle' ? 3.2 : 2.8}
					fill={state === 'idle' ? scaleTheme.whiteStroke : '#FFFDF8'}
					fill-opacity={state === 'idle' ? 0.9 : 0.92}
				/>
			{/if}

			<!-- Note pitch-class badge for active/target/matched -->
			{#if state === 'target' || state === 'matched'}
				<circle
					cx={key.x + key.width / 2}
					cy="132"
					r="13"
					fill="#1C1917"
					fill-opacity="0.9"
				/>
				<text
					x={key.x + key.width / 2}
					y="136.5"
					text-anchor="middle"
					fill="#FFFDF8"
					font-size="11.5"
					font-weight="700"
					font-family="var(--font-chord)"
				>
					{key.pitchClass}
				</text>
			{:else if state === 'live'}
				<circle
					cx={key.x + key.width / 2}
					cy="132"
					r="11.5"
					fill="#FFFDF8"
					fill-opacity="0.94"
				/>
				<text
					x={key.x + key.width / 2}
					y="136"
					text-anchor="middle"
					fill="#1C1917"
					font-size="10.5"
					font-weight="700"
					font-family="var(--font-chord)"
				>
					{key.pitchClass}
				</text>
			{/if}

			<!-- Layer 3: Chord Root Marker (crisp outlined ring on matching root pitch class) -->
			{#if isRoot}
				<circle
					cx={key.x + key.width / 2}
					cy="132"
					r="16.5"
					fill="none"
					stroke={state === 'idle' ? 'var(--accent-scarlet)' : '#1C1917'}
					stroke-width="2.4"
				/>
				<circle
					cx={key.x + key.width / 2}
					cy="132"
					r="18.2"
					fill="none"
					stroke="#FFFDF8"
					stroke-width="1"
					stroke-opacity="0.85"
				/>
			{/if}

			{#if isC}
				<text
					x={key.x + 13}
					y="169"
					text-anchor="middle"
					fill={state === 'idle' ? '#78716C' : '#FFFDF8'}
					font-size="10"
					font-weight="600"
					font-family="var(--font-chord)"
				>
					{key.fullLabel}
				</text>
			{/if}
		</g>
	{/each}

	<!-- Layer 4a (Sketchy skin for white keys) -->
	{#if uiStyle === 'sketchy'}
		<g class="pointer-events-none">
			{#each sketchyPaths.whites as item (item.midi)}
				{#each item.paths as p}
					<path
						d={p.d}
						fill="none"
						stroke="var(--key-stroke)"
						stroke-width={p.strokeWidth}
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				{/each}
			{/each}
		</g>
	{/if}

	<!-- ============================================================ -->
	<!-- LAYER 1 + 2 + 3: Black Keys painted on top of white keys -->
	<!-- ============================================================ -->
	{#each keys.blacks as key (key.midi)}
		{@const state = keyState(key.midi)}
		{@const inScale = scalePitchClasses.has(key.pc)}
		{@const isRoot = rootPitchClass !== null && rootPitchClass === key.pc}
		<g class="pointer-events-none">
			<!-- Layer 1: Base fill -->
			<rect
				x={key.x}
				y="2"
				width={key.width}
				height={key.height}
				rx={uiStyle === 'clean' ? 3 : 2}
				fill={keyFill(key.midi, true)}
				stroke={uiStyle === 'clean' ? 'var(--key-black-stroke)' : 'none'}
				stroke-width={uiStyle === 'clean' ? 1.5 : 0}
			/>

			<!-- Layer 2: Scale hatch + top indicator dot on black keys -->
			{#if inScale}
				{#if state === 'idle'}
					<rect
						x={key.x + 1.5}
						y="3"
						width={key.width - 3}
						height={key.height - 2}
						rx="2"
						fill={scaleTheme.blackStroke}
						fill-opacity={scaleTheme.blackTintOpacity}
					/>
					<rect
						x={key.x + 1.5}
						y="3"
						width={key.width - 3}
						height={key.height - 2}
						rx="2"
						fill="url(#{blackHatchPatternId})"
					/>
				{/if}
				<circle
					cx={key.x + key.width / 2}
					cy="16"
					r={state === 'idle' ? 3.2 : 2.8}
					fill={state === 'idle' ? scaleTheme.blackStroke : '#FAF7F0'}
					fill-opacity={state === 'idle' ? 0.92 : 0.94}
				/>
			{/if}

			{#if state === 'target' || state === 'matched'}
				<circle
					cx={key.x + key.width / 2}
					cy="82"
					r="11"
					fill="#1C1917"
					fill-opacity="0.92"
				/>
				<text
					x={key.x + key.width / 2}
					y="85.5"
					text-anchor="middle"
					fill="#FFFDF8"
					font-size="9.5"
					font-weight="700"
					font-family="var(--font-chord)"
				>
					{key.pitchClass}
				</text>
			{:else if state === 'live'}
				<circle
					cx={key.x + key.width / 2}
					cy="82"
					r="9.5"
					fill="#FFFDF8"
					fill-opacity="0.94"
				/>
				<text
					x={key.x + key.width / 2}
					y="85.5"
					text-anchor="middle"
					fill="#1C1917"
					font-size="9"
					font-weight="700"
					font-family="var(--font-chord)"
				>
					{key.pitchClass}
				</text>
			{/if}

			<!-- Layer 3: Chord Root Marker on black key -->
			{#if isRoot}
				<circle
					cx={key.x + key.width / 2}
					cy="82"
					r="13.2"
					fill="none"
					stroke={state === 'idle' ? 'var(--accent-scarlet)' : '#FFFDF8'}
					stroke-width="2.2"
				/>
			{/if}
		</g>
	{/each}

	<!-- Layer 4a (Sketchy skin for black keys) -->
	{#if uiStyle === 'sketchy'}
		<g class="pointer-events-none">
			{#each sketchyPaths.blacks as item (item.midi)}
				{#each item.paths as p}
					<path
						d={p.d}
						fill="none"
						stroke="var(--key-black-stroke)"
						stroke-width={p.strokeWidth}
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				{/each}
			{/each}
		</g>
	{/if}

	<!-- ============================================================ -->
	<!-- LAYER 4b: Invariant Transparent Hitbox Layer (identical in sketchy & clean) -->
	<!-- ============================================================ -->
	{#each keys.whites as key (key.midi)}
		<rect
			x={key.x}
			y="0"
			width={key.width}
			height={WHITE_HEIGHT + 4}
			fill="transparent"
			class="cursor-pointer"
			role="button"
			tabindex="-1"
			aria-label={key.fullLabel}
			onpointerdown={(e) => handlePointerDown(e, key.midi)}
			onpointerup={(e) => releasePointer(e, key.midi)}
			onpointerleave={(e) => releasePointer(e, key.midi)}
			onpointercancel={(e) => releasePointer(e, key.midi)}
		/>
	{/each}
	{#each keys.blacks as key (key.midi)}
		<rect
			x={key.x}
			y="0"
			width={key.width}
			height={BLACK_HEIGHT + 4}
			fill="transparent"
			class="cursor-pointer"
			role="button"
			tabindex="-1"
			aria-label={key.fullLabel}
			onpointerdown={(e) => handlePointerDown(e, key.midi)}
			onpointerup={(e) => releasePointer(e, key.midi)}
			onpointerleave={(e) => releasePointer(e, key.midi)}
			onpointercancel={(e) => releasePointer(e, key.midi)}
		/>
	{/each}
</svg>
