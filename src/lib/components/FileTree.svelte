<script lang="ts">
	import { tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { notes } from '$lib/notes.svelte';
	import { noteTitle, dirname, basename } from '$lib/markdown/links';
	import { linkTarget } from '$lib/editor/wikilinks';
	import { toast } from 'svelte-sonner';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Input } from '$lib/components/ui/input/index.js';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import * as ContextMenu from '$lib/components/ui/context-menu/index.js';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import { droppedFiles, importMarkdown } from '$lib/importer';
	import { t, errorText } from '$lib/i18n.svelte';

	let {
		onNewNote,
		onNewFolder,
		onDelete
	}: {
		/** Ask for a new note's name, starting in folder `dir`. */
		onNewNote: (dir: string) => void;
		/** Ask for a new folder's name, inside `dir`. */
		onNewFolder: (dir: string) => void;
		/** Confirm and delete a note or folder. */
		onDelete: (path: string) => void;
	} = $props();

	interface Dir {
		name: string;
		path: string;
		dirs: Dir[];
		files: string[];
	}

	function buildTree(files: string[], emptyDirs: string[]): Dir {
		const root: Dir = { name: '', path: '', dirs: [], files: [] };
		// Empty folders are added as a path with a placeholder file name, then dropped.
		const EMPTY = '\u0000';
		for (const file of [...files, ...emptyDirs.map((d) => `${d}/${EMPTY}`)]) {
			const parts = file.split('/');
			let dir = root;
			for (const part of parts.slice(0, -1)) {
				const path = dir.path ? `${dir.path}/${part}` : part;
				let next = dir.dirs.find((d) => d.name === part);
				if (!next) {
					next = { name: part, path, dirs: [], files: [] };
					dir.dirs.push(next);
				}
				dir = next;
			}
			if (parts[parts.length - 1] !== EMPTY) dir.files.push(file);
		}
		const sort = (d: Dir) => {
			d.dirs.sort((a, b) => a.name.localeCompare(b.name));
			d.files.sort((a, b) => noteTitle(a).localeCompare(noteTitle(b)));
			d.dirs.forEach(sort);
		};
		sort(root);
		return root;
	}

	const tree = $derived(buildTree(notes.files, notes.emptyDirs));
	const expanded = new SvelteSet<string>();

	// Keep the folders of the open note expanded, and select the note (VS Code-style:
	// the selection follows the open note; clicking a folder selects the folder).
	$effect(() => {
		const parts = notes.current?.split('/').slice(0, -1) ?? [];
		parts.forEach((_, i) => expanded.add(parts.slice(0, i + 1).join('/')));
		notes.treeSelected = notes.current;
	});

	function selectFolder(path: string) {
		notes.treeSelected = path;
		toggle(path);
	}

	// ---------- reveal (breadcrumb clicks) ----------
	let list = $state<HTMLElement>();
	let flash = $state<string | null>(null);

	$effect(() => {
		const r = notes.reveal;
		if (!r) return;
		const isDir = !notes.files.includes(r.path);
		const parts = r.path.split('/');
		const upto = isDir ? parts.length : parts.length - 1;
		for (let i = 1; i <= upto; i++) expanded.add(parts.slice(0, i).join('/'));
		tick().then(() => {
			const el = list?.querySelector<HTMLElement>(`[data-path="${CSS.escape(r.path)}"]`);
			el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
			flash = r.path;
			setTimeout(() => flash === r.path && (flash = null), 1200);
		});
	});

	// ---------- drag to move ----------
	const DRAG_TYPE = 'application/x-simonides-path';
	/** Folder under the pointer while dragging ('' = the vault root). */
	let dropTarget = $state<string | null>(null);
	let dragging: string | null = null;
	let openTimer: ReturnType<typeof setTimeout> | undefined;

	function ondragstart(e: DragEvent, path: string, isDir: boolean) {
		if (!e.dataTransfer) return;
		dragging = path;
		e.dataTransfer.effectAllowed = 'copyMove';
		e.dataTransfer.setData(DRAG_TYPE, path);
		// Dropped into the editor, a note becomes a [[link]].
		if (!isDir) e.dataTransfer.setData('text/plain', `[[${linkTarget(path, notes.current, notes.index)}]]`);
	}

	/** Can `from` be moved into folder `dir`? Not into itself, a subfolder, or where it already is. */
	function canDrop(from: string | null, dir: string): boolean {
		if (from === null) return false;
		if (dirname(from) === dir) return false;
		return !(dir === from || dir.startsWith(`${from}/`));
	}

	/** Files dragged in from another app (Finder, Explorer, an editor…). */
	const fromOutside = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files') && !dragging;

	function ondragover(e: DragEvent, dir: string) {
		const outside = fromOutside(e);
		if (!outside && (!e.dataTransfer?.types.includes(DRAG_TYPE) || !canDrop(dragging, dir))) return;
		e.preventDefault();
		e.stopPropagation();
		e.dataTransfer!.dropEffect = outside ? 'copy' : 'move';
		if (dropTarget !== dir) {
			dropTarget = dir;
			clearTimeout(openTimer);
			// Hovering a closed folder for a moment opens it.
			if (dir && !expanded.has(dir)) openTimer = setTimeout(() => expanded.add(dir), 700);
		}
	}

	function ondragleave(e: DragEvent, dir: string) {
		if (dropTarget === dir && !(e.currentTarget as Node).contains(e.relatedTarget as Node)) {
			dropTarget = null;
			clearTimeout(openTimer);
		}
	}

	function ondragend() {
		dragging = null;
		dropTarget = null;
		clearTimeout(openTimer);
	}

	async function ondrop(e: DragEvent, dir: string) {
		const files = droppedFiles(e);
		if (files.length && !dragging) {
			ondragend();
			e.preventDefault();
			e.stopPropagation();
			if ((await importMarkdown(files, dir)).length && dir) expanded.add(dir);
			return;
		}
		const from = e.dataTransfer?.getData(DRAG_TYPE) ?? null;
		ondragend();
		if (!canDrop(from, dir)) return;
		e.preventDefault();
		e.stopPropagation();
		const to = (dir ? `${dir}/` : '') + basename(from!);
		try {
			const { links, notes: changed } = await notes.rename(from!, to);
			toast.success(
				links
					? t('move.doneLinks', { name: basename(from!), links: String(links), notes: String(changed) })
					: t('move.done', { name: basename(from!) })
			);
			if (dir) expanded.add(dir);
			for (const p of [...expanded]) {
				if (p === from || p.startsWith(`${from}/`)) {
					expanded.delete(p);
					expanded.add(to + p.slice(from!.length));
				}
			}
		} catch (err) {
			toast.error(errorText(err));
		}
	}

	function toggle(path: string) {
		if (expanded.has(path)) expanded.delete(path);
		else expanded.add(path);
	}

	// ---------- rename ----------
	let renaming = $state<{ path: string; isDir: boolean } | null>(null);
	let renameOpen = $state(false);
	let newName = $state('');
	let busy = $state(false);

	async function copyLink(path: string) {
		try {
			await navigator.clipboard.writeText(`[[${linkTarget(path, notes.current, notes.index)}]]`);
			toast.success(t('tree.linkCopied'));
		} catch (err) {
			toast.error(errorText(err));
		}
	}

	export function startRename(path: string, isDir: boolean) {
		renaming = { path, isDir };
		newName = isDir ? path.slice(path.lastIndexOf('/') + 1) : noteTitle(path);
		renameOpen = true;
	}

	async function submitRename(e: SubmitEvent) {
		e.preventDefault();
		if (!renaming || busy) return;
		const { path, isDir } = renaming;
		const name = (isDir ? newName : newName.replace(/\.md$/i, '')).trim();
		if (!name || /[/\\]/.test(name) || name.startsWith('.')) {
			toast.error(t('rename.invalid'));
			return;
		}
		const dir = dirname(path);
		const to = (dir ? `${dir}/` : '') + name + (isDir ? '' : '.md');
		busy = true;
		try {
			const { links, notes: changed } = await notes.rename(path, to);
			if (links) toast.success(t('rename.linksUpdated', { links: String(links), notes: String(changed) }));
			if (isDir) {
				// Keep the renamed folder (and its open subfolders) expanded.
				for (const p of [...expanded]) {
					if (p === path || p.startsWith(`${path}/`)) {
						expanded.delete(p);
						expanded.add(to + p.slice(path.length));
					}
				}
			}
			renameOpen = false;
		} catch (err) {
			toast.error(errorText(err));
		} finally {
			busy = false;
		}
	}
