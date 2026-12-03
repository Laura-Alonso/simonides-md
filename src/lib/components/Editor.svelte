<script lang="ts">
	// Raw Markdown editor (CodeMirror 6). The parent owns the text.
	import { onMount } from 'svelte';
	import { EditorView, basicSetup } from 'codemirror';
	import { EditorState } from '@codemirror/state';
	import { markdown } from '@codemirror/lang-markdown';
	import { languages } from '@codemirror/language-data';
	import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
	import { tags } from '@lezer/highlight';
	import { emojiCompletions } from '$lib/editor/emoji';

	let {
		value,
		docKey,
		onChange
	}: { value: string; docKey: string; onChange: (text: string) => void } = $props();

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

	function makeState(doc: string) {
		return EditorState.create({
			doc,
			extensions: [
				basicSetup,
				markdown({ codeLanguages: languages }),
				EditorView.lineWrapping,
				theme,
				syntaxHighlighting(highlight),
				EditorState.languageData.of(() => [{ autocomplete: emojiCompletions }]),
				EditorView.updateListener.of((u) => {
					if (u.docChanged) onChange(u.state.doc.toString());
				})
			]
		});
	}

	onMount(() => {
		loadedKey = docKey;
		view = new EditorView({ state: makeState(value), parent: host });
		view.focus();
		return () => view?.destroy();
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
