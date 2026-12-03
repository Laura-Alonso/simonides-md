// Rewriting links when a note or folder is renamed, so nothing breaks.
// Works on the raw Markdown text (only the link targets change; the rest of
// the note is kept byte for byte) and skips code blocks and inline code.
// Resolution mirrors the renderer: [[wiki links]] go through LinkIndex,
// [text](path) and ![img](path) / ![[img]] are relative to the note (or to
// the vault root when they start with "/").

import { LinkIndex, basename, dirname, joinPath, stripMd } from './links';

/** Maps an old vault path to its new one (unchanged if not inside the rename). */
export type Mover = (path: string) => string;

export function mover(from: string, to: string): Mover {
	return (p) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
}

/** Relative path from directory `fromDir` to vault path `to`. */
export function relativePath(fromDir: string, to: string): string {
	const a = fromDir ? fromDir.split('/') : [];
	const b = to.split('/');
	let i = 0;
	while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
	return [...Array(a.length - i).fill('..'), ...b.slice(i)].join('/');
}

const isExternal = (href: string) => /^[a-z][a-z0-9+.-]*:/i.test(href);

/** [start, end) ranges of fenced code blocks and inline code spans. */
function codeRanges(text: string): [number, number][] {
	const ranges: [number, number][] = [];
	const fence = /^ {0,3}(`{3,}|~{3,})/;
	let offset = 0;
	let open: { char: string; len: number; start: number } | null = null;
	const prose: [number, number][] = [];
	let proseStart = 0;
	for (const line of text.split('\n')) {
		const m = fence.exec(line);
		if (open) {
			if (m && m[1][0] === open.char && m[1].length >= open.len && !line.slice(m[0].length).trim()) {
				ranges.push([open.start, offset + line.length]);
				open = null;
				proseStart = offset + line.length;
			}
		} else if (m) {
			prose.push([proseStart, offset]);
			open = { char: m[1][0], len: m[1].length, start: offset };
		}
		offset += line.length + 1;
	}
	if (open) ranges.push([open.start, text.length]);
	else prose.push([proseStart, text.length]);
	// Inline code: a run of N backticks closed by the next run of exactly N.
	for (const [s, e] of prose) {
		const part = text.slice(s, e);
		const re = /(`+)([\s\S]*?[^`])\1(?!`)/g;
		for (let m; (m = re.exec(part)); ) ranges.push([s + m.index, s + m.index + m[0].length]);
	}
	return ranges;
}

export interface RewriteContext {
	/** Path of the note being rewritten, before and after the rename. */
	oldPath: string;
	newPath: string;
	oldIndex: LinkIndex;
	newIndex: LinkIndex;
	move: Mover;
}

/**
 * Rewrite the links in one note's text so they point at the same targets
 * after the rename. Returns the new text and how many links changed.
 */
export function rewriteLinks(text: string, ctx: RewriteContext): { text: string; count: number } {
	const { oldPath, newPath, oldIndex, newIndex, move } = ctx;
	const code = codeRanges(text);
	const inCode = (i: number) => code.some(([s, e]) => i >= s && i < e);
	const edits: { start: number; end: number; text: string }[] = [];

	// [[target#heading|label]] and ![[embed]]
	for (const m of text.matchAll(/(!?)\[\[([^[\]\n]+)\]\]/g)) {
		if (inCode(m.index)) continue;
		const embed = m[1] === '!';
		const inner = m[2];
		const bar = inner.indexOf('|');
		const targetPart = bar < 0 ? inner : inner.slice(0, bar);
		const hash = targetPart.indexOf('#');
		const rawTarget = hash < 0 ? targetPart : targetPart.slice(0, hash);
		const target = rawTarget.trim();
		if (!target) continue;
		let replacement: string | null;
		if (embed) {
			replacement = rewritePath(target, oldPath, newPath, move);
		} else {
			const resolved = oldIndex.resolveWiki(target, oldPath);
			if (!resolved) continue;
			const dest = move(resolved);
			if (newIndex.resolveWiki(target, newPath) === dest) continue;
			// A form that resolves to the same note, in the style the link was
			// written in when possible: its name, its vault path, or a path
			// relative to this note.
			const ext = /\.md$/i.test(target) ? '.md' : '';
			const bare = stripMd(dest);
			const relative = stripMd(relativePath(dirname(newPath), dest));
			const name = basename(bare);
			const forms = target.includes('/') ? [bare, relative, name] : [name, bare, relative];
			const form = forms.find((f) => newIndex.resolveWiki(f, newPath) === dest);
			if (!form) continue;
			replacement = form + ext;
		}
		if (replacement === null || replacement === target) continue;
		const start = m.index + m[1].length + 2;
		edits.push({ start, end: start + rawTarget.length, text: replacement });
	}

	// [text](href), ![alt](src) and reference definitions "[id]: href"
	const hrefs = [
		...[...text.matchAll(/\]\(\s*(<[^>\n]*>|[^)\s]+)/g)].map((m) => ({
			at: m.index + m[0].length - m[1].length,
			raw: m[1]
		})),
		...[...text.matchAll(/^ {0,3}\[[^\]\n]+\]:[ \t]*(<[^>\n]*>|\S+)/gm)].map((m) => ({
			at: m.index + m[0].length - m[1].length,
			raw: m[1]
		}))
	];
	for (const { at, raw } of hrefs) {
		if (inCode(at)) continue;
		const angle = raw.startsWith('<');
		const href = angle ? raw.slice(1, -1) : raw;
		if (!href || isExternal(href) || href.startsWith('#')) continue;
		const hashAt = href.indexOf('#');
		const file = hashAt < 0 ? href : href.slice(0, hashAt);
		const frag = hashAt < 0 ? '' : href.slice(hashAt);
		const encoded = /%[0-9a-f]{2}/i.test(file);
		let decoded = file;
		try {
			decoded = encoded ? decodeURIComponent(file) : file;
		} catch {
			continue;
		}
		const next = rewritePath(decoded, oldPath, newPath, move);
		if (next === null || next === decoded) continue;
		const out = encoded ? next.split('/').map(encodeURIComponent).join('/') : next;
		const value = angle ? `<${out}${frag}>` : out + frag;
		edits.push({ start: at, end: at + raw.length, text: value });
	}

	if (!edits.length) return { text, count: 0 };
	edits.sort((a, b) => b.start - a.start);
	let out = text;
	for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
	return { text: out, count: edits.length };
}

/**
 * New text for a path-style link `target` written in `oldPath`, or null if it
 * needs no change. A leading "/" means the vault root (kept as such).
 */
function rewritePath(
	target: string,
	oldPath: string,
	newPath: string,
	move: Mover
): string | null {
	const rooted = target.startsWith('/');
	const old = rooted ? joinPath('', target) : joinPath(dirname(oldPath), target);
	if (!old) return null;
	const dest = move(old);
	const now = rooted ? joinPath('', target) : joinPath(dirname(newPath), target);
	if (now === dest) return null;
	return rooted ? `/${dest}` : relativePath(dirname(newPath), dest);
}
