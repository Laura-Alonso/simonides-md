import { describe, expect, it } from 'vitest';
import { countMatches, findRanges, fold, highlight, inFolder, prepare, searchNotes, terms } from './search';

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

	it('ranks the whole phrase above the loose words', () => {
		const notes = [
			prepare('a.md', 'La ventana del salón da al patio. Hablamos de contexto histórico. '.repeat(5)),
			prepare('ia/b.md', 'Intro\n\nLa ventana de\ncontexto limita el prompt.\n\nOtra ventana. De nuevo, contexto.'),
			prepare('ia/c.md', 'Mucho texto.\n\nLa Ventana de Contexto de un modelo.')
		];
		const res = searchNotes(notes, 'Ventana de Contexto');
		// a.md has many more loose hits but never the phrase (b.md's crosses a line break).
		expect(res.map((r) => r.path).at(-1)).toBe('a.md');
		expect(res.map((r) => r.phraseHits)).toEqual([1, 1, 0]);
		// The line with the phrase comes first, highlighted as one piece.
		const c = res.find((r) => r.path === 'ia/c.md')!;
		expect(c.snippets[0].parts.find((p) => p.hit)?.text).toBe('Ventana de Contexto');
		expect(searchNotes(notes, 'contexto')[0].phraseHits).toBe(0);
	});

	it('finds the phrase through Markdown formatting', () => {
		const notes = [
			prepare('a.md', '**Ventana** de _contexto_'),
			prepare('b.md', 'La *ventana de* [[Contexto|contexto]] del modelo'),
			prepare('c.md', '[Ventana](https://x.io) de <u>contexto</u>'),
			prepare('d.md', '`ventana` de ~~contexto~~ y ==ventana de contexto=='),
			prepare('e.md', 'ventana_de_contexto es una variable, no la frase: ventana y contexto')
		];
		const res = searchNotes(notes, 'ventana de contexto');
		const hits = Object.fromEntries(res.map((r) => [r.path, r.phraseHits]));
		expect(hits).toEqual({ 'a.md': 1, 'b.md': 1, 'c.md': 1, 'd.md': 2, 'e.md': 0 });
		const b = res.find((r) => r.path === 'b.md')!;
		expect(b.snippets[0].parts.find((p) => p.hit)?.text).toBe('ventana de contexto');
	});

	it('limits the search to a folder and its subfolders', () => {
		const notes = [
			prepare('ia/llm/a.md', 'modelo'),
			prepare('ia/b.md', 'modelo'),
			prepare('iacopo.md', 'modelo'),
			prepare('cocina/c.md', 'modelo')
		];
		expect(searchNotes(notes, 'modelo', { folder: 'ia' }).map((r) => r.path).sort()).toEqual([
			'ia/b.md',
			'ia/llm/a.md'
		]);
		expect(searchNotes(notes, 'modelo', { folder: 'ia/llm' }).length).toBe(1);
		expect(searchNotes(notes, 'modelo', { folder: '' }).length).toBe(4);
		expect(countMatches(notes, 'modelo')).toBe(4);
		expect(inFolder('iacopo.md', 'ia')).toBe(false);
	});
});
