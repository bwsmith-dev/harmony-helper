<script lang="ts">
	import { CHORDBOOK_SPEC } from '#lib/chordbookSpec.ts';
	import OpenRouterUsageBadge from '#lib/components/OpenRouterUsageBadge.svelte';
	import { aiUsageStore } from '#lib/engine/aiUsage.svelte.ts';
	import {
		DEFAULT_OPENROUTER_MODEL,
		preferences
	} from '#lib/engine/preferences.svelte.ts';
	import type { AIProviderKind, ReasoningEffort } from '#lib/types.ts';

	interface Props {
		open: boolean;
		onClose: () => void;
	}

	let { open, onClose }: Props = $props();

	const OPENROUTER_MODEL_PRESETS = [
		'deepseek/deepseek-v4.1-flash',
		'anthropic/claude-haiku-5.5',
		'openai/gpt-6.1-terra',
		'openai/gpt-6-luna',
		'anthropic/claude-sonnet-5.5'
	];

	const REASONING_EFFORT_OPTIONS: Array<{ value: ReasoningEffort; label: string }> = [
		{ value: 'default', label: 'Default (Provider)' },
		{ value: 'low', label: 'Low (Fast / Cheap)' },
		{ value: 'medium', label: 'Medium' },
		{ value: 'high', label: 'High' }
	];

	let selectedId = $state<string>(preferences.activeAIProfileId);
	let testing = $state(false);
	let testResult = $state<{ ok: boolean; message: string } | null>(null);
	let copiedSpec = $state(false);

	$effect(() => {
		if (open) {
			selectedId = preferences.activeAIProfileId;
			testResult = null;
			void aiUsageStore.refresh(preferences.activeAIProfile);
		}
	});

	const editingProfile = $derived(
		preferences.aiProfiles.find((p) => p.id === selectedId) ?? preferences.activeAIProfile
	);

	const isBuiltIn = $derived(editingProfile.id === 'server-env' || editingProfile.id === 'local');

	function selectProfile(id: string) {
		selectedId = id;
		preferences.selectAIProfile(id);
		testResult = null;
	}

	function handleAddCustom() {
		const created = preferences.addAIProfile({
			label: 'Custom OpenRouter',
			kind: 'openrouter',
			baseURL: 'https://openrouter.ai/api/v1',
			apiKey: '',
			model: preferences.serverDefaultModel || DEFAULT_OPENROUTER_MODEL,
			reasoningEffort: 'low'
		});
		selectedId = created.id;
		testResult = null;
	}

	function handleDuplicate() {
		const dup = preferences.duplicateAIProfile(editingProfile.id);
		if (dup) {
			selectedId = dup.id;
			testResult = null;
		}
	}

	function handleDelete() {
		if (isBuiltIn) return;
		const idToRemove = editingProfile.id;
		preferences.deleteAIProfile(idToRemove);
		selectedId = preferences.activeAIProfileId;
		testResult = null;
	}

	function handleKindChange(kind: AIProviderKind) {
		if (kind === 'local') {
			preferences.updateAIProfile(editingProfile.id, {
				kind,
				baseURL: editingProfile.baseURL.includes('openrouter.ai')
					? 'http://localhost:1234/v1'
					: editingProfile.baseURL,
				reasoningEffort: 'default'
			});
		} else if (kind === 'openrouter') {
			preferences.updateAIProfile(editingProfile.id, {
				kind,
				baseURL: editingProfile.baseURL.includes('localhost')
					? 'https://openrouter.ai/api/v1'
					: editingProfile.baseURL,
				reasoningEffort: editingProfile.reasoningEffort === 'default' ? 'low' : editingProfile.reasoningEffort
			});
		} else {
			preferences.updateAIProfile(editingProfile.id, {
				kind,
				reasoningEffort: editingProfile.reasoningEffort === 'default' ? 'low' : editingProfile.reasoningEffort
			});
		}
		testResult = null;
	}

	async function handleTestConnection() {
		testing = true;
		testResult = null;
		try {
			const res = await fetch('/api/ai/test', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ provider: editingProfile })
			});
			const data = (await res.json()) as {
				ok?: boolean;
				reply?: string;
				model?: string;
				error?: string;
			};
			if (data.ok) {
				testResult = {
					ok: true,
					message: `Connected to ${data.model ?? editingProfile.model} — replied "${data.reply ?? 'OK'}".`
				};
				aiUsageStore.scheduleRefresh(500, editingProfile);
			} else {
				testResult = {
					ok: false,
					message: data.error || `Request failed (HTTP ${res.status})`
				};
			}
		} catch (err) {
			testResult = {
				ok: false,
				message: err instanceof Error ? err.message : 'Network error while testing connection.'
			};
		} finally {
			testing = false;
		}
	}

	async function handleCopyDslSpec() {
		try {
			await navigator.clipboard.writeText(CHORDBOOK_SPEC);
			copiedSpec = true;
			setTimeout(() => {
				copiedSpec = false;
			}, 2000);
		} catch {
			// Ignore clipboard failures
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			onClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<!-- Backdrop -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		onclick={onClose}
		class="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
	>
		<!-- Modal Panel -->
		<div
			onclick={(e) => e.stopPropagation()}
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			aria-label="AI Provider Settings"
			class="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-md border-2 border-[var(--border-ink)] bg-[var(--card-bg)] text-[var(--ink)] shadow-[6px_6px_0px_var(--card-shadow)] p-5"
		>
			<!-- Header -->
			<div class="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-[var(--border-soft)]">
				<div>
					<h2 class="font-editorial text-xl font-semibold text-[var(--ink)]">
						AI Provider Settings
					</h2>
					<p class="font-ui text-xs text-[var(--ink-muted)] mt-0.5">
						Configure OpenRouter (BYOK), Local OpenAI-compatible servers, or server <code class="font-code">.env</code> defaults. Profiles switch in 1 click from the Chat header.
					</p>
				</div>
				<button
					type="button"
					onclick={onClose}
					aria-label="Close AI Settings"
					class="font-ui text-sm px-2 py-0.5 rounded border border-[var(--border-soft)] hover:border-[var(--border-ink)] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
				>
					✕
				</button>
			</div>

			<div class="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-4">
				<!-- Left: Profile List -->
				<div class="space-y-1.5">
					<div class="flex items-center justify-between mb-1">
						<span class="font-ui text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
							Profiles
						</span>
						<button
							type="button"
							onclick={handleAddCustom}
							class="font-ui text-[11px] font-semibold px-1.5 py-0.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] cursor-pointer"
						>
							+ Add
						</button>
					</div>

					{#each preferences.aiProfiles as prof (prof.id)}
						{@const isSelected = editingProfile.id === prof.id}
						<button
							type="button"
							onclick={() => selectProfile(prof.id)}
							class="w-full text-left px-2.5 py-2 rounded border transition-colors cursor-pointer {isSelected
								? 'border-[var(--border-ink)] bg-[var(--paper-blush)] font-semibold'
								: 'border-[var(--border-soft)] bg-[var(--paper-bg)] hover:border-[var(--border-ink)]'}"
						>
							<div class="flex items-center justify-between gap-1">
								<span class="font-ui text-xs truncate text-[var(--ink)]">{prof.label}</span>
								{#if preferences.activeAIProfileId === prof.id}
									<span class="w-2 h-2 rounded-full bg-[var(--accent-scarlet)] shrink-0" title="Active profile"></span>
								{/if}
							</div>
							<div class="font-code text-[10px] text-[var(--ink-muted)] truncate mt-0.5">
								{prof.model || prof.kind}
							</div>
						</button>
					{/each}

					<div class="pt-2 border-t border-[var(--border-soft)] text-[11px] font-ui text-[var(--ink-muted)]">
						Server <code class="font-code">.env</code> key:
						<span
							class="font-semibold {preferences.hasServerKey
								? 'text-[var(--match-fg)]'
								: 'text-[var(--ink-muted)]'}"
						>
							{preferences.hasServerKey ? 'Configured' : 'Not set'}
						</span>
					</div>

					<OpenRouterUsageBadge variant="inline" />
				</div>

				<!-- Right: Selected Profile Editor -->
				<div class="space-y-3">
					<div>
						<label class="block font-ui text-xs font-semibold text-[var(--ink)] mb-1" for="ai-prof-label">
							Profile Label
						</label>
						<input
							id="ai-prof-label"
							type="text"
							value={editingProfile.label}
							oninput={(e) =>
								preferences.updateAIProfile(editingProfile.id, {
									label: (e.currentTarget as HTMLInputElement).value
								})}
							class="w-full font-ui text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] focus:outline-none"
						/>
					</div>

					<div>
						<span class="block font-ui text-xs font-semibold text-[var(--ink)] mb-1">Provider Kind</span>
						<div class="inline-flex rounded border border-[var(--border-ink)] overflow-hidden bg-[var(--paper-bg)]">
							{#each [
								{ id: 'server-env', label: 'Server (.env)' },
								{ id: 'openrouter', label: 'OpenRouter' },
								{ id: 'local', label: 'Local Server' }
							] as opt (opt.id)}
								<button
									type="button"
									onclick={() => handleKindChange(opt.id as AIProviderKind)}
									class="font-ui text-xs font-semibold px-2.5 py-1 transition-colors cursor-pointer border-r last:border-r-0 border-[var(--border-ink)] {editingProfile.kind ===
									opt.id
										? 'bg-[var(--ink)] text-[var(--ink-inverse)]'
										: 'text-[var(--ink)] hover:bg-[var(--card-muted)]'}"
								>
									{opt.label}
								</button>
							{/each}
						</div>
					</div>

					{#if editingProfile.kind !== 'server-env'}
						<div>
							<div class="flex items-center justify-between mb-1">
								<label class="font-ui text-xs font-semibold text-[var(--ink)]" for="ai-prof-url">
									Base URL (OpenAI-Compatible)
								</label>
								{#if editingProfile.kind === 'local'}
									<div class="flex items-center gap-1">
										<button
											type="button"
											onclick={() =>
												preferences.updateAIProfile(editingProfile.id, {
													baseURL: 'http://localhost:1234/v1'
												})}
											class="font-code text-[10px] px-1.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--card-muted)] hover:border-[var(--border-ink)] cursor-pointer"
										>
											LM Studio :1234
										</button>
										<button
											type="button"
											onclick={() =>
												preferences.updateAIProfile(editingProfile.id, {
													baseURL: 'http://localhost:11434/v1'
												})}
											class="font-code text-[10px] px-1.5 py-0.5 rounded border border-[var(--border-soft)] bg-[var(--card-muted)] hover:border-[var(--border-ink)] cursor-pointer"
										>
											Ollama :11434
										</button>
									</div>
								{/if}
							</div>
							<input
								id="ai-prof-url"
								type="url"
								value={editingProfile.baseURL}
								oninput={(e) =>
									preferences.updateAIProfile(editingProfile.id, {
										baseURL: (e.currentTarget as HTMLInputElement).value
									})}
								placeholder="https://openrouter.ai/api/v1"
								class="w-full font-code text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] focus:outline-none"
							/>
						</div>

						<div>
							<label class="block font-ui text-xs font-semibold text-[var(--ink)] mb-1" for="ai-prof-key">
								API Key {editingProfile.kind === 'local' ? '(optional for local servers)' : '(stored locally; leave blank to use server .env key)'}
							</label>
							<input
								id="ai-prof-key"
								type="password"
								value={editingProfile.apiKey}
								oninput={(e) =>
									preferences.updateAIProfile(editingProfile.id, {
										apiKey: (e.currentTarget as HTMLInputElement).value
									})}
								placeholder={editingProfile.kind === 'local' ? 'Leave blank if not required' : 'sk-or-v1-... (or leave blank for .env)'}
								autocomplete="off"
								class="w-full font-code text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] focus:outline-none"
							/>
						</div>
					{:else}
						<div class="rounded border border-[var(--border-soft)] bg-[var(--paper-blush)] p-2.5 font-ui text-xs text-[var(--ink-muted)]">
							Uses <code class="font-code">OPENROUTER_API_KEY</code> and <code class="font-code">OPENROUTER_BASE_URL</code> from your server <code class="font-code">.env</code> file (never sent to the browser).
						</div>
					{/if}

					<div>
						<label class="block font-ui text-xs font-semibold text-[var(--ink)] mb-1" for="ai-prof-model">
							Model ID
						</label>
						<input
							id="ai-prof-model"
							type="text"
							value={editingProfile.model}
							oninput={(e) =>
								preferences.updateAIProfile(editingProfile.id, {
									model: (e.currentTarget as HTMLInputElement).value
								})}
							placeholder={DEFAULT_OPENROUTER_MODEL}
							class="w-full font-code text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] focus:outline-none"
						/>
						{#if editingProfile.kind !== 'local'}
							<div class="flex flex-wrap gap-1 mt-1.5">
								{#each OPENROUTER_MODEL_PRESETS as preset (preset)}
									<button
										type="button"
										onclick={() =>
											preferences.updateAIProfile(editingProfile.id, { model: preset })}
										class="font-code text-[10px] px-1.5 py-0.5 rounded border transition-colors cursor-pointer {editingProfile.model ===
										preset
											? 'border-[var(--accent-scarlet)] bg-[var(--accent-scarlet-soft)] text-[var(--accent-scarlet)]'
											: 'border-[var(--border-soft)] bg-[var(--card-muted)] text-[var(--ink-muted)] hover:border-[var(--border-ink)]'}"
									>
										{preset}
									</button>
								{/each}
							</div>
						{/if}
					</div>

					<div>
						<label class="block font-ui text-xs font-semibold text-[var(--ink)] mb-1" for="ai-prof-reasoning">
							Reasoning Effort
						</label>
						<select
							id="ai-prof-reasoning"
							value={editingProfile.reasoningEffort}
							onchange={(e) =>
								preferences.updateAIProfile(editingProfile.id, {
									reasoningEffort: (e.currentTarget as HTMLSelectElement).value as ReasoningEffort
								})}
							class="w-full font-ui text-xs px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] cursor-pointer focus:outline-none"
						>
							{#each REASONING_EFFORT_OPTIONS as opt (opt.value)}
								<option value={opt.value}>{opt.label}</option>
							{/each}
						</select>
						<p class="font-ui text-[11px] text-[var(--ink-muted)] mt-1">
							Caps thinking tokens on reasoning models to keep responses fast and budget-friendly.
						</p>
					</div>

					<!-- Test & Profile Actions -->
					<div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-soft)]">
						<div class="flex items-center gap-1.5">
							<button
								type="button"
								onclick={handleTestConnection}
								disabled={testing}
								class="font-ui text-xs font-semibold px-3 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--accent-scarlet)] text-[var(--accent-on-scarlet)] hover:bg-[var(--accent-scarlet-hover)] disabled:opacity-50 transition-colors cursor-pointer"
							>
								{testing ? 'Testing…' : 'Test Connection'}
							</button>
							<button
								type="button"
								onclick={handleDuplicate}
								class="font-ui text-xs font-medium px-2.5 py-1.5 rounded border border-[var(--border-soft)] bg-[var(--paper-bg)] text-[var(--ink)] hover:border-[var(--border-ink)] cursor-pointer"
							>
								Duplicate
							</button>
							{#if !isBuiltIn}
								<button
									type="button"
									onclick={handleDelete}
									class="font-ui text-xs font-medium px-2.5 py-1.5 rounded border border-[var(--accent-scarlet)]/40 bg-[var(--accent-scarlet-soft)] text-[var(--accent-scarlet)] hover:border-[var(--accent-scarlet)] cursor-pointer"
								>
									Delete
								</button>
							{/if}
						</div>

						<button
							type="button"
							onclick={handleCopyDslSpec}
							title="Copy canonical CHORDBOOK_SPEC.md to paste into any external LLM"
							class="font-ui text-xs font-semibold px-2.5 py-1.5 rounded border border-[var(--border-ink)] bg-[var(--paper-bg)] text-[var(--ink)] hover:bg-[var(--card-muted)] cursor-pointer"
						>
							{copiedSpec ? '✓ Copied CHORDBOOK_SPEC.md' : 'Copy DSL Spec'}
						</button>
					</div>

					{#if testResult}
						<div
							class="rounded border px-3 py-2 font-ui text-xs {testResult.ok
								? 'border-[var(--match-fg)] bg-[var(--match-bg)] text-[var(--match-fg)]'
								: 'border-[var(--accent-scarlet)] bg-[var(--accent-scarlet-soft)] text-[var(--accent-scarlet)]'}"
						>
							{testResult.message}
						</div>
					{/if}
				</div>
			</div>
		</div>
	</div>
{/if}
