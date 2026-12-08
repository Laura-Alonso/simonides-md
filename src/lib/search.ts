// Keyword search shared by the ⌘K palette (across notes) and the ⌘F find bar
// (inside a note). Matching ignores case and accents ("cancion" finds
// "Canción"), and `fold` keeps one output char per input char so match
// offsets map straight back to the original text.

/** Lower-case and strip accents, keeping the string's length. */
export function fold(s: string): string {
	let out = '';
	for (const ch of s) {
		const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
		// Keep UTF-16 length: one code unit in, one out (surrogate pairs pass through).
		out += base.length === ch.length ? base : ch.length === 1 ? (base[0] ?? ch) : ch;
	}
	return out;
}

/** Split a query into folded terms ("a  b" → ["a", "b"]); quoted phrases stay whole. */
export function terms(query: string): string[] {
	const out: string[] = [];
	for (const m of query.matchAll(/"([^"]+)"|(\S+)/g)) {
		const term = fold((m[1] ?? m[2]).trim());
		if (term) out.push(term);
	}
	return out;
}

/** Every [start, end) range where one of the terms occurs in `text`, sorted, non-overlapping. */
export function findRanges(text: string, ts: string[]): [number, number][] {
	return rangesIn(fold(text), ts);
}

/** Like `findRanges`, for text that is already folded. */
function rangesIn(hay: string, ts: string[]): [number, number][] {
	if (!ts.length) return [];
	const ranges: [number, number][] = [];
	for (const term of ts) {
		let i = hay.indexOf(term);
		while (i >= 0) {
			ranges.push([i, i + term.length]);
			i = hay.indexOf(term, i + term.length);
		}
	}
	ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
	const merged: [number, number][] = [];
	for (const r of ranges) {
		const last = merged[merged.length - 1];
		if (last && r[0] < last[1]) last[1] = Math.max(last[1], r[1]);
		else merged.push([...r]);
	}
	return merged;
}

/** A piece of text split into plain and highlighted parts, for rendering. */
export type Part = { text: string; hit: boolean };

export function highlight(text: string, ts: string[], folded = fold(text)): Part[] {
	const parts: Part[] = [];
	let at = 0;
	for (const [s, e] of rangesIn(folded, ts)) {
		if (s > at) parts.push({ text: text.slice(at, s), hit: false });
		parts.push({ text: text.slice(s, e), hit: true });
		at = e;
	}
	if (at < text.length) parts.push({ text: text.slice(at), hit: false });
	return parts;
}

