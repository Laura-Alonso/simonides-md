<script lang="ts">
	// ⌘K: search every note by name and content. Results show where the words
	// appear (with the heading they sit under); Enter opens the note and the
	// find bar highlights the same words in it.
	import { tick, untrack } from 'svelte';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import { notes, tabPath } from '$lib/notes.svelte';
	import { countMatches, inFolder, prepare, searchNotes, type Doc, type Part, type Result } from '$lib/search';
	import { settings, update } from '$lib/settings.svelte';
	import { t, errorText } from '$lib/i18n.svelte';
	import { toast } from 'svelte-sonner';
	import Search from '@lucide/svelte/icons/search';
	import FileText from '@lucide/svelte/icons/file-text';
	import CornerDownLeft from '@lucide/svelte/icons/corner-down-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Folder from '@lucide/svelte/icons/folder';
	import Library from '@lucide/svelte/icons/library';
	import { filterCommands, type Command } from '$lib/commands';

	let {
		open = $bindable(false),
		query = $bindable(''),
		commands = [],
		onPick
	}: {
		open: boolean;
		/** What is typed; starting with ">" lists commands instead of notes. */
		query?: string;
		commands?: Command[];
		/** A result was chosen: open `path`, then find `query` in it. */
		onPick: (path: string, query: string, here: boolean) => void;
	} = $props();

	const commandMode = $derived(query.startsWith('>'));
	const shownCommands = $derived(commandMode ? filterCommands(commands, query.slice(1)) : []);
	let selected = $state(0);
	let input = $state<HTMLInputElement>();
	let list = $state<HTMLElement>();
	let docs = $state.raw<Doc[]>([]);
	let loading = $state(false);

	// Folded notes survive between openings; only changed notes are re-folded.
	const prepared = new Map<string, Doc>();

	async function load() {
		loading = docs.length === 0;
		try {
			const all = await notes.readAll();
			for (const path of prepared.keys()) if (!all.has(path)) prepared.delete(path);
			for (const [path, text] of all) {
				if (prepared.get(path)?.text !== text) prepared.set(path, prepare(path, text));
			}
			docs = [...prepared.values()];
		} catch (err) {
			toast.error(errorText(err));
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (!open) return;
		untrack(load);
		tick().then(() => {
			if (!input) return;
			// Opened as the command palette: keep the ">" and type after it.
			if (input.value.startsWith('>')) input.setSelectionRange(input.value.length, input.value.length);
			else input.select();
		});
	});

	// Where to search: the whole vault, or the folder of the note being read
	// (with its subfolders), cut to `settings.searchDepth` levels. The depth is
	// remembered, so "my top-level topic" follows whichever note is open.
	const base = $derived(notes.current ?? notes.recent[0] ?? null);
	/** Folders of the current note, outermost first ("ia", "ia/llm"). */
	const levels = $derived.by(() => {
		const parts = base?.split('/').slice(0, -1) ?? [];
		return parts.map((name, i) => ({ name, path: parts.slice(0, i + 1).join('/') }));
	});
	const depth = $derived(Math.min(settings.searchDepth, levels.length));
	const scope = $derived(depth ? levels[depth - 1].path : '');

	function setDepth(d: number) {
		update({ searchDepth: Math.max(0, Math.min(d, levels.length)) });
	}

	const results = $derived(searchNotes(docs, query, { limit: 40, folder: scope }));
	/** Matches outside the chosen folder, to say they exist. */
	const elsewhere = $derived(
		scope && query.trim() ? countMatches(docs.filter((d) => !inFolder(d.path, scope)), query) : 0
	);

	/** With no query: the notes open in tabs, then the ones opened recently. */
	const recent = $derived.by(() => {
		const seen = new Set<string>();
		const out: Result[] = [];
		const add = (path: string | null) => {
			if (!path || seen.has(path) || !notes.files.includes(path)) return;
			seen.add(path);
			const title = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
			out.push({
				path,
				title,
				folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '',
				score: 0,
				titleParts: [{ text: title, hit: false }],
				snippets: [],
				hits: 0,
				phraseHits: 0
			});
		};
		notes.tabs.forEach((tab) => add(tabPath(tab)));
		const tabCount = out.length;
		notes.recent.slice(0, 15).forEach(add);
		return { list: out, tabCount };
	});

	const shown = $derived(query.trim() ? results : recent.list);

	$effect(() => {
		void query;
		selected = 0;
	});

	function move(step: number) {
		const n = commandMode ? shownCommands.length : shown.length;
		if (!n) return;
		selected = (selected + step + n) % n;
		tick().then(() =>
			list?.querySelector(`[data-index="${selected}"]`)?.scrollIntoView({ block: 'nearest' })
		);
	}

	/** `here`: replace the active tab's note instead of opening a tab. */
	function pick(i: number, here: boolean) {
		if (commandMode) {
			const c = shownCommands[i];
			if (!c) return;
			open = false;
			query = '';
			// After the dialog closes, so commands that open dialogs or move focus work.
			setTimeout(() => c.run(), 0);
			return;
		}
		const r = shown[i];
		if (!r) return;
		open = false;
		onPick(r.path, r.hits ? query : '', here);
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
			e.preventDefault();
			move(1);
		} else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
			e.preventDefault();
			move(-1);
		} else if (e.key === 'Tab' && !commandMode && levels.length) {
			// Tab narrows to the next folder down, ⇧Tab widens towards every note.
			e.preventDefault();
			setDepth(depth + (e.shiftKey ? -1 : 1));
		} else if (e.key === 'Enter') {
			e.preventDefault();
			pick(selected, e.metaKey || e.ctrlKey);
		}
	}
