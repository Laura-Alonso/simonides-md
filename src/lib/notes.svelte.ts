// State for the open vault: file list, tabs (each with its own history),
// the note loaded in the active tab, autosave and sync.
import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import { LinkIndex } from '$lib/markdown/links';
import { mover, rewriteLinks } from '$lib/markdown/rename';
import { sync as syncApi, type Resolution, type SyncResult, type SyncStatus } from '$lib/api';

const api = {
	list: () => invoke<string[]>('notes_list'),
	read: (path: string) => invoke<string>('notes_read', { path }),
	readAll: () => invoke<AllNotes>('notes_read_all'),
	write: (path: string, content: string) => invoke<void>('notes_write', { path, content }),
	import: (path: string, content: string) => invoke<string>('notes_import', { path, content }),
	rename: (from: string, to: string) => invoke<void>('notes_rename', { from, to }),
	emptyDirs: () => invoke<string[]>('notes_empty_dirs'),
	mkdir: (path: string) => invoke<void>('notes_mkdir', { path }),
	remove: (path: string) => invoke<void>('notes_delete', { path }),
	untracked: (path: string) => invoke<number>('notes_untracked', { path })
};

/** Every note's text; notes too big to load are listed in `skipped`. */
export interface AllNotes {
	notes: [string, string][];
	skipped: string[];
}

/** A rename moved the files but could not update links in some notes. */
export class PendingRewrites extends Error {
	code = 'pending_rewrites';
	params: Record<string, string>;
	constructor(public paths: string[]) {
		super(`Links not updated in: ${paths.join(', ')}`);
		this.params = { files: paths.join(', ') };
	}
}

const SAVE_DELAY_MS = 600;

export interface Tab {
	id: number;
	kind: 'note' | 'graph';
	/** Back/forward history of note paths; the tab shows `history[pos]`. */
	history: string[];
	pos: number;
}

export const tabPath = (tab: Tab | null | undefined): string | null =>
	tab?.kind === 'note' ? (tab.history[tab.pos] ?? null) : null;

interface SavedTabs {
	tabs: { kind: Tab['kind']; path: string | null }[];
	active: number;
}

class Notes {
	root = $state('');
	files = $state<string[]>([]);
	/** Folders with nothing in them yet (just created), so the tree can show them. */
	emptyDirs = $state<string[]>([]);
	index = $derived(new LinkIndex(this.files));

	tabs = $state<Tab[]>([]);
	activeId = $state(0);
	active = $derived(this.tabs.find((t) => t.id === this.activeId) ?? null);

	/** Path of the note loaded in the active tab (null for the graph or an empty tab). */
	current = $state<string | null>(null);
	/** Live content of the current note (what the editor shows). */
	content = $state('');
	/** Heading to scroll to after the current note renders. */
	scrollTo = $state<string | null>(null);
	editing = $state(false);
	saveState = $state<'saved' | 'saving' | 'dirty' | 'error'>('saved');
	/** Why the last save failed (shown until a save works). */
	saveError = $state<unknown>(null);
	/** Notes left out of search and the graph because they are too big. */
	skipped = $state<string[]>([]);
	/** Bumped when the current note is replaced from disk (e.g. after a pull),
	 *  so the editor reloads its document. */
	revision = $state(0);
	/** Bumped whenever any note's text changes on disk (graph rebuilds on it). */
	contentVersion = $state(0);

	canBack = $derived(!!this.active && this.active.kind === 'note' && this.active.pos > 0);
	canForward = $derived(
		!!this.active && this.active.kind === 'note' && this.active.pos < this.active.history.length - 1
	);

	/** Notes opened recently, newest first (per vault, on this machine). */
	recent = $state<string[]>([]);
	/** The note the graph's "around this note" view centres on: the last note shown. */
	graphCenter = $state<string | null>(null);
	/** What is selected in the file tree, as in VS Code: a folder, a note, or
	 *  null for the vault root. New notes and folders go there. It follows the
	 *  open note, and clicking a folder selects that folder. */
	treeSelected = $state<string | null>(null);
	/** The folder new notes go into: the selected folder, or the selected note's folder. */
	get treeDir(): string {
		const sel = this.treeSelected;
		if (!sel) return '';
		return /\.md$/i.test(sel) ? sel.slice(0, Math.max(0, sel.lastIndexOf('/'))) : sel;
	}
	/** Ask the file tree to show a folder or note (expand, scroll to it). */
	reveal = $state<{ path: string; seq: number } | null>(null);

