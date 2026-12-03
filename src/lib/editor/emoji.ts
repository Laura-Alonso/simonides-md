// Emoji autocomplete for the editor: typing ":" plus two characters of a
// GitHub shortcode (":roc") lists matching emoji; picking one inserts the
// emoji itself. Uses the same shortcode table as the renderer
// (markdown-it-emoji), so ":rocket:" typed by hand still renders too.
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import full from 'markdown-it-emoji/lib/data/full.mjs';

const EMOJI = Object.entries(full);
const MAX_RESULTS = 40;

/** Shortcodes matching `query`: prefix matches first, then word starts, then anywhere. */
export function searchEmoji(query: string, limit = MAX_RESULTS): [string, string][] {
	const q = query.toLowerCase();
	const rank = (name: string) =>
		name.startsWith(q) ? 0 : name.split(/[_-]/).some((w) => w.startsWith(q)) ? 1 : name.includes(q) ? 2 : -1;
	return EMOJI.map(([name, char]) => ({ name, char, r: rank(name) }))
		.filter((e) => e.r >= 0)
		.sort((a, b) => a.r - b.r || a.name.length - b.name.length || a.name.localeCompare(b.name))
		.slice(0, limit)
		.map((e) => [e.name, e.char]);
}

/**
 * CodeMirror completion source. Triggers on ":" at the start of a word
 * followed by at least two shortcode characters, so "10:30" or "Nota: x"
 * don't open the list.
 */
export function emojiCompletions(ctx: CompletionContext): CompletionResult | null {
	const match = ctx.matchBefore(/(?:^|[^\p{L}\p{N}_:])(:[\w+-]{2,})$/u);
	if (!match) return null;
	const word = /:[\w+-]+$/.exec(match.text)![0];
	const from = match.to - word.length;
	const options: Completion[] = searchEmoji(word.slice(1)).map(([name, char]) => ({
		label: `:${name}:`,
		displayLabel: `${char}  ${name}`,
		apply: char,
		type: 'emoji'
	}));
	if (!options.length) return null;
	// Ranked here, so CodeMirror must not re-filter (it asks again on each key).
	return { from, options, filter: false };
}
