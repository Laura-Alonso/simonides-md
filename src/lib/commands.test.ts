import { describe, expect, it } from 'vitest';
import { filterCommands, type Command } from './commands';

const cmd = (id: string, label: string, when?: boolean): Command => ({ id, label, when, run: () => {} });
const list = [cmd('a', 'Nueva nota'), cmd('b', 'Eliminar esta nota', false), cmd('c', 'Sincronizar con GitHub')];

describe('filterCommands', () => {
	it('matches every word, ignoring accents and case, and hides unavailable ones', () => {
		expect(filterCommands(list, '').map((c) => c.id)).toEqual(['a', 'c']);
		expect(filterCommands(list, ' NOTA').map((c) => c.id)).toEqual(['a']);
		expect(filterCommands(list, 'sinc git').map((c) => c.id)).toEqual(['c']);
		expect(filterCommands([cmd('x', 'Árbol')], 'arbol')).toHaveLength(1);
	});
});
