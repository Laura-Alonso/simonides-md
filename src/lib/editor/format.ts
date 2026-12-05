// Formatting helpers for the editor: ⌘B / ⌘I / ⌘U / ⌘⇧X / ⌘⇧C toggle a wrapper
// around the selection, and pasting a URL over selected text makes a link.
import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView, KeyBinding } from '@codemirror/view';

/**
 * Wrap every selection range in `open`…`close` (e.g. "**", or "<u>" and
 * "</u>"), or unwrap it when the marks are already there (inside or just
 * outside the selection). With an empty selection the cursor ends up between
 * the two marks.
 */
export function toggleWrap(state: EditorState, open: string, close = open): TransactionSpec {
	const a = open.length;
	const b = close.length;
	return state.changeByRange((range) => {
		const text = state.sliceDoc(range.from, range.to);
		// **word** selected, marks included.
		if (text.length >= a + b && text.startsWith(open) && text.endsWith(close)) {
			return {
				changes: { from: range.from, to: range.to, insert: text.slice(a, -b) },
				range: EditorSelection.range(range.from, range.to - a - b)
			};
		}
		// word selected, marks just outside it.
		const before = state.sliceDoc(range.from - a, range.from);
		const after = state.sliceDoc(range.to, range.to + b);
		if (before === open && after === close) {
			return {
				changes: [
					{ from: range.from - a, to: range.from },
					{ from: range.to, to: range.to + b }
				],
				range: EditorSelection.range(range.from - a, range.to - a)
			};
		}
		return {
			changes: [
				{ from: range.from, insert: open },
				{ from: range.to, insert: close }
			],
			range: EditorSelection.range(range.from + a, range.to + a)
		};
	});
}

const wrap =
	(open: string, close = open) =>
	(view: EditorView): boolean => {
		view.dispatch(toggleWrap(view.state, open, close), { scrollIntoView: true, userEvent: 'input' });
		return true;
	};

export const formatKeymap: KeyBinding[] = [
	{ key: 'Mod-b', run: wrap('**') },
	{ key: 'Mod-i', run: wrap('*') },
	// Markdown has no underline: GitHub and the viewer both render <u>.
	{ key: 'Mod-u', run: wrap('<u>', '</u>') },
	{ key: 'Mod-Shift-x', run: wrap('~~') },
	{ key: 'Mod-Shift-c', run: wrap('`') }
];

const URL_RE = /^(?:https?:\/\/|mailto:)\S+$/i;

/** Pasting a URL over a (single-line) selection turns it into `[selection](url)`. */
export function linkOnPaste(state: EditorState, pasted: string): TransactionSpec | null {
	const url = pasted.trim();
	if (!URL_RE.test(url)) return null;
	const ranges = state.selection.ranges;
	if (ranges.every((r) => r.empty)) return null;
	if (ranges.some((r) => state.sliceDoc(r.from, r.to).includes('\n'))) return null;
	return state.changeByRange((range) => {
		if (range.empty) {
			return { changes: { from: range.from, insert: url }, range: EditorSelection.cursor(range.from + url.length) };
		}
		const label = state.sliceDoc(range.from, range.to);
		const insert = `[${label}](${url})`;
		return {
			changes: { from: range.from, to: range.to, insert },
			range: EditorSelection.cursor(range.from + insert.length)
		};
	});
}
