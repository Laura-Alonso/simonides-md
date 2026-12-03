// Commands for the palette (⌘K then ">", or ⇧⌘P): every action of the app
// in one searchable list, with its shortcut, so nothing must be memorized.
import { fold } from '$lib/search';

export interface Command {
	id: string;
	label: string;
	/** Shown on the right, e.g. "⌘N". */
	shortcut?: string;
	/** Hidden when false (e.g. needs an open note). */
	when?: boolean;
	run: () => unknown;
}

/** Commands whose label contains every word of `query` (accents and case ignored). */
export function filterCommands(commands: Command[], query: string): Command[] {
	const words = fold(query).split(/\s+/).filter(Boolean);
	return commands.filter((c) => c.when !== false && words.every((w) => fold(c.label).includes(w)));
}
