<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { notes } from '$lib/notes.svelte';
	import { noteTitle, dirname } from '$lib/markdown/links';
	import { toast } from 'svelte-sonner';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Input } from '$lib/components/ui/input/index.js';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { t, errorText } from '$lib/i18n.svelte';

	interface Dir {
		name: string;
		path: string;
		dirs: Dir[];
		files: string[];
	}

	function buildTree(files: string[]): Dir {
		const root: Dir = { name: '', path: '', dirs: [], files: [] };
		for (const file of files) {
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
			dir.files.push(file);
		}
		const sort = (d: Dir) => {
			d.dirs.sort((a, b) => a.name.localeCompare(b.name));
			d.files.sort((a, b) => noteTitle(a).localeCompare(noteTitle(b)));
			d.dirs.forEach(sort);
		};
		sort(root);
		return root;
	}

	const tree = $derived(buildTree(notes.files));
	const expanded = new SvelteSet<string>();

	// Keep the folders of the open note expanded.
	$effect(() => {
		const parts = notes.current?.split('/').slice(0, -1) ?? [];
		parts.forEach((_, i) => expanded.add(parts.slice(0, i + 1).join('/')));
	});

	function toggle(path: string) {
		if (expanded.has(path)) expanded.delete(path);
		else expanded.add(path);
	}

	// ---------- rename ----------
	let renaming = $state<{ path: string; isDir: boolean } | null>(null);
	let renameOpen = $state(false);
	let newName = $state('');
	let busy = $state(false);

	function startRename(path: string, isDir: boolean) {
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
			<div class="group/row relative">
				<button
					type="button"
					class="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-sm text-muted-foreground hover:bg-sidebar-accent"
					style:padding-left="{depth * 12 + 8}px"
					onclick={() => toggle(sub.path)}
				>
					<svg
						viewBox="0 0 16 16"
						class="size-3 shrink-0 transition-transform {expanded.has(sub.path) ? 'rotate-90' : ''}"
						fill="currentColor"
						aria-hidden="true"><path d="M6 4l4 4-4 4z" /></svg
					>
					<span class="truncate pr-5 font-medium">{sub.name}</span>
				</button>
				{@render renameButton(sub.path, true)}
			</div>
			{#if expanded.has(sub.path)}
				<ul>{@render folder(sub, depth + 1)}</ul>
			{/if}
		</li>
	{/each}
	{#each dir.files as file (file)}
		<li class="group/row relative">
			<button
				type="button"
				class="w-full truncate rounded px-2 py-1 pr-6 text-left text-sm hover:bg-sidebar-accent {file ===
				notes.current
					? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
					: 'text-sidebar-foreground'}"
				style:padding-left="{depth * 12 + 24}px"
				title={file}
				onclick={(e) => notes.open(file, null, { newTab: e.metaKey || e.ctrlKey })}
				onauxclick={(e) => e.button === 1 && notes.open(file, null, { newTab: true })}
			>
				{noteTitle(file)}
			</button>
			{@render renameButton(file, false)}
		</li>
	{/each}
{/snippet}

<ul class="py-1">{@render folder(tree, 0)}</ul>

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
