// Per-machine preferences (kept in this computer's app storage, not in the repo).

const KEY = 'simonides-md:settings';

export const DEFAULT_ZOOM = 0.9;

export const AUTO_SYNC_MINUTES = [5, 15, 30] as const;

interface Settings {
	/** Off by default: the user decides whether to sync automatically. */
	autoSync: boolean;
	autoSyncMinutes: (typeof AUTO_SYNC_MINUTES)[number];
	graphShowMissing: boolean;
	/** Table of contents folded away in the reader. */
	tocCollapsed: boolean;
	/** Reading text spans the whole pane instead of a comfortable line length. */
	fullWidth: boolean;
	/** Whole-interface zoom (webview zoom factor), changed with ⌘/Ctrl + − / = / 0. */
	zoom: number;
}

const defaults: Settings = { autoSync: false, autoSyncMinutes: 5, graphShowMissing: true, tocCollapsed: false, fullWidth: false, zoom: DEFAULT_ZOOM };

function load(): Settings {
	try {
		return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
	} catch {
		return { ...defaults };
	}
}

export const settings = $state<Settings>(load());

/** Persist after a change: `update({ autoSync: true })`. */
export function update(patch: Partial<Settings>) {
	Object.assign(settings, patch);
	try {
		localStorage.setItem(KEY, JSON.stringify(settings));
	} catch {
		/* storage unavailable: the setting lasts until the app closes */
	}
}
