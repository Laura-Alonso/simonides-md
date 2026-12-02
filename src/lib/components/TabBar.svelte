<script lang="ts">
	// Underlined tabs on the header colour (theme: tab-active / tab-active-fg).
	import X from '@lucide/svelte/icons/x';
	import Plus from '@lucide/svelte/icons/plus';
	import Waypoints from '@lucide/svelte/icons/waypoints';
	import { notes, tabPath, type Tab } from '$lib/notes.svelte';
	import { noteTitle } from '$lib/markdown/links';
	import { t } from '$lib/i18n.svelte';

	const label = (tab: Tab) => {
		if (tab.kind === 'graph') return t('graph.title');
		const path = tabPath(tab);
		return path ? noteTitle(path) : t('tabs.new');
	};

	function onauxclick(e: MouseEvent, tab: Tab) {
		if (e.button === 1) {
			e.preventDefault();
			notes.closeTab(tab.id);
		}
	}
</script>

<div
	class="flex h-9 shrink-0 items-end overflow-x-auto border-b border-header-fg/15 bg-header px-2"
	role="tablist"
>
	{#each notes.tabs as tab, i (tab.id)}
		{@const active = tab.id === notes.activeId}
		{@const prevActive = notes.tabs[i - 1]?.id === notes.activeId}
		<!-- Divider between two inactive tabs -->
		<span
			class="mb-2 h-4 w-px shrink-0 {i > 0 && !active && !prevActive
				? 'bg-header-fg/25'
				: 'bg-transparent'}"
		></span>
		<div
			class="group -mb-px flex h-full max-w-52 min-w-24 shrink-0 items-center rounded-t border-x border-t border-b-[3px] text-sm {active
				? 'border-x-header-fg/20 border-t-header-fg/20 border-b-tab-active-fg bg-header-fg/12 font-medium text-tab-active-fg'
				: 'border-transparent text-header-fg/65 hover:bg-header-fg/6 hover:text-header-fg'}"
		>
			<button
				type="button"
				role="tab"
				aria-selected={active}
				class="flex h-full min-w-0 flex-1 items-center gap-1.5 pr-1 pl-3"
				title={tabPath(tab) ?? label(tab)}
				onclick={() => notes.switchTab(tab.id)}
				onauxclick={(e) => onauxclick(e, tab)}
			>
				{#if tab.kind === 'graph'}<Waypoints class="size-3.5 shrink-0" />{/if}
				<span class="truncate">{label(tab)}</span>
			</button>
			<button
				type="button"
				class="mr-1 rounded p-0.5 hover:bg-header-fg/15 {active
					? 'opacity-70'
					: 'opacity-0 group-hover:opacity-70'}"
				title={t('tabs.close')}
				onclick={() => notes.closeTab(tab.id)}
			>
				<X class="size-3.5" />
			</button>
		</div>
	{/each}
	<button
		type="button"
		class="mb-1.5 ml-2 rounded p-1 text-header-fg/60 hover:bg-header-fg/10 hover:text-header-fg"
		title="{t('tabs.new')} (⌘/Ctrl+T)"
		onclick={() => notes.newTab()}
	>
		<Plus class="size-4" />
	</button>
</div>
