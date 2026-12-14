// The built-in manual (⌘/): every shortcut and feature, grouped. Keys are
// written with "Mod" (⌘ on macOS, Ctrl elsewhere) so one list fits both.
import type { Key } from '$lib/i18n.svelte';

export interface HelpItem {
	/** i18n key of the description. */
	text: Key;
	/** Key combinations, e.g. ['Mod+K', 'Mod+P']; alternatives are shown side by side. */
	keys?: string[];
	/** Markdown syntax to show instead of keys. */
	code?: string;
}

export interface HelpSection {
	title: Key;
	items: HelpItem[];
}

export const HELP: HelpSection[] = [
	{
		title: 'help.navigate',
		items: [
			{ text: 'help.search', keys: ['Mod+K', 'Mod+P'] },
			{ text: 'help.searchPhrase' },
			{ text: 'help.searchScope', keys: ['Tab', 'Shift+Tab'] },
			{ text: 'help.commands', keys: ['Shift+Mod+P'] },
			{ text: 'help.linkClick' },
			{ text: 'help.linkHere', keys: ['Mod+Click'] },
			{ text: 'help.hover' },
			{ text: 'help.newTab', keys: ['Mod+T'] },
			{ text: 'help.cycleTabs', keys: ['Ctrl+Tab', 'Shift+Ctrl+Tab'] },
			{ text: 'help.closeTab', keys: ['MiddleClick'] },
			{ text: 'help.back', keys: ['Mod+[', 'Alt+←'] },
			{ text: 'help.forward', keys: ['Mod+]', 'Alt+→'] },
			{ text: 'help.graph', keys: ['Mod+G'] },
			{ text: 'help.breadcrumb' },
			{ text: 'help.sidebar', keys: ['Mod+\\'] },
			{ text: 'help.help', keys: ['Mod+/'] }
		]
	},
	{
		title: 'help.read',
		items: [
			{ text: 'help.find', keys: ['Mod+F'] },
			{ text: 'help.toggleEdit', keys: ['Mod+E'] },
			{ text: 'help.toc' },
			{ text: 'help.folds' },
			{ text: 'help.properties' },
			{ text: 'help.zoom', keys: ['Mod+−', 'Mod+=', 'Mod+0'] },
			{ text: 'help.width' }
		]
	},
	{
		title: 'help.write',
		items: [
			{ text: 'help.newNote', keys: ['Mod+N'] },
			{ text: 'help.save', keys: ['Mod+S'] },
			{ text: 'help.bold', keys: ['Mod+B'] },
			{ text: 'help.italic', keys: ['Mod+I'] },
			{ text: 'help.underline', keys: ['Mod+U'] },
			{ text: 'help.strike', keys: ['Shift+Mod+X'] },
			{ text: 'help.inlineCode', keys: ['Shift+Mod+C'] },
			{ text: 'help.wikiComplete', code: '[[' },
			{ text: 'help.emoji', code: ':ro' },
			{ text: 'help.pasteLink' },
			{ text: 'help.images' },
			{ text: 'help.dragLink' },
			{ text: 'help.editorFind', keys: ['Mod+F'] },
			{ text: 'help.undo', keys: ['Mod+Z', 'Shift+Mod+Z'] },
			{ text: 'help.scrollSync' },
			{ text: 'help.readerWindow' },
			{ text: 'help.spellcheck' },
			{ text: 'help.remoteImages' }
		]
	},
	{
		title: 'help.syntax',
		items: [
			{ text: 'help.sLink', code: '[[Note]]' },
			{ text: 'help.sLabel', code: '[[Note|text]]' },
			{ text: 'help.sHeading', code: '[[Note#Heading]]' },
			{ text: 'help.sEmbed', code: '![[Note]]' },
			{ text: 'help.sImage', code: '![[image.png]]' },
			{ text: 'help.sCallout', code: '> [!NOTE]' },
			{ text: 'help.sTask', code: '- [ ] task' },
			{ text: 'help.sMermaid', code: '```mermaid' },
			{ text: 'help.diagramTemplates', keys: ['Shift+Mod+P'] },
			{ text: 'help.sFrontmatter', code: '---\ntags: [a, b]\n---' },
			{ text: 'help.sFootnote', code: 'text[^1]' }
		]
	},
	{
		title: 'help.organize',
		items: [
			{ text: 'help.contextMenu', keys: ['RightClick'] },
			{ text: 'help.rename' },
			{ text: 'help.move' },
			{ text: 'help.newFolder' },
			{ text: 'help.newInFolder' },
			{ text: 'help.importDrop' },
			{ text: 'help.delete' }
		]
	},
	{
		title: 'help.sync',
		items: [
			{ text: 'help.syncNow', keys: ['Shift+Mod+S'] },
			{ text: 'help.autoSync' },
			{ text: 'help.openSync' },
			{ text: 'help.firstUpload' },
			{ text: 'help.conflicts' },
			{ text: 'help.updates' }
		]
	}
];

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const MAC: Record<string, string> = { Mod: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃' };
const OTHER: Record<string, string> = { Mod: 'Ctrl', Shift: 'Shift', Alt: 'Alt', Ctrl: 'Ctrl' };

/** "Shift+Mod+P" → ["⇧", "⌘", "P"] on macOS, ["Shift", "Ctrl", "P"] elsewhere. */
export function keyParts(combo: string, mac = isMac): string[] {
	const names = mac ? MAC : OTHER;
	return combo.split(/\+(?=.)/).map((k) => names[k] ?? k);
}
