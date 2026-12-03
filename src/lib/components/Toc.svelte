<script lang="ts">
	import type { Heading } from '$lib/markdown/render';
	import { t } from '$lib/i18n.svelte';
	import { settings, update } from '$lib/settings.svelte';
	import PanelRightClose from '@lucide/svelte/icons/panel-right-close';
	import TableOfContents from '@lucide/svelte/icons/table-of-contents';

	let {
		headings,
		active = null,
		onSelect
	}: {
		headings: Heading[];
		/** Id of the section being read, highlighted. */
		active?: string | null;
		onSelect: (id: string) => void;
	} = $props();

	const shown = $derived(headings.filter((h) => h.level <= 3));
	const minLevel = $derived(Math.min(...shown.map((h) => h.level)));
</script>

{#if shown.length > 1}
	{#if settings.tocCollapsed}
		<!-- Folded sideways: just a button at the edge, the note gets the width. -->
		<button
			type="button"
			class="rounded-sm p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
			title={t('note.contentsShow')}
			aria-label={t('note.contentsShow')}
			onclick={() => update({ tocCollapsed: false })}
		>
			<TableOfContents class="size-4" />
		</button>
	{:else}
		<nav class="text-sm">
			<div class="mb-2 flex items-center justify-between gap-2">
				<span class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
					{t('note.contents')}
				</span>
				<button
					type="button"
					class="rounded-sm p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
					title={t('note.contentsHide')}
					aria-label={t('note.contentsHide')}
					onclick={() => update({ tocCollapsed: true })}
				>
					<PanelRightClose class="size-4" />
				</button>
			</div>
			<ul class="flex flex-col gap-1 border-l">
				{#each shown as h (h.id)}
					<li>
						<button
							type="button"
							class="-ml-px block w-full truncate border-l py-0.5 text-left {h.id === active
								? 'border-primary font-medium text-foreground'
								: 'border-transparent text-muted-foreground hover:border-foreground hover:text-foreground'}"
							aria-current={h.id === active ? 'location' : undefined}
							style:padding-left="{(h.level - minLevel) * 12 + 12}px"
							onclick={() => onSelect(h.id)}
						>
							{h.text}
						</button>
					</li>
				{/each}
			</ul>
		</nav>
	{/if}
{/if}
