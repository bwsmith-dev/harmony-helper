<script lang="ts">
	import { aiUsageStore, formatUsd } from '#lib/engine/aiUsage.svelte.ts';
	import { preferences } from '#lib/engine/preferences.svelte.ts';

	interface Props {
		variant?: 'pill' | 'inline';
	}

	let { variant = 'pill' }: Props = $props();

	let open = $state(false);
	let containerEl = $state<HTMLDivElement | null>(null);

	const toneBarClass = $derived(
		aiUsageStore.statusTone === 'danger'
			? 'bg-[var(--accent-scarlet)]'
			: aiUsageStore.statusTone === 'warn'
				? 'bg-[var(--target-fg)]'
				: 'bg-[var(--match-fg)]'
	);

	const toneDotClass = $derived(
		aiUsageStore.error
			? 'bg-[var(--accent-scarlet)]'
			: aiUsageStore.statusTone === 'danger'
				? 'bg-[var(--accent-scarlet)]'
				: aiUsageStore.statusTone === 'warn'
					? 'bg-[var(--target-fg)]'
					: 'bg-[var(--match-fg)]'
	);

	const updatedTime = $derived.by(() => {
		if (!aiUsageStore.checkedAt) return '';
		try {
			return new Date(aiUsageStore.checkedAt).toLocaleTimeString([], {
				hour: '2-digit',
				minute: '2-digit',
				second: '2-digit'
			});
		} catch {
			return '';
		}
	});

	const visible = $derived(
		aiUsageStore.supported || aiUsageStore.loading || Boolean(aiUsageStore.error)
	);

	function handleWindowClick(e: MouseEvent) {
		if (!open || !containerEl) return;
		if (!containerEl.contains(e.target as Node)) {
			open = false;
		}
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			open = false;
		}
	}
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

