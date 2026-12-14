<script lang="ts">
	// Startup flow: not logged in → GitHub login; no vault → repo picker; else → the vault view.
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import GithubLogin from '$lib/components/GithubLogin.svelte';
	import RepoPicker from '$lib/components/RepoPicker.svelte';
	import VaultView from '$lib/components/VaultView.svelte';
	import ReaderWindow from '$lib/components/ReaderWindow.svelte';
	import { isReaderWindow } from '$lib/reader';
	import { announceVersion, checkForUpdates } from '$lib/updater.svelte';
	import { github, vault as vaultApi, type User, type Vault } from '$lib/api';
	import { i18n, setLocale, t, errorText, type Locale } from '$lib/i18n.svelte';

	const reader = isReaderWindow();
	let ready = $state(false);
	let user = $state<User | null>(null);
	let vault = $state<Vault | null>(null);

	onMount(async () => {
		if (reader) return;
		announceVersion();
		// In `pnpm tauri dev` this would offer to "update" to the latest release.
		if (!import.meta.env.DEV) checkForUpdates();
		try {
			[user, vault] = await Promise.all([github.currentUser(), vaultApi.get()]);
		} catch (err) {
			toast.error(errorText(err));
		} finally {
			ready = true;
		}
	});

	async function logout() {
		await github.logout();
		user = null;
	}

	async function changeVault() {
		await vaultApi.forget();
		vault = null;
	}
</script>

{#if reader}
	<ReaderWindow />
{:else if ready && user && vault}
	<VaultView {vault} {user} onChangeVault={changeVault} onLogout={logout} />
{:else}
	<main class="relative flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
		<select
			class="absolute top-3 right-3 rounded-md border bg-background px-2 py-1 text-sm"
			aria-label={t('app.language')}
			value={i18n.locale}
			onchange={(e) => setLocale(e.currentTarget.value as Locale)}
		>
			<option value="en">English</option>
			<option value="es">Español</option>
		</select>

		{#if !ready}
			<div class="size-6 animate-spin rounded-full border-2 border-muted border-t-foreground"></div>
		{:else if !user}
			<GithubLogin onLogin={(u) => (user = u)} />
		{:else}
			<RepoPicker {user} onSelect={(v) => (vault = v)} onLogout={logout} />
		{/if}
	</main>
{/if}
