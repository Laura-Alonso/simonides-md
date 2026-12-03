<script lang="ts">
	// Pick an existing GitHub repo (or create one) to be the notes vault.
	import { toast } from 'svelte-sonner';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Input } from '$lib/components/ui/input/index.js';
	import * as Card from '$lib/components/ui/card/index.js';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import { github, vault, type Repo, type User, type Vault } from '$lib/api';
	import { t, errorText } from '$lib/i18n.svelte';

	let {
		user,
		onSelect,
		onLogout
	}: { user: User; onSelect: (v: Vault) => void; onLogout: () => void } = $props();

	let repos = $state<Repo[]>([]);
	let loading = $state(true);
	let query = $state('');
	let cloning = $state<string | null>(null);

	let createOpen = $state(false);
	let newName = $state('notes');
	let newPrivate = $state(true);
	let creating = $state(false);

	const filtered = $derived(
		repos.filter((r) => r.full_name.toLowerCase().includes(query.trim().toLowerCase()))
	);

	$effect(() => {
		github
			.listRepos()
			.then((r) => (repos = r))
			.catch((err) => toast.error(errorText(err)))
			.finally(() => (loading = false));
	});

	async function choose(fullName: string) {
		cloning = fullName;
		try {
			onSelect(await vault.select(fullName));
		} catch (err) {
			toast.error(errorText(err));
		} finally {
			cloning = null;
		}
	}

	async function create(e: SubmitEvent) {
		e.preventDefault();
		creating = true;
		try {
			const repo = await github.createRepo(newName.trim(), newPrivate);
			createOpen = false;
			await choose(repo.full_name);
		} catch (err) {
			toast.error(errorText(err));
		} finally {
			creating = false;
		}
	}
</script>

<Card.Root class="flex max-h-[85vh] w-full max-w-xl flex-col">
	<Card.Header>
		<div class="flex items-center gap-3">
			<img src={user.avatar_url} alt="" class="size-8 rounded-full" />
			<div class="min-w-0 flex-1">
				<Card.Title>{t('repos.title')}</Card.Title>
				<Card.Description>{t('repos.subtitle')}</Card.Description>
			</div>
			<Button variant="ghost" size="sm" onclick={onLogout}>{t('repos.logout')}</Button>
		</div>
	</Card.Header>
	<Card.Content class="flex min-h-0 flex-col gap-3">
		<div class="flex gap-2">
			<Input placeholder={t('repos.search')} bind:value={query} class="flex-1" autocapitalize="off" autocorrect="off" spellcheck={false} />
			<Button onclick={() => (createOpen = true)} disabled={!!cloning}>{t('repos.new')}</Button>
		</div>

		{#if cloning}
			<p class="py-6 text-center text-sm text-muted-foreground">
				{t('repos.cloning', { repo: cloning })}
			</p>
		{:else if loading}
			<div class="flex flex-col gap-2">
				{#each Array(4) as _}
					<div class="h-12 animate-pulse rounded-md bg-muted"></div>
				{/each}
			</div>
		{:else if filtered.length === 0}
			<p class="py-6 text-center text-sm text-muted-foreground">{t('repos.empty')}</p>
		{:else}
			<ul class="-mx-2 min-h-0 overflow-y-auto">
				{#each filtered as repo (repo.full_name)}
					<li>
						<button
							type="button"
							class="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted"
							onclick={() => choose(repo.full_name)}
						>
							<div class="min-w-0 flex-1">
								<div class="truncate font-medium">{repo.full_name}</div>
								{#if repo.description}
									<div class="truncate text-xs text-muted-foreground">{repo.description}</div>
								{/if}
							</div>
							<span class="rounded border px-1.5 py-0.5 text-xs text-muted-foreground">
								{repo.private ? t('repos.private') : t('repos.public')}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</Card.Content>
</Card.Root>

<Dialog.Root bind:open={createOpen}>
	<Dialog.Content>
		<form onsubmit={create} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>{t('repos.newTitle')}</Dialog.Title>
			</Dialog.Header>
			<label class="flex flex-col gap-1.5 text-sm">
				{t('repos.newName')}
				<Input bind:value={newName} required pattern="[A-Za-z0-9._\-]+" maxlength={100} autocapitalize="off" autocorrect="off" spellcheck={false} />
			</label>
			<label class="flex items-center gap-2 text-sm">
				<input type="checkbox" bind:checked={newPrivate} class="size-4" />
				{t('repos.newPrivate')}
			</label>
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (createOpen = false)}>
					{t('repos.cancel')}
				</Button>
				<Button type="submit" disabled={creating || !newName.trim()}>{t('repos.create')}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
