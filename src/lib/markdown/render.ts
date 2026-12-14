// The one Markdown renderer, used by read mode, the editor preview and hover previews.
import MarkdownItCtor, {
	type MarkdownIt,
	type StateCore,
	type StateInline,
	type Token,
	type Renderer,
	type RendererRule,
	type MarkdownItOptions
} from 'markdown-it';
import footnote from 'markdown-it-footnote';
import taskLists from 'markdown-it-task-lists';
import { full as emoji } from 'markdown-it-emoji';
import hljs from 'highlight.js/lib/common';
import DOMPurify from 'dompurify';
import { LinkIndex, dirname, joinPath, sameSlug, slugify } from './links';
import { t, type Key } from '$lib/i18n.svelte';
import { parseFrontmatter } from './frontmatter';

export interface Heading {
	level: number;
	text: string;
	id: string;
}

export interface RenderEnv {
	/** Vault-relative path of the note being rendered. */
	path: string;
	index: LinkIndex;
	/** Turns a vault-relative file path into a URL the webview can load. */
	assetUrl: (vaultPath: string) => string;
	headings: Heading[];
	/** Lines removed from the top (front matter), so `data-line` matches the editor. */
	lineOffset?: number;
	/** Per-render secret that marks the links and embeds the app itself made
	 *  (see `CONTROL_ATTRS`), so raw HTML in a note can't imitate them. */
	nonce?: string;
}

/** Attributes MarkdownView acts on (open, preview, embed, create a note…).
 *  Only elements made by this renderer may keep them. */
const CONTROL_ATTRS = ['data-note', 'data-missing', 'data-external', 'data-heading', 'data-embed'];
const MARK = 'data-sm-mark';
const mark = (env: RenderEnv) => ` ${MARK}="${env.nonce ?? ''}"`;

const esc = (s: string) =>
	s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Typed wrapper: our renderer rules always receive a RenderEnv. */
type Rule = (
	tokens: Token[],
	idx: number,
	opts: Required<MarkdownItOptions>,
	env: RenderEnv,
	self: Renderer
) => string;
const rule = (fn: Rule): RendererRule => fn as unknown as RendererRule;

interface WikiMeta {
	target: string;
	heading: string | null;
	label: string | null;
}

const isExternal = (href: string) => /^[a-z][a-z0-9+.-]*:/i.test(href);

/** `![[x]]` with a file extension other than .md embeds that file (an image); otherwise a note. */
const isNoteEmbed = (target: string) => !/\.[a-z0-9]{1,5}$/i.test(target) || /\.md$/i.test(target);

function resolveAsset(src: string, env: RenderEnv): string {
	if (isExternal(src) || src.startsWith('#')) return src;
	let decoded = src;
	try {
		decoded = decodeURI(src);
	} catch {
		/* keep as written */
	}
	const rel = decoded.startsWith('/') ? joinPath('', decoded) : joinPath(dirname(env.path), decoded);
	return rel === null ? '' : env.assetUrl(rel);
}

// ---------- [[wiki links]] and ![[embeds]] ----------

