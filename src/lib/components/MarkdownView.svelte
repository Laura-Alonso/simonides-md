<script lang="ts">
	// Renders a note and handles everything clickable in it: wiki links,
	// relative links, external links, footnotes, headings, hover previews.
	import { tick } from 'svelte';
	import { mode } from 'mode-watcher';
	import { openUrl } from '@tauri-apps/plugin-opener';
	import { toast } from 'svelte-sonner';
	import { renderMarkdown, previewSource, sectionOf, type Heading } from '$lib/markdown/render';
	import { renderMermaid } from '$lib/markdown/mermaid';
	import { notes } from '$lib/notes.svelte';
	import { sameSlug } from '$lib/markdown/links';
	import { errorText, t } from '$lib/i18n.svelte';
	import { settings, remoteAllowed } from '$lib/settings.svelte';

	let {
		source,
		path,
		onHeadings,
		onRendered
	}: {
		source: string;
		path: string;
		onHeadings?: (h: Heading[]) => void;
		/** After each render: once the HTML is in (`settled` false), and again
		 *  when diagrams and images have finished and the height is final. */
		onRendered?: (settled: boolean) => void;
	} = $props();

	let el = $state<HTMLElement>();

	/** Internet images load only when the user allows them (always, or for this note). */
	const remoteImages = $derived(settings.remoteImages || remoteAllowed.has(path));
	const rendered = $derived(
		renderMarkdown(source, { path, index: notes.index, assetUrl: notes.assetUrl }, { remoteImages })
	);

	/** Only notes in the vault's list are read for embeds and previews. */
	const known = (p: string) => notes.files.includes(p);
	const dark = $derived(mode.current === 'dark');

	$effect(() => onHeadings?.(rendered.headings));

	/** Embedded notes deeper than this are shown as a link only. */
	const MAX_EMBED_DEPTH = 3;

	/** Fill every `![[Note]]` box with that note (or section), nested ones too. */
	async function fillEmbeds(root: HTMLElement, isCurrent: () => boolean) {
		for (let depth = 0; depth < MAX_EMBED_DEPTH; depth++) {
			const boxes = [...root.querySelectorAll<HTMLElement>('.embed[data-embed]:not([data-filled])')];
			if (!boxes.length) return;
			await Promise.all(
				boxes.map(async (box) => {
					box.dataset.filled = '';
					const target = box.dataset.embed!;
					const body = box.querySelector<HTMLElement>(':scope > .embed-body');
					if (!body) return;
					// The chain of notes this box sits in: never embed one inside itself.
					const chain = [path];
					for (let p = box.parentElement?.closest<HTMLElement>('.embed'); p; p = p.parentElement?.closest('.embed')) {
						chain.push(p.dataset.embed!);
					}
					if (chain.includes(target)) {
						body.textContent = t('note.embedLoop');
						body.classList.add('embed-note');
						return;
					}
					try {
						if (!known(target)) throw new Error('not a note');
						const text = await notes.read(target);
						const heading = box.dataset.heading;
						const source = heading ? sectionOf(text, heading) : text;
						const { html } = renderMarkdown(
							source,
							{ path: target, index: notes.index, assetUrl: notes.assetUrl },
							{ properties: false, remoteImages }
						);
						if (isCurrent()) body.innerHTML = html;
					} catch {
						body.textContent = target;
					}
				})
			);
		}
	}

	// Every change re-renders the whole note: diagrams are drawn again and
	// images reload, so for a moment the note is shorter and its scroller would
	// jump up (very visible while typing in the split editor). Keep the old
	// height until the new content has settled.
	let renderSeq = 0;
	$effect.pre(() => {
		void rendered.html;
		if (el?.offsetHeight) el.style.minHeight = `${el.offsetHeight}px`;
	});

	$effect(() => {
		void rendered.html;
		const isDark = dark;
		const seq = ++renderSeq;
		tick().then(async () => {
			const root = el;
			if (!root) return;
			onRendered?.(false);
			try {
				await fillEmbeds(root, () => seq === renderSeq);
				await renderMermaid(root, isDark);
				await Promise.all(
					[...root.querySelectorAll('img')].map((img) =>
						img.complete ? null : img.decode().catch(() => {})
					)
				);
			} finally {
				if (seq === renderSeq) {
					root.style.minHeight = '';
					onRendered?.(true);
				}
			}
		});
	});

	export function scrollToId(id: string) {
		// Exact id first; otherwise a heading whose id differs only in hyphens
		// (e.g. `#skills` for "## 🔧 Skills", whose id is `-skills`).
		const target =
			el?.querySelector(`[id="${CSS.escape(id)}"]`) ??
			[...(el?.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]') ?? [])].find(
				(h) => !h.closest('.embed-body') && sameSlug(h.id, id)
			);
		target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	// Jump to a heading requested by a [[Note#Heading]] link once rendered.
	$effect(() => {
		const id = notes.scrollTo;
		if (!id || path !== notes.current) return;
		void rendered.html;
		tick().then(() => {
			scrollToId(id);
			notes.scrollTo = null;
		});
	});

	async function onclick(e: MouseEvent) {
		const a = (e.target as HTMLElement).closest('a');
		if (!a) return;
		const { external, note, missing, heading } = a.dataset;
		const href = a.getAttribute('href') ?? '';
		try {
			if (external) {
				e.preventDefault();
				await openUrl(external);
			} else if (note) {
				e.preventDefault();
				if (!known(note)) return;
				hidePreview(0);
				const here = (e.metaKey || e.ctrlKey) && e.button !== 1;
				await notes.open(note, heading ?? null, { here });
			} else if (missing !== undefined) {
				e.preventDefault();
				const newPath = notes.index.newNotePath(missing, path);
				if (newPath) await notes.create(newPath);
			} else if (heading) {
				e.preventDefault();
				scrollToId(heading);
			} else if (href.startsWith('#') && href.length > 1) {
				// footnotes and other in-page anchors
				e.preventDefault();
				scrollToId(decodeURIComponent(href.slice(1)));
			} else if (href === '#') {
				e.preventDefault();
			} else if (href) {
				// A link written as raw HTML: never navigate the app window itself.
				e.preventDefault();
				if (/^(https?|mailto):/i.test(href)) await openUrl(href);
			}
		} catch (err) {
			toast.error(errorText(err));
		}
	}

	// ---------- hover previews ----------

	let preview = $state<{ html: string; x: number; y: number; above: boolean } | null>(null);
	let showTimer: ReturnType<typeof setTimeout> | undefined;
	let hideTimer: ReturnType<typeof setTimeout> | undefined;
	let hovered: HTMLAnchorElement | null = null;

	function hidePreview(delay = 200) {
		clearTimeout(showTimer);
		clearTimeout(hideTimer);
		hideTimer = setTimeout(() => {
			preview = null;
			hovered = null;
		}, delay);
	}

	function onmouseover(e: MouseEvent) {
		const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-note]');
		if (!a) return;
		clearTimeout(hideTimer);
		if (a === hovered) return;
		hovered = a;
		clearTimeout(showTimer);
		showTimer = setTimeout(async () => {
			const target = a.dataset.note!;
			try {
				if (!known(target)) return;
				const text = await notes.read(target);
				if (hovered !== a) return;
				const { html } = renderMarkdown(
					previewSource(text),
					{ path: target, index: notes.index, assetUrl: notes.assetUrl },
					{ remoteImages }
				);
				const r = a.getBoundingClientRect();
				const width = 340;
				const above = r.bottom > window.innerHeight * 0.6;
				preview = {
					html,
					x: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
					y: above ? window.innerHeight - r.top + 6 : r.bottom + 6,
					above
				};
			} catch {
				/* no preview */
			}
		}, 350);
	}

	function onmouseout(e: MouseEvent) {
		const a = (e.target as HTMLElement).closest('a[data-note]');
		if (a && !a.contains(e.relatedTarget as Node)) hidePreview();
	}
</script>

{#if rendered.blocked && !remoteImages}
	<div class="remote-bar mb-3 flex items-center gap-2 rounded border bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground">
		<span>{t('images.blocked')}</span>
		<button type="button" class="ml-auto shrink-0 font-medium text-link hover:underline" onclick={() => remoteAllowed.add(path)}
			>{t('images.load')}</button
		>
	</div>
{/if}

{#key dark}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions, a11y_mouse_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<article
		bind:this={el}
		class="markdown prose max-w-none"
		{onclick}
		onauxclick={(e) => e.button === 1 && onclick(e)}
		{onmouseover}
		{onmouseout}
	>
		{@html rendered.html}
	</article>
{/key}

{#if preview}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="markdown note-preview prose fixed z-50 max-h-64 w-[340px] overflow-hidden rounded-lg border bg-popover px-4 py-3 text-popover-foreground shadow-xl"
		style:left="{preview.x}px"
		style:top={preview.above ? undefined : `${preview.y}px`}
		style:bottom={preview.above ? `${preview.y}px` : undefined}
		onmouseenter={() => clearTimeout(hideTimer)}
		onmouseleave={() => hidePreview()}
	>
		{@html preview.html}
		<div class="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-popover"></div>
	</div>
{/if}