</script>

{#snippet marked(parts: Part[])}
	{#each parts as p}{#if p.hit}<mark
				class="rounded-sm bg-tertiary/30 px-px text-inherit">{p.text}</mark
			>{:else}{p.text}{/if}{/each}
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content
		showCloseButton={false}
		class="top-[12%] flex max-h-[76vh] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
	>
		<Dialog.Title class="sr-only">{t('search.title')}</Dialog.Title>
		<div class="flex items-center gap-3 border-b px-4">
			<Search class="size-5 shrink-0 text-primary" />
			<input
				bind:this={input}
				bind:value={query}
				{onkeydown}
				placeholder={t('search.placeholder')}
				class="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
				autocapitalize="off"
				autocorrect="off"
				spellcheck={false}
			/>
			{#if query.trim() && !loading && !commandMode}
				<span class="shrink-0 text-xs text-muted-foreground tabular-nums">
					{t('search.count', { n: String(results.length) })}
				</span>
			{/if}
			<kbd class="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
				>esc</kbd
			>
		</div>

		{#if !commandMode && levels.length}
			{#snippet level(d: number, label: string, title: string)}
				<button
					type="button"
					{title}
					class="flex min-w-0 items-center gap-1 rounded px-1.5 py-0.5 transition-colors {d === depth
						? 'bg-primary text-primary-foreground'
						: 'hover:bg-accent hover:text-foreground'}"
					onclick={() => {
						setDepth(d);
						input?.focus();
					}}
				>
					{#if d === 0}<Library class="size-3.5 shrink-0" />{:else}<Folder class="size-3.5 shrink-0" />{/if}
					<span class="truncate">{label}</span>
				</button>
			{/snippet}
			<div class="flex items-center gap-1 border-b px-4 py-1.5 text-xs text-muted-foreground">
				<span class="mr-1 shrink-0">{t('search.scope')}</span>
				{@render level(0, t('search.scopeAll'), t('search.scopeAllTitle'))}
				{#each levels as l, i (l.path)}
					<ChevronRight class="size-3 shrink-0 opacity-50" />
					{@render level(i + 1, l.name, t('search.scopeFolderTitle', { folder: l.path }))}
				{/each}
				<span class="ml-auto shrink-0 pl-2"><kbd class="font-mono">⇥</kbd> {t('search.scopeKeys')}</span>
			</div>
		{/if}

		<div bind:this={list} class="min-h-0 flex-1 overflow-y-auto p-2" role="listbox">
			{#if commandMode}
				{#each shownCommands as c, i (c.id)}
					<button
						type="button"
						data-index={i}
						role="option"
						aria-selected={i === selected}
						class="flex w-full items-center gap-2 rounded-md border-l-2 px-3 py-2 text-left text-sm transition-colors {i ===
						selected
							? 'border-primary bg-accent'
							: 'border-transparent hover:bg-accent/50'}"
						onmousemove={() => (selected = i)}
						onclick={() => pick(i, false)}
					>
						<ChevronRight class="size-4 shrink-0 {i === selected ? 'text-primary' : 'text-muted-foreground'}" />
						<span class="truncate">{c.label}</span>
						{#if c.shortcut}
							<kbd
								class="ml-auto shrink-0 rounded border bg-muted px-1.5 font-sans text-[11px] text-muted-foreground"
								>{c.shortcut}</kbd
							>
						{/if}
					</button>
				{:else}
					<p class="px-4 py-10 text-center text-sm text-muted-foreground">{t('commands.none')}</p>
				{/each}
			{:else}
			{#each shown as r, i (r.path)}
				{#if !query.trim() && (i === 0 || i === recent.tabCount)}
					<p
						class="px-2 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase {i
							? 'pt-3'
							: 'pt-1'}"
					>
						{i < recent.tabCount ? t('search.openTabs') : t('search.recent')}
					</p>
				{/if}
				<button
					type="button"
					data-index={i}
					role="option"
					aria-selected={i === selected}
					class="group flex w-full flex-col gap-1 rounded-md border-l-2 px-3 py-2 text-left transition-colors {i ===
					selected
						? 'border-primary bg-accent'
						: 'border-transparent hover:bg-accent/50'}"
					onmousemove={() => (selected = i)}
					onclick={(e) => pick(i, e.metaKey || e.ctrlKey)}
					onauxclick={(e) => e.button === 1 && pick(i, false)}
				>
					<span class="flex w-full items-center gap-2">
						<FileText class="size-4 shrink-0 {i === selected ? 'text-primary' : 'text-muted-foreground'}" />
						<span class="truncate font-medium text-heading">{@render marked(r.titleParts)}</span>
						{#if r.folder}
							<span class="truncate text-xs text-muted-foreground">{r.folder}</span>
						{/if}
						<span class="ml-auto flex shrink-0 items-center gap-2">
							{#if r.phraseHits}
								<span
									class="rounded-full bg-tertiary/20 px-2 text-[11px] leading-5 text-foreground/80 tabular-nums"
									title={t('search.phraseTitle')}>{t('search.phrase', { n: String(r.phraseHits) })}</span
								>
							{/if}
							{#if r.hits}
								<span
									class="rounded-full bg-muted px-2 text-[11px] leading-5 text-muted-foreground tabular-nums"
									>{t('search.hits', { n: String(r.hits) })}</span
								>
							{/if}
							{#if i === selected}
								<CornerDownLeft class="size-3.5 text-muted-foreground" />
							{/if}
						</span>
					</span>
					{#each r.snippets as s}
						<span class="ml-6 flex min-w-0 items-baseline gap-2 text-[13px] leading-snug">
							{#if s.heading}
								<span class="max-w-[30%] shrink-0 truncate text-xs text-nested">§ {s.heading}</span>
							{/if}
							<span class="line-clamp-2 min-w-0 text-foreground/80">{@render marked(s.parts)}</span>
						</span>
					{/each}
				</button>
			{:else}
				<div class="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
					{#if !loading && query.trim() && scope}
						<Search class="size-8 opacity-30" />
						{t('search.emptyIn', { q: query.trim(), folder: scope })}
					{:else}
					{#if loading}
						{t('search.loading')}
					{:else if query.trim()}
						<Search class="size-8 opacity-30" />
						{t('search.empty', { q: query.trim() })}
					{:else}
						{t('search.hint')}
					{/if}
					{/if}
				</div>
			{/each}
			{#if elsewhere > 0}
				<button
					type="button"
					class="mt-1 w-full rounded-md px-3 py-2 text-left text-xs text-link hover:bg-accent/50"
					onclick={() => {
						setDepth(0);
						input?.focus();
					}}
				>
					{t('search.elsewhere', { n: String(elsewhere) })}
				</button>
			{/if}
			{/if}
		</div>

		<div
			class="flex items-center gap-4 border-t bg-muted/50 px-4 py-2 text-[11px] text-muted-foreground"
		>
			<span><kbd class="font-mono">↑↓</kbd> {t('search.navigate')}</span>
			<span><kbd class="font-mono">↵</kbd> {t('search.open')}</span>
			<span><kbd class="font-mono">⌘↵</kbd> {t('search.here')}</span>
			<span class="ml-auto">{t('search.tip')}</span>
		</div>
	</Dialog.Content>
</Dialog.Root>
