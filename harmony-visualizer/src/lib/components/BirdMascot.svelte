<script lang="ts">
	import { Spring } from 'svelte/motion';
	import { chatStore } from '#lib/engine/chats.svelte.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';
	import { worksheetStore } from '#lib/engine/worksheet.svelte.ts';

	const flightEnabled = $derived(
		preferences.uiStyle === 'sketchy' && !preferences.prefersReducedMotion
	);

	const pos = new Spring({ x: 48, y: 14 }, { stiffness: 0.14, damping: 0.68 });
	let hasTarget = $state(false);

	const isFlying = $derived.by(() => {
		const dx = pos.target.x - pos.current.x;
		const dy = pos.target.y - pos.current.y;
		return Math.hypot(dx, dy) > 8;
	});

	const facingLeft = $derived(isFlying && pos.target.x < pos.current.x);

	function getActivePerch(): HTMLElement | null {
		if (preferences.activeWorkspace === 'chat') {
			return chatStore.getPerchElement(chatStore.activeCardKey);
		}
		return worksheetStore.getPerchElement(worksheetStore.activeIndex);
	}

	function getActiveCard(): HTMLElement | null {
		if (preferences.activeWorkspace === 'chat') {
			return chatStore.getCardElement(chatStore.activeCardKey);
		}
		return worksheetStore.getCardElement(worksheetStore.activeIndex);
	}

	function updatePerchTarget() {
		if (typeof window === 'undefined' || !flightEnabled) return;

		const cardPerch = getActivePerch();
		if (cardPerch) {
			const rect = cardPerch.getBoundingClientRect();
			const targetX = rect.left + window.scrollX + rect.width / 2 - 14;
			const targetY = rect.top + window.scrollY + rect.height / 2 - 14;
			if (!hasTarget) {
				pos.set({ x: targetX, y: targetY }, { instant: true });
				hasTarget = true;
			} else if (Math.hypot(targetX - pos.target.x, targetY - pos.target.y) > 0.5) {
				pos.target = { x: targetX, y: targetY };
			}
		} else {
			hasTarget = false;
		}
	}

	$effect(() => {
		// Re-run whenever active workspace, active card, perch registry, sidebar state, or flight toggle changes
		void preferences.activeWorkspace;
		void worksheetStore.activeIndex;
		void worksheetStore.perchRevision;
		void chatStore.activeCardKey;
		void chatStore.perchRevision;
		void preferences.sidebarOpen;
		void flightEnabled;

		if (!flightEnabled) return;

		const raf = requestAnimationFrame(() => updatePerchTarget());
		const handleResize = () => updatePerchTarget();
		window.addEventListener('resize', handleResize);

		let ro: ResizeObserver | null = null;
		if (typeof ResizeObserver !== 'undefined' && typeof document !== 'undefined') {
			ro = new ResizeObserver(() => updatePerchTarget());
			ro.observe(document.body);
		}

		return () => {
			cancelAnimationFrame(raf);
			window.removeEventListener('resize', handleResize);
			ro?.disconnect();
		};
	});

	function handleBirdClick() {
		const cardEl = getActiveCard();
		if (!cardEl) {
			window.scrollTo({ top: 0, behavior: 'smooth' });
			return;
		}
		const topbarHeight =
			parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-height')) ||
			57;
		const rect = cardEl.getBoundingClientRect();
		const inView = rect.top >= topbarHeight + 12 && rect.bottom <= window.innerHeight;
		if (inView) {
			window.scrollTo({ top: 0, behavior: 'smooth' });
		} else {
			cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
		}
	}
</script>

{#if flightEnabled && hasTarget}
	<button
		type="button"
		onclick={handleBirdClick}
		title="Active exercise perch (click to scroll)"
		aria-label="Scroll to active exercise card"
		class="absolute z-[15] w-7 h-7 flex items-center justify-center cursor-pointer focus:outline-none"
		style="left: {pos.current.x}px; top: {pos.current.y}px; transform: {facingLeft
			? 'scaleX(-1)'
			: 'scaleX(1)'};"
	>
		{#if isFlying}
			<!-- In-flight pose: raised wing, slight forward tilt -->
			<svg
				viewBox="0 0 28 28"
				width="28"
				height="28"
				class="block"
				style="transform: rotate(-10deg);"
				aria-hidden="true"
			>
				<path d="M4 17 L9 14 L8 19 Z" fill="var(--accent-scarlet)" stroke="#1C1917" stroke-width="1.3" stroke-linejoin="round" />
				<path
					d="M8 16 C10 11, 17 10, 21 12 C23 13, 22 17, 18 18.5 C14 20, 9.5 19, 8 16 Z"
					fill="var(--accent-scarlet)"
					stroke="#1C1917"
					stroke-width="1.35"
					stroke-linejoin="round"
				/>
				<path
					d="M12 13 C11 7, 15 4, 19 6 C17 9, 16 11, 15 13 Z"
					fill="#FDE8E5"
					stroke="#1C1917"
					stroke-width="1.3"
					stroke-linejoin="round"
				/>
				<path d="M21.5 12.2 L25.5 13 L21.5 14.5 Z" fill="#1C1917" />
				<circle cx="19.2" cy="13" r="1.05" fill="#1C1917" />
			</svg>
		{:else}
			<!-- Perched pose: folded wing, cozy silhouette -->
			<svg viewBox="0 0 28 28" width="28" height="28" class="block" aria-hidden="true">
				<path d="M13 21 L12 24 M16.5 21 L17 24" stroke="#1C1917" stroke-width="1.3" stroke-linecap="round" />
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
		{/if}
	</button>
{/if}
