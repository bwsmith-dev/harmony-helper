<script lang="ts">
	import { DEFAULT_MIN_MIDI, midiToLabel, midiToPitchClass } from '#lib/engine/music.ts';

	interface Props {
		targetNotes: ReadonlySet<number>;
		liveNotes: ReadonlySet<number>;
		minMidi?: number;
		onNoteOn?: (midi: number) => void;
		onNoteOff?: (midi: number) => void;
	}

	let {
		targetNotes,
		liveNotes,
		minMidi = DEFAULT_MIN_MIDI,
		onNoteOn,
		onNoteOff
	}: Props = $props();

	interface KeyGeom {
		midi: number;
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

	const keys = $derived.by(() => {
		const whites: KeyGeom[] = [];
		const blacks: KeyGeom[] = [];
		let whiteIndex = 0;

		for (let i = 0; i < 24; i++) {
			const midi = minMidi + i;
			const pc = ((midi % 12) + 12) % 12;
			const octaveOffset = Math.floor(i / 12) * (7 * WHITE_WIDTH);
			const isBlack = !WHITE_PCS.has(pc);
			const pitchClass = midiToPitchClass(midi);
			const fullLabel = midiToLabel(midi);

			if (!isBlack) {
				whites.push({
					midi,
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

	function keyFill(midi: number, isBlack: boolean): string {
		const isTarget = targetNotes.has(midi);
		const isLive = liveNotes.has(midi);
		if (isTarget && isLive) return isBlack ? '#22C55E' : '#16A34A';
		if (isLive) return isBlack ? '#60A5FA' : '#3B82F6';
		if (isTarget) return isBlack ? '#EA580C' : '#FB923C';
		return isBlack ? '#292524' : '#FFFDF8';
	}

	function keyState(midi: number): 'matched' | 'live' | 'target' | 'idle' {
		const isTarget = targetNotes.has(midi);
		const isLive = liveNotes.has(midi);
		if (isTarget && isLive) return 'matched';
		if (isLive) return 'live';
		if (isTarget) return 'target';
		return 'idle';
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
	<!-- 14 white keys first for automatic z-order -->
	{#each keys.whites as key (key.midi)}
		{@const state = keyState(key.midi)}
		{@const isC = key.midi % 12 === 0}
		<g
			class="cursor-pointer"
			role="button"
			tabindex="-1"
			aria-label={key.fullLabel}
			onpointerdown={(e) => handlePointerDown(e, key.midi)}
			onpointerup={(e) => releasePointer(e, key.midi)}
			onpointerleave={(e) => releasePointer(e, key.midi)}
			onpointercancel={(e) => releasePointer(e, key.midi)}
		>
			<rect
				x={key.x + 0.75}
				y="2"
				width={key.width - 1.5}
				height={key.height}
				rx="3"
				fill={keyFill(key.midi, false)}
				stroke="#1C1917"
				stroke-width="1.5"
			/>

			{#if state === 'target' || state === 'matched'}
				<circle
					cx={key.x + key.width / 2}
					cy="132"
					r="13"
					fill="#1C1917"
					fill-opacity="0.88"
					class="pointer-events-none"
				/>
				<text
					x={key.x + key.width / 2}
					y="136.5"
					text-anchor="middle"
					fill="#FFFDF8"
					font-size="11.5"
					font-weight="700"
					font-family="var(--font-mono)"
					class="pointer-events-none"
				>
					{key.pitchClass}
				</text>
			{:else if state === 'live'}
				<circle
					cx={key.x + key.width / 2}
					cy="132"
					r="11"
					fill="#FFFDF8"
					fill-opacity="0.92"
					class="pointer-events-none"
				/>
				<text
					x={key.x + key.width / 2}
					y="136"
					text-anchor="middle"
					fill="#1C1917"
					font-size="10.5"
					font-weight="700"
					font-family="var(--font-mono)"
					class="pointer-events-none"
				>
					{key.pitchClass}
				</text>
			{/if}

			{#if isC}
				<text
					x={key.x + key.width / 2}
					y="167"
					text-anchor="middle"
					fill={state === 'idle' ? '#78716C' : '#FFFDF8'}
					font-size="10.5"
					font-weight="600"
					font-family="var(--font-mono)"
					class="pointer-events-none"
				>
					{key.fullLabel}
				</text>
			{/if}
		</g>
	{/each}

	<!-- 10 black keys painted on top -->
	{#each keys.blacks as key (key.midi)}
		{@const state = keyState(key.midi)}
		<g
			class="cursor-pointer"
			role="button"
			tabindex="-1"
			aria-label={key.fullLabel}
			onpointerdown={(e) => handlePointerDown(e, key.midi)}
			onpointerup={(e) => releasePointer(e, key.midi)}
			onpointerleave={(e) => releasePointer(e, key.midi)}
			onpointercancel={(e) => releasePointer(e, key.midi)}
		>
			<rect
				x={key.x}
				y="2"
				width={key.width}
				height={key.height}
				rx="3"
				fill={keyFill(key.midi, true)}
				stroke="#1C1917"
				stroke-width="1.5"
			/>

			{#if state === 'target' || state === 'matched'}
				<circle
					cx={key.x + key.width / 2}
					cy="84"
					r="11"
					fill="#1C1917"
					fill-opacity="0.9"
					class="pointer-events-none"
				/>
				<text
					x={key.x + key.width / 2}
					y="88"
					text-anchor="middle"
					fill="#FFFDF8"
					font-size="9.5"
					font-weight="700"
					font-family="var(--font-mono)"
					class="pointer-events-none"
				>
					{key.pitchClass}
				</text>
			{:else if state === 'live'}
				<circle
					cx={key.x + key.width / 2}
					cy="84"
					r="9.5"
					fill="#FFFDF8"
					fill-opacity="0.92"
					class="pointer-events-none"
				/>
				<text
					x={key.x + key.width / 2}
					y="87.5"
					text-anchor="middle"
					fill="#1C1917"
					font-size="9"
					font-weight="700"
					font-family="var(--font-mono)"
					class="pointer-events-none"
				>
					{key.pitchClass}
				</text>
			{/if}
		</g>
	{/each}
</svg>
