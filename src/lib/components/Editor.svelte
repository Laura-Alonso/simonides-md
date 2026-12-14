<script lang="ts">
	// Raw Markdown editor (CodeMirror 6). The parent owns the text.
	import { onMount } from 'svelte';
	import { EditorView, basicSetup } from 'codemirror';
	import { Compartment, EditorState, Prec } from '@codemirror/state';
	import { keymap } from '@codemirror/view';
	import { toast } from 'svelte-sonner';
	import { markdown } from '@codemirror/lang-markdown';
	import { languages } from '@codemirror/language-data';
	import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
	import { tags } from '@lezer/highlight';
	import { emojiCompletions } from '$lib/editor/emoji';
	import { wikiCompletions } from '$lib/editor/wikilinks';
	import { formatKeymap, linkOnPaste } from '$lib/editor/format';
	import { isImage, saveAttachment } from '$lib/editor/attachments';
	import { importMarkdown, isMarkdownFile } from '$lib/importer';
	import { insertBlock } from '$lib/editor/diagrams';
	import { renderMarkdown } from '$lib/markdown/render';
	import { notes } from '$lib/notes.svelte';
	import { errorText, t } from '$lib/i18n.svelte';
	import { settings } from '$lib/settings.svelte';

	let {
		value,
		docKey,
		path,
		onChange,
		onScrollLine
	}: {
		value: string;
		docKey: string;
		/** Vault path of the note being edited (for links and pasted images). */
		path: string;
		onChange: (text: string) => void;
		/** The (fractional, 1-based) source line at the top of the editor, on user scroll. */
		onScrollLine?: (line: number) => void;
	} = $props();

	let host: HTMLDivElement;
	let view: EditorView | undefined;
	let loadedKey = '';

	// Colours are CSS variables, so light/dark switch without reconfiguring.
	const theme = EditorView.theme({
		'&': { height: '100%', fontSize: '14px', color: 'var(--foreground)', backgroundColor: 'var(--card)' },
		'.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.65' },
		'.cm-content': { padding: '16px 0', caretColor: 'var(--primary)' },
		'.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--primary)' },
		'&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
			backgroundColor: 'color-mix(in srgb, var(--primary) 22%, transparent) !important'
		},
		'.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--accent) 45%, transparent)' },
		'.cm-gutters': {
			backgroundColor: 'var(--card)',
			color: 'var(--muted-foreground)',
			border: 'none',
			borderRight: '1px solid var(--border)'
		},
		'.cm-activeLineGutter': { backgroundColor: 'var(--accent)', color: 'var(--foreground)' },
		'&.cm-focused': { outline: 'none' },
		'.cm-matchingBracket': { backgroundColor: 'var(--accent)', outline: '1px solid var(--border)' },
		'.cm-panels': { backgroundColor: 'var(--muted)', color: 'var(--foreground)' },
		'.cm-tooltip': { backgroundColor: 'var(--popover)', border: '1px solid var(--border)' },
		'.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-sans)', maxHeight: '16em' },
		'.cm-tooltip-autocomplete > ul > li': { color: 'var(--popover-foreground)', padding: '2px 8px' },
		'.cm-tooltip-autocomplete > ul > li[aria-selected]': {
			backgroundColor: 'var(--accent)',
			color: 'var(--foreground)'
		},
		'.cm-completionIcon-emoji': { display: 'none' },
		// ⌘F inside the editor: CodeMirror's search panel, in the app's look.
		'.cm-panels-bottom': { borderTop: '1px solid var(--border)' },
		'.cm-panel.cm-search': { padding: '8px 12px', fontFamily: 'var(--font-sans)', fontSize: '12px' },
		'.cm-panel.cm-search label': { color: 'var(--muted-foreground)' },
		'.cm-textfield': {
			border: '1px solid var(--border)',
			borderRadius: 'var(--radius)',
			backgroundColor: 'var(--card)',
			color: 'var(--foreground)',
			padding: '3px 8px'
		},
		'.cm-textfield:focus': { outline: '2px solid color-mix(in srgb, var(--ring) 50%, transparent)' },
		'.cm-button': {
			backgroundImage: 'none',
			backgroundColor: 'var(--secondary)',
			border: '1px solid var(--border)',
			borderRadius: 'var(--radius)',
			color: 'var(--foreground)',
			padding: '3px 10px'
		},
		'.cm-button:hover': { backgroundColor: 'var(--accent)' },
		'.cm-panel.cm-search [name=close]': { color: 'var(--muted-foreground)', fontSize: '16px' },
		'.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--tertiary) 30%, transparent)' },
		'.cm-searchMatch.cm-searchMatch-selected': {
			backgroundColor: 'var(--tertiary)',
			color: 'var(--card)'
		}
	});

	const highlight = HighlightStyle.define([
		{ tag: tags.heading1, color: 'var(--heading)', fontWeight: '700', fontSize: '1.15em' },
		{ tag: tags.heading2, color: 'var(--heading)', fontWeight: '700', fontSize: '1.08em' },
		{ tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6], color: 'var(--heading)', fontWeight: '600' },
		{ tag: tags.strong, fontWeight: '700', color: 'var(--heading)' },
		{ tag: tags.emphasis, fontStyle: 'italic' },
		{ tag: tags.strikethrough, textDecoration: 'line-through' },
		{ tag: [tags.link, tags.url], color: 'var(--link)' },
		{ tag: tags.monospace, color: 'var(--code-fg)' },
		{ tag: [tags.quote], color: 'var(--nested)' },
		{ tag: [tags.processingInstruction, tags.meta, tags.contentSeparator, tags.list], color: 'var(--muted-foreground)' },
		{ tag: [tags.keyword, tags.operatorKeyword], color: 'var(--primary)', fontWeight: '500' },
		{ tag: [tags.string, tags.special(tags.string)], color: 'var(--tertiary)' },
		{ tag: [tags.number, tags.bool, tags.atom], color: 'var(--nested)' },
		{ tag: tags.comment, color: 'var(--muted-foreground)', fontStyle: 'italic' },
		{ tag: [tags.function(tags.variableName), tags.typeName, tags.className], color: 'var(--link)' },
		{ tag: [tags.propertyName, tags.attributeName], color: 'var(--code-fg)' }
	]);

	const wikiSource = wikiCompletions({
		files: () => notes.files,
		index: () => notes.index,
		current: () => path,
		headings: async (p) =>
			renderMarkdown(await notes.read(p), { path: p, index: notes.index, assetUrl: () => '' }).headings.map(
				(h) => h.text
			)
	});

	/** Save image files and insert their links at `pos` (or the selection). */
	async function insertImages(view: EditorView, files: File[], pos?: number) {
		try {
			const links: string[] = [];
			for (const f of files) links.push(await saveAttachment(f, path));
			const text = links.join('\n');
			const at = pos ?? view.state.selection.main.from;
			const to = pos === undefined ? view.state.selection.main.to : at;
			view.dispatch({
				changes: { from: at, to, insert: text },
				selection: { anchor: at + text.length },
				userEvent: 'input.paste'
			});
			toast.success(t('editor.imageSaved', { n: String(files.length) }));
		} catch (err) {
			toast.error(errorText(err));
		}
	}

	const pasteAndDrop = EditorView.domEventHandlers({
		paste(e, view) {
			const files = [...(e.clipboardData?.files ?? [])].filter(isImage);
			if (files.length) {
				e.preventDefault();
				insertImages(view, files);
				return true;
			}
			const tr = linkOnPaste(view.state, e.clipboardData?.getData('text/plain') ?? '');
			if (!tr) return false;
			e.preventDefault();
			view.dispatch(tr, { userEvent: 'input.paste' });
			return true;
		},
		drop(e, view) {
			const all = [...(e.dataTransfer?.files ?? [])];
			// A .md from another app is added as a note (in the folder selected in the
			// tree), not pasted into this one; other non-image files are ignored.
			if (all.length && !all.some(isImage)) {
				e.preventDefault();
				if (all.some(isMarkdownFile)) importMarkdown(all, notes.treeDir);
				return true;
			}
			const files = all.filter(isImage);
			if (!files.length) return false;
			e.preventDefault();
			const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? undefined;
			insertImages(view, files, pos);
			return true;
		}
	});

	// The webview's own spell checker (the operating system's, with its languages).
	const spelling = new Compartment();
	const spellAttrs = (on: boolean) =>
		EditorView.contentAttributes.of({ spellcheck: on ? 'true' : 'false', autocorrect: 'off', autocapitalize: 'off' });

	function makeState(doc: string) {
		return EditorState.create({
			doc,
			extensions: [
				basicSetup,
				markdown({ codeLanguages: languages }),
				EditorView.lineWrapping,
				theme,
				syntaxHighlighting(highlight),
				EditorState.languageData.of(() => [
					{ autocomplete: emojiCompletions },
					{ autocomplete: wikiSource }
				]),
				Prec.high(keymap.of(formatKeymap)),
				pasteAndDrop,
				spelling.of(spellAttrs(settings.spellcheck)),
				EditorView.updateListener.of((u) => {
					if (u.docChanged) onChange(u.state.doc.toString());
				})
			]
		});
	}

	// ---------- scroll sync with the preview ----------
	/** Set while we scroll programmatically, so it isn't reported back. */
	let syncing = false;

	/** Top padding of the content (see `.cm-content` in the theme). */
	const PAD = 16;

	function topLine(v: EditorView): number {
		const y = Math.max(0, v.scrollDOM.scrollTop - PAD);
		const block = v.lineBlockAtHeight(y);
		const line = v.state.doc.lineAt(block.from).number;
		return line + (block.height ? Math.min(1, (y - block.top) / block.height) : 0);
	}

	/** Scroll so that (fractional, 1-based) `line` is at the top. */
	export function scrollToLine(line: number) {
		if (!view) return;
		const doc = view.state.doc;
		const n = Math.min(Math.max(1, Math.floor(line)), doc.lines);
		const block = view.lineBlockAt(doc.line(n).from);
		const top = block.top + (line - n) * block.height + (line > 1 ? PAD : 0);
		if (Math.abs(view.scrollDOM.scrollTop - top) < 2) return;
		syncing = true;
		view.scrollDOM.scrollTop = top;
		requestAnimationFrame(() => (syncing = false));
	}

	/** Insert `block` as its own paragraph at the cursor (or at the end of the note). */
	export function insert(block: string, atEnd = false) {
		if (!view) return;
		view.dispatch(insertBlock(view.state, block, atEnd ? view.state.doc.length : undefined), {
			userEvent: 'input'
		});
		view.focus();
	}

	onMount(() => {
		loadedKey = docKey;
		view = new EditorView({ state: makeState(value), parent: host });
		view.focus();
		const onScroll = () => {
			if (!syncing && view) onScrollLine?.(topLine(view));
		};
		view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
		return () => {
			view?.scrollDOM.removeEventListener('scroll', onScroll);
			view?.destroy();
		};
	});

	$effect(() => {
		const on = settings.spellcheck;
		view?.dispatch({ effects: spelling.reconfigure(spellAttrs(on)) });
	});

	// A different note was opened: replace the document (fresh undo history).
	$effect(() => {
		const key = docKey;
		if (view && key !== loadedKey) {
			loadedKey = key;
			view.setState(makeState(value));
		}
	});

</script>

<div bind:this={host} class="h-full overflow-hidden"></div>
