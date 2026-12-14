// Per-machine preferences (kept in this computer's app storage, not in the repo).
import { SvelteSet } from 'svelte/reactivity';

const KEY = 'simonides-md:settings';

export const DEFAULT_ZOOM = 0.9;

export const AUTO_SYNC_MINUTES = [5, 15, 30] as const;

interface Settings {
	/** Off by default: the user decides whether to sync automatically. */
	autoSync: boolean;
	autoSyncMinutes: (typeof AUTO_SYNC_MINUTES)[number];
	graphShowMissing: boolean;
	/** Graph shows only the notes around the last note viewed. */
	graphLocal: boolean;
	/** How many links away from that note ("around this note"). */
	graphDepth: 1 | 2 | 3;
	/** Table of contents folded away in the reader. */
	tocCollapsed: boolean;
	/** Reading text spans the whole pane instead of a comfortable line length. */
	fullWidth: boolean;
	/** The manual (shortcuts and features) is open on the right. */
	helpOpen: boolean;
	/** The operating system's spell checker underlines words in the editor. */
	spellcheck: boolean;
	/** ⌘K searches the current note's folder this many levels deep (0 = every note). */
	searchDepth: number;
	/** Whole-interface zoom (webview zoom factor), changed with ⌘/Ctrl + − / = / 0. */
	zoom: number;
	/** Load images from the internet in notes. Off: a site can't tell when a note is read. */
	remoteImages: boolean;
}

const defaults: Settings = { autoSync: false, autoSyncMinutes: 5, graphShowMissing: true, graphLocal: false, graphDepth: 1, tocCollapsed: false, fullWidth: false, helpOpen: false, spellcheck: false, searchDepth: 0, zoom: DEFAULT_ZOOM, remoteImages: false };

/** Notes whose internet images the user chose to load (this session only). */
export const remoteAllowed = new SvelteSet<string>();

function load(): Settings {
	try {
		return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
	} catch {
		return { ...defaults };
	}
}

export const settings = $state<Settings>(load());

// Both windows (main and reader) share these settings: follow the other one's changes.
if (typeof window !== 'undefined') {
	window.addEventListener('storage', (e) => {
		if (e.key === KEY) Object.assign(settings, load());
	});
}

/** Persist after a change: `update({ autoSync: true })`. */
export function update(patch: Partial<Settings>) {
	Object.assign(settings, patch);
	try {
		localStorage.setItem(KEY, JSON.stringify(settings));
	} catch {
		/* storage unavailable: the setting lasts until the app closes */
	}
}
