import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { CompletionContext } from '@codemirror/autocomplete';
import { emojiCompletions, searchEmoji } from './emoji';

function complete(doc: string) {
	const state = EditorState.create({ doc });
	return emojiCompletions(new CompletionContext(state, doc.length, false));
}

describe('searchEmoji', () => {
	it('puts prefix matches first', () => {
		const names = searchEmoji('roc').map(([n]) => n);
		expect(names.slice(0, 2)).toEqual(['rock', 'rocket']);
		expect(searchEmoji('rocket')[0]).toEqual(['rocket', '🚀']);
	});

	it('matches word starts inside shortcodes', () => {
		expect(searchEmoji('down').map(([n]) => n)).toContain('upside_down_face');
	});
});

describe('emojiCompletions', () => {
	it('opens after ":" and two characters, inserting the emoji', () => {
		const res = complete('Launch :rocke');
		expect(res?.from).toBe(7);
		expect(res?.options[0]).toMatchObject({ label: ':rocket:', apply: '🚀' });
	});

	it('waits for two characters', () => {
		expect(complete('Launch :r')).toBeNull();
	});

	it('ignores times, labels and URLs', () => {
		expect(complete('at 10:30')).toBeNull();
		expect(complete('Nota:ab')).toBeNull();
		expect(complete('see https://ex')).toBeNull();
	});

	it('works at the start of a line and after punctuation', () => {
		expect(complete(':tada')?.from).toBe(0);
		expect(complete('(:tada')?.from).toBe(1);
	});
});