{#if variant === 'inline'}
	{#if visible}
		<div class="rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] p-2.5 space-y-1.5">
			<div class="flex items-center justify-between gap-2">
				<span class="font-ui text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
					OpenRouter Budget
				</span>
				<button
					type="button"
					onclick={() => void aiUsageStore.refresh()}
					disabled={aiUsageStore.loading}
					class="font-ui text-[10px] font-semibold px-1.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--card-bg)] text-[var(--ink-muted)] hover:border-[var(--border-ink)] hover:text-[var(--ink)] disabled:opacity-50 cursor-pointer"
				>
					{aiUsageStore.loading ? '…' : '↻ Refresh'}
				</button>
			</div>

			{#if aiUsageStore.error}
				<p class="font-ui text-[11px] text-[var(--accent-scarlet)]">{aiUsageStore.error}</p>
			{:else if aiUsageStore.usage !== null}
				<div class="flex items-baseline justify-between gap-2 font-code text-xs text-[var(--ink)]">
					<span class="font-semibold">
						{formatUsd(aiUsageStore.usage, true)}
						{#if aiUsageStore.limit !== null}
							<span class="font-normal text-[var(--ink-muted)]">
								/ {formatUsd(aiUsageStore.limit, true)}
							</span>
						{/if}
					</span>
					{#if aiUsageStore.limitRemaining !== null}
						<span class="text-[11px] text-[var(--match-fg)] font-semibold">
							{formatUsd(aiUsageStore.limitRemaining, true)} left
						</span>
					{/if}
				</div>

				{#if aiUsageStore.percentUsed !== null}
					<div class="h-1.5 w-full rounded-full bg-[var(--card-muted)] overflow-hidden">
						<div
							class="h-full rounded-full transition-all duration-300 {toneBarClass}"
							style="width: {Math.max(aiUsageStore.percentUsed > 0 ? 2 : 0, aiUsageStore.percentUsed)}%"
						></div>
					</div>
				{/if}

				<div class="flex items-center justify-between gap-2 font-ui text-[10px] text-[var(--ink-muted)]">
					<span>
						{#if aiUsageStore.usageDaily !== null}
							Today: <strong class="font-code text-[var(--ink)]">{formatUsd(aiUsageStore.usageDaily, true)}</strong>
						{:else}
							Free <code class="font-code">/key</code> check
						{/if}
					</span>
					{#if aiUsageStore.sessionDelta !== null && aiUsageStore.sessionDelta > 0}
						<span>
							Session: <strong class="font-code text-[var(--ink)]">+{formatUsd(aiUsageStore.sessionDelta, true)}</strong>
						</span>
					{/if}
				</div>
			{:else}
				<p class="font-ui text-[11px] text-[var(--ink-muted)]">Checking OpenRouter balance…</p>
			{/if}
		</div>
	{/if}
{:else if visible}
	<div bind:this={containerEl} class="relative inline-flex items-center">
		<button
			type="button"
			onclick={() => (open = !open)}
			aria-expanded={open}
			aria-haspopup="dialog"
			title="OpenRouter API Usage Monitor (free /key check)"
			class="inline-flex items-center gap-1.5 font-code text-[11px] px-2 py-1 rounded border border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] hover:bg-[var(--paper-blush)] transition-colors cursor-pointer"
		>
			<span
				class="w-1.5 h-1.5 rounded-full shrink-0 {toneDotClass} {aiUsageStore.loading ? 'animate-pulse' : ''}"
			></span>
			{#if aiUsageStore.error}
				<span class="font-ui text-[var(--accent-scarlet)] font-semibold">Budget !</span>
			{:else if aiUsageStore.usage !== null}
				<span class="font-semibold">{formatUsd(aiUsageStore.usage, true)}</span>
				{#if aiUsageStore.limit !== null}
					<span class="text-[var(--ink-muted)]">/ {formatUsd(aiUsageStore.limit, true)}</span>
				{/if}
			{:else}
				<span class="font-ui text-[var(--ink-muted)]">Budget…</span>
			{/if}
		</button>

		{#if open}
			<div
				role="dialog"
				aria-label="OpenRouter API Usage Monitor"
				class="absolute right-0 top-full mt-1.5 z-40 w-72 max-w-[calc(100vw-2rem)] rounded-md border-2 border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] shadow-[4px_4px_0px_var(--card-shadow)] p-3.5 space-y-3"
			>
				<!-- Header -->
				<div class="flex items-start justify-between gap-2 pb-2 border-b border-[var(--border-soft)]">
					<div class="min-w-0">
						<div class="font-ui text-xs font-semibold text-[var(--ink)]">
							OpenRouter Usage Monitor
						</div>
						{#if aiUsageStore.label}
							<div class="font-code text-[10px] text-[var(--ink-muted)] truncate" title={aiUsageStore.label}>
								Key: {aiUsageStore.label}
							</div>
						{/if}
					</div>
					<button
						type="button"
						onclick={() => void aiUsageStore.refresh()}
						disabled={aiUsageStore.loading}
						class="font-ui text-[11px] font-semibold px-2 py-0.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] disabled:opacity-50 cursor-pointer shrink-0"
					>
						{aiUsageStore.loading ? 'Syncing…' : '↻ Refresh'}
					</button>
				</div>

				{#if aiUsageStore.error}
					<div class="rounded border border-[var(--accent-scarlet)] bg-[var(--accent-scarlet-soft)] px-2.5 py-2 font-ui text-xs text-[var(--accent-scarlet)]">
						{aiUsageStore.error}
					</div>
				{:else if aiUsageStore.usage !== null}
					<!-- Budget Fill Bar -->
					{#if aiUsageStore.limit !== null && aiUsageStore.percentUsed !== null}
						<div class="space-y-1">
							<div class="flex items-center justify-between font-ui text-[11px]">
								<span class="text-[var(--ink-muted)]">Allowance used</span>
								<span class="font-code font-semibold text-[var(--ink)]">
									{aiUsageStore.percentUsed < 0.1 && aiUsageStore.percentUsed > 0
										? '<0.1%'
										: `${aiUsageStore.percentUsed.toFixed(1)}%`}
								</span>
							</div>
							<div class="h-2 w-full rounded-full border border-[var(--border-soft)] bg-[var(--card-muted)] overflow-hidden">
								<div
									class="h-full rounded-full transition-all duration-300 {toneBarClass}"
									style="width: {Math.max(aiUsageStore.percentUsed > 0 ? 2 : 0, aiUsageStore.percentUsed)}%"
								></div>
							</div>
						</div>
					{/if}

					<!-- Metrics Grid -->
					<div class="grid grid-cols-2 gap-2">
						<div class="rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] px-2.5 py-1.5">
							<div class="font-ui text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
								Total Spent
							</div>
							<div class="font-code text-sm font-semibold text-[var(--ink)]">
								{formatUsd(aiUsageStore.usage)}
							</div>
						</div>
						<div class="rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] px-2.5 py-1.5">
							<div class="font-ui text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
								Remaining
							</div>
							<div class="font-code text-sm font-semibold text-[var(--match-fg)]">
								{aiUsageStore.limitRemaining !== null ? formatUsd(aiUsageStore.limitRemaining) : 'Unlimited'}
							</div>
						</div>
						<div class="rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] px-2.5 py-1.5">
							<div class="font-ui text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
								Today
							</div>
							<div class="font-code text-xs font-semibold text-[var(--ink)]">
								{aiUsageStore.usageDaily !== null ? formatUsd(aiUsageStore.usageDaily) : '—'}
							</div>
						</div>
						<div class="rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] px-2.5 py-1.5">
							<div class="font-ui text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
								This Session
							</div>
							<div class="font-code text-xs font-semibold text-[var(--ink)]">
								{aiUsageStore.sessionDelta !== null ? `+${formatUsd(aiUsageStore.sessionDelta)}` : '—'}
							</div>
						</div>
					</div>
				{/if}

				<!-- Active Model Info -->
				<div class="rounded border border-[var(--border-soft)] bg-[var(--paper-blush)] px-2.5 py-1.5 space-y-0.5 font-ui text-[11px]">
					<div class="flex items-center justify-between gap-2">
						<span class="text-[var(--ink-muted)]">Model</span>
						<span class="font-code text-[10px] font-semibold text-[var(--ink)] truncate max-w-[175px]" title={preferences.activeAIProfile.model}>
							{preferences.activeAIProfile.model || preferences.serverDefaultModel}
						</span>
					</div>
					<div class="flex items-center justify-between gap-2">
						<span class="text-[var(--ink-muted)]">Reasoning</span>
						<span class="font-code text-[10px] font-semibold text-[var(--ink)]">
							{preferences.activeAIProfile.reasoningEffort}
						</span>
					</div>
				</div>

				<!-- Footer -->
				<div class="flex items-center justify-between font-ui text-[10px] text-[var(--ink-muted)]">
					<span>Free <code class="font-code">/api/v1/key</code> · $0 cost</span>
					{#if updatedTime}
						<span>Updated {updatedTime}</span>
					{/if}
				</div>
			</div>
		{/if}
	</div>
{/if}