</script>

{#snippet newNoteButton(dir: string)}
	<button
		type="button"
		class="absolute top-1/2 right-6 -translate-y-1/2 rounded p-1 text-muted-foreground opacity-0 group-hover/row:opacity-100 hover:bg-sidebar hover:text-sidebar-foreground focus-visible:opacity-100"
		title={t('tree.newNoteHere')}
		aria-label={t('tree.newNoteHere')}
		onclick={() => {
			notes.treeSelected = dir;
			onNewNote(dir);
		}}
	>
		<Plus class="size-3" />
	</button>
{/snippet}

{#snippet renameButton(path: string, isDir: boolean)}
	<button
		type="button"
		class="absolute top-1/2 right-1 -translate-y-1/2 rounded p-1 text-muted-foreground opacity-0 group-hover/row:opacity-100 hover:bg-sidebar hover:text-sidebar-foreground focus-visible:opacity-100"
		title={t('rename.action')}
		aria-label={t('rename.action')}
		onclick={() => startRename(path, isDir)}
	>
		<Pencil class="size-3" />
	</button>
{/snippet}

{#snippet folder(dir: Dir, depth: number)}
	{#each dir.dirs as sub (sub.path)}
		<li>
			<ContextMenu.Root>
			<ContextMenu.Trigger class="group/row relative block">
				<button
					type="button"
					data-path={sub.path}
					draggable="true"
					class="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-sm hover:bg-sidebar-accent {dropTarget ===
					sub.path
						? 'bg-sidebar-accent ring-1 ring-primary'
						: ''} {notes.treeSelected === sub.path
						? 'bg-sidebar-accent text-sidebar-accent-foreground'
						: 'text-muted-foreground'} {flash === sub.path ? 'reveal-flash' : ''}"
					style:padding-left="{depth * 12 + 8}px"
					onclick={() => selectFolder(sub.path)}
					ondragstart={(e) => ondragstart(e, sub.path, true)}
					ondragover={(e) => ondragover(e, sub.path)}
					ondragleave={(e) => ondragleave(e, sub.path)}
					ondrop={(e) => ondrop(e, sub.path)}
					{ondragend}
				>
					<svg
						viewBox="0 0 16 16"
						class="size-3 shrink-0 transition-transform {expanded.has(sub.path) ? 'rotate-90' : ''}"
						fill="currentColor"
						aria-hidden="true"><path d="M6 4l4 4-4 4z" /></svg
					>
					<span class="truncate pr-10 font-medium">{sub.name}</span>
				</button>
				{@render newNoteButton(sub.path)}
				{@render renameButton(sub.path, true)}
			</ContextMenu.Trigger>
			<ContextMenu.Content class="w-52">
				<ContextMenu.Item
					onSelect={() => {
						notes.treeSelected = sub.path;
						onNewNote(sub.path);
					}}>{t('tree.newNoteHere')}</ContextMenu.Item
				>
				<ContextMenu.Item onSelect={() => onNewFolder(sub.path)}>{t('tree.newFolderHere')}</ContextMenu.Item>
				<ContextMenu.Separator />
				<ContextMenu.Item onSelect={() => startRename(sub.path, true)}>{t('rename.action')}</ContextMenu.Item>
				<ContextMenu.Separator />
				<ContextMenu.Item variant="destructive" onSelect={() => onDelete(sub.path)}>
					{t('tree.deleteFolder')}
				</ContextMenu.Item>
			</ContextMenu.Content>
			</ContextMenu.Root>
			{#if expanded.has(sub.path)}
				<ul>{@render folder(sub, depth + 1)}</ul>
			{/if}
		</li>
	{/each}
	{#each dir.files as file (file)}
		<li>
			<ContextMenu.Root>
			<ContextMenu.Trigger class="group/row relative block">
			<button
				type="button"
				data-path={file}
				draggable="true"
				class="w-full truncate rounded px-2 py-1 pr-6 text-left text-sm hover:bg-sidebar-accent {file ===
				notes.current
					? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
					: 'text-sidebar-foreground'} {flash === file ? 'reveal-flash' : ''}"
				style:padding-left="{depth * 12 + 24}px"
				title={file}
				ondragstart={(e) => ondragstart(e, file, false)}
				ondragover={(e) => ondragover(e, dirname(file))}
				ondragleave={(e) => ondragleave(e, dirname(file))}
				ondrop={(e) => ondrop(e, dirname(file))}
				{ondragend}
				onclick={(e) => notes.open(file, null, { here: e.metaKey || e.ctrlKey })}
				onauxclick={(e) => e.button === 1 && notes.open(file)}
			>
				{noteTitle(file)}
			</button>
			{@render renameButton(file, false)}
			</ContextMenu.Trigger>
			<ContextMenu.Content class="w-52">
				<ContextMenu.Item onSelect={() => notes.open(file)}>{t('tree.open')}</ContextMenu.Item>
				<ContextMenu.Item onSelect={() => notes.open(file, null, { here: true })}>
					{t('tree.openHere')}
				</ContextMenu.Item>
				<ContextMenu.Separator />
				<ContextMenu.Item onSelect={() => copyLink(file)}>{t('tree.copyLink')}</ContextMenu.Item>
				<ContextMenu.Item onSelect={() => startRename(file, false)}>{t('rename.action')}</ContextMenu.Item>
				<ContextMenu.Separator />
				<ContextMenu.Item variant="destructive" onSelect={() => onDelete(file)}>
					{t('tree.deleteNote')}
				</ContextMenu.Item>
			</ContextMenu.Content>
			</ContextMenu.Root>
		</li>
	{/each}
{/snippet}

<!-- The whole tree is a drop target too: dropping outside a folder moves to the vault root. -->
<ul
	bind:this={list}
	class="rounded py-1 {dropTarget === '' ? 'bg-sidebar-accent/50 ring-1 ring-primary/50' : ''}"
	ondragover={(e) => ondragover(e, '')}
	ondragleave={(e) => ondragleave(e, '')}
	ondrop={(e) => ondrop(e, '')}
>
	{@render folder(tree, 0)}
</ul>
<!-- Right-click below the tree: new note / folder at the top level. -->
<ContextMenu.Root>
<!-- Clicking the empty space selects the vault root (new notes go to the top level). -->
<ContextMenu.Trigger
	class="block min-h-24"
	onclick={() => (notes.treeSelected = null)}
	ondragover={(e) => ondragover(e, '')}
	ondragleave={(e) => ondragleave(e, '')}
	ondrop={(e) => ondrop(e, '')}
></ContextMenu.Trigger>
<ContextMenu.Content class="w-52">
	<ContextMenu.Item onSelect={() => onNewNote('')}>{t('note.new')}</ContextMenu.Item>
	<ContextMenu.Item onSelect={() => onNewFolder('')}>{t('tree.newFolder')}</ContextMenu.Item>
</ContextMenu.Content>
</ContextMenu.Root>

<Dialog.Root bind:open={renameOpen}>
	<Dialog.Content>
		<form class="grid gap-4" onsubmit={submitRename}>
			<Dialog.Header>
				<Dialog.Title>
					{renaming?.isDir ? t('rename.folderTitle') : t('rename.noteTitle')}
				</Dialog.Title>
				<Dialog.Description>{t('rename.hint')}</Dialog.Description>
			</Dialog.Header>
			<Input bind:value={newName} placeholder={t('rename.name')} required autocapitalize="off" autocorrect="off" spellcheck={false} />
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (renameOpen = false)}>
					{t('note.cancel')}
				</Button>
				<Button type="submit" disabled={busy}>{t('rename.button')}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
