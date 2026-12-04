// Link resolution shared by the renderer, hover previews and (later) the
// graph, backlinks and search. Paths are vault-relative with `/` separators.

export function dirname(path: string): string {
	const i = path.lastIndexOf('/');
	return i < 0 ? '' : path.slice(0, i);
}

export function basename(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1);
}

export function stripMd(path: string): string {
	return path.replace(/\.md$/i, '');
}

/** Title shown for a note: its file name without `.md`. */
export function noteTitle(path: string): string {
	return stripMd(basename(path));
}

/** Join `rel` onto directory `dir`, normalizing `.` and `..`.
 *  Returns null if the result would leave the vault. */
export function joinPath(dir: string, rel: string): string | null {
	const out: string[] = dir ? dir.split('/') : [];
	for (const part of rel.split('/')) {
		if (part === '' || part === '.') continue;
		if (part === '..') {
			if (!out.length) return null;
			out.pop();
		} else out.push(part);
	}
	return out.join('/');
}

export function slugify(text: string): string {
	return text
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s_-]/gu, '')
		// One hyphen per space, like GitHub: "2.1. 🔴 Title" → "21--title", so the
		// same #anchors work on GitHub and in the app.
		.replace(/\s/g, '-');
}

/**
 * Whether two heading ids name the same heading, ignoring the extra hyphens
 * that emoji and punctuation leave: GitHub makes "## 🔧 Skills" `#-skills`,
 * but people also write `[[Note#Skills]]`.
 */
export function sameSlug(a: string, b: string): boolean {
	const loose = (s: string) => s.replace(/-+/g, '-').replace(/^-|-$/g, '');
	return a === b || loose(a) === loose(b);
}

/** Index of the vault's notes for resolving `[[wiki links]]` and relative links. */
export class LinkIndex {
	private byPath = new Map<string, string>();
	private byName = new Map<string, string[]>();

	constructor(public readonly files: string[]) {
		for (const f of files) {
			this.byPath.set(stripMd(f).toLowerCase(), f);
			const name = noteTitle(f).toLowerCase();
			const list = this.byName.get(name) ?? [];
			list.push(f);
			this.byName.set(name, list);
		}
	}

	has(path: string): boolean {
		return this.byPath.has(stripMd(path).toLowerCase());
	}

	/**
	 * Resolve a wiki link target like `Note`, `folder/Note` or `Note.md`.
	 * By name: prefer a note in the same folder as `from`, then the shortest path.
	 */
	resolveWiki(target: string, from?: string): string | null {
		const t = stripMd(target.trim()).toLowerCase();
		if (!t) return null;
		if (t.includes('/')) {
			const fromDir = from ? dirname(from).toLowerCase() : '';
			const rel = joinPath(fromDir, t);
			return (rel && this.byPath.get(rel)) || this.byPath.get(t.replace(/^\/+/, '')) || null;
		}
		const candidates = this.byName.get(t);
		if (!candidates?.length) return null;
		if (candidates.length === 1) return candidates[0];
		const dir = from ? dirname(from) : '';
		return (
			candidates.find((c) => dirname(c) === dir) ??
			[...candidates].sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length)[0]
		);
	}

	/** Resolve a standard relative Markdown link like `../other.md`. */
	resolveRelative(href: string, from: string): string | null {
		const rel = joinPath(dirname(from), decodeURIComponent(href));
		if (rel === null) return null;
		return this.byPath.get(stripMd(rel).toLowerCase()) ?? null;
	}

	/** Where a new note for an unresolved `[[target]]` should be created. */
	newNotePath(target: string, from?: string): string | null {
		const t = stripMd(target.trim());
		if (!t) return null;
		const path = t.includes('/') ? joinPath('', t) : joinPath(from ? dirname(from) : '', t);
		return path ? `${path}.md` : null;
	}
}
