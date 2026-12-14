<script lang="ts">
	// The main app screen: header + tabs, file tree | active tab
	// (note in read mode with TOC, editor + live preview, or the graph).
	import { onMount, tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Input } from '$lib/components/ui/input/index.js';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
	import * as Resizable from '$lib/components/ui/resizable/index.js';
	import FileTree from './FileTree.svelte';
	import MarkdownView from './MarkdownView.svelte';
	import Toc from './Toc.svelte';
	import Editor from './Editor.svelte';
	import TabBar from './TabBar.svelte';
	import GraphView from './GraphView.svelte';
	import FindBar from './FindBar.svelte';
	import SearchPalette from './SearchPalette.svelte';
	import ConflictDialog from './ConflictDialog.svelte';
	import HelpPanel from './HelpPanel.svelte';
	import CircleHelp from '@lucide/svelte/icons/circle-help';
	import SearchIcon from '@lucide/svelte/icons/search';
	import FolderPlus from '@lucide/svelte/icons/folder-plus';
	import { notes } from '$lib/notes.svelte';
	import { settings, update, AUTO_SYNC_MINUTES } from '$lib/settings.svelte';
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import Waypoints from '@lucide/svelte/icons/waypoints';
	import AppWindow from '@lucide/svelte/icons/app-window';
	import {
		EV,
		on,
		toReader,
		openReaderWindow,
		closeReaderWindow,
		type OpenRequest,
		type ReaderState
	} from '$lib/reader';
	import { dirname, joinPath } from '$lib/markdown/links';
	import { extractLinks, type Heading } from '$lib/markdown/render';
	import { github, sync as syncApi, type SyncPreview, type User, type Vault } from '$lib/api';
	import { i18n, setLocale, t, errorText } from '$lib/i18n.svelte';
	import { mode, setMode } from 'mode-watcher';
	import PanelLeft from '@lucide/svelte/icons/panel-left';
	import Sun from '@lucide/svelte/icons/sun';
	import Moon from '@lucide/svelte/icons/moon';
	import type { Pane } from 'paneforge';
	import { previewScrollToLine, previewTopLine } from '$lib/scrollsync';
	import { linkTarget } from '$lib/editor/wikilinks';
	import type { Command } from '$lib/commands';
	import { DIAGRAMS, diagramTemplate, type DiagramKind } from '$lib/editor/diagrams';
	import { droppedFiles, importMarkdown } from '$lib/importer';
	import { version, checkForUpdates, openReleaseNotes } from '$lib/updater.svelte';

	let {
		vault,
		user,
		onChangeVault,
		onLogout
	}: { vault: Vault; user: User; onChangeVault: () => void; onLogout: () => void } = $props();

	// Ghost buttons sitting on the dark header bar.
	const onHeader =
		'text-header-fg hover:bg-header-fg/10 hover:text-header-fg disabled:text-header-fg/40';

	let headings = $state<Heading[]>([]);
	let conflictOpen = $state(false);
	let helpPanel = $state<HelpPanel>();

	function toggleHelp() {
		update({ helpOpen: !settings.helpOpen });
		if (settings.helpOpen) tick().then(() => helpPanel?.focus());
	}
	let fileTree = $state<FileTree>();

	// ---------- sidebar ----------
	let sidebar = $state<Pane>();
	let sidebarOpen = $state(true);
	function toggleSidebar() {
		if (!sidebar) return;
		if (sidebar.isCollapsed()) sidebar.expand();
		else sidebar.collapse();
	}

	const dark = $derived(mode.current === 'dark');
	const toggleTheme = () => setMode(dark ? 'light' : 'dark');
	const toggleLocale = () => setLocale(i18n.locale === 'es' ? 'en' : 'es');
	let reader = $state<MarkdownView>();

	// ---------- search ----------
	let paletteOpen = $state(false);
	let paletteQuery = $state('');

	function openPalette(commands = false) {
		paletteQuery = commands ? '>' : paletteQuery.startsWith('>') ? '' : paletteQuery;
		paletteOpen = true;
	}

	const commands = $derived<Command[]>([
		{ id: 'new-note', label: t('cmd.newNote'), shortcut: '⌘N', run: () => openNewNote() },
		{ id: 'new-folder', label: t('cmd.newFolder'), run: () => openNewFolder() },
		{ id: 'new-tab', label: t('cmd.newTab'), shortcut: '⌘T', run: () => run(() => notes.newTab()) },
		{
			id: 'close-tab',
			label: t('cmd.closeTab'),
			run: () => run(() => notes.closeTab(notes.activeId))
		},
		{ id: 'back', label: t('cmd.back'), shortcut: '⌘[', when: notes.canBack, run: () => run(() => notes.back()) },
		{
			id: 'forward',
			label: t('cmd.forward'),
			shortcut: '⌘]',
			when: notes.canForward,
			run: () => run(() => notes.forward())
		},
		{
			id: 'graph',
			label: t('cmd.graph'),
			shortcut: '⌘G',
			run: () => {
				update({ graphLocal: false });
				run(() => notes.openGraph());
			}
		},
		{
			id: 'graph-around',
			label: t('cmd.graphAround'),
			when: !!notes.current,
			run: () => {
				update({ graphLocal: true });
				run(() => notes.openGraph());
			}
		},
		{
			id: 'toggle-edit',
			label: t('cmd.toggleEdit'),
			shortcut: '⌘E',
			when: !!notes.current,
			run: () => (notes.editing = !notes.editing)
		},
		{ id: 'find', label: t('cmd.find'), shortcut: '⌘F', when: !!notes.current, run: () => findBar?.focus() },
		{ id: 'sync', label: t('cmd.sync'), shortcut: '⇧⌘S', run: () => doSync() },
		{ id: 'auto-sync', label: t('cmd.autoSync'), run: () => update({ autoSync: !settings.autoSync }) },
		{ id: 'sidebar', label: t('cmd.sidebar'), shortcut: '⌘\\', run: toggleSidebar },
		{
			id: 'reveal',
			label: t('cmd.reveal'),
			when: !!notes.current,
			run: () => {
				if (sidebar?.isCollapsed()) sidebar.expand();
				notes.revealInTree(notes.current!);
			}
		},
		{
			id: 'copy-link',
			label: t('cmd.copyLink'),
			when: !!notes.current,
			run: () =>
				run(async () => {
					await navigator.clipboard.writeText(`[[${linkTarget(notes.current!, null, notes.index)}]]`);
					toast.success(t('tree.linkCopied'));
				})
		},
		{
			id: 'rename',
			label: t('cmd.renameNote'),
			when: !!notes.current,
			run: () => fileTree?.startRename(notes.current!, false)
		},
		{
			id: 'delete',
			label: t('cmd.deleteNote'),
			when: !!notes.current,
			run: () => confirmDelete(notes.current!)
		},
		{ id: 'help', label: t('cmd.help'), shortcut: '⌘/', run: toggleHelp },
		{ id: 'theme', label: t('cmd.theme'), run: toggleTheme },
		{ id: 'language', label: t('cmd.language'), run: toggleLocale },
		{ id: 'reader-window', label: t('cmd.readerWindow'), run: openReader },
		{ id: 'spellcheck', label: t('cmd.spellcheck'), run: () => update({ spellcheck: !settings.spellcheck }) },
		{ id: 'full-width', label: t('cmd.fullWidth'), run: () => update({ fullWidth: !settings.fullWidth }) },
		{ id: 'remote-images', label: t('images.always'), run: () => update({ remoteImages: !settings.remoteImages }) },
		...DIAGRAMS.map((kind) => ({
			id: `diagram-${kind}`,
			label: t('cmd.diagram', { kind: t(`diagram.${kind}`) }),
			when: !!notes.current,
			run: () => insertDiagram(kind)
		}))
	]);

	/** Insert a Mermaid example at the cursor (in read mode: open the editor, add it at the end). */
	async function insertDiagram(kind: DiagramKind) {
		const wasEditing = notes.editing;
		notes.editing = true;
		await tick();
		editor?.insert(diagramTemplate(kind, i18n.locale), !wasEditing);
	}
	let findOpen = $state(false);
	let findQuery = $state('');
	let findBar = $state<FindBar>();
	let readerScroller = $state<HTMLElement>();
	let previewScroller = $state<HTMLElement>();

	// ---------- reader: current section + remembered position ----------
	let activeHeading = $state<string | null>(null);
	/** Position to restore once the note has rendered (null when there is none). */
	let restoreTop: number | null = null;

	$effect.pre(() => {
		void notes.activeId;
		void notes.current;
		restoreTop = notes.savedScroll();
		activeHeading = null;
	});

	function onReaderRendered(settled: boolean) {
		if (restoreTop === null || !readerScroller) return;
		if (notes.scrollTo) {
			restoreTop = null; // a [[Note#Heading]] link decides where to go
			return;
		}
		readerScroller.scrollTop = restoreTop;
		if (settled) restoreTop = null;
	}

	let scrollFrame = 0;
	function onReaderScroll() {
		cancelAnimationFrame(scrollFrame);
		scrollFrame = requestAnimationFrame(() => {
			const el = readerScroller;
			if (!el) return;
			if (restoreTop === null) notes.saveScroll(el.scrollTop);
			// The section being read: the last heading above the top third.
			const limit = el.getBoundingClientRect().top + Math.min(120, el.clientHeight / 3);
			let current: string | null = null;
			for (const h of headings) {
				const target = el.querySelector(`article.markdown > [id="${CSS.escape(h.id)}"]`);
				if (!target) continue;
				if (target.getBoundingClientRect().top <= limit) current = h.id;
				else break;
			}
			activeHeading = current;
		});
	}

	// ---------- editor ↔ preview scroll sync ----------
	let editor = $state<Editor>();
	/** The pane the user is scrolling (the other one follows). */
	let driver: 'editor' | 'preview' = 'editor';
	/** Source line at the top of the editor, to keep the preview there after re-renders. */
	let editorLine = 1;
	let ignorePreviewScroll = false;
	const lineCount = () => notes.content.split('\n').length;

	function alignPreview() {
		if (!previewScroller) return;
		ignorePreviewScroll = true;
		previewScrollToLine(previewScroller, editorLine, lineCount());
		requestAnimationFrame(() => (ignorePreviewScroll = false));
	}

	function onEditorScroll(line: number) {
		editorLine = line;
		if (readerOpen) toReader(EV.line, line);
		if (driver === 'editor') alignPreview();
	}

	// ---------- preview in another window ----------
	/** The reader window is open: in edit mode the editor takes the whole pane. */
	let readerOpen = $state(false);

	function openReader() {
		run(async () => {
			if (notes.current) notes.editing = true;
			await openReaderWindow('simonides-md', () => (readerOpen = false));
			readerOpen = true;
		});
	}

	const readerState = (): ReaderState => ({
		root: notes.root,
		files: $state.snapshot(notes.files),
		path: notes.current,
		content: notes.content,
		contentVersion: notes.contentVersion
	});

	// Send the note to the reader as it changes (at most every 120 ms while typing).
	$effect(() => {
		if (!readerOpen) return;
		const state = readerState();
		const timer = setTimeout(() => toReader(EV.state, state), 120);
		return () => clearTimeout(timer);
	});

	function onPreviewScroll() {
		if (ignorePreviewScroll || driver !== 'preview' || !previewScroller) return;
		editorLine = previewTopLine(previewScroller, lineCount());
		editor?.scrollToLine(editorLine);
	}

	/** A ⌘K result: open the note and highlight the searched words in it. */
	function pickResult(path: string, query: string, here: boolean) {
		run(async () => {
			await notes.open(path, null, { here });
			findQuery = query;
			findOpen = !!query;
		});
	}

	onMount(() => {
		// The layout (incl. a collapsed sidebar) is restored from the last session.
		requestAnimationFrame(() => (sidebarOpen = !(sidebar?.isCollapsed() ?? false)));
		// Open the vault, then bring in whatever the other computer pushed.
		// Uploading only happens with auto-sync on or the Sync button: opening
		// the app never publishes local files by itself.
		notes
			.init(vault.path)
			.then(() => (settings.autoSync ? doSync(true) : doPull()))
			.catch((err) => toast.error(errorText(err)));

		// The reader window asks for the note when it opens; its links open here.
		const offReader = [
			on(EV.ready, () => {
				readerOpen = true;
				toReader(EV.state, readerState());
				if (notes.editing) toReader(EV.line, editorLine);
			}),
			on<OpenRequest>(EV.open, (r) => run(() => notes.open(r.path, r.heading, { here: r.here }))),
			on<string>(EV.create, (path) => run(() => notes.create(path)))
		];

		// Closing the window: always save; with auto-sync on, sync first (max 15 s).
		// If the note can't be saved the window stays open with the text in it.
		const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
			try {
				await notes.flush();
			} catch (err) {
				event.preventDefault();
				saveFailed(err, t('save.closeBlocked'));
				return;
			}
			await closeReaderWindow().catch(() => {});
			if (settings.autoSync && notes.pending > 0) {
				toast.loading(t('sync.closing'));
				await Promise.race([doSync(true), new Promise((r) => setTimeout(r, 15000))]);
			}
		});
		return () => {
			unlisten.then((fn) => fn());
			offReader.forEach((p) => p.then((off) => off()));
		};
	});

	// Automatic sync every N minutes, only when the user turned it on.
	$effect(() => {
		if (!settings.autoSync) return;
		const timer = setInterval(() => doSync(true), settings.autoSyncMinutes * 60_000);
		return () => clearInterval(timer);
	});

	/** Download only, when opening the vault with auto-sync off. */
	async function doPull() {
		if (notes.syncing) return;
		try {
			const res = await notes.pull();
			if (res.result === 'synced' && res.pulled) toast.success(t('sync.pulled'));
		} catch {
			/* offline or not logged in: the Sync button reports it */
		}
	}

	// ---------- first upload ----------
	// Before this computer uploads to a repository for the first time, show
	// where it goes, whether it is public, and which files would be published.
	const approvalKey = $derived(`simonides-md:upload-approved:${vault.full_name.toLowerCase()}`);
	let upload = $state<(SyncPreview & { isPrivate: boolean | null }) | null>(null);
	let uploadOpen = $state(false);
	let uploadAnswer: ((ok: boolean) => void) | null = null;

	function answerUpload(ok: boolean) {
		uploadOpen = false;
		uploadAnswer?.(ok);
		uploadAnswer = null;
	}

	async function approveUpload(quiet: boolean): Promise<boolean> {
		if (localStorage.getItem(approvalKey)) return true;
		await notes.flush();
		const preview = await syncApi.preview();
		if (!preview.changed.length && !preview.ahead) return true;
		if (quiet) return false;
		const isPrivate = await github
			.repo(vault.full_name)
			.then((r) => r.private)
			.catch(() => null);
		upload = { ...preview, isPrivate };
		uploadOpen = true;
		const ok = await new Promise<boolean>((resolve) => (uploadAnswer = resolve));
		if (ok) localStorage.setItem(approvalKey, new Date().toISOString());
		return ok;
	}

	async function doSync(quiet = false) {
		if (notes.syncing) return;
		try {
			if (!(await approveUpload(quiet))) {
				// Not approved yet: still bring in GitHub's changes.
				await doPull();
				return;
			}
			const res = await notes.sync(user.login, user.name ?? user.login);
			if (res.result === 'conflict') {
				toast.error(t('sync.conflict', { files: res.files.join(', ') }), {
					id: 'sync-conflict',
					duration: Infinity,
					action: { label: t('conflict.resolve'), onClick: () => (conflictOpen = true) }
				});
			} else if (!quiet || res.pulled || res.pushed) {
				toast.success(res.pulled || res.pushed ? t('sync.done') : t('sync.upToDate'));
			}
		} catch (err) {
			if (!quiet) toast.error(errorText(err));
		}
	}

	async function run(fn: () => Promise<unknown>) {
		try {
			await fn();
		} catch (err) {
			toast.error(errorText(err));
		}
	}

	/** Breadcrumb click: show that folder (or the note itself) in the file tree. */
	function revealCrumb(i: number) {
		if (!notes.current) return;
		const parts = notes.current.split('/');
		const path = i === crumbs.length - 1 ? notes.current : parts.slice(0, i + 1).join('/');
		if (sidebar?.isCollapsed()) sidebar.expand();
		notes.revealInTree(path);
	}

	const crumbs = $derived(notes.current ? notes.current.replace(/\.md$/i, '').split('/') : []);

	// ---------- new note ----------
	let newOpen = $state(false);
	let newName = $state('');

	/** `dir`: the folder to start in (default: the open note's folder). */
	/** New note: in the folder selected in the file tree (VS Code-style). */
	function openNewNote(dir: string = notes.treeDir) {
		newName = dir ? `${dir}/` : '';
		newOpen = true;
	}

	// ---------- new folder ----------
	let folderOpen = $state(false);
	let folderName = $state('');

	function openNewFolder(dir: string = notes.treeDir) {
		folderName = dir ? `${dir}/` : '';
		folderOpen = true;
	}

	async function createFolder(e: SubmitEvent) {
		e.preventDefault();
		const rel = joinPath('', folderName.trim());
		if (!rel) return;
		await run(async () => {
			await notes.createFolder(rel);
			notes.revealInTree(rel);
			folderOpen = false;
		});
	}

	// ---------- delete ----------
	let deleting = $state<{
		path: string;
		isDir: boolean;
		notes: number;
		linkedFrom: number;
		untracked: number;
	} | null>(null);
	let deleteOpen = $state(false);

	/** Ask before deleting a note or folder, saying what it affects. */
	async function confirmDelete(path: string) {
		const isDir = !notes.files.includes(path);
		const inside = notes.notesUnder(path);
		let linkedFrom = 0;
		try {
			const gone = new Set(inside);
			for (const [p, text] of await notes.readAll()) {
				if (gone.has(p)) continue;
				if (extractLinks(text, p, notes.index).links.some((l) => gone.has(l))) linkedFrom++;
			}
		} catch {
			/* the count is only informative */
		}
		// Files Git can't bring back (new, changed or ignored).
		const untracked = isDir ? await notes.untracked(path).catch(() => 0) : 0;
		deleting = { path, isDir, notes: inside.length, linkedFrom, untracked };
		deleteOpen = true;
	}

	async function doDelete() {
		const d = deleting;
		if (!d) return;
		deleteOpen = false;
		await run(async () => {
			await notes.remove(d.path);
			toast.success(t('delete.done', { name: d.path.slice(d.path.lastIndexOf('/') + 1) }));
		});
	}

	async function createNote(e: SubmitEvent) {
		e.preventDefault();
		const rel = joinPath('', newName.trim().replace(/\.md$/i, ''));
		if (!rel) return;
		await run(async () => {
			if (await notes.create(`${rel}.md`)) newOpen = false;
			else toast.error(t('note.exists'));
		});
	}

	// ---------- keyboard ----------
	function onkeydown(e: KeyboardEvent) {
		const mod = e.metaKey || e.ctrlKey;
		const key = e.key.toLowerCase();
		if (mod && e.key === '/') {
			e.preventDefault();
			toggleHelp();
		} else if (mod && e.shiftKey && key === 'p') {
			e.preventDefault();
			openPalette(true);
		} else if (mod && (key === 'k' || key === 'p' || (e.shiftKey && key === 'f'))) {
			e.preventDefault();
			openPalette();
		} else if (mod && key === 'f') {
			// The editor has its own find panel; it handles ⌘F when it has focus.
			if (e.defaultPrevented) return;
			e.preventDefault();
			if (notes.current) findBar?.focus();
		} else if (mod && e.key.toLowerCase() === 't') {
			e.preventDefault();
			run(() => notes.newTab());
		} else if (e.ctrlKey && e.key === 'Tab') {
			e.preventDefault();
			run(() => notes.cycleTab(e.shiftKey ? -1 : 1));
		} else if (mod && e.key.toLowerCase() === 'g') {
			e.preventDefault();
			run(() => notes.openGraph());
		} else if (mod && e.key === '\\') {
			e.preventDefault();
			toggleSidebar();
		} else if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
			e.preventDefault();
			doSync();
		} else if (mod && e.key.toLowerCase() === 'e' && notes.current) {
			e.preventDefault();
			notes.editing = !notes.editing;
		} else if (mod && e.key.toLowerCase() === 's') {
			e.preventDefault();
			run(() => notes.flush());
		} else if (mod && e.key.toLowerCase() === 'n') {
			e.preventDefault();
			openNewNote();
		} else if ((mod && e.key === '[') || (e.altKey && e.key === 'ArrowLeft')) {
			e.preventDefault();
			run(() => notes.back());
		} else if ((mod && e.key === ']') || (e.altKey && e.key === 'ArrowRight')) {
			e.preventDefault();
			run(() => notes.forward());
		}
	}

	// Files dropped anywhere else in the window: never let the webview open
	// them (it would navigate away from the app); a .md becomes a note in the
	// folder selected in the file tree.
	function onWindowDragOver(e: DragEvent) {
		if (e.dataTransfer?.types.includes('Files')) {
			e.preventDefault();
			e.dataTransfer.dropEffect = 'copy';
		}
	}

	function onWindowDrop(e: DragEvent) {
		const files = droppedFiles(e);
		// Already handled where it was dropped (file tree, editor).
		if (!files.length || e.defaultPrevented) return;
		e.preventDefault();
		importMarkdown(files, notes.treeDir);
	}

	/** Leave the vault (switch or log out) only once the note is saved. */
	async function leave(fn: () => void) {
		try {
			await notes.flush();
		} catch (err) {
			saveFailed(err);
			return;
		}
		fn();
	}

	/** A save failed: the text stays in the editor; offer retry or copy. */
	function saveFailed(err: unknown, extra?: string) {
		toast.error(t('save.failed', { error: errorText(err) }) + (extra ? ` ${extra}` : ''), {
			id: 'save-failed',
			duration: Infinity,
			action: { label: t('save.retry'), onClick: () => retrySave() },
			cancel: { label: t('save.copy'), onClick: () => copyNote() }
		});
	}

	async function retrySave() {
		try {
			await notes.flush();
			toast.dismiss('save-failed');
			toast.success(t('note.saved'));
		} catch (err) {
			saveFailed(err);
		}
	}

	async function copyNote() {
		await navigator.clipboard.writeText(notes.content);
		toast.success(t('save.copied'));
	}

	// Autosave failed in the background: say so once per failure.
	$effect(() => {
		if (notes.saveState === 'error' && notes.saveError) saveFailed(notes.saveError);
	});

	// Search and the graph leave out notes too big to load.
	$effect(() => {
		const n = notes.skipped.length;
		if (n) toast.warning(t('search.skipped', { n: String(n) }), { id: 'notes-skipped' });
	});
