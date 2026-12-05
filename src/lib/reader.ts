// The reader window: a second window that only shows the note being edited
// in the main window, so it can sit on another monitor. The main window owns
// everything (saving, tabs, sync) and sends the reader what to show through
// Tauri events; the reader never writes to disk.
import { emitTo, listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow, availableMonitors } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';

export const READER_LABEL = 'reader';
export const MAIN_LABEL = 'main';

/** True in the reader window (it loads the same app; the label tells them apart). */
export const isReaderWindow = (): boolean => {
	try {
		return getCurrentWindow().label === READER_LABEL;
	} catch {
		return false;
	}
};

/** What the reader shows: the main window's current note and the vault it is in. */
export interface ReaderState {
	root: string;
	files: string[];
	path: string | null;
	content: string;
	/** The main window's `notes.contentVersion`: when it changes, cached notes are stale. */
	contentVersion: number;
}

export const EV = {
	/** main → reader: the note to show (`ReaderState`). */
	state: 'reader:state',
	/** main → reader: the editor's top source line, to scroll to. */
	line: 'reader:line',
	/** reader → main: the reader is up and wants the current state. */
	ready: 'reader:ready',
	/** reader → main: a link was clicked. */
	open: 'reader:open',
	/** reader → main: a link to a missing note was clicked. */
	create: 'reader:create'
} as const;

export interface OpenRequest {
	path: string;
	heading: string | null;
	here: boolean;
}

export const toReader = (event: string, payload: unknown) =>
	emitTo(READER_LABEL, event, payload).catch(() => {});
export const toMain = (event: string, payload: unknown = null) =>
	emitTo(MAIN_LABEL, event, payload).catch(() => {});
export const on = <T>(event: string, fn: (payload: T) => void): Promise<UnlistenFn> =>
	listen<T>(event, (e) => fn(e.payload));

// ---------- window placement, remembered on this machine ----------

const GEOMETRY_KEY = 'simonides-md:reader-window';

interface Geometry {
	x: number;
	y: number;
	width: number;
	height: number;
}

function savedGeometry(): Geometry | null {
	try {
		const g = JSON.parse(localStorage.getItem(GEOMETRY_KEY) ?? 'null');
		return g && [g.x, g.y, g.width, g.height].every(Number.isFinite) ? g : null;
	} catch {
		return null;
	}
}

/** Whether the saved spot is still on a connected monitor (it may have been unplugged). */
async function onScreen(g: Geometry): Promise<boolean> {
	try {
		return (await availableMonitors()).some((m) => {
			const s = m.scaleFactor;
			const x = m.position.x / s;
			const y = m.position.y / s;
			return g.x >= x && g.x < x + m.size.width / s && g.y >= y && g.y < y + m.size.height / s;
		});
	} catch {
		return false;
	}
}

/** In the reader window: keep its position and size for next time. */
export async function rememberGeometry(): Promise<UnlistenFn> {
	const win = getCurrentWindow();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const save = () => {
		clearTimeout(timer);
		timer = setTimeout(async () => {
			try {
				const s = await win.scaleFactor();
				const pos = (await win.outerPosition()).toLogical(s);
				const size = (await win.innerSize()).toLogical(s);
				const g: Geometry = { x: pos.x, y: pos.y, width: size.width, height: size.height };
				localStorage.setItem(GEOMETRY_KEY, JSON.stringify(g));
			} catch {
				/* not remembered */
			}
		}, 300);
	};
	const offMove = await win.onMoved(save);
	const offResize = await win.onResized(save);
	return () => {
		clearTimeout(timer);
		offMove();
		offResize();
	};
}

/**
 * Open the reader window, or bring it to the front if it is open.
 * `onClosed` runs when it goes away.
 */
export async function openReaderWindow(title: string, onClosed: () => void): Promise<void> {
	const existing = await WebviewWindow.getByLabel(READER_LABEL);
	if (existing) {
		await existing.setFocus();
		return;
	}
	const g = savedGeometry();
	const place = g && (await onScreen(g)) ? { x: g.x, y: g.y } : { center: true };
	const win = new WebviewWindow(READER_LABEL, {
		url: '/',
		title,
		width: g?.width ?? 820,
		height: g?.height ?? 900,
		minWidth: 360,
		minHeight: 300,
		...place
	});
	await new Promise<void>((resolve, reject) => {
		win.once('tauri://created', () => resolve());
		win.once('tauri://error', (e) => reject(e.payload));
	});
	win.once('tauri://destroyed', onClosed);
}

/** Close the reader window, if open (the main window is closing). */
export async function closeReaderWindow(): Promise<void> {
	const win = await WebviewWindow.getByLabel(READER_LABEL);
	await win?.destroy();
}
