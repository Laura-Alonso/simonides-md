<script lang="ts">
	// ⌘F inside the rendered note: highlights every match (CSS Custom Highlight
	// API, so the rendered HTML is never touched), marks the current one,
	// shows "n / total", and draws a rail with where the matches are.
	import { tick } from 'svelte';
	import { findRanges, terms } from '$lib/search';
	import { t } from '$lib/i18n.svelte';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';
	import Search from '@lucide/svelte/icons/search';

	let {
		open = $bindable(false),
		query = $bindable(''),
		scroller,
		contentKey
	}: {
		open: boolean;
		query: string;
		/** The scrolling element that holds the rendered note. */
		scroller: HTMLElement | undefined;
		/** Changes whenever the rendered note changes, to search again. */
		contentKey: unknown;
	} = $props();

	let input = $state<HTMLInputElement>();
	let matches = $state.raw<Range[]>([]);
	let current = $state(0);
	/** Match positions as a fraction (0–1) of the note's height, for the rail. */
	let ticks = $state.raw<number[]>([]);

	const supported = typeof CSS !== 'undefined' && 'highlights' in CSS;

	export function focus() {
		open = true;
		tick().then(() => {
			input?.focus();
			input?.select();
		});
	}

	function clear() {
		if (supported) {
			CSS.highlights.delete('find-all');
			CSS.highlights.delete('find-current');
		}
	}

	/** All text of the note, with where each text node starts. */
	function collect(root: Element) {
		const nodes: { node: Text; start: number }[] = [];
		let text = '';
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
			acceptNode: (n) =>
				n.parentElement?.closest('style, script') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
		});
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			nodes.push({ node: n as Text, start: text.length });
			text += n.nodeValue ?? '';
		}
		return { nodes, text };
	}

	function locate(nodes: { node: Text; start: number }[], offset: number, end: boolean) {
		// Last node starting at or before the offset (for an end offset, strictly before).
		let lo = 0;
		let hi = nodes.length - 1;
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1;
			if (end ? nodes[mid].start < offset : nodes[mid].start <= offset) lo = mid;
			else hi = mid - 1;
		}
		return { node: nodes[lo].node, offset: offset - nodes[lo].start };
	}

	/** Where a match sits; matches inside a folded block use the fold's header. */
	function rectOf(range: Range): DOMRect {
		const r = range.getBoundingClientRect();
		if (r.height > 0) return r;
		const details = range.startContainer.parentElement?.closest('details:not([open])');
		return (details?.querySelector('summary') ?? details)?.getBoundingClientRect() ?? r;
	}

	function measure() {
		if (!scroller || !matches.length) return (ticks = []);
		const box = scroller.getBoundingClientRect();
		const height = Math.max(scroller.scrollHeight, 1);
		ticks = matches.map((m) => (rectOf(m).top - box.top + scroller!.scrollTop) / height);
	}

	function paint() {
		if (!supported) return;
		clear();
		if (!matches.length) return;
		CSS.highlights.set('find-all', new Highlight(...matches));
		const cur = matches[current];
		if (cur) CSS.highlights.set('find-current', new Highlight(cur));
	}

	function reveal(i: number) {
		const m = matches[i];
		if (!m || !scroller) return;
		// Unfold a collapsed code block / diagram / image that hides the match.
		let el = m.startContainer.parentElement?.closest('details:not([open])');
		while (el) {
			(el as HTMLDetailsElement).open = true;
			el = el.parentElement?.closest('details:not([open])') ?? null;
		}
		const box = scroller.getBoundingClientRect();
		const r = rectOf(m);
		if (r.top < box.top + 60 || r.bottom > box.bottom - 40) {
			scroller.scrollTo({
				top: scroller.scrollTop + r.top - box.top - box.height / 3,
				behavior: 'smooth'
			});
		}
		if (!supported) {
			const sel = window.getSelection();
			sel?.removeAllRanges();
			sel?.addRange(m);
		}
	}

	/**
	 * Find every match. `jump` moves to the first match on screen and scrolls
	 * to it (a new query); without it (the note was edited) the current match
	 * is kept and nothing scrolls, so typing in the editor never moves the preview.
	 */
	function search(jump: boolean) {
		const root = scroller?.querySelector('article.markdown');
		const ts = terms(query);
		if (!open || !root || !ts.length) {
			matches = [];
			ticks = [];
			clear();
			return;
		}
		const { nodes, text } = collect(root);
		matches = nodes.length
			? findRanges(text, ts).map(([s, e]) => {
					const a = locate(nodes, s, false);
					const b = locate(nodes, e, true);
					const range = document.createRange();
					range.setStart(a.node, a.offset);
					range.setEnd(b.node, b.offset);
					return range;
				})
			: [];
		if (jump) {
			// Start at the first match on screen or below it, not back at the top.
			const top = scroller!.getBoundingClientRect().top;
			const below = matches.findIndex((m) => rectOf(m).bottom >= top);
			current = below >= 0 ? below : 0;
		} else {
			current = Math.min(current, Math.max(matches.length - 1, 0));
		}
		paint();
		measure();
		if (jump) reveal(current);
	}

	function go(step: number) {
		if (!matches.length) return;
		current = (current + step + matches.length) % matches.length;
		paint();
		reveal(current);
	}

	function jump(i: number) {
		current = i;
		paint();
		reveal(i);
	}

	function close() {
		open = false;
	}

	// Search again when the query, the bar or the rendered note changes;
	// only a new query (or opening the bar / another note) jumps to a match.
	let lastSearch: { query: string; open: boolean; scroller: HTMLElement | undefined } | null = null;
	$effect(() => {
		void contentKey;
		const now = { query, open, scroller };
		const jump =
			!lastSearch ||
			lastSearch.query !== now.query ||
			lastSearch.open !== now.open ||
			lastSearch.scroller !== now.scroller;
		lastSearch = now;
		tick().then(() => requestAnimationFrame(() => search(jump)));
	});

	// Diagrams and images load late and move things: keep the rail in place.
	$effect(() => {
		const el = scroller;
		if (!el || !open) return;
		const ro = new ResizeObserver(() => measure());
		const article = el.querySelector('article.markdown');
		if (article) ro.observe(article);
		ro.observe(el);
		return () => ro.disconnect();
	});

	$effect(() => () => clear());

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			go(e.shiftKey ? -1 : 1);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			close();
		}
	}

	const empty = $derived(terms(query).length > 0 && matches.length === 0);