	syncStatus = $state<SyncStatus | null>(null);
	syncing = $state(false);
	/** Files that conflicted in the last sync, until they are resolved. */
	conflicts = $state<string[]>([]);
	pending = $derived((this.syncStatus?.changed ?? 0) + (this.syncStatus?.ahead ?? 0));

	private nextId = 1;
	private savedContent = '';
	private saveTimer: ReturnType<typeof setTimeout> | null = null;
	private cache = new Map<string, string>();
	/** Reading position per tab and note (`tabId:path`), so going back or
	 *  switching tabs returns to where you were. Only for this session. */
	private scrolls = new Map<string, number>();
	private allCache: Map<string, string> | null = null;
	private allVersion = -1;

	/**
	 * Set in the reader window: links there are opened (or created) by the
	 * main window, which owns the tabs and writes to disk.
	 */
	remote: { open(path: string, heading: string | null, here: boolean): void; create(path: string): void } | null =
		null;

	/** In the reader window: show what the main window sent. Never writes. */
	mirror(s: { root: string; files: string[]; path: string | null; content: string; contentVersion: number }) {
		if (s.contentVersion !== this.contentVersion) {
			this.cache.clear(); // embeds and hover previews read again
			this.contentVersion = s.contentVersion;
		}
		this.root = s.root;
		if (s.files.join('\n') !== this.files.join('\n')) this.files = s.files;
		this.current = s.path;
		this.content = s.content;
	}

	async init(root: string) {
		this.root = root;
		this.current = null;
		this.cache.clear();
		this.allCache = null;
		await this.refresh();
		await this.refreshStatus();
		this.restoreRecent();
		this.restoreTabs();
		if (this.active?.kind === 'note') await this.load(tabPath(this.active));
	}

	async refresh() {
		const [files, dirs] = await Promise.all([api.list(), api.emptyDirs()]);
		this.files = files;
		this.emptyDirs = dirs;
	}

	/** URL the webview can load for a vault-relative file (e.g. an image). */
	assetUrl = (vaultPath: string): string => {
		const sep = this.root.includes('\\') ? '\\' : '/';
		const rel = sep === '\\' ? vaultPath.replaceAll('/', '\\') : vaultPath;
		return convertFileSrc(`${this.root}${sep}${rel}`);
	};

	/** Read a note, using a cache for hover previews. */
	async read(path: string): Promise<string> {
		if (path === this.current) return this.content;
		const cached = this.cache.get(path);
		if (cached !== undefined) return cached;
		const text = await api.read(path);
		this.cache.set(path, text);
		return text;
	}

	/**
	 * Every note's text, for search. Re-read from disk only when something
	 * changed; the open note uses its live (maybe unsaved) text.
	 */
	async readAll(): Promise<Map<string, string>> {
		if (this.allVersion !== this.contentVersion || !this.allCache) {
			const version = this.contentVersion;
			const all = await api.readAll();
			this.skipped = all.skipped;
			this.allCache = new Map(all.notes);
			this.allVersion = version;
		}
		const docs = new Map(this.allCache);
		if (this.current) docs.set(this.current, this.content);
		return docs;
	}

	// ---------- tabs ----------

	private makeTab(kind: Tab['kind'], path: string | null = null): Tab {
		return { id: this.nextId++, kind, history: path ? [path] : [], pos: path ? 0 : -1 };
	}

	/** Load a note (or nothing) into the editor. Callers flush first. */
	private async load(path: string | null, heading: string | null = null) {
		if (!path) {
			this.current = null;
			this.content = '';
			this.savedContent = '';
		} else {
			const text = await api.read(path);
			this.cache.set(path, text);
			this.current = path;
			this.content = text;
			this.savedContent = text;
			this.graphCenter = path;
			this.remember(path);
		}
		this.saveState = 'saved';
		this.scrollTo = heading;
	}