function wikiLinks(md: MarkdownIt) {
	md.inline.ruler.before('link', 'wikilink', (state: StateInline, silent: boolean) => {
		const { src, pos } = state;
		const embed = src.charCodeAt(pos) === 0x21; /* ! */
		const start = embed ? pos + 1 : pos;
		if (src.charCodeAt(start) !== 0x5b || src.charCodeAt(start + 1) !== 0x5b) return false;
		const end = src.indexOf(']]', start + 2);
		if (end < 0) return false;
		const inner = src.slice(start + 2, end);
		if (!inner.trim() || /[\n[\]]/.test(inner)) return false;
		if (!silent) {
			const bar = inner.indexOf('|');
			const targetPart = bar < 0 ? inner : inner.slice(0, bar);
			const label = bar < 0 ? null : inner.slice(bar + 1).trim();
			const hash = targetPart.indexOf('#');
			const target = (hash < 0 ? targetPart : targetPart.slice(0, hash)).trim();
			const heading = hash < 0 ? null : targetPart.slice(hash + 1).trim();
			const token = state.push(embed ? 'wikiembed' : 'wikilink', '', 0);
			token.meta = { target, heading, label: label || (target ? targetPart.trim() : heading) };
		}
		state.pos = end + 2;
		return true;
	});

	md.renderer.rules.wikilink = rule((tokens, idx, _o, env) => {
		const { target, heading, label } = tokens[idx].meta as unknown as WikiMeta;
		const resolved = target ? env.index.resolveWiki(target, env.path) : env.path;
		const headingAttr = heading ? ` data-heading="${esc(slugify(heading))}"` : '';
		if (!resolved) {
			return `<a href="#" class="wikilink missing"${mark(env)} data-missing="${esc(target)}" title="${esc(t('note.missing'))}">${esc(label ?? target)}</a>`;
		}
		return `<a href="#" class="wikilink"${mark(env)} data-note="${esc(resolved)}"${headingAttr}>${esc(label ?? target)}</a>`;
	});

	// ![[image.png]]: resolved next to the note first, then from the vault root.
	// ![[Note]] / ![[Note#Heading]]: a box that MarkdownView fills with that note (or section).
	md.renderer.rules.wikiembed = rule((tokens, idx, _o, env) => {
		const { target, heading, label } = tokens[idx].meta as unknown as WikiMeta;
		if (isNoteEmbed(target)) {
			const resolved = target ? env.index.resolveWiki(target, env.path) : null;
			if (!resolved) {
				return `<a href="#" class="wikilink missing"${mark(env)} data-missing="${esc(target)}" title="${esc(t('note.missing'))}">${esc(label ?? target)}</a>`;
			}
			const headingAttr = heading ? ` data-heading="${esc(slugify(heading))}"` : '';
			return (
				`<span class="embed"${mark(env)} data-embed="${esc(resolved)}"${headingAttr}>` +
				`<span class="embed-title"><a href="#" class="wikilink"${mark(env)} data-note="${esc(resolved)}"${headingAttr}>${esc(label ?? target)}</a></span>` +
				`<span class="embed-body"></span></span>`
			);
		}
		const src = resolveAsset(target, env);
		return `<img src="${esc(src)}" alt="${esc(label ?? target)}">`;
	});
}

// ---------- heading ids + table of contents ----------

function headingIds(md: MarkdownIt) {
	md.core.ruler.push('heading_ids', (state: StateCore) => {
		const env = state.env as unknown as RenderEnv;
		const seen = new Map<string, number>();
		state.tokens.forEach((tok, i) => {
			if (tok.type !== 'heading_open') return;
			const inline = state.tokens[i + 1];
			const text = (inline.children ?? [])
				.filter((c) => c.type === 'text' || c.type === 'code_inline' || c.type === 'emoji')
				.map((c) => c.content)
				.join('');
			const base = slugify(text) || 'section';
			const n = seen.get(base) ?? 0;
			seen.set(base, n + 1);
			const id = n ? `${base}-${n}` : base;
			tok.attrSet('id', id);
			env.headings?.push({ level: Number(tok.tag.slice(1)), text, id });
		});
	});
}

// ---------- > [!NOTE] callouts ----------

const CALLOUTS = ['note', 'tip', 'important', 'warning', 'caution', 'info', 'danger', 'example', 'quote'];

function callouts(md: MarkdownIt) {
	md.core.ruler.before('inline', 'callouts', (state: StateCore) => {
		const tokens = state.tokens;
		for (let i = 0; i < tokens.length - 2; i++) {
			if (tokens[i].type !== 'blockquote_open' || tokens[i + 1].type !== 'paragraph_open') continue;
			const inline = tokens[i + 2];
			const m = /^\[!(\w+)\][+-]?[ \t]*(.*)(?:\n|$)/.exec(inline.content);
			if (!m) continue;
			const kind = m[1].toLowerCase();
			const known = CALLOUTS.includes(kind);
			const title = m[2].trim() || (known ? t(`callout.${kind}` as Key) : m[1]);
			tokens[i].attrJoin('class', `callout callout-${known ? kind : 'note'}`);
			inline.content = inline.content.slice(m[0].length);
			const titleTok = new state.Token('html_block', '', 0);
			// Custom titles are Markdown too (emoji, **bold**, `code`, [[links]]).
			titleTok.content = `<div class="callout-title">${md.renderInline(title, state.env)}</div>\n`;
			tokens.splice(i + 1, 0, titleTok);
		}
	});
}

// ---------- links, images, mermaid ----------

