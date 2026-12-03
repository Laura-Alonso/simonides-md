// Editor ↔ preview scroll sync. The renderer marks each block with
// `data-line` (its first source line); between two marked blocks the
// position is interpolated, so long paragraphs and images line up too.

interface Anchor {
	line: number;
	top: number;
}

/** Marked blocks of the preview in `scroller`, as (line, offset from the scroller's content top). */
function anchors(scroller: HTMLElement, lines: number): Anchor[] {
	const box = scroller.getBoundingClientRect();
	const out: Anchor[] = [{ line: 1, top: 0 }];
	for (const el of scroller.querySelectorAll<HTMLElement>('article.markdown [data-line]')) {
		if (!el.offsetParent && el.tagName !== 'DETAILS') continue; // inside a closed fold
		if (el.closest('.embed-body')) continue; // lines of another note
		const line = Number(el.dataset.line);
		const top = el.getBoundingClientRect().top - box.top + scroller.scrollTop;
		const last = out[out.length - 1];
		// Keep both sequences increasing (nested blocks start on the same line).
		if (line > last.line && top >= last.top) out.push({ line, top });
	}
	out.push({ line: Math.max(lines + 1, out[out.length - 1].line + 1), top: scroller.scrollHeight });
	return out;
}

/** Scroll the preview so that (fractional) source `line` is at its top. `lines`: the note's line count. */
export function previewScrollToLine(scroller: HTMLElement, line: number, lines: number) {
	const list = anchors(scroller, lines);
	let i = 0;
	while (i < list.length - 2 && list[i + 1].line <= line) i++;
	const a = list[i];
	const b = list[i + 1];
	const frac = Math.min(1, Math.max(0, (line - a.line) / (b.line - a.line)));
	const top = a.top + frac * (b.top - a.top);
	scroller.scrollTop = Math.max(0, top - 24);
}

/** The (fractional) source line at the top of the preview. */
export function previewTopLine(scroller: HTMLElement, lines: number): number {
	const list = anchors(scroller, lines);
	const y = scroller.scrollTop + 24;
	let i = 0;
	while (i < list.length - 2 && list[i + 1].top <= y) i++;
	const a = list[i];
	const b = list[i + 1];
	if (b.top === a.top) return a.line;
	return a.line + ((y - a.top) / (b.top - a.top)) * (b.line - a.line);
}
