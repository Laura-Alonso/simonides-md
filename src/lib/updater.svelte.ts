// The app's version, updates, and telling the user when the version changed.
//
// Updates come from GitHub Releases (Tauri updater plugin). The update's
// signature is checked against the public key in tauri.conf.json before
// anything is installed.
import { getVersion } from '@tauri-apps/api/app';
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { openUrl } from '@tauri-apps/plugin-opener';
import { toast } from 'svelte-sonner';
import { t } from '$lib/i18n.svelte';
import { notes } from '$lib/notes.svelte';

const RELEASES = 'https://github.com/Laura-Alonso/simonides-md/releases';
const LAST_VERSION_KEY = 'simonides-md:last-version';

export const version = $state({
	/** This build's version (empty until loaded). */
	current: '',
	/** This session runs a version newer than the last one used here. */
	justUpdated: false,
	/** …and the avatar menu hasn't been opened yet (a dot on the avatar). */
	unseen: false
});

/** The release notes of `v` on GitHub. */
export const releaseUrl = (v: string) => `${RELEASES}/tag/v${v}`;

export function openReleaseNotes() {
	version.unseen = false;
	openUrl(releaseUrl(version.current)).catch(() => {});
}

/**
 * Load the version and, if it differs from the last run on this computer,
 * say so once: a toast with "What's new" and a dot on the avatar.
 */
export async function announceVersion() {
	try {
		version.current = await getVersion();
	} catch {
		return;
	}
	let last: string | null = null;
	let usedBefore = false;
	try {
		last = localStorage.getItem(LAST_VERSION_KEY);
		// Versions before 0.3.0 didn't record themselves, but they did save settings.
		usedBefore = last !== null || localStorage.getItem('simonides-md:settings') !== null;
		localStorage.setItem(LAST_VERSION_KEY, version.current);
	} catch {
		/* storage unavailable */
	}
	// First run ever, or the same version as last time: nothing to announce.
	if (!usedBefore || last === version.current) return;
	version.justUpdated = true;
	version.unseen = true;
	toast.success(t('update.updated', { version: version.current }), {
		duration: 15000,
		action: { label: t('update.whatsNew'), onClick: openReleaseNotes }
	});
}

/**
 * Offer a newer version if there is one. Never throws: offline is not an
 * error. With `manual` (the menu item), also say when there is nothing new
 * or the check failed.
 */
export async function checkForUpdates(manual = false) {
	let update;
	const id = manual ? toast.loading(t('update.checking')) : undefined;
	try {
		update = await check();
	} catch {
		if (manual) toast.error(t('update.checkFailed'), { id });
		return;
	}
	if (!update) {
		if (manual) toast.success(t('update.latest', { version: version.current }), { id });
		return;
	}
	if (id !== undefined) toast.dismiss(id);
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
