import { describe, expect, it } from 'vitest';
import { EditorState, EditorSelection } from '@codemirror/state';
import { CompletionContext } from '@codemirror/autocomplete';
import { toggleWrap, linkOnPaste } from './format';
import { matchNotes, linkTarget, wikiCompletions } from './wikilinks';
import { attachmentName, cleanName } from './attachments';
import { insertBlock } from './diagrams';
import { LinkIndex } from '$lib/markdown/links';

function stateWith(doc: string, from: number, to = from) {
	return EditorState.create({ doc, selection: EditorSelection.single(from, to) });
}
const apply = (state: EditorState, spec: ReturnType<typeof toggleWrap>) => state.update(spec).state;

describe('toggleWrap', () => {
	it('wraps and unwraps a selection', () => {
		const s1 = apply(stateWith('a word here', 2, 6), toggleWrap(stateWith('a word here', 2, 6), '**'));
		expect(s1.doc.toString()).toBe('a **word** here');
		expect(s1.sliceDoc(s1.selection.main.from, s1.selection.main.to)).toBe('word');
		const s2 = apply(s1, toggleWrap(s1, '**'));
		expect(s2.doc.toString()).toBe('a word here');
	});

	it('unwraps when the marks are selected too', () => {
		const s = stateWith('*it*', 0, 4);
		expect(apply(s, toggleWrap(s, '*')).doc.toString()).toBe('it');
	});

	it('puts the cursor between the marks with no selection', () => {
		const s = apply(stateWith('ab', 1), toggleWrap(stateWith('ab', 1), '`'));
		expect(s.doc.toString()).toBe('a``b');
		expect(s.selection.main.head).toBe(2);
	});

	it('wraps with different opening and closing marks (underline)', () => {
		const s0 = stateWith('a word here', 2, 6);
		const s1 = apply(s0, toggleWrap(s0, '<u>', '</u>'));
		expect(s1.doc.toString()).toBe('a <u>word</u> here');
		expect(s1.sliceDoc(s1.selection.main.from, s1.selection.main.to)).toBe('word');
		expect(apply(s1, toggleWrap(s1, '<u>', '</u>')).doc.toString()).toBe('a word here');
		const s2 = stateWith('<u>x</u>', 0, 8);
		expect(apply(s2, toggleWrap(s2, '<u>', '</u>')).doc.toString()).toBe('x');
	});
});

describe('linkOnPaste', () => {
	it('turns the selection into a link', () => {
		const s = stateWith('see docs now', 4, 8);
		const tr = linkOnPaste(s, 'https://example.com ');
		expect(apply(s, tr!).doc.toString()).toBe('see [docs](https://example.com) now');
	});

	it('leaves normal pastes alone', () => {
		expect(linkOnPaste(stateWith('abc', 0, 2), 'hello')).toBeNull();
		expect(linkOnPaste(stateWith('abc', 1), 'https://x.org')).toBeNull();
		expect(linkOnPaste(stateWith('a\nb', 0, 3), 'https://x.org')).toBeNull();
	});
});

const files = ['Ideas.md', 'projects/Idea box.md', 'projects/Plan.md', 'archive/Plan.md', 'Notes/ideal.md'];
const index = new LinkIndex(files);

describe('matchNotes', () => {
	it('ranks name prefixes, then word starts, then paths', () => {
		expect(matchNotes(files, 'idea', null)).toEqual(['Ideas.md', 'Notes/ideal.md', 'projects/Idea box.md']);
		expect(matchNotes(files, 'box', null)).toEqual(['projects/Idea box.md']);
		expect(matchNotes(files, 'archive', null)).toEqual(['archive/Plan.md']);
	});

	it('prefers the current folder and skips the current note', () => {
		expect(matchNotes(files, 'plan', 'projects/Idea box.md')[0]).toBe('projects/Plan.md');
		expect(matchNotes(files, 'ideas', 'Ideas.md')).toEqual([]);
	});
});

describe('linkTarget', () => {
	it('uses the name unless another note would win', () => {
		expect(linkTarget('Ideas.md', null, index)).toBe('Ideas');
		expect(linkTarget('projects/Plan.md', 'projects/Idea box.md', index)).toBe('Plan');
		expect(linkTarget('archive/Plan.md', 'projects/Idea box.md', index)).toBe('archive/Plan');
		expect(linkTarget('projects/Plan.md', 'Ideas.md', index)).toBe('projects/Plan');
	});
});

describe('wikiCompletions', () => {
	const source = wikiCompletions({
		files: () => files,
		index: () => index,
		current: () => 'Ideas.md',
		headings: async () => ['Intro', 'Next steps']
	});
	const complete = (doc: string, pos = doc.length) =>
		source(new CompletionContext(EditorState.create({ doc }), pos, false));

	it('lists notes after [[ and closes the link', async () => {
		const res = await complete('see [[pla');
		expect(res?.from).toBe(6);
		expect(res?.options.map((o) => o.apply)).toEqual(['Plan]]', 'projects/Plan]]']);
	});

	it('does not add ]] twice', async () => {
		const res = await complete('see [[pla]]', 9);
		expect(res?.options[0].apply).toBe('Plan');
	});

	it('lists headings after #', async () => {
		const res = await complete('[[Plan#nex');
		expect(res?.from).toBe(7);
		expect(res?.options.map((o) => o.apply)).toEqual(['Next steps]]']);
	});

	it('stays quiet outside links', async () => {
		expect(await complete('plain text')).toBeNull();
	});
});

describe('attachments', () => {
	it('cleans file names', () => {
		expect(cleanName('My photo (1)')).toBe('My-photo-1');
		expect(cleanName('año/../x')).toBe('año-..-x');
		expect(cleanName('...')).toBe('image');
	});

	it('names pasted images by date and keeps dropped names', () => {
		const date = new Date(2026, 11, 3, 9, 5, 7);
		expect(attachmentName(new File([], 'image.png', { type: 'image/png' }), date)).toBe('image-20261203-090507.png');
		expect(attachmentName(new File([], 'Diagrama final.jpeg', { type: 'image/jpeg' }), date)).toBe('Diagrama-final.jpg');
	});
});

describe('insertBlock', () => {
	const block = '```mermaid\npie\n```';
	const ins = (doc: string, at: number, pos?: number) => {
		const s = stateWith(doc, at);
		return s.update(insertBlock(s, block, pos)).state;
	};

	it('fills an empty note and puts the cursor inside the fence', () => {
		const s = ins('', 0);
		expect(s.doc.toString()).toBe(block + '\n');
		expect(s.doc.lineAt(s.selection.main.head).text).toBe('pie');
	});

	it('splits a line with blank lines around the block', () => {
		expect(ins('ab', 1).doc.toString()).toBe('a\n\n' + block + '\n\nb');
	});

	it('reuses existing blank lines', () => {
		expect(ins('a\n\nb', 2).doc.toString()).toBe('a\n\n' + block + '\n\nb');
	});

	it('appends at the end of the note', () => {
		expect(ins('text\n', 0, 5).doc.toString()).toBe('text\n\n' + block + '\n');
	});
});