	/**
	 * Open a note. By default it never covers the note you are looking at: it
	 * goes to a tab already showing that note, fills the active tab if it is
	 * empty, or opens a new tab next to the active one. `here` (Cmd/Ctrl+click)
	 * replaces the active tab's note instead, adding to its back/forward history.
	 */
	async open(path: string, heading: string | null = null, opts: { here?: boolean } = {}) {
		if (this.remote) return this.remote.open(path, heading, opts.here ?? false);
		const active = this.active;
		if (path === this.current) {
			this.scrollTo = heading;
			return;
		}
		const existing = opts.here ? null : this.tabs.find((t) => tabPath(t) === path);
		if (existing) {
			await this.switchTab(existing.id);
			this.scrollTo = heading;
			return;
		}
		await this.flush();
		if (active?.kind === 'note' && (opts.here || !tabPath(active))) {
			active.history = [...active.history.slice(0, active.pos + 1), path];
			active.pos = active.history.length - 1;
		} else {
			this.insertTab(this.makeTab('note', path));
		}
		await this.load(path, heading);
		this.saveTabs();
	}

	/** Add a tab right after the active one and make it active. */
	private insertTab(tab: Tab) {
		const i = this.tabs.findIndex((t) => t.id === this.activeId);
		this.tabs.splice(i < 0 ? this.tabs.length : i + 1, 0, tab);
		this.activeId = tab.id;
	}

	async newTab() {
		await this.flush();
		this.insertTab(this.makeTab('note'));
		await this.load(null);
		this.saveTabs();
	}

	async openGraph() {
		const existing = this.tabs.find((t) => t.kind === 'graph');
		if (existing) return this.switchTab(existing.id);
		await this.flush();
		this.insertTab(this.makeTab('graph'));
		await this.load(null);
		this.saveTabs();
	}

	async switchTab(id: number) {
		if (id === this.activeId) return;
		await this.flush();
		this.activeId = id;
		await this.load(tabPath(this.active));
		this.saveTabs();
	}

	async cycleTab(step: number) {
		const i = this.tabs.findIndex((t) => t.id === this.activeId);
		const next = this.tabs[(i + step + this.tabs.length) % this.tabs.length];
		if (next) await this.switchTab(next.id);
	}

	async closeTab(id: number) {
		const i = this.tabs.findIndex((t) => t.id === id);
		if (i < 0) return;
		const wasActive = id === this.activeId;
		if (wasActive) await this.flush();
		this.tabs.splice(i, 1);
		if (!this.tabs.length) this.tabs.push(this.makeTab('note'));
		if (wasActive) {
			this.activeId = this.tabs[Math.min(i, this.tabs.length - 1)].id;
			await this.load(tabPath(this.active));
		}
		this.saveTabs();
	}

	async back() {
		const tab = this.active;
		if (!tab || !this.canBack) return;
		await this.flush();
		tab.pos--;
		await this.load(tabPath(tab));
		this.saveTabs();
	}

	async forward() {
		const tab = this.active;
		if (!tab || !this.canForward) return;
		await this.flush();
		tab.pos++;
		await this.load(tabPath(tab));
		this.saveTabs();
	}

	/** Show `path` (a folder or a note) in the file tree. */
	revealInTree(path: string) {
		this.reveal = { path, seq: (this.reveal?.seq ?? 0) + 1 };
	}

	// ---------- recent notes ----------

	private get recentKey() {
		return `simonides-md:recent:${this.root}`;
	}

	private remember(path: string) {
		this.recent = [path, ...this.recent.filter((p) => p !== path)].slice(0, 30);
		try {
			localStorage.setItem(this.recentKey, JSON.stringify(this.recent));
		} catch {
			/* not remembered */
		}
	}

	private restoreRecent() {
		try {
			const list = JSON.parse(localStorage.getItem(this.recentKey) ?? '[]');
			this.recent = Array.isArray(list) ? list.filter((p) => typeof p === 'string') : [];
		} catch {
			this.recent = [];
		}
	}

	/** Remember how far the active tab's note is scrolled. */
	saveScroll(top: number) {
		if (this.current) this.scrolls.set(`${this.activeId}:${this.current}`, top);
	}

	/** Where the active tab's note was left, if it was opened before in this tab. */
	savedScroll(): number | null {
		return this.current ? (this.scrolls.get(`${this.activeId}:${this.current}`) ?? null) : null;
	}

	// Open tabs are remembered per vault on this machine (not in the repo).
	private get tabsKey() {
		return `simonides-md:tabs:${this.root}`;
	}

	private saveTabs() {
		const data: SavedTabs = {
			tabs: this.tabs.map((t) => ({ kind: t.kind, path: tabPath(t) })),
			active: this.tabs.findIndex((t) => t.id === this.activeId)
		};
		try {
			localStorage.setItem(this.tabsKey, JSON.stringify(data));
		} catch {
			/* storage unavailable: tabs just aren't remembered */
		}
	}

