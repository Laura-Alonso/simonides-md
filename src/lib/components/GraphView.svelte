<script lang="ts">
	// Interactive map of how notes link to each other (canvas + d3-force).
	// Drag the background to pan, scroll to zoom, drag a dot to move it,
	// click a dot to open the note (⌘/Ctrl+click: new tab).
	import { onMount } from 'svelte';
	import { mode } from 'mode-watcher';
	import { toast } from 'svelte-sonner';
	import {
		forceCenter,
		forceCollide,
		forceLink,
		forceManyBody,
		forceSimulation,
		type Simulation
	} from 'd3-force';
	import { Button } from '$lib/components/ui/button/index.js';
	import { buildGraph, neighborhood, type GraphLink, type GraphNode } from '$lib/graph';
	import { noteTitle } from '$lib/markdown/links';
	import { notes, tabPath } from '$lib/notes.svelte';
	import { settings, update } from '$lib/settings.svelte';
	import { t, errorText } from '$lib/i18n.svelte';

	let wrap: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let width = 0;
	let height = 0;

	let nodes: GraphNode[] = [];
	let links: GraphLink[] = [];
	let counts = $state({ notes: 0, links: 0 });
	let sim: Simulation<GraphNode, GraphLink> | undefined;

	// View transform: screen = world * k + (x, y)
	let view = { x: 0, y: 0, k: 1 };
	let hovered: GraphNode | null = null;
	let neighbors = new Set<string>();
	let frame = 0;

	const radius = (n: GraphNode) => 4 + Math.sqrt(n.degree) * 2.2;
	const ends = (l: GraphLink) => [l.source as GraphNode, l.target as GraphNode] as const;

	/** "Around this note": the note the local view centres on. */
	const center = $derived(settings.graphLocal ? notes.graphCenter : null);

	// Notes open in a tab are highlighted.
	const openPaths = $derived(new Set(notes.tabs.map(tabPath).filter(Boolean) as string[]));

	function colors() {
		const css = getComputedStyle(document.documentElement);
		const v = (name: string) => css.getPropertyValue(name).trim();
		return {
			bg: v('--background'),
			edge: v('--border'),
			edgeHi: v('--primary'),
			node: v('--nested'),
			nodeOpen: v('--primary'),
			missing: v('--destructive'),
			label: v('--foreground'),
			labelDim: v('--muted-foreground')
		};
	}

	function draw() {
		frame = 0;
		const ctx = canvas?.getContext('2d');
		if (!ctx) return;
		const c = colors();
		const dpr = window.devicePixelRatio || 1;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, width, height);
		ctx.save();
		ctx.translate(view.x, view.y);
		ctx.scale(view.k, view.k);

		const focus = hovered;
		ctx.lineWidth = 1 / view.k;
		for (const l of links) {
			const [a, b] = ends(l);
			const hi = focus && (a === focus || b === focus);
			ctx.strokeStyle = hi ? c.edgeHi : c.edge;
			ctx.globalAlpha = focus && !hi ? 0.35 : 1;
			ctx.beginPath();
			ctx.moveTo(a.x!, a.y!);
			ctx.lineTo(b.x!, b.y!);
			ctx.stroke();
		}

		for (const n of nodes) {
			const dim = focus && n !== focus && !neighbors.has(n.id);
			ctx.globalAlpha = dim ? 0.3 : 1;
			ctx.fillStyle = n.missing ? c.missing : openPaths.has(n.id) ? c.nodeOpen : c.node;
			ctx.beginPath();
			ctx.arc(n.x!, n.y!, radius(n), 0, Math.PI * 2);
			ctx.fill();
			if (n.id === center) {
				ctx.strokeStyle = c.edgeHi;
				ctx.lineWidth = 2.5 / view.k;
				ctx.beginPath();
				ctx.arc(n.x!, n.y!, radius(n) + 3 / view.k, 0, Math.PI * 2);
				ctx.stroke();
			}
			if (n === focus || openPaths.has(n.id)) {
				ctx.strokeStyle = c.bg;
				ctx.lineWidth = 2 / view.k;
				ctx.stroke();
			}
		}

		// Labels: always when zoomed in, otherwise only around the hovered note.
		ctx.font = `${12 / view.k}px 'IBM Plex Sans', sans-serif`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'top';
		for (const n of nodes) {
			const near = focus && (n === focus || neighbors.has(n.id));
			if (!(view.k > 1.1 || near || openPaths.has(n.id) || n.id === center || nodes.length < 25)) continue;
			ctx.globalAlpha = focus && !near ? 0.3 : 1;
			ctx.fillStyle = n === focus ? c.label : c.labelDim;
			ctx.fillText(n.title, n.x!, n.y! + radius(n) + 3 / view.k);
		}
		ctx.restore();
	}

	const redraw = () => {
		if (!frame) frame = requestAnimationFrame(draw);
	};

	async function rebuild() {
		try {
			const full = await buildGraph(notes.index, settings.graphShowMissing);
			const data = center ? neighborhood(full, center, settings.graphDepth) : full;
			// Keep positions of nodes that already exist so the map doesn't jump.
			const old = new Map(nodes.map((n) => [n.id, n]));
			for (const n of data.nodes) {
				const prev = old.get(n.id);
				if (prev) Object.assign(n, { x: prev.x, y: prev.y, vx: prev.vx, vy: prev.vy });
			}
			const fresh = nodes.length === 0 || viewChanged;
			viewChanged = false;
			nodes = data.nodes;
			links = data.links;
			counts = { notes: nodes.filter((n) => !n.missing).length, links: links.length };
			hovered = null;
			neighbors = new Set();
			sim?.stop();
			sim = forceSimulation(nodes)
				.force(
					'link',
					forceLink<GraphNode, GraphLink>(links)
						.id((n) => n.id)
						.distance(70)
				)
				.force('charge', forceManyBody().strength(-220))
				.force('center', forceCenter(0, 0))
				.force('collide', forceCollide<GraphNode>((n) => radius(n) + 6))
				.alpha(fresh ? 1 : 0.4)
				.on('tick', redraw);
			if (fresh) setTimeout(fit, 600);
		} catch (err) {
			toast.error(errorText(err));
		}
	}

	/** Switching between the whole vault and a note's neighbourhood re-fits the view. */
	let viewChanged = false;

	function fit() {
		if (!nodes.length || !width) return;
		const xs = nodes.map((n) => n.x!);
		const ys = nodes.map((n) => n.y!);
		const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
		const k = Math.min(2, 0.85 * Math.min(width / (x1 - x0 + 80), height / (y1 - y0 + 80)));
		view = { k, x: width / 2 - ((x0 + x1) / 2) * k, y: height / 2 - ((y0 + y1) / 2) * k };
		redraw();
	}

	// ---------- interaction ----------

	const toWorld = (sx: number, sy: number) => ({ x: (sx - view.x) / view.k, y: (sy - view.y) / view.k });

	function nodeAt(sx: number, sy: number): GraphNode | null {
		const p = toWorld(sx, sy);
		let best: GraphNode | null = null;
		let bestD = Infinity;
		for (const n of nodes) {
			const d = Math.hypot(n.x! - p.x, n.y! - p.y);
			if (d < radius(n) + 4 / view.k && d < bestD) {
				best = n;
				bestD = d;
			}
		}
		return best;
	}

	function setHover(n: GraphNode | null) {
		if (n === hovered) return;
		hovered = n;
		neighbors = new Set();
		if (n) {
			for (const l of links) {
				const [a, b] = ends(l);
				if (a === n) neighbors.add(b.id);
				if (b === n) neighbors.add(a.id);
			}
		}
		canvas.style.cursor = n ? 'pointer' : 'grab';
		redraw();
	}

	let drag: { node: GraphNode | null; sx: number; sy: number; vx: number; vy: number; moved: boolean } | null =
		null;

	function pos(e: PointerEvent | WheelEvent) {
		const r = canvas.getBoundingClientRect();
		return { sx: e.clientX - r.left, sy: e.clientY - r.top };
	}

	function onpointerdown(e: PointerEvent) {
		const { sx, sy } = pos(e);
		const node = nodeAt(sx, sy);
		drag = { node, sx, sy, vx: view.x, vy: view.y, moved: false };
		canvas.setPointerCapture(e.pointerId);
		if (node) {
			node.fx = node.x;
			node.fy = node.y;
			sim?.alphaTarget(0.2).restart();
		} else {
			canvas.style.cursor = 'grabbing';
		}
	}

	function onpointermove(e: PointerEvent) {
		const { sx, sy } = pos(e);
		if (!drag) return setHover(nodeAt(sx, sy));
		if (Math.hypot(sx - drag.sx, sy - drag.sy) > 4) drag.moved = true;
		if (drag.node) {
			const p = toWorld(sx, sy);
			drag.node.fx = p.x;
			drag.node.fy = p.y;
		} else {
			view = { ...view, x: drag.vx + sx - drag.sx, y: drag.vy + sy - drag.sy };
			redraw();
		}
	}

	async function onpointerup(e: PointerEvent) {
		const d = drag;
		drag = null;
		canvas.style.cursor = hovered ? 'pointer' : 'grab';
		if (!d?.node) return;
		d.node.fx = null;
		d.node.fy = null;
		sim?.alphaTarget(0);
		if (d.moved) return;
		try {
			if (d.node.missing) await notes.create(d.node.id);
			else await notes.open(d.node.id, null, { here: e.metaKey || e.ctrlKey });
		} catch (err) {
			toast.error(errorText(err));
		}
	}

	function onwheel(e: WheelEvent) {
		e.preventDefault();
		const { sx, sy } = pos(e);
		const k = Math.min(4, Math.max(0.15, view.k * Math.exp(-e.deltaY * 0.0015)));
		const p = toWorld(sx, sy);
		view = { k, x: sx - p.x * k, y: sy - p.y * k };
		redraw();
	}

	// ---------- lifecycle ----------

	onMount(() => {
		const ro = new ResizeObserver(([entry]) => {
			const dpr = window.devicePixelRatio || 1;
			const first = !width;
			width = entry.contentRect.width;
			height = entry.contentRect.height;
			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);
			if (first) view = { k: 1, x: width / 2, y: height / 2 };
			redraw();
		});
		ro.observe(wrap);
		canvas.addEventListener('wheel', onwheel, { passive: false });
		return () => {
			ro.disconnect();
			canvas.removeEventListener('wheel', onwheel);
			sim?.stop();
			cancelAnimationFrame(frame);
		};
	});

	// Rebuild when notes are added, saved or synced, or an option changes.
	let lastView = '';
	$effect(() => {
		void notes.files;
		void notes.contentVersion;
		void settings.graphShowMissing;
		const key = `${center}\n${settings.graphDepth}`;
		if (key !== lastView) viewChanged = lastView !== '';
		lastView = key;
		rebuild();
	});

	// Repaint when the theme or the open tabs change.
	$effect(() => {
		void mode.current;
		void openPaths;
		redraw();
	});
