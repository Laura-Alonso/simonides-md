<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { notes } from '$lib/notes.svelte';
	import { noteTitle } from '$lib/markdown/links';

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
</script>

{#snippet folder(dir: Dir, depth: number)}
	{#each dir.dirs as sub (sub.path)}
		<li>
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
				<span class="truncate font-medium">{sub.name}</span>
			</button>
			{#if expanded.has(sub.path)}
				<ul>{@render folder(sub, depth + 1)}</ul>
			{/if}
		</li>
	{/each}
	{#each dir.files as file (file)}
		<li>
			<button
				type="button"
				class="w-full truncate rounded px-2 py-1 text-left text-sm hover:bg-sidebar-accent {file ===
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
		</li>
	{/each}
{/snippet}

<ul class="py-1">{@render folder(tree, 0)}</ul>