function vaultLinks(md: MarkdownIt) {
	const defaultLinkOpen: RendererRule =
		md.renderer.rules.link_open ?? ((tokens, idx, opts, _env, self) => self.renderToken(tokens, idx, opts));
	md.renderer.rules.link_open = rule((tokens, idx, opts, env, self) => {
		const tok = tokens[idx];
		const href = String(tok.attrGet('href') ?? '');
		tok.attrSet(MARK, env.nonce ?? '');
		if (isExternal(href)) {
			tok.attrSet('data-external', href);
		} else if (href.startsWith('#')) {
			tok.attrSet('data-heading', slugify(decodeURIComponent(href.slice(1))));
			tok.attrSet('href', '#');
		} else {
			const [file, frag] = href.split('#');
			const resolved = file ? env.index.resolveRelative(file, env.path) : env.path;
			if (resolved) tok.attrSet('data-note', resolved);
			else tok.attrSet('class', 'missing');
			if (frag) tok.attrSet('data-heading', slugify(decodeURIComponent(frag)));
			tok.attrSet('href', '#');
		}
		return defaultLinkOpen(tokens, idx, opts, env as never, self);
	});

	const defaultImage = md.renderer.rules.image!;
	md.renderer.rules.image = rule((tokens, idx, opts, env, self) => {
		const tok = tokens[idx];
		tok.attrSet('src', resolveAsset(String(tok.attrGet('src') ?? ''), env));
		return defaultImage(tokens, idx, opts, env as never, self);
	});

	const defaultFence = md.renderer.rules.fence!;
	md.renderer.rules.fence = rule((tokens, idx, opts, env, self) => {
		const tok = tokens[idx];
		const lang = tok.info.trim().split(/\s+/)[0];
		const line = tok.attrGet('data-line') as string | null;
		if (lang.toLowerCase() === 'mermaid') {
			return fold('diagram', t('fold.diagram'), `<pre class="mermaid">${esc(tok.content)}</pre>`, line);
		}
		return fold('code', lang || t('fold.code'), defaultFence(tokens, idx, opts, env as never, self), line);
	});
}

// ---------- source lines (editor ↔ preview scroll sync) ----------

const LINE_TOKENS = new Set([
	'paragraph_open',
	'heading_open',
	'list_item_open',
	'blockquote_open',
	'table_open',
	'tr_open',
	'fence',
	'code_block',
	'hr',
	'html_block'
]);

/** Marks each block with `data-line`, the 1-based line where it starts in the note. */
function sourceLines(md: MarkdownIt) {
	md.core.ruler.push('source_lines', (state: StateCore) => {
		const offset = (state.env as unknown as RenderEnv).lineOffset ?? 0;
		for (const tok of state.tokens) {
			if (tok.map && LINE_TOKENS.has(tok.type)) tok.attrSet('data-line', String(tok.map[0] + 1 + offset));
		}
	});
}

// ---------- collapsible code blocks, diagrams and images ----------

/** Wraps a block in an open <details> so the reader can fold it away. */
function fold(kind: 'code' | 'diagram' | 'image', label: string, inner: string, line?: string | null): string {
	const at = line ? ` data-line="${esc(line)}"` : '';
	return `<details class="fold fold-${kind}" open${at}><summary>${esc(label)}</summary>${inner}</details>\n`;
}

/** A paragraph holding only images (the usual `![alt](img.png)` line) becomes a fold;
 *  images inside running text stay as they are. */
function imageFolds(md: MarkdownIt) {
	md.core.ruler.push('image_folds', (state: StateCore) => {
		const tokens = state.tokens;
		for (let i = 0; i + 2 < tokens.length; i++) {
			const open = tokens[i];
			if (open.type !== 'paragraph_open' || open.hidden) continue;
			const parts = (tokens[i + 1].children ?? []).filter(
				(c) => !(c.type === 'softbreak' || c.type === 'hardbreak' || (c.type === 'text' && !c.content.trim()))
			);
			const isNote = (c: Token) =>
				c.type === 'wikiembed' && isNoteEmbed((c.meta as unknown as WikiMeta).target);
			if (parts.length && parts.every(isNote)) {
				// A note embed on its own line is a block, not a paragraph.
				open.hidden = true;
				tokens[i + 2].hidden = true;
				continue;
			}
			if (!parts.length || !parts.every((c) => c.type === 'image' || (c.type === 'wikiembed' && !isNote(c)))) continue;
			const first = parts[0];
			const alt =
				first.type === 'image'
					? first.content
					: ((first.meta as unknown as WikiMeta).label ?? '');
			const [before, after] = fold('image', alt.trim() || t('fold.image'), '\u0000', open.attrGet('data-line') as string | null).split('\u0000');
			const start = new state.Token('html_block', '', 0);
			start.content = before;
			const end = new state.Token('html_block', '', 0);
			end.content = after;
			tokens[i] = start;
			tokens[i + 2] = end;
		}
	});
}

