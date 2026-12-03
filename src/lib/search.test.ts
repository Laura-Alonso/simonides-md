import { describe, expect, it } from 'vitest';
import { findRanges, fold, highlight, prepare, searchNotes, terms } from './search';

describe('fold', () => {
	it('drops case and accents but keeps the length', () => {
		expect(fold('Canción ÁRBOL')).toBe('cancion arbol');
		const s = 'Ñandú 🎉 İ';
		expect(fold(s).length).toBe(s.length);
	});
});

describe('terms', () => {
	it('splits words and keeps quoted phrases', () => {
		expect(terms('  Memoria  "palacio de" ')).toEqual(['memoria', 'palacio de']);
		expect(terms('   ')).toEqual([]);
	});
});

describe('findRanges / highlight', () => {
	it('finds every term, accent-insensitive, merging overlaps', () => {
		expect(findRanges('La canción y otra CANCION', ['cancion'])).toEqual([
			[3, 10],
			[18, 25]
		]);
		expect(findRanges('abcdef', ['abc', 'bcd'])).toEqual([[0, 4]]);
	});

	it('splits text into hit and plain parts', () => {
		expect(highlight('Hola mundo', ['mun'])).toEqual([
			{ text: 'Hola ', hit: false },
			{ text: 'mun', hit: true },
			{ text: 'do', hit: false }
		]);
	});
});

describe('searchNotes', () => {
	const docs = [
		prepare('ideas/Memoria.md', '# Memoria\n\nEl palacio de la memoria de Simónides.'),
		prepare('diario.md', '# Diario\n\n## Lunes\n\nHoy leí sobre la **memoria**.\n\nY sobre el palacio.'),
		prepare('otra.md', 'Nada que ver.')
	];

	it('needs every term and ranks name matches first', () => {
		const res = searchNotes(docs, 'memoria');
		expect(res.map((r) => r.path)).toEqual(['ideas/Memoria.md', 'diario.md']);
		expect(searchNotes(docs, 'memoria palacio').length).toBe(2);
		expect(searchNotes(docs, 'memoria nada')).toEqual([]);
	});

	it('returns snippets without markdown, with their heading', () => {
		const [res] = searchNotes(docs, 'simonides');
		expect(res.snippets[0].parts.map((p) => p.text).join('')).toBe(
			'El palacio de la memoria de Simónides.'
		);
		const diary = searchNotes(docs, 'memoria').find((r) => r.path === 'diario.md')!;
		expect(diary.snippets[0]).toMatchObject({ line: 5, heading: 'Lunes' });
		expect(diary.snippets[0].parts.map((p) => p.text).join('')).toBe('Hoy leí sobre la memoria.');
	});

	it('matches folder names', () => {
		expect(searchNotes(docs, 'ideas').map((r) => r.path)).toEqual(['ideas/Memoria.md']);
	});
});
