<script lang="ts">
	// The second window: shows the note open in the main window, follows its
	// edits and its editor's scroll. Clicked links are opened by the main
	// window. Nothing here writes to disk.
	import { onMount } from 'svelte';
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import MarkdownView from './MarkdownView.svelte';
	import { notes } from '$lib/notes.svelte';
	import { settings } from '$lib/settings.svelte';
	import { t } from '$lib/i18n.svelte';
	import { previewScrollToLine } from '$lib/scrollsync';
	import { noteTitle } from '$lib/markdown/links';
	import { EV, on, rememberGeometry, toMain, type OpenRequest, type ReaderState } from '$lib/reader';

	let scroller = $state<HTMLElement>();
	let ready = $state(false);
	/** The main editor's top line; null when the reader is scrolled on its own. */
	let line: number | null = null;
	let ignoreScroll = false;

	const lineCount = () => notes.content.split('\n').length;

	function align() {
		if (line === null || !scroller) return;
		ignoreScroll = true;
		previewScrollToLine(scroller, line, lineCount());
		requestAnimationFrame(() => (ignoreScroll = false));
	}

	notes.remote = {
		open: (path, heading, here) => toMain(EV.open, { path, heading, here } satisfies OpenRequest),
		create: (path) => toMain(EV.create, path)
	};

	// The window's title is the note's name.
	$effect(() => {
		const title = notes.current ? `${noteTitle(notes.current)} — simonides-md` : 'simonides-md';
		getCurrentWindow()
			.setTitle(title)
			.catch(() => {});
	});

	onMount(() => {
		const offs = [
			on<ReaderState>(EV.state, (s) => {
				const other = s.path !== notes.current;
				notes.mirror(s);
				ready = true;
				if (other) {
					line = null;
					if (scroller) scroller.scrollTop = 0;
				}
			}),
			on<number>(EV.line, (l) => {
				line = l;
				align();
			}),
			rememberGeometry()
		];
		toMain(EV.ready);
		return () => offs.forEach((p) => p.then((off) => off()));
	});
</script>

<div
	bind:this={scroller}
	class="h-screen overflow-y-auto bg-background text-foreground"
	onscroll={() => {
		// Scrolled by hand: stop snapping back to the editor's line on re-renders.
		if (!ignoreScroll) line = null;
	}}
>
	{#if notes.current}
		<div class="px-10 py-10">
			<div class={settings.fullWidth ? '' : 'mx-auto max-w-[46rem]'}>
				<MarkdownView source={notes.content} path={notes.current} onRendered={align} />
			</div>
		</div>
	{:else if ready}
		<div class="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
			{t('reader.empty')}
		</div>
	{/if}
</div>