	private restoreTabs() {
		let saved: SavedTabs | null = null;
		try {
			saved = JSON.parse(localStorage.getItem(this.tabsKey) ?? 'null');
		} catch {
			saved = null;
		}
		const exists = (p: string | null) => !!p && this.files.includes(p);
		const tabs = (saved?.tabs ?? [])
			.filter((t) => t.kind === 'graph' || exists(t.path))
			.map((t) => this.makeTab(t.kind, t.kind === 'note' ? t.path : null));
		if (!tabs.length) {
			const start =
				this.files.find((f) => f.toLowerCase() === 'readme.md') ??
				this.files.find((f) => f.toLowerCase() === 'index.md') ??
				this.files[0] ??
				null;
			tabs.push(this.makeTab('note', start));
		}
		this.tabs = tabs;
		const active = saved && saved.active >= 0 && saved.active < tabs.length ? saved.active : 0;
		this.activeId = tabs[active].id;
	}

	// ---------- editing ----------

	/** Called on every editor change; saves after a short pause. */
	edit(text: string) {
		this.content = text;
		this.saveState = text === this.savedContent ? 'saved' : 'dirty';
		if (this.saveTimer) clearTimeout(this.saveTimer);
		// A failed autosave shows in the header (saveState 'error'); the text
		// stays in the editor and the next change or ⌘S tries again.
		this.saveTimer = setTimeout(() => this.flush().catch(() => {}), SAVE_DELAY_MS);
	}

	/** Write pending changes to disk now. */
	async flush() {
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		const path = this.current;
		const text = this.content;
		if (!path || text === this.savedContent) return;
		this.saveState = 'saving';
		try {
			await api.write(path, text);
		} catch (err) {
			if (this.current === path) {
				this.saveState = 'error';
				this.saveError = err;
			}
			throw err;
		}
		this.saveError = null;
		this.savedContent = text;
		this.cache.set(path, text);
		this.contentVersion++;
		if (this.current === path) this.saveState = this.content === text ? 'saved' : 'dirty';
		await this.refreshStatus();
	}

	/** Create a note (fails if it exists) and open it in edit mode. */
	async create(path: string): Promise<boolean> {
		if (this.index.has(path)) return false;
		if (this.remote) {
			this.remote.create(path);
			return true;
		}
		const title = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
		await api.write(path, `# ${title}\n\n`);
		await this.refresh();
		this.contentVersion++;
		await this.open(path);
		this.editing = true;
		return true;
	}

	/**
	 * Add Markdown files dropped from another app into folder `dir`. Names
	 * already taken get `-1`, `-2`… (nothing is overwritten). Opens the last
	 * one added and returns the paths written.
	 */
	async importFiles(dir: string, files: File[]): Promise<string[]> {
		const added: string[] = [];
		for (const file of files) {
			const name = file.name.normalize('NFC').replace(/\.(md|markdown)$/i, '').replace(/[/\\:]+/g, '-').replace(/^\.+/, '') || 'note';
			const text = await file.text();
			added.push(await api.import(`${dir ? `${dir}/` : ''}${name}.md`, text));
		}
		if (!added.length) return added;
		await this.refresh();
		this.contentVersion++;
		await this.open(added[added.length - 1]);
		await this.refreshStatus();
		return added;
	}

	// ---------- folders and deleting ----------

	async createFolder(path: string) {
		await api.mkdir(path);
		await this.refresh();
	}

	/** Notes inside `path` (a folder), or [path] for a note. */
	notesUnder(path: string): string[] {
		return this.files.includes(path) ? [path] : this.files.filter((f) => f.startsWith(`${path}/`));
	}

	/**
	 * Delete a note or a whole folder. Tabs drop the deleted notes from their
	 * history; the next sync commits the deletion (Git keeps the old versions).
	 */
	async remove(path: string) {
		await this.flush();
		await api.remove(path);
		await this.reloadFromDisk();
		this.recent = this.recent.filter((p) => this.files.includes(p));
		this.saveTabs();
		await this.refreshStatus();
	}

	// ---------- rename ----------

