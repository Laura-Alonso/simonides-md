import { describe, expect, it } from 'vitest';
import { neighborhood, type GraphNode } from './graph';

const node = (id: string): GraphNode => ({ id, title: id, missing: false, degree: 0 });
const graph = {
	nodes: ['a', 'b', 'c', 'd', 'x'].map(node),
	links: [
		{ source: 'a', target: 'b' },
		{ source: 'c', target: 'b' },
		{ source: 'c', target: 'd' }
	]
};
const ids = (g: { nodes: GraphNode[] }) => g.nodes.map((n) => n.id).sort();

describe('neighborhood', () => {
	it('keeps notes within the given number of links, both directions', () => {
		expect(ids(neighborhood(graph, 'b', 1))).toEqual(['a', 'b', 'c']);
		expect(ids(neighborhood(graph, 'a', 2))).toEqual(['a', 'b', 'c']);
		expect(ids(neighborhood(graph, 'a', 3))).toEqual(['a', 'b', 'c', 'd']);
		expect(ids(neighborhood(graph, 'x', 2))).toEqual(['x']);
	});

	it('recounts degrees and drops outside links', () => {
		const g = neighborhood(graph, 'b', 1);
		expect(g.links).toHaveLength(2);
		expect(g.nodes.find((n) => n.id === 'c')?.degree).toBe(1);
	});

	it('returns the whole graph for an unknown centre', () => {
		expect(neighborhood(graph, 'zzz', 1)).toBe(graph);
	});
});