</script>

<div bind:this={wrap} class="relative h-full w-full overflow-hidden bg-background">
	<canvas
		bind:this={canvas}
		class="absolute inset-0 h-full w-full cursor-grab touch-none"
		{onpointerdown}
		{onpointermove}
		{onpointerup}
		onpointerleave={() => !drag && setHover(null)}
	></canvas>

	<div
		class="absolute top-3 left-3 flex items-center gap-3 rounded border bg-card/90 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur"
	>
		<span>{t('graph.counts', { notes: String(counts.notes), links: String(counts.links) })}</span>
		<label class="flex cursor-pointer items-center gap-1.5">
			<input
				type="checkbox"
				class="size-3.5 accent-primary"
				checked={settings.graphShowMissing}
				onchange={(e) => update({ graphShowMissing: e.currentTarget.checked })}
			/>
			{t('graph.showMissing')}
		</label>
		<Button variant="ghost" size="sm" class="h-6 px-2 text-xs" onclick={fit}>{t('graph.fit')}</Button>
	</div>

	<div
		class="absolute top-3 right-3 flex items-center gap-1 rounded border bg-card/90 p-1 text-xs shadow-sm backdrop-blur"
	>
		<button
			type="button"
			class="rounded px-2 py-1 {!settings.graphLocal
				? 'bg-accent font-medium text-foreground'
				: 'text-muted-foreground hover:text-foreground'}"
			onclick={() => update({ graphLocal: false })}>{t('graph.all')}</button
		>
		<button
			type="button"
			class="max-w-56 truncate rounded px-2 py-1 {settings.graphLocal
				? 'bg-accent font-medium text-foreground'
				: 'text-muted-foreground hover:text-foreground'} disabled:opacity-50"
			disabled={!notes.graphCenter}
			title={notes.graphCenter ?? ''}
			onclick={() => update({ graphLocal: true })}
			>{t('graph.around', { name: notes.graphCenter ? noteTitle(notes.graphCenter) : '…' })}</button
		>
		{#if settings.graphLocal}
			<span class="mx-1 h-4 w-px bg-border"></span>
			<span class="px-1 text-muted-foreground">{t('graph.depth')}</span>
			{#each [1, 2, 3] as const as d}
				<button
					type="button"
					class="size-6 rounded tabular-nums {settings.graphDepth === d
						? 'bg-accent font-medium text-foreground'
						: 'text-muted-foreground hover:text-foreground'}"
					onclick={() => update({ graphDepth: d })}>{d}</button
				>
			{/each}
		{/if}
	</div>
</div>
