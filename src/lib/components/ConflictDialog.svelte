<script lang="ts">
	// Sync stopped because this computer and GitHub changed the same lines.
	// For each file: compare both versions side by side, then keep one or
	// combine them by hand. Saving finishes the sync (merge + push).
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import { Button } from '$lib/components/ui/button/index.js';
	import { notes } from '$lib/notes.svelte';
	import { sync as syncApi, type ConflictFile, type Resolution, type User } from '$lib/api';
	import { lineDiff, hasConflictMarkers } from '$lib/diff';
	import { t, errorText } from '$lib/i18n.svelte';
	import Check from '@lucide/svelte/icons/check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';

	let { open = $bindable(false), user }: { open: boolean; user: User } = $props();

	type Choice = 'ours' | 'theirs' | 'manual';

	let files = $state<ConflictFile[]>([]);
	let choices = $state<Record<string, Choice>>({});
	let manual = $state<Record<string, string>>({});
	let selected = $state(0);
	let loading = $state(false);
	let saving = $state(false);

	async function load() {
		loading = true;
		try {
			files = await syncApi.conflicts(t('conflict.mine'), t('conflict.github'));
			choices = {};
			manual = Object.fromEntries(files.map((f) => [f.path, f.merged]));
			selected = 0;
		} catch (err) {
			toast.error(errorText(err));
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (open) untrack(load);
	});

	const file = $derived(files[selected]);
	const diff = $derived(file && !file.binary ? lineDiff(file.ours ?? '', file.theirs ?? '') : null);

	const problem = (f: ConflictFile): string | null => {
		const c = choices[f.path];
		if (!c) return t('conflict.choose');
		if (c === 'manual' && hasConflictMarkers(manual[f.path] ?? '')) return t('conflict.markersLeft');
		return null;
	};
	const ready = $derived(files.length > 0 && files.every((f) => !problem(f)));

	/** Keeping a side keeps Git's exact file (bytes and mode), so binaries
	 *  are never re-encoded; only combined text is sent back as text. The
	 *  object IDs let the backend refuse a choice made on older versions. */
	function resolution(f: ConflictFile): Resolution {
		const c = choices[f.path];
		const ids = { ours_id: f.ours_id, theirs_id: f.theirs_id };
		if (c === 'manual') return { path: f.path, choice: { kind: 'text', content: manual[f.path] ?? '' }, ...ids };
		return { path: f.path, choice: { kind: c }, ...ids };
	}

	async function save() {
		saving = true;
		try {
			const res = await notes.resolveConflicts(user.login, user.name ?? user.login, files.map(resolution));
			if (res.result === 'synced') {
				toast.dismiss('sync-conflict');
				toast.success(t('conflict.resolved'));
				open = false;
			} else {
				// GitHub changed again meanwhile: show the new list.
				toast.warning(t('conflict.again'));
				await load();
			}
		} catch (err) {
			toast.error(errorText(err));
		} finally {
			saving = false;
		}
	}
</script>

{#snippet side(label: string, lines: { text: string; changed: boolean }[] | null, text: string | null, chosen: boolean)}
	<div
		class="flex min-h-0 min-w-0 flex-1 flex-col rounded border {chosen ? 'border-primary ring-1 ring-primary' : ''}"
	>
		<div class="flex items-center gap-2 border-b bg-muted/60 px-3 py-1.5 text-xs font-medium">
			{label}
			{#if chosen}<Check class="ml-auto size-3.5 text-primary" />{/if}
		</div>
		<div class="min-h-0 flex-1 overflow-auto bg-card font-mono text-xs leading-5">
			{#if text === null}
				<p class="p-3 font-sans text-muted-foreground italic">{t('conflict.deleted')}</p>
			{:else if lines}
				{#each lines as l}
					<div class="px-3 whitespace-pre-wrap {l.changed ? 'bg-tertiary/20' : ''}">{l.text || ' '}</div>
				{/each}
			{:else}
				<p class="p-3 font-sans text-muted-foreground italic">{t('conflict.binary')}</p>
			{/if}
		</div>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="flex h-[85vh] flex-col gap-4 sm:max-w-6xl">
		<Dialog.Header>
			<Dialog.Title>{t('conflict.title')}</Dialog.Title>
			<Dialog.Description>{t('conflict.hint')}</Dialog.Description>
		</Dialog.Header>

		{#if loading}
			<p class="py-10 text-center text-sm text-muted-foreground">{t('search.loading')}</p>
		{:else if !files.length}
			<p class="py-10 text-center text-sm text-muted-foreground">{t('conflict.none')}</p>
		{:else}
			<div class="flex min-h-0 flex-1 gap-4">
				{#if files.length > 1}
					<ul class="flex w-56 shrink-0 flex-col gap-1 overflow-y-auto text-sm">
						{#each files as f, i (f.path)}
							<li>
								<button
									type="button"
									class="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left {i === selected
										? 'bg-accent font-medium'
										: 'hover:bg-accent/50'}"
									onclick={() => (selected = i)}
								>
									{#if problem(f)}
										<TriangleAlert class="size-3.5 shrink-0 text-tertiary" />
									{:else}
										<Check class="size-3.5 shrink-0 text-primary" />
									{/if}
									<span class="truncate" title={f.path}>{f.path}</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}

				{#if file}
					<div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
						<div class="flex flex-wrap items-center gap-2">
							<span class="mr-2 truncate font-medium">{file.path}</span>
							{#each [['ours', t('conflict.keepMine')], ['theirs', t('conflict.keepGithub')], ['manual', t('conflict.combine')]] as [value, label] (value)}
								<Button
									size="sm"
									variant={choices[file.path] === value ? 'default' : 'outline'}
									disabled={value === 'manual' && file.binary}
									onclick={() => (choices[file.path] = value as Choice)}>{label}</Button
								>
							{/each}
						</div>

						{#if choices[file.path] === 'manual'}
							<p class="text-xs text-muted-foreground">{t('conflict.combineHint')}</p>
							<textarea
								class="min-h-0 flex-1 resize-none rounded border bg-card p-3 font-mono text-xs leading-5 outline-none focus:ring-1 focus:ring-ring"
								spellcheck="false"
								bind:value={manual[file.path]}
							></textarea>
							{#if hasConflictMarkers(manual[file.path] ?? '')}
								<p class="text-xs text-tertiary">{t('conflict.markersLeft')}</p>
							{/if}
						{:else}
							<div class="flex min-h-0 flex-1 gap-3">
								{@render side(
									t('conflict.mine'),
									diff?.left ?? null,
									file.ours,
									choices[file.path] === 'ours'
								)}
								{@render side(
									t('conflict.github'),
									diff?.right ?? null,
									file.theirs,
									choices[file.path] === 'theirs'
								)}
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/if}

		<Dialog.Footer class="items-center">
			{#if files.length && !ready}
				<span class="mr-auto text-xs text-muted-foreground">{t('conflict.pending')}</span>
			{/if}
			<Button variant="ghost" onclick={() => (open = false)}>{t('conflict.later')}</Button>
			<Button disabled={!ready || saving} onclick={save}>
				{saving ? t('sync.syncing') : t('conflict.save')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
