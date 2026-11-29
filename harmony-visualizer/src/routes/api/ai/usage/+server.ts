import { json } from '@sveltejs/kit';
import { formatAIError, resolveOpenRouterKeyConfig } from '#lib/server/ai.ts';
import type { AIProviderProfile, OpenRouterUsageInfo } from '#lib/types.ts';
import type { RequestHandler } from './$types';

const USAGE_TIMEOUT_MS = 8_000;

interface OpenRouterKeyPayload {
	data?: {
		label?: string | null;
		usage?: number | null;
		usage_daily?: number | null;
		usage_weekly?: number | null;
		usage_monthly?: number | null;
		limit?: number | null;
		limit_remaining?: number | null;
		is_free_tier?: boolean;
	};
	error?: { message?: string } | string;
}

function toFiniteNumber(val: unknown): number | null {
	return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export const POST: RequestHandler = async ({ request, fetch: kitFetch }) => {
	try {
		const body = (await request.json().catch(() => ({}))) as {
			provider?: Partial<AIProviderProfile>;
		};

		const resolved = resolveOpenRouterKeyConfig(body.provider);
		if (!resolved.supported) {
			const payload: OpenRouterUsageInfo = {
				supported: false,
				usage: null,
				usageDaily: null,
				usageWeekly: null,
				usageMonthly: null,
				limit: null,
				limitRemaining: null,
				isFreeTier: false,
				label: null,
				checkedAt: Date.now()
			};
			return json(payload);
		}

		const endpoint = `${resolved.baseURL.replace(/\/+$/, '')}/key`;
		const fetcher = typeof kitFetch === 'function' ? kitFetch : fetch;
		const upstream = await fetcher(endpoint, {
			method: 'GET',
			headers: {
				Authorization: `Bearer ${resolved.apiKey}`
			},
			signal: AbortSignal.timeout(USAGE_TIMEOUT_MS)
		});

		const rawData = (await upstream.json().catch(() => ({}))) as OpenRouterKeyPayload;

		if (!upstream.ok) {
			const upstreamMsg =
				typeof rawData.error === 'string'
					? rawData.error
					: rawData.error?.message || `OpenRouter /key returned HTTP ${upstream.status}`;
			return json(
				{
					supported: true,
					usage: null,
					usageDaily: null,
					usageWeekly: null,
					usageMonthly: null,
					limit: null,
					limitRemaining: null,
					isFreeTier: false,
					label: null,
					checkedAt: Date.now(),
					error: formatAIError(upstreamMsg)
				} satisfies OpenRouterUsageInfo,
				{ status: upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502 }
			);
		}

		const data = rawData.data ?? {};
		const usage = toFiniteNumber(data.usage) ?? 0;
		const limit = toFiniteNumber(data.limit);
		const rawRemaining = toFiniteNumber(data.limit_remaining);
		const limitRemaining =
			rawRemaining !== null ? rawRemaining : limit !== null ? Math.max(0, limit - usage) : null;

		const payload: OpenRouterUsageInfo = {
			supported: true,
			usage,
			usageDaily: toFiniteNumber(data.usage_daily),
			usageWeekly: toFiniteNumber(data.usage_weekly),
			usageMonthly: toFiniteNumber(data.usage_monthly),
			limit,
			limitRemaining,
			isFreeTier: Boolean(data.is_free_tier),
			label: typeof data.label === 'string' && data.label.trim() ? data.label.trim() : null,
			checkedAt: Date.now()
		};

		return json(payload);
	} catch (err) {
		return json(
			{
				supported: true,
				usage: null,
				usageDaily: null,
				usageWeekly: null,
				usageMonthly: null,
				limit: null,
				limitRemaining: null,
				isFreeTier: false,
				label: null,
				checkedAt: Date.now(),
				error: formatAIError(err)
			} satisfies OpenRouterUsageInfo,
			{ status: 500 }
		);
	}
};
