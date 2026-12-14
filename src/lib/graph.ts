// Builds the note graph: one node per note, one edge per pair of linked notes.
import { invoke } from '@tauri-apps/api/core';
import type { SimulationLinkDatum, SimulationNodeDatum } from 'd3-force';
import { extractLinks } from '$lib/markdown/render';
import { noteTitle, type LinkIndex } from '$lib/markdown/links';

export interface GraphNode extends SimulationNodeDatum {
	id: string;
	title: string;
	/** A [[link]] target that doesn't exist yet. */
	missing: boolean;
	degree: number;
}

export interface GraphLink extends SimulationLinkDatum<GraphNode> {
	source: string | GraphNode;
	target: string | GraphNode;
}

export async function buildGraph(
	index: LinkIndex,
	includeMissing: boolean
): Promise<{ nodes: GraphNode[]; links: GraphLink[] }> {
	const { notes: all } = await invoke<{ notes: [string, string][] }>('notes_read_all');
	const nodes = new Map<string, GraphNode>();
	const node = (id: string, missing: boolean) => {
		let n = nodes.get(id);
		if (!n) {
			n = { id, title: noteTitle(id), missing, degree: 0 };
			nodes.set(id, n);
		}
		return n;
	};
	const seen = new Set<string>();
	const links: GraphLink[] = [];
	const connect = (a: string, b: string) => {
		const key = a < b ? `${a}\n${b}` : `${b}\n${a}`;
		if (seen.has(key)) return;
		seen.add(key);
		links.push({ source: a, target: b });
		nodes.get(a)!.degree++;
		nodes.get(b)!.degree++;
	};

	for (const [path] of all) node(path, false);
	for (const [path, text] of all) {
		const out = extractLinks(text, path, index);
		for (const target of out.links) {
			if (nodes.has(target)) connect(path, target);
		}
		if (includeMissing) {
			for (const target of out.missing) {
				node(target, true);
				connect(path, target);
			}
		}
	}
	return { nodes: [...nodes.values()], links };
}

/**
 * The part of the graph within `depth` links of `center` (links go both
 * ways). Returns everything if the centre is not in the graph.
 */
export function neighborhood(
	graph: { nodes: GraphNode[]; links: GraphLink[] },
	center: string,
	depth: number
): { nodes: GraphNode[]; links: GraphLink[] } {
	const id = (end: string | GraphNode) => (typeof end === 'string' ? end : end.id);
	if (!graph.nodes.some((n) => n.id === center)) return graph;
	const adj = new Map<string, string[]>();
	for (const l of graph.links) {
		const a = id(l.source);
		const b = id(l.target);
		adj.set(a, [...(adj.get(a) ?? []), b]);
		adj.set(b, [...(adj.get(b) ?? []), a]);
	}
	const keep = new Set([center]);
	let frontier = [center];
	for (let d = 0; d < depth; d++) {
		const next: string[] = [];
		for (const n of frontier) {
			for (const m of adj.get(n) ?? []) {
				if (!keep.has(m)) {
					keep.add(m);
					next.push(m);
				}
			}
		}
		frontier = next;
	}
	const links = graph.links.filter((l) => keep.has(id(l.source)) && keep.has(id(l.target)));
	const degree = new Map<string, number>();
	for (const l of links) {
		for (const e of [id(l.source), id(l.target)]) degree.set(e, (degree.get(e) ?? 0) + 1);
	}
	const nodes = graph.nodes
		.filter((n) => keep.has(n.id))
		.map((n) => ({ ...n, degree: degree.get(n.id) ?? 0 }));
	return { nodes, links };
}
