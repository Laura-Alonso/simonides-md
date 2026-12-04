<script lang="ts">
	// The manual (⌘/): a side panel with every shortcut and feature, which can
	// stay open while you work. The filter matches descriptions, keys and syntax.
	import { tick } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { HELP, keyParts, type HelpItem } from '$lib/help';
	import { fold } from '$lib/search';
	import { t, type Key } from '$lib/i18n.svelte';

	let { onClose }: { onClose: () => void } = $props();

	let filter = $state('');
	let input = $state<HTMLInputElement>();

	/** "Click" / "MiddleClick" / "RightClick" are words, translated; the rest are key names. */
	const label = (part: string) => (/Click$/.test(part) ? t(`key.${part}` as Key) : part);

	const matches = (item: HelpItem, words: string[]) => {
		const hay = fold([t(item.text), item.code ?? '', ...(item.keys ?? [])].join(' '));
		return words.every((w) => hay.includes(w));
	};

	const sections = $derived.by(() => {
		const words = fold(filter).split(/\s+/).filter(Boolean);
		return HELP.map((s) => ({ ...s, items: s.items.filter((i) => matches(i, words)) })).filter(
			(s) => s.items.length
		);
	});

	export function focus() {
		tick().then(() => input?.focus());
	}
</script>

<aside class="flex h-full w-80 shrink-0 flex-col border-l bg-sidebar" aria-label={t('help.title')}>
	<div class="flex h-9 shrink-0 items-center justify-between pr-1.5 pl-4">
		<span class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t('help.title')}</span>
		<button
			type="button"
			class="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
			title="{t('help.close')} (⌘/Ctrl+/)"
			aria-label={t('help.close')}
			onclick={onClose}
		>
			<X class="size-4" />
		</button>
	</div>

	<div class="px-3 pb-2">
		<label
			class="flex h-8 items-center gap-2 rounded-md border bg-card px-2.5 text-sm focus-within:ring-1 focus-within:ring-ring"
		>
			<SearchIcon class="size-3.5 text-muted-foreground" />
			<input
				bind:this={input}
				bind:value={filter}
				placeholder={t('help.filter')}
				class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
				autocapitalize="off"
				autocorrect="off"
				spellcheck={false}
				onkeydown={(e) => e.key === 'Escape' && (filter ? (filter = '') : onClose())}
			/>
		</label>
	</div>

	<div class="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
		{#each sections as section (section.title)}
			<section class="mt-3">
				<h3 class="mb-1.5 px-1 text-xs font-semibold tracking-wide text-heading uppercase">
					{t(section.title)}
				</h3>
				<ul class="flex flex-col">
					{#each section.items as item (item.text)}
						<li class="flex flex-col gap-1 rounded px-1 py-1.5 text-[13px] leading-snug hover:bg-sidebar-accent/60">
							<span class="text-sidebar-foreground">{t(item.text)}</span>
							{#if item.keys}
								<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
									{#each item.keys as combo, i}
										{#if i > 0}<span class="text-[11px] text-muted-foreground">/</span>{/if}
										<span class="flex items-center gap-0.5">
											{#each keyParts(combo) as part}
												<kbd
													class="min-w-5 rounded border border-b-2 bg-card px-1 text-center font-sans text-[11px] leading-4 text-foreground"
													>{label(part)}</kbd
												>
											{/each}
										</span>
									{/each}
								</span>
							{/if}
							{#if item.code}
								<code
									class="self-start rounded bg-code-bg px-1.5 py-0.5 font-mono text-[11.5px] whitespace-pre text-code-fg"
									>{item.code}</code
								>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{:else}
			<p class="px-1 py-8 text-center text-sm text-muted-foreground">{t('help.none')}</p>
		{/each}
	</div>
</aside>
