import { describe, expect, it } from 'vitest';
import { HELP, keyParts } from './help';

describe('keyParts', () => {
	it('uses symbols on macOS and names elsewhere', () => {
		expect(keyParts('Shift+Mod+P', true)).toEqual(['⇧', '⌘', 'P']);
		expect(keyParts('Shift+Mod+P', false)).toEqual(['Shift', 'Ctrl', 'P']);
		expect(keyParts('Mod++', true)).toEqual(['⌘', '+']);
		expect(keyParts('Mod+\\', false)).toEqual(['Ctrl', '\\']);
	});
});

describe('HELP', () => {
	it('has no duplicate entries', () => {
		const texts = HELP.flatMap((s) => s.items.map((i) => i.text));
		expect(new Set(texts).size).toBe(texts.length);
	});
});
