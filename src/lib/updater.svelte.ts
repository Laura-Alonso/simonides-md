// Checks GitHub Releases for a newer version (Tauri updater plugin) and offers
// to install it. The update's signature is checked against the public key in
// tauri.conf.json before anything is installed.
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { toast } from 'svelte-sonner';
import { t } from '$lib/i18n.svelte';
import { notes } from '$lib/notes.svelte';

/** Offers a newer version if there is one. Never throws: offline is not an error. */
export async function checkForUpdates() {
	let update;
	try {
		update = await check();
	} catch {
		return;
	}
	if (!update) return;
	const found = update;
	toast(t('update.available', { version: found.version }), {
		duration: Infinity,
		action: {
			label: t('update.install'),
			onClick: async () => {
				await notes.flush(); // save the open note before restarting
				const id = toast.loading(t('update.downloading'));
				try {
					await found.downloadAndInstall();
					await relaunch();
				} catch {
					toast.error(t('update.failed'), { id });
				}
			}
		}
	});
}
