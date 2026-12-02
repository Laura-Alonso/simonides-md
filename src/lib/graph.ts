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
	const all = await invoke<[string, string][]>('notes_read_all');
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
