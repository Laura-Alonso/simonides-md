// [[ autocomplete for the editor: typing "[[" lists the vault's notes (by
// name, then path), and "[[Note#" lists that note's headings. Picking one
// writes the link and closes it with "]]" unless it is already closed.
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { fold } from '$lib/search';
import { dirname, noteTitle, stripMd, type LinkIndex } from '$lib/markdown/links';

const MAX_RESULTS = 50;

export interface WikiSource {
	/** The vault's note paths. */
	files: () => string[];
	index: () => LinkIndex;
	/** Path of the note being edited (for same-folder preference). */
	current: () => string | null;
	/** Heading texts of a note, in order. */
	headings: (path: string) => Promise<string[]>;
}

/** Notes matching `query`: name prefix, then a word start in the name, then anywhere in the path. */
export function matchNotes(files: string[], query: string, from: string | null, limit = MAX_RESULTS) {
	const q = fold(query.trim());
	const here = from ? dirname(from) : '';
	const rank = (path: string) => {
		const name = fold(noteTitle(path));
		if (!q) return 0;
		if (name.startsWith(q)) return 0;
		if (name.split(/[\s_\-.]+/).some((w) => w.startsWith(q))) return 1;
		if (fold(stripMd(path)).includes(q)) return 2;
		return -1;
	};
	return files
		.filter((p) => p !== from)
		.map((path) => ({ path, r: rank(path) }))
		.filter((e) => e.r >= 0)
		.sort(
			(a, b) =>
				a.r - b.r ||
				Number(dirname(b.path) === here) - Number(dirname(a.path) === here) ||
				noteTitle(a.path).length - noteTitle(b.path).length ||
				a.path.localeCompare(b.path)
		)
		.slice(0, limit)
		.map((e) => e.path);
}

/** Shortest link text that still resolves to `path` from `from`: the name, or the full path. */
export function linkTarget(path: string, from: string | null, index: LinkIndex): string {
	const name = noteTitle(path);
	return index.resolveWiki(name, from ?? undefined) === path ? name : stripMd(path);
}

export function wikiCompletions(src: WikiSource) {
	return async (ctx: CompletionContext): Promise<CompletionResult | null> => {
		const match = ctx.matchBefore(/\[\[[^\]\[|\n]*$/);
		if (!match) return null;
		const inner = match.text.slice(2);
		const closed = ctx.state.sliceDoc(ctx.pos, ctx.pos + 2) === ']]';
		const close = closed ? '' : ']]';
		const hash = inner.indexOf('#');

		if (hash >= 0) {
			// [[Note#Heading: the headings of that note (or of this one for [[#…).
			const target = inner.slice(0, hash);
			const path = target ? src.index().resolveWiki(target, src.current() ?? undefined) : src.current();
			if (!path) return null;
			const q = fold(inner.slice(hash + 1));
			const headings = (await src.headings(path)).filter((h) => fold(h).includes(q));
			if (!headings.length) return null;
			return {
				from: match.from + 2 + hash + 1,
				options: headings.map((h) => ({ label: h, apply: h + close, type: 'heading' })),
				filter: false
			};
		}

		const from = src.current();
		const options: Completion[] = matchNotes(src.files(), inner, from).map((path) => {
			const dir = dirname(path);
			return {
				label: noteTitle(path),
				detail: dir || undefined,
				apply: linkTarget(path, from, src.index()) + close,
				type: 'note'
			};
		});
		if (!options.length) return null;
		return { from: match.from + 2, options, filter: false };
	};
}