	/**
	 * Rename a note or a folder (vault-relative paths) and rewrite every link
	 * in the vault that pointed into it, so nothing breaks. Open tabs, their
	 * histories and the current note follow the new path.
	 * Returns how many links changed, in how many notes.
	 */
	async rename(from: string, to: string): Promise<{ links: number; notes: number }> {
		if (from === to) return { links: 0, notes: 0 };
		await this.flush();
		const move = mover(from, to);
		const oldIndex = new LinkIndex(this.files);
		const newIndex = new LinkIndex(this.files.map(move));
		// Work out every rewrite before touching the disk.
		const rewrites: { path: string; text: string }[] = [];
		let links = 0;
		for (const [path, text] of (await api.readAll()).notes) {
			const res = rewriteLinks(text, { oldPath: path, newPath: move(path), oldIndex, newIndex, move });
			if (res.count) {
				rewrites.push({ path: move(path), text: res.text });
				links += res.count;
			}
		}
		await api.rename(from, to);
		// The move is done: from here on, keep going whatever happens, so the
		// app's paths match the disk, and report the notes whose links could
		// not be rewritten (they can be fixed by hand or by renaming again).
		const failed: string[] = [];
		for (const r of rewrites) {
			try {
				await api.write(r.path, r.text);
			} catch {
				failed.push(r.path);
			}
		}
		const written = rewrites.filter((r) => !failed.includes(r.path));

		for (const tab of this.tabs) tab.history = tab.history.map(move);
		this.recent = this.recent.map(move);
		if (this.graphCenter) this.graphCenter = move(this.graphCenter);
		if (this.current) {
			this.current = move(this.current);
			const changed = written.find((r) => r.path === this.current);
			if (changed) {
				this.content = changed.text;
				this.savedContent = changed.text;
				this.revision++;
			}
		}
		this.cache.clear();
		await this.refresh();
		this.contentVersion++;
		this.saveTabs();
		await this.refreshStatus();
		if (failed.length) throw new PendingRewrites(failed);
		return { links, notes: rewrites.length };
	}

	// ---------- sync ----------

	async refreshStatus() {
		try {
			this.syncStatus = await syncApi.status();
		} catch {
			/* not a git repo or no vault: just hide the counter */
		}
	}

	/** Save, then commit + pull + push. Reloads notes that changed on GitHub. */
	async sync(login: string, name: string): Promise<SyncResult> {
		this.syncing = true;
		try {
			await this.flush();
			return await this.afterSync(await syncApi.run(login, name));
		} finally {
			this.syncing = false;
		}
	}

	/**
	 * Download only (opening the vault with auto-sync off): fetch GitHub and
	 * fast-forward when this computer has nothing of its own. Never uploads.
	 */
	async pull(): Promise<SyncResult> {
		this.syncing = true;
		try {
			await this.flush();
			return await this.afterSync(await syncApi.pull());
		} finally {
			this.syncing = false;
		}
	}

	/** Files a folder holds that Git cannot bring back (untracked or ignored). */
	untracked(path: string): Promise<number> {
		return api.untracked(path);
	}

	/** Finish a sync that stopped on conflicts, with the user's choice for each file. */
	async resolveConflicts(login: string, name: string, resolutions: Resolution[]): Promise<SyncResult> {
		this.syncing = true;
		try {
			await this.flush();
			return await this.afterSync(await syncApi.resolve(login, name, resolutions));
		} finally {
			this.syncing = false;
		}
	}

	private async afterSync(result: SyncResult): Promise<SyncResult> {
		if (result.result === 'synced') {
			this.conflicts = [];
			this.syncStatus = result.status;
			if (result.pulled) await this.reloadFromDisk();
		} else {
			this.conflicts = result.files;
			await this.refreshStatus();
		}
		return result;
	}

	/** Re-read the file list and the current note after files changed on disk. */
	private async reloadFromDisk() {
		this.cache.clear();
		await this.refresh();
		this.contentVersion++;
		// Drop deleted notes from every tab's history.
		for (const tab of this.tabs) {
			if (tab.kind !== 'note') continue;
			const shown = tabPath(tab);
			tab.history = tab.history.filter((p) => this.files.includes(p));
			const at = shown ? tab.history.lastIndexOf(shown) : -1;
			tab.pos = at >= 0 ? at : tab.history.length - 1;
		}
		const path = tabPath(this.active);
		if (path !== this.current) {
			await this.load(path);
			return;
		}
		// Only replace the text if nothing was typed since the sync started.
		if (!path || this.content !== this.savedContent) return;
		const text = await api.read(path);
		if (text !== this.content) {
			this.content = text;
			this.savedContent = text;
			this.revision++;
		}
	}
}

export const notes = new Notes();