const md: MarkdownIt = new MarkdownItCtor({
	html: true,
	linkify: true,
	typographer: true,
	highlight(code, lang) {
		const language = lang && hljs.getLanguage(lang) ? lang : null;
		try {
			const out = language
				? hljs.highlight(code, { language, ignoreIllegals: true }).value
				: esc(code);
			return `<pre class="hljs"><code>${out}</code></pre>`;
		} catch {
			return '';
		}
	}
})
	.use(footnote)
	.use(taskLists, { label: true })
	.use(emoji, { shortcuts: {} }) // GitHub :shortcodes: only, no :) → 😃
	.use(wikiLinks)
	.use(callouts)
	.use(headingIds)
	.use(vaultLinks)
	.use(sourceLines)
	.use(imageFolds);

// Allow the Tauri asset protocol (asset://, http://asset.localhost) for local images.
const ALLOWED_URI =
	/^(?:(?:(?:f|ht)tps?|mailto|tel|asset):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i;

/** A URL that would load something from the internet (not the vault). */
export function isRemoteUrl(url: string): boolean {
	const u = url.trim();
	if (u.startsWith('//')) return true;
	const m = /^([a-z][a-z0-9+.-]*):/i.exec(u);
	if (!m) return false;
	const scheme = m[1].toLowerCase();
	if (scheme === 'http' || scheme === 'https') {
		try {
			return new URL(u).hostname !== 'asset.localhost'; // Tauri's local files on Windows
		} catch {
			return true;
		}
	}
	return scheme === 'ftp' || scheme === 'ftps';
}

const REMOTE_CSS = /url\(\s*['"]?\s*(?:https?:|ftps?:|\/\/)|@import/i;

/** What the sanitizer hooks need for the render in progress (sanitize is synchronous). */
const sanitizing = { nonce: '', remote: true, blocked: 0 };

// (No DOM, e.g. tests of modules that only import this one: nothing to sanitize.)
if (DOMPurify.isSupported) installHooks();

function installHooks() {
	DOMPurify.addHook('uponSanitizeElement', (node, data) => {
		// <style> in a note must not fetch from the internet either.
		if (!sanitizing.remote && data.tagName === 'style' && REMOTE_CSS.test(node.textContent ?? '')) {
			node.textContent = '';
			sanitizing.blocked++;
		}
	});

	DOMPurify.addHook('afterSanitizeAttributes', (node) => {
		if (!(node instanceof Element)) return;
		// Control attributes survive only on elements carrying this render's mark.
		const ours = !!sanitizing.nonce && node.getAttribute(MARK) === sanitizing.nonce;
		node.removeAttribute(MARK);
		if (!ours) for (const a of CONTROL_ATTRS) node.removeAttribute(a);

		if (sanitizing.remote) return;
		let blocked = false;
		for (const a of ['src', 'poster', 'background', 'href', 'xlink:href']) {
			const v = node.getAttribute(a);
			// Links (<a href>) are clicked, not loaded.
			if (v === null || (a === 'href' && node.tagName.toLowerCase() === 'a')) continue;
			if (isRemoteUrl(v)) {
				node.removeAttribute(a);
				blocked = true;
			}
		}
		const srcset = node.getAttribute('srcset');
		if (srcset && srcset.split(',').some((c) => isRemoteUrl(c.trim().split(/\s+/)[0] ?? ''))) {
			node.removeAttribute('srcset');
			blocked = true;
		}
		if (REMOTE_CSS.test(node.getAttribute('style') ?? '')) {
			node.removeAttribute('style');
			blocked = true;
		}
		if (blocked) {
			node.classList.add('remote-blocked');
			sanitizing.blocked++;
		}
	});
}

function nonce(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function renderMarkdown(
	source: string,
	env: Omit<RenderEnv, 'headings' | 'nonce'>,
	opts: { properties?: boolean; remoteImages?: boolean } = {}
): { html: string; headings: Heading[]; blocked: number } {
	const body = stripFrontmatter(source);
	const lineOffset = lineCount(source.slice(0, source.length - body.length));
	const fullEnv: RenderEnv = { ...env, headings: [], lineOffset, nonce: nonce() };
	const props = opts.properties === false ? '' : renderProperties(source, fullEnv);
	const raw = props + md.render(body, fullEnv as never);
	sanitizing.nonce = fullEnv.nonce!;
	sanitizing.remote = opts.remoteImages ?? false;
	sanitizing.blocked = 0;
	try {
		const html = DOMPurify.sanitize(raw, { ALLOWED_URI_REGEXP: ALLOWED_URI });
		return { html, headings: fullEnv.headings, blocked: sanitizing.blocked };
	} finally {
		sanitizing.nonce = '';
	}
}

/** Front matter as a folded table of properties; values are inline Markdown (so [[links]] work). */
function renderProperties(source: string, env: RenderEnv): string {
	const props = parseFrontmatter(source);
	if (!props.length) return '';
	const cell = (v: string) => md.renderInline(v, env as never);
	const rows = props
		.map(({ key, value }) => {
			const html = Array.isArray(value)
				? value.map((v) => `<span class="prop-item">${cell(v)}</span>`).join('')
				: cell(value).replaceAll('\n', '<br>');
			return `<tr><th>${esc(key)}</th><td>${html}</td></tr>`;
		})
		.join('');
	return (
		`<details class="properties" data-line="1"><summary>${esc(t('note.properties'))}` +
		`<span class="prop-count">${props.length}</span></summary><table>${rows}</table></details>\n`
	);
}

/**
 * The part of a note under the heading whose id is `slug`, down to the next
 * heading of the same or a higher level (the whole note if not found).
 */
export function sectionOf(source: string, slug: string): string {
	const lines = stripFrontmatter(source).split('\n');
	let start = -1;
	let level = 0;
	let fence = false;
	for (let i = 0; i < lines.length; i++) {
		if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence;
		if (fence) continue;
		const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(lines[i]);
		if (!m) continue;
		if (start < 0) {
			// `:wrench:` shortcodes become an emoji, which slugify drops anyway.
			if (sameSlug(slugify(m[2].replace(/:[\w+-]+:/g, '🙂')), slug)) {
				start = i;
				level = m[1].length;
			}
		} else if (m[1].length <= level) {
			return lines.slice(start, i).join('\n');
		}
	}
	return start < 0 ? source : lines.slice(start).join('\n');
}

const lineCount = (s: string) => (s.match(/\n/g) ?? []).length;

/** YAML front matter (`---` … `---` at the top) is metadata, not content. */
export function stripFrontmatter(source: string): string {
	return source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
}

/** First part of a note, cut at a paragraph boundary, for hover previews. */
export function previewSource(source: string, max = 1500): string {
	const body = stripFrontmatter(source);
	if (body.length <= max) return body;
	const cut = body.lastIndexOf('\n\n', max);
	return body.slice(0, cut > 200 ? cut : max) + '\n\n…';
}

/** Notes a note links to (wiki links and relative .md links), using the same
 *  parser and resolution as the renderer. `missing` are new-note paths for
 *  unresolved [[links]]. */
export function extractLinks(
	source: string,
	path: string,
	index: LinkIndex
): { links: string[]; missing: string[] } {
	const env: RenderEnv = { path, index, assetUrl: () => '', headings: [] };
	const tokens = md.parse(stripFrontmatter(source), env as never);
	const links = new Set<string>();
	const missing = new Set<string>();
	const visit = (list: Token[]) => {
		for (const tok of list) {
			if (tok.children) visit(tok.children);
			if (tok.type === 'wikilink') {
				const { target } = tok.meta as unknown as WikiMeta;
				if (!target) continue;
				const resolved = index.resolveWiki(target, path);
				if (resolved) links.add(resolved);
				else missing.add(index.newNotePath(target, path) ?? target);
			} else if (tok.type === 'link_open') {
				const href = String(tok.attrGet('href') ?? '');
				if (!href || isExternal(href) || href.startsWith('#')) continue;
				const resolved = index.resolveRelative(href.split('#')[0], path);
				if (resolved) links.add(resolved);
			}
		}
	};
	visit(tokens);
	links.delete(path);
	return { links: [...links], missing: [...missing] };
}