</script>

<svelte:window {onkeydown} ondragover={onWindowDragOver} ondrop={onWindowDrop} />

<div class="flex h-screen flex-col bg-background text-foreground">
	<header class="flex h-11 shrink-0 items-center gap-1 bg-header px-2 text-header-fg">
		<Button
			variant="ghost"
			size="icon"
			class="size-8 {onHeader} {sidebarOpen ? '' : 'text-tab-active-fg'}"
			title="{t('sidebar.toggle')} (⌘/Ctrl+\)"
			aria-pressed={sidebarOpen}
			onclick={toggleSidebar}><PanelLeft class="size-4" /></Button
		>
		<Button
			variant="ghost"
			size="icon"
			class="size-8 {onHeader}"
			disabled={!notes.canBack}
			title={t('nav.back')}
			onclick={() => run(() => notes.back())}>‹</Button
		>
		<Button
			variant="ghost"
			size="icon"
			class="size-8 {onHeader}"
			disabled={!notes.canForward}
			title={t('nav.forward')}
			onclick={() => run(() => notes.forward())}>›</Button
		>

		<div class="ml-2 flex min-w-0 flex-1 items-center gap-1 text-sm">
			{#each crumbs as crumb, i}
				{#if i > 0}<span class="text-header-fg/50">/</span>{/if}
				<button
					type="button"
					class="truncate rounded px-0.5 hover:bg-header-fg/10 hover:text-header-fg {i === crumbs.length - 1
						? 'font-medium'
						: 'text-header-fg/60'}"
					title={t('crumb.reveal')}
					onclick={() => revealCrumb(i)}>{crumb}</button
				>
			{/each}
			{#if notes.current && notes.saveState === 'error'}
				<button
					type="button"
					class="ml-2 shrink-0 rounded bg-destructive px-1.5 text-xs text-white"
					title={errorText(notes.saveError)}
					onclick={retrySave}>{t('save.notSaved')}</button
				>
			{:else if notes.current && notes.saveState !== 'saved'}
				<span class="ml-2 shrink-0 text-xs text-header-fg/60">{t('note.saving')}</span>
			{/if}
		</div>

		<button
			type="button"
			class="mr-1 flex h-7 w-44 items-center gap-2 rounded-md border border-header-fg/20 bg-header-fg/5 px-2.5 text-xs text-header-fg/65 transition-colors hover:border-header-fg/35 hover:bg-header-fg/10 hover:text-header-fg"
			title="{t('search.title')} (⌘/Ctrl+K)"
			onclick={() => openPalette()}
		>
			<SearchIcon class="size-3.5" />
			<span>{t('search.button')}</span>
			<kbd class="ml-auto rounded border border-header-fg/20 px-1 font-sans text-[10px]">⌘K</kbd>
		</button>

		<Button
			variant="ghost"
			size="sm"
			class="gap-1.5 {onHeader}"
			disabled={notes.syncing}
			title={notes.pending ? t('sync.pending', { n: String(notes.pending) }) : t('sync.clean')}
			onclick={() => doSync()}
		>
			<svg
				viewBox="0 0 24 24"
				class="size-4 {notes.syncing ? 'animate-spin' : ''}"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
				><path d="M21 12a9 9 0 0 0-15-6.7L3 8" /><path d="M3 3v5h5" /><path
					d="M3 12a9 9 0 0 0 15 6.7l3-2.7"
				/><path d="M21 21v-5h-5" /></svg
			>
			{notes.syncing ? t('sync.syncing') : t('sync.button')}
			{#if notes.pending && !notes.syncing}
				<span
					class="rounded-full bg-tab-active-fg px-1.5 text-[10px] leading-4 font-semibold text-header"
					>{notes.pending}</span
				>
			{/if}
		</Button>

		{#if notes.conflicts.length}
			<Button
				variant="destructive"
				size="sm"
				class="h-7"
				onclick={() => (conflictOpen = true)}
				>{t('conflict.button', { n: String(notes.conflicts.length) })}</Button
			>
		{/if}

		<Button
			variant="ghost"
			size="icon"
			class="size-8 {onHeader} {notes.active?.kind === 'graph' ? 'text-tab-active-fg' : ''}"
			title="{t('graph.open')} (⌘/Ctrl+G)"
			onclick={() => run(() => notes.openGraph())}><Waypoints class="size-4" /></Button
		>
		<Button
			variant="ghost"
			size="icon"
			class="size-8 {onHeader} {readerOpen ? 'text-tab-active-fg' : ''}"
			title={t('reader.open')}
			aria-pressed={readerOpen}
			onclick={openReader}><AppWindow class="size-4" /></Button
		>

		{#if notes.current}
			<Button
				variant="ghost"
				size="sm"
				class="border border-header-fg/25 {onHeader} {notes.editing
					? 'bg-header-fg/15 text-tab-active-fg'
					: ''}"
				title="⌘/Ctrl+E"
				onclick={() => (notes.editing = !notes.editing)}
			>
				{notes.editing ? t('note.read') : t('note.edit')}
			</Button>
		{/if}

		<Button
			variant="ghost"
			size="icon"
			class="size-8 {onHeader} {settings.helpOpen ? 'text-tab-active-fg' : ''}"
			title="{t('help.open')} (⌘/Ctrl+/)"
			aria-pressed={settings.helpOpen}
			onclick={toggleHelp}><CircleHelp class="size-4" /></Button
		>
		<Button
			variant="ghost"
			size="sm"
			class="w-10 font-semibold tracking-wide {onHeader}"
			title={t('app.language')}
			onclick={toggleLocale}>{i18n.locale.toUpperCase()}</Button
		>
		<Button
			variant="ghost"
			size="icon"
			class="size-8 {onHeader}"
			title={dark ? t('theme.toLight') : t('theme.toDark')}
			onclick={toggleTheme}
		>
			{#if dark}<Sun class="size-4" />{:else}<Moon class="size-4" />{/if}
		</Button>

		<DropdownMenu.Root onOpenChange={(open) => open && (version.unseen = false)}>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<button {...props} type="button" class="relative ml-1 rounded-full" title={user.login}>
						<img src={user.avatar_url} alt="" class="size-7 rounded-full" />
						{#if version.unseen}
							<!-- Just updated: a dot until the menu is opened (it shows "What's new"). -->
							<span
								class="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-tab-active-fg ring-2 ring-header"
								aria-label={t('update.updated', { version: version.current })}
							></span>
						{/if}
					</button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="w-56">
				<DropdownMenu.Label class="truncate">{vault.full_name}</DropdownMenu.Label>
				<DropdownMenu.Separator />
				<DropdownMenu.CheckboxItem
					checked={settings.autoSync}
					onCheckedChange={(v) => update({ autoSync: v })}
				>
					{t('sync.auto')}
				</DropdownMenu.CheckboxItem>
				{#if settings.autoSync}
					<DropdownMenu.RadioGroup
						value={String(settings.autoSyncMinutes)}
						onValueChange={(v) =>
							update({ autoSyncMinutes: Number(v) as (typeof AUTO_SYNC_MINUTES)[number] })}
					>
						{#each AUTO_SYNC_MINUTES as n}
							<DropdownMenu.RadioItem value={String(n)} class="pl-8 text-xs" closeOnSelect={false}>
								{t('sync.every', { n: String(n) })}
							</DropdownMenu.RadioItem>
						{/each}
					</DropdownMenu.RadioGroup>
					<p class="px-2 pb-1.5 pl-8 text-xs text-muted-foreground">{t('sync.autoHint')}</p>
				{/if}
				<DropdownMenu.Separator />
				<DropdownMenu.CheckboxItem
					checked={settings.fullWidth}
					onCheckedChange={(v) => update({ fullWidth: v })}
				>
					{t('reading.fullWidth')}
				</DropdownMenu.CheckboxItem>
				<DropdownMenu.CheckboxItem
					checked={settings.spellcheck}
					onCheckedChange={(v) => update({ spellcheck: v })}
				>
					{t('editor.spellcheck')}
				</DropdownMenu.CheckboxItem>
				<DropdownMenu.CheckboxItem
					checked={settings.remoteImages}
					onCheckedChange={(v) => update({ remoteImages: v })}
				>
					{t('images.always')}
				</DropdownMenu.CheckboxItem>
				<DropdownMenu.Separator />
				{#if version.justUpdated}
					<DropdownMenu.Item class="font-medium text-link" onSelect={openReleaseNotes}>
						{t('update.whatsNewIn', { version: version.current })}
					</DropdownMenu.Item>
				{/if}
				<DropdownMenu.Item onSelect={() => checkForUpdates(true)}>{t('update.check')}</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={openReleaseNotes} class="text-xs text-muted-foreground">
					simonides-md {version.current ? `v${version.current}` : ''}
				</DropdownMenu.Item>
				<DropdownMenu.Separator />
				<DropdownMenu.Item onSelect={() => leave(onChangeVault)}>{t('vault.change')}</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={() => leave(onLogout)}>{t('repos.logout')}</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</header>
	<TabBar />

	<div class="flex min-h-0 flex-1">
	<Resizable.PaneGroup direction="horizontal" autoSaveId="simonides-md-layout" class="min-h-0 min-w-0 flex-1">
		<Resizable.Pane
			bind:this={sidebar}
			defaultSize={20}
			minSize={12}
			maxSize={40}
			collapsible
			collapsedSize={0}
			onCollapse={() => (sidebarOpen = false)}
			onExpand={() => (sidebarOpen = true)}
			class="flex flex-col border-r bg-sidebar {sidebarOpen ? '' : 'border-r-0'}"
		>
			<div class="flex h-9 shrink-0 items-center justify-between px-3">
				<span class="text-xs font-semibold tracking-wide text-muted-foreground uppercase"
					>{t('tree.notes')}</span
				>
				<div class="flex">
					<Button
						variant="ghost"
						size="icon"
						class="size-7"
						title={t('tree.refresh')}
						onclick={() => run(() => notes.refresh())}>↻</Button
					>
					<Button
						variant="ghost"
						size="icon"
						class="size-7"
						title={t('tree.newFolder')}
						onclick={() => openNewFolder()}><FolderPlus class="size-3.5" /></Button
					>
					<Button
						variant="ghost"
						size="icon"
						class="size-7"
						title="{t('note.new')} (⌘/Ctrl+N)"
						onclick={() => openNewNote()}>+</Button
					>
				</div>
			</div>
			<div class="min-h-0 flex-1 overflow-y-auto px-1 pb-4">
				<FileTree
					bind:this={fileTree}
					onNewNote={openNewNote}
					onNewFolder={openNewFolder}
					onDelete={confirmDelete}
				/>
			</div>
		</Resizable.Pane>
		<Resizable.Handle />
		<Resizable.Pane defaultSize={80}>
			{#if notes.active?.kind === 'graph'}
				<GraphView />
			{:else if !notes.current}
				<div class="flex h-full flex-col items-center justify-center gap-3 text-center">
					{#if notes.files.length === 0}
						<p class="text-lg font-medium">{t('note.empty')}</p>
						<p class="text-sm text-muted-foreground">{t('note.emptyHint')}</p>
						<Button onclick={() => openNewNote()}>{t('note.new')}</Button>
					{:else}
						<p class="text-sm text-muted-foreground">{t('note.pick')}</p>
					{/if}
				</div>
			{:else if notes.editing && readerOpen}
				<!-- The preview is in the other window: the editor takes the whole pane. -->
				<Editor
					bind:this={editor}
					value={notes.content}
					docKey={`${notes.current}#${notes.revision}`}
					path={notes.current}
					onChange={(text) => notes.edit(text)}
					onScrollLine={onEditorScroll}
				/>
			{:else if notes.editing}
				<Resizable.PaneGroup direction="horizontal">
					<Resizable.Pane defaultSize={50} minSize={25} class="border-r">
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<div
							class="h-full"
							onpointerenter={() => (driver = 'editor')}
							onkeydown={() => (driver = 'editor')}
						>
							<Editor
								bind:this={editor}
								value={notes.content}
								docKey={`${notes.current}#${notes.revision}`}
								path={notes.current}
								onChange={(text) => notes.edit(text)}
								onScrollLine={onEditorScroll}
							/>
						</div>
					</Resizable.Pane>
					<Resizable.Handle />
					<Resizable.Pane defaultSize={50} minSize={25}>
						<div class="relative h-full">
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<div
								bind:this={previewScroller}
								class="h-full overflow-y-auto px-8 py-6"
								onpointerenter={() => (driver = 'preview')}
								onscroll={onPreviewScroll}
							>
								<MarkdownView
									source={notes.content}
									path={notes.current}
									onRendered={() => driver === 'editor' && alignPreview()}
								/>
							</div>
							<FindBar
								bind:this={findBar}
								bind:open={findOpen}
								bind:query={findQuery}
								scroller={previewScroller}
								contentKey={notes.content}
							/>
						</div>
					</Resizable.Pane>
				</Resizable.PaneGroup>
			{:else}
				<div class="relative h-full">
					{#key notes.current}
						<div bind:this={readerScroller} class="h-full overflow-y-auto" onscroll={onReaderScroll}>
							<div class="flex gap-8 px-10 py-10">
								<div class="min-w-0 flex-1">
									<div class={settings.fullWidth ? '' : 'mx-auto max-w-[46rem]'}>
										<MarkdownView
											bind:this={reader}
											source={notes.content}
											path={notes.current}
											onHeadings={(h) => (headings = h)}
											onRendered={onReaderRendered}
										/>
									</div>
								</div>
								<aside class="hidden shrink-0 xl:block {settings.tocCollapsed ? 'w-6' : 'w-56'}">
									<div class="sticky top-6">
										<Toc
											{headings}
											active={activeHeading}
											onSelect={(id) => reader?.scrollToId(id)}
										/>
									</div>
								</aside>
							</div>
						</div>
					{/key}
				<FindBar
					bind:this={findBar}
					bind:open={findOpen}
					bind:query={findQuery}
					scroller={readerScroller}
					contentKey={`${notes.current}\n${notes.content}`}
				/>
				</div>
			{/if}
		</Resizable.Pane>
	</Resizable.PaneGroup>
	{#if settings.helpOpen}
		<HelpPanel bind:this={helpPanel} onClose={() => update({ helpOpen: false })} />
	{/if}
	</div>
</div>

<ConflictDialog bind:open={conflictOpen} {user} />

<SearchPalette bind:open={paletteOpen} bind:query={paletteQuery} {commands} onPick={pickResult} />

<Dialog.Root bind:open={newOpen}>
	<Dialog.Content>
		<form onsubmit={createNote} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>{t('note.newTitle')}</Dialog.Title>
				<Dialog.Description>{t('note.newHint')}</Dialog.Description>
			</Dialog.Header>
			<Input bind:value={newName} placeholder={t('note.newName')} required autocapitalize="off" autocorrect="off" spellcheck={false} />
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (newOpen = false)}>{t('note.cancel')}</Button>
				<Button type="submit" disabled={!newName.trim() || newName.trim().endsWith('/')}
					>{t('note.create')}</Button
				>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={folderOpen}>
	<Dialog.Content>
		<form onsubmit={createFolder} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>{t('folder.newTitle')}</Dialog.Title>
				<Dialog.Description>{t('folder.newHint')}</Dialog.Description>
			</Dialog.Header>
			<Input
				bind:value={folderName}
				placeholder={t('folder.name')}
				required
				autocapitalize="off"
				autocorrect="off"
				spellcheck={false}
			/>
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (folderOpen = false)}>{t('note.cancel')}</Button>
				<Button type="submit" disabled={!folderName.trim() || folderName.trim().endsWith('/')}
					>{t('note.create')}</Button
				>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={deleteOpen}>
	<Dialog.Content>
		{#if deleting}
			<Dialog.Header>
				<Dialog.Title>
					{deleting.isDir ? t('delete.folderTitle') : t('delete.noteTitle')}
				</Dialog.Title>
				<Dialog.Description class="flex flex-col gap-2">
					<span class="font-medium text-foreground">{deleting.path}</span>
					{#if deleting.isDir}
						<span>{t('delete.folderBody', { n: String(deleting.notes) })}</span>
					{/if}
					{#if deleting.linkedFrom}
						<span>{t('delete.linked', { n: String(deleting.linkedFrom) })}</span>
					{/if}
					{#if deleting.untracked}
						<span class="text-destructive">{t('delete.untracked', { n: String(deleting.untracked) })}</span>
					{/if}
					<span>{t('delete.history')}</span>
				</Dialog.Description>
			</Dialog.Header>
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (deleteOpen = false)}>{t('note.cancel')}</Button>
				<Button type="button" variant="destructive" onclick={doDelete}>{t('delete.button')}</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={uploadOpen} onOpenChange={(o) => !o && answerUpload(false)}>
	<Dialog.Content class="sm:max-w-lg">
		{#if upload}
			<Dialog.Header>
				<Dialog.Title>{t('upload.title')}</Dialog.Title>
				<Dialog.Description class="flex flex-col gap-2">
					<span>{t('upload.body', { repo: upload.full_name })}</span>
					{#if upload.isPrivate === false}
						<span class="font-medium text-destructive">{t('upload.public')}</span>
					{:else if upload.isPrivate}
						<span>{t('upload.private')}</span>
					{:else}
						<span class="text-destructive">{t('upload.unknownVisibility')}</span>
					{/if}
				</Dialog.Description>
			</Dialog.Header>
			<ul class="max-h-60 overflow-y-auto rounded border bg-muted/40 p-2 font-mono text-xs">
				{#each upload.changed as path (path)}
					<li class="truncate" title={path}>{path}</li>
				{/each}
				{#if upload.ahead}
					<li class="font-sans text-muted-foreground">{t('upload.commits', { n: String(upload.ahead) })}</li>
				{/if}
			</ul>
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => answerUpload(false)}>{t('note.cancel')}</Button>
				<Button type="button" onclick={() => answerUpload(true)}>{t('upload.confirm')}</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
