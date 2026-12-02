// Mermaid is large, so it is only loaded the first time a note contains a diagram.
type Mermaid = typeof import('mermaid').default;

let loading: Promise<Mermaid> | null = null;
let theme = '';

export async function renderMermaid(root: HTMLElement, dark: boolean) {
	const nodes = [...root.querySelectorAll<HTMLElement>('pre.mermaid:not([data-processed])')];
	if (!nodes.length) return;
	loading ??= import('mermaid').then((m) => m.default);
	const mermaid = await loading;
	const wanted = dark ? 'dark' : 'default';
	if (wanted !== theme) {
		mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: wanted });
		theme = wanted;
	}
	try {
		await mermaid.run({ nodes: nodes.filter((n) => n.isConnected), suppressErrors: true });
	} catch {
		/* a broken diagram shouldn't break the note */
	}
}
