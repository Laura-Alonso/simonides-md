// Images pasted or dropped into the editor are saved in an `attachments/`
// folder next to the note and linked with a relative `![](…)`.
import { invoke } from '@tauri-apps/api/core';
import { dirname } from '$lib/markdown/links';

const MIME_EXT: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/gif': 'gif',
	'image/webp': 'webp',
	'image/svg+xml': 'svg',
	'image/avif': 'avif',
	'image/bmp': 'bmp'
};

export const ATTACHMENTS_DIR = 'attachments';

export const isImage = (file: File) => file.type in MIME_EXT;

/** A safe file name: no spaces or path characters, keeps letters with accents. */
export function cleanName(name: string): string {
	return (
		name
			.normalize('NFC')
			.replace(/[\s/\\:*?"<>|#%[\]()]+/g, '-')
			.replace(/-+/g, '-')
			.replace(/^[-.]+|-+$/g, '') || 'image'
	);
}

/** File name for an image: its own (dropped files) or a dated one (screenshots, pasted images). */
export function attachmentName(file: File, now = new Date()): string {
	const ext = MIME_EXT[file.type] ?? 'png';
	const own = file.name && !/^image\.\w+$/i.test(file.name) ? file.name.replace(/\.[^.]*$/, '') : '';
	const pad = (n: number) => String(n).padStart(2, '0');
	const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
	return `${cleanName(own || `image-${stamp}`)}.${ext}`;
}

/** Save `file` for the note at `notePath`; returns the Markdown to insert. */
export async function saveAttachment(file: File, notePath: string): Promise<string> {
	const dir = dirname(notePath);
	const wanted = `${dir ? `${dir}/` : ''}${ATTACHMENTS_DIR}/${attachmentName(file)}`;
	const bytes = new Uint8Array(await file.arrayBuffer());
	const saved = await invoke<string>('attachment_save', bytes, {
		headers: { path: encodeURIComponent(wanted) }
	});
	const rel = dir ? saved.slice(dir.length + 1) : saved;
	const alt = rel.slice(rel.lastIndexOf('/') + 1).replace(/\.[^.]*$/, '');
	return `![${alt}](${encodeURI(rel)})`;
}
