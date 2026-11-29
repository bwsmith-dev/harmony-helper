import { preferences } from '#lib/engine/preferences.svelte.ts';
import type { AIProviderProfile, OpenRouterUsageInfo } from '#lib/types.ts';

function isClientProfileOpenRouter(profile?: Partial<AIProviderProfile> | null): boolean {
	if (!profile) return true;
	if (profile.kind === 'local') return false;
	if (profile.kind === 'server-env') return true;
	const base = (profile.baseURL || 'https://openrouter.ai/api/v1').toLowerCase();
	return base.includes('openrouter.ai');
}

export function formatUsd(amount: number | null | undefined, compact = false): string {
	if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
	const abs = Math.abs(amount);
	const sign = amount < 0 ? '-' : '';
	if (compact) {
		if (abs === 0) return '$0.00';
		if (abs < 0.01) return `${sign}$${abs.toFixed(4)}`;
		if (abs < 1) return `${sign}$${abs.toFixed(3)}`;
		return `${sign}$${abs.toFixed(2)}`;
	}
	if (abs === 0) return '$0.00';
	if (abs < 0.1) return `${sign}$${abs.toFixed(4)}`;
	if (abs < 1) return `${sign}$${abs.toFixed(3)}`;
	return `${sign}$${abs.toFixed(2)}`;
}

class AIUsageStore {
	supported = $state(false);
	loading = $state(false);
	error = $state<string | null>(null);
	usage = $state<number | null>(null);
	usageDaily = $state<number | null>(null);
	usageWeekly = $state<number | null>(null);
	usageMonthly = $state<number | null>(null);
	limit = $state<number | null>(null);
	limitRemaining = $state<number | null>(null);
	isFreeTier = $state(false);
	label = $state<string | null>(null);
	checkedAt = $state<number | null>(null);

	private sessionStartByKey = new Map<string, number>();
	private activeKeySignature = $state<string>('default');
	private requestSeq = 0;
	private delayedTimer: ReturnType<typeof setTimeout> | null = null;

	get percentUsed(): number | null {
		if (this.usage === null || this.limit === null || this.limit <= 0) return null;
		return Math.min(100, Math.max(0, (this.usage / this.limit) * 100));
	}

	get sessionDelta(): number | null {
		if (this.usage === null) return null;
		const start = this.sessionStartByKey.get(this.activeKeySignature);
		if (start === undefined) return null;
		return Math.max(0, this.usage - start);
	}

	get statusTone(): 'ok' | 'warn' | 'danger' {
		const pct = this.percentUsed;
		if (pct === null) return 'ok';
		if (pct >= 90) return 'danger';
		if (pct >= 70) return 'warn';
		return 'ok';
	}

	scheduleRefresh(delayMs = 500, profile?: Partial<AIProviderProfile>): void {
		if (this.delayedTimer) {
			clearTimeout(this.delayedTimer);
		}
		this.delayedTimer = setTimeout(() => {
			this.delayedTimer = null;
			void this.refresh(profile);
		}, delayMs);
	}

	async refresh(profileOverride?: Partial<AIProviderProfile>): Promise<void> {
		const profile = profileOverride ?? preferences.activeAIProfile;
		const seq = ++this.requestSeq;

		if (!isClientProfileOpenRouter(profile)) {
			this.supported = false;
			this.loading = false;
			this.error = null;
			return;
		}

		this.loading = true;
		this.error = null;

		try {
			const res = await fetch('/api/ai/usage', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ provider: profile })
			});

			if (seq !== this.requestSeq) return;

			const data = (await res.json().catch(() => null)) as OpenRouterUsageInfo | null;
			if (!data) {
				this.error = `Usage check failed (HTTP ${res.status}).`;
				return;
			}

			this.supported = Boolean(data.supported);
			this.checkedAt = data.checkedAt ?? Date.now();

			if (!data.supported) {
				this.error = null;
				return;
			}

			if (!res.ok || data.error) {
				this.error = data.error || `Usage check failed (HTTP ${res.status}).`;
				return;
			}

			this.usage = data.usage;
			this.usageDaily = data.usageDaily;
			this.usageWeekly = data.usageWeekly;
			this.usageMonthly = data.usageMonthly;
			this.limit = data.limit;
			this.limitRemaining = data.limitRemaining;
			this.isFreeTier = Boolean(data.isFreeTier);
			this.label = data.label;
			this.error = null;

			const keySig = data.label || (profile.apiKey ? `byok:${profile.apiKey.slice(-6)}` : 'server-env');
			this.activeKeySignature = keySig;
			if (data.usage !== null && !this.sessionStartByKey.has(keySig)) {
				this.sessionStartByKey.set(keySig, data.usage);
			}
		} catch (err) {
			if (seq !== this.requestSeq) return;
			this.error = err instanceof Error ? err.message : 'Network error checking OpenRouter usage.';
		} finally {
			if (seq === this.requestSeq) {
				this.loading = false;
			}
		}
	}
}

export const aiUsageStore = new AIUsageStore();
