<script lang="ts">
	// One-click GitHub login via the OAuth device flow:
	// click → code copied + browser opened → user approves → app is logged in.
	import { openUrl } from '@tauri-apps/plugin-opener';
	import { toast } from 'svelte-sonner';
	import { Button } from '$lib/components/ui/button/index.js';
	import * as Card from '$lib/components/ui/card/index.js';
	import { github, type DeviceCode, type User } from '$lib/api';
	import { t, errorText } from '$lib/i18n.svelte';

	let { onLogin }: { onLogin: (user: User) => void } = $props();

	let code = $state<DeviceCode | null>(null);
	let busy = $state(false);
	// Bumped on every start/cancel so a stale polling loop stops itself.
	let attempt = 0;

	const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch {
			return false;
		}
	}

	async function login() {
		const mine = ++attempt;
		const live = () => mine === attempt;
		busy = true;
		try {
			const dc = await github.deviceStart();
			code = dc;
			await copy(dc.user_code);
			await openUrl(dc.verification_uri);

			let interval = dc.interval;
			const deadline = Date.now() + dc.expires_in * 1000;
			while (live() && Date.now() < deadline) {
				await sleep(interval);
				if (!live()) return;
				const res = await github.devicePoll(dc.device_code);
				if (res.status === 'success') {
					toast.success(t('login.success', { login: res.user.login }));
					onLogin(res.user);
					return;
				}
				if (res.status === 'slow_down') interval = res.interval;
			}
			if (live()) toast.error(t('error.login_expired'));
		} catch (err) {
			if (live()) toast.error(errorText(err));
		} finally {
			if (live()) {
				busy = false;
				code = null;
			}
		}
	}

	function cancel() {
		attempt++;
		code = null;
		busy = false;
	}
</script>

<Card.Root class="w-full max-w-md">
	<Card.Header>
		<Card.Title class="text-xl">{t('login.title')}</Card.Title>
		<Card.Description>{t('login.subtitle')}</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if code}
			<p class="text-sm text-muted-foreground">{t('login.code')}</p>
			<button
				type="button"
				class="rounded-md border bg-muted py-3 text-center font-mono text-2xl tracking-[0.3em]"
				onclick={async () => (await copy(code!.user_code)) && toast.success(t('login.copied'))}
				title={t('login.copy')}
			>
				{code.user_code}
			</button>
			<p class="text-sm text-muted-foreground">{t('login.waiting')}</p>
			<div class="flex gap-2">
				<Button variant="outline" class="flex-1" onclick={() => openUrl(code!.verification_uri)}>
					{t('login.reopen')}
				</Button>
				<Button variant="ghost" onclick={cancel}>{t('login.cancel')}</Button>
			</div>
		{:else}
			<Button size="lg" onclick={login} disabled={busy}>
				<svg viewBox="0 0 16 16" class="size-5" fill="currentColor" aria-hidden="true">
					<path
						d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
					/>
				</svg>
				{t('login.button')}
			</Button>
		{/if}
	</Card.Content>
</Card.Root>