</script>

{#if open}
	<div
		class="absolute top-3 right-6 z-20 flex items-center gap-1 rounded-lg border bg-popover/95 py-1 pr-1 pl-2.5 text-popover-foreground shadow-lg ring-1 ring-foreground/5 backdrop-blur-sm"
		role="search"
	>
		<Search class="size-3.5 shrink-0 text-muted-foreground" />
		<input
			bind:this={input}
			bind:value={query}
			{onkeydown}
			placeholder={t('find.placeholder')}
			class="h-7 w-52 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground {empty
				? 'text-destructive'
				: ''}"
			autocapitalize="off"
			autocorrect="off"
			spellcheck={false}
		/>
		<span
			class="min-w-14 shrink-0 text-right text-xs tabular-nums {empty
				? 'text-destructive'
				: 'text-muted-foreground'}"
		>
			{#if matches.length}
				{current + 1} / {matches.length}
			{:else if empty}
				{t('find.none')}
			{/if}
		</span>
		<span class="mx-1 h-4 w-px bg-border"></span>
		<button
			type="button"
			class="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
			title="{t('find.prev')} (⇧Enter)"
			disabled={!matches.length}
			onclick={() => go(-1)}><ChevronUp class="size-4" /></button
		>
		<button
			type="button"
			class="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
			title="{t('find.next')} (Enter)"
			disabled={!matches.length}
			onclick={() => go(1)}><ChevronDown class="size-4" /></button
		>
		<button
			type="button"
			class="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
			title="{t('find.close')} (Esc)"
			onclick={close}><X class="size-4" /></button
		>
	</div>

	{#if ticks.length}
		<!-- Where the matches are in the whole note, like a scrollbar map. -->
		<div class="pointer-events-none absolute top-0 right-0 bottom-0 z-10 w-2">
			{#each ticks as y, i}
				<button
					type="button"
					class="pointer-events-auto absolute right-0 h-[3px] w-2 rounded-l-sm {i === current
						? 'bg-tertiary'
						: 'bg-tertiary/45 hover:bg-tertiary/80'}"
					style:top="calc({Math.min(Math.max(y, 0), 1) * 100}% - 1px)"
					aria-label="{i + 1} / {ticks.length}"
					onclick={() => jump(i)}
				></button>
			{/each}
		</div>
	{/if}
{/if}