/** Markdown syntax that only gets in the way of a snippet. */
function plain(line: string): string {
	return line
		.replace(/^\s{0,3}(#{1,6}\s+|>\s*(\[![\w-]+\][+-]?\s*)?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
		.replace(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, target, label) => label ?? target)
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/<\/?[a-z][^>]*>/gi, '') // <u>, <mark>, <br>…
		.replace(/(\*\*|__|~~|==|`)/g, '')
		// Single * or _ emphasis, but not the _ inside snake_case.
		.replace(/(^|[^\p{L}\p{N}])[*_]+(?=[\p{L}\p{N}])/gu, '$1')
		.replace(/([\p{L}\p{N}])[*_]+(?=[^\p{L}\p{N}]|$)/gu, '$1')
		.trim();
}

export interface Snippet {
	/** 1-based line number in the note. */
	line: number;
	/** Heading the line sits under, if any. */
	heading: string | null;
	parts: Part[];
}

export interface Result {
	path: string;
	title: string;
	folder: string;
	score: number;
	titleParts: Part[];
	snippets: Snippet[];
	/** Total number of hits in the body. */
	hits: number;
	/** Times the whole query appears as a phrase (only for queries of two or more terms). */
	phraseHits: number;
}

const SNIPPET_CHARS = 140;

/** Cut a long line down to a window around its first hit. */
function around(text: string, ts: string[]): string {
	if (text.length <= SNIPPET_CHARS) return text;
	const first = findRanges(text, ts)[0]?.[0] ?? 0;
	const start = Math.max(0, Math.min(first - 40, text.length - SNIPPET_CHARS));
	const end = start + SNIPPET_CHARS;
	return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}

const titleOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');

/** A note ready to be searched (folded once, searched on every keystroke). */
export interface Doc {
	path: string;
	title: string;
	folder: string;
	text: string;
	fText: string;
	fPath: string;
	fTitle: string;
	/** The text as it reads, without Markdown syntax, folded (to find phrases across `**`, links…). */
	fPlain: string;
}

export function prepare(path: string, text: string): Doc {
	const title = titleOf(path);
	const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
	const fPlain = fold(text.split('\n').map(plain).join('\n'));
	return { path, title, folder, text, fText: fold(text), fPath: fold(path), fTitle: fold(title), fPlain };
}

/** Is `path` inside `folder` (at any depth)? `''` is the whole vault. */
export function inFolder(path: string, folder: string): boolean {
	return !folder || path.startsWith(folder + '/');
}

/** Does the note contain every term (in its path or text)? */
const matches = (doc: Doc, ts: string[]) => ts.every((t) => doc.fPath.includes(t) || doc.fText.includes(t));

/** How many notes match `query`, without building results. */
export function countMatches(docs: Iterable<Doc>, query: string): number {
	const ts = terms(query);
	if (!ts.length) return 0;
	let n = 0;
	for (const doc of docs) if (matches(doc, ts)) n++;
	return n;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Search notes for a query. A note matches when every term appears in its
 * path or its text. With two or more terms, notes where they appear together
 * as a phrase ("ventana de contexto") rank above notes with the loose words.
 * Then name matches, then notes with more hits.
 */
export function searchNotes(
	docs: Iterable<Doc>,
	query: string,
	opts: { limit?: number; snippets?: number; folder?: string } = {}
): Result[] {
	const ts = terms(query);
	if (!ts.length) return [];
	const { limit = 50, snippets: maxSnippets = 3, folder: scope = '' } = opts;
	const results: Result[] = [];
	// The whole query as one phrase; any run of whitespace (even a line break) between words.
	const phrase = ts.length > 1 ? ts.join(' ') : null;
	const phraseSrc = ts.map(escapeRe).join('\\s+');
	const phraseRe = phrase ? new RegExp(phraseSrc, 'g') : null;
	const phraseInLine = phrase ? new RegExp(phraseSrc) : null;
	// Highlight the phrase as one piece, then any loose word.
	const marks = phrase ? [phrase, ...ts] : ts;

	for (const doc of docs) {
		const { path, title, folder, text, fText, fPath, fTitle, fPlain } = doc;
		if (!inFolder(path, scope) || !matches(doc, ts)) continue;

		let score = 0;
		for (const t of ts) {
			if (fTitle === t) score += 100;
			else if (fTitle.startsWith(t)) score += 60;
			else if (fTitle.includes(t)) score += 40;
			else if (fPath.includes(t)) score += 15;
		}

		let phraseHits = 0;
		if (phraseRe) {
			// In the text as it reads: "**Ventana** de [[Contexto]]" holds the phrase.
			phraseHits = fPlain.match(phraseRe)?.length ?? 0;
			if (fTitle.includes(phrase!)) score += 150;
			// Above any number of loose hits (those add at most 40 + headings).
			if (phraseHits) score += 80 + Math.min(phraseHits, 10) * 6;
		}

		const phraseLines: Snippet[] = [];
		const looseLines: Snippet[] = [];
		let hits = 0;
		let heading: string | null = null;
		const lines = text.split('\n');
		const fLines = fText.split('\n');
		const pLines = fPlain.split('\n');
		let inFence = false;
		for (let i = 0; i < lines.length; i++) {
			const raw = lines[i];
			if (/^\s*(```|~~~)/.test(raw)) inFence = !inFence;
			const h = !inFence && /^\s{0,3}#{1,6}\s/.test(raw);
			const n = rangesIn(fLines[i], ts).length;
			const whole = phraseInLine?.test(pLines[i]) ?? false;
			if (h) {
				heading = plain(raw);
				if (n) score += whole ? 20 : 8; // a heading about it is a strong signal
			}
			if (!n) continue;
			hits += n;
			// Lines holding the whole phrase are shown first.
			const into = whole ? phraseLines : looseLines;
			if (into.length < maxSnippets) {
				const line = plain(raw);
				if (line) into.push({ line: i + 1, heading: h ? null : heading, parts: highlight(around(line, marks), marks) });
			}
		}
		score += Math.min(hits, 20) * 2;
		const snippets = [...phraseLines, ...looseLines].slice(0, maxSnippets);
		results.push({ path, title, folder, score, titleParts: highlight(title, marks, fTitle), snippets, hits, phraseHits });
	}

	results.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
	return results.slice(0, limit);
}
