// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './render';
import { LinkIndex } from './links';
import { DIAGRAMS, diagramTemplate } from '$lib/editor/diagrams';

const index = new LinkIndex(['README.md', 'topics/Alpha.md', 'topics/deep/Beta.md', 'other/Alpha.md']);
const env = (path = 'README.md') => ({ path, index, assetUrl: (p: string) => `asset://localhost/vault/${p}` });
const html = (src: string, path?: string) => renderMarkdown(src, env(path)).html;

describe('renderMarkdown', () => {
	it('resolves wiki links, labels and headings', () => {
		const out = html('See [[Beta]], [[Beta|the beta]] and [[Beta#Some Part]].');
		expect(out).toContain('data-note="topics/deep/Beta.md"');
		expect(out).toContain('>the beta<');
		expect(out).toContain('data-heading="some-part"');
	});

	it('prefers a same-folder note when names collide', () => {
		expect(html('[[Alpha]]', 'other/x.md')).toContain('data-note="other/Alpha.md"');
		expect(html('[[Alpha]]', 'topics/x.md')).toContain('data-note="topics/Alpha.md"');
	});

	it('marks missing wiki links', () => {
		const out = html('[[Nope]]');
		expect(out).toContain('class="wikilink missing"');
		expect(out).toContain('data-missing="Nope"');
	});

	it('resolves relative markdown links and external links', () => {
		const out = html('[a](deep/Beta.md) [b](https://example.com)', 'topics/Alpha.md');
		expect(out).toContain('data-note="topics/deep/Beta.md"');
		expect(out).toContain('data-external="https://example.com"');
	});

	it('rewrites relative images to asset URLs and keeps them through sanitizing', () => {
		const out = html('![pic](img/a.png) ![[b.png]]', 'topics/Alpha.md');
		expect(out).toContain('src="asset://localhost/vault/topics/img/a.png"');
		expect(out).toContain('src="asset://localhost/vault/topics/b.png"');
	});

	it('renders callouts, mermaid, code, tasks and footnotes', () => {
		const out = html(
			'> [!WARNING] Careful\n> body\n\n```mermaid\ngraph TD; A-->B\n```\n\n```js\nconst x = 1;\n```\n\n- [x] done\n\nText[^1]\n\n[^1]: note'
		);
		expect(out).toContain('class="callout callout-warning"');
		expect(out).toContain('<div class="callout-title">Careful</div>');
		expect(out).not.toContain('[!WARNING]');
		expect(out).toContain('<pre class="mermaid">graph TD; A--&gt;B');
		expect(out).toContain('hljs-keyword');
		expect(out).toContain('task-list-item');
		expect(out).toContain('footnotes');
	});

	it('collects headings with unique ids and strips front matter', () => {
		const r = renderMarkdown('---\ntitle: x\n---\n# Intro\n## Intro\n## Café & más', env());
		expect(r.headings.map((h) => h.id)).toEqual(['intro', 'intro-1', 'café--más']); // same as GitHub
		expect(r.html).not.toContain('title: x');
	});

	it('sanitizes scripts', () => {
		expect(html('<script>alert(1)</script><img src=x onerror=alert(1)>')).not.toMatch(/script|onerror/);
	});
});

describe('extractLinks', () => {
	it('collects resolved and missing links, ignoring external and self links', async () => {
		const { extractLinks } = await import('./render');
		const r = extractLinks(
			'[[Beta]] [[Beta|again]] [a](Alpha.md) [x](https://e.com) [[Nope]] [[README]] `[[NotALink]]`',
			'topics/x.md',
			new LinkIndex(['README.md', 'topics/Alpha.md', 'topics/deep/Beta.md', 'topics/x.md'])
		);
		expect(r.links.sort()).toEqual(['README.md', 'topics/Alpha.md', 'topics/deep/Beta.md']);
		expect(r.missing).toEqual(['topics/Nope.md']);
	});

	it('makes code blocks, diagrams and image-only paragraphs collapsible', () => {
		const code = html('```ts\nconst a = 1;\n```');
		expect(code).toMatch(/<details class="fold fold-code" open="" data-line="1"><summary>ts<\/summary><pre class="hljs">/);
		expect(html('```mermaid\ngraph TD; A-->B\n```')).toContain('class="fold fold-diagram"');
		const img = html('![A cat](cat.png)');
		expect(img).toContain('class="fold fold-image"');
		expect(img).toContain('<summary>A cat</summary>');
		expect(img).not.toContain('<p>');
		// an image inside a sentence stays inline
		expect(html('Look: ![x](cat.png) here')).not.toContain('<details');
	});

	it('turns GitHub emoji shortcodes into emoji, but leaves smileys and code alone', () => {
		expect(html(':rocket: :warning: :+1:')).toContain('🚀 ⚠️ 👍');
		expect(html('ok :)')).toContain('ok :)');
		expect(html('`:rocket:`')).toContain('<code>:rocket:</code>');
	});

	it('renders Markdown in custom callout titles', () => {
		const out = html('> [!WARNING] Warning :warning: **now**\n> body');
		expect(out).toContain('<div class="callout-title">Warning ⚠️ <strong>now</strong></div>');
	});

	it('builds heading ids like GitHub, so emoji headings keep working anchors', () => {
		const out = html('## 2.9. 🔴 Imprescindible: elegir el `identifier` definitivo\n\n[ir](#29--imprescindible-elegir-el-identifier-definitivo)');
		expect(out).toContain('id="29--imprescindible-elegir-el-identifier-definitivo"');
		expect(out).toContain('data-heading="29--imprescindible-elegir-el-identifier-definitivo"');
	});
});

describe('source lines', () => {
	it('marks blocks with their line, counting front matter', async () => {
		const { renderMarkdown } = await import('./render');
		const { LinkIndex } = await import('./links');
		const { html } = renderMarkdown('---\ntitle: x\n---\n# Intro\n\ntext\n\n```js\nx\n```\n', {
			path: 'a.md',
			index: new LinkIndex(['a.md']),
			assetUrl: (p) => p
		});
		expect(html).toContain('<h1 id="intro" data-line="4">');
		expect(html).toContain('<p data-line="6">');
		expect(html).toMatch(/<details[^>]*data-line="8"/);
	});
});

describe('properties and embeds', () => {
	it('shows front matter as a folded table with working links', () => {
		const out = html('---\nrelated: [[Alpha]]\ntags: [x, y]\n---\nBody');
		expect(out).toContain('<details class="properties"');
		expect(out).toContain('<th>related</th>');
		expect(out).toContain('class="wikilink" data-note="other/Alpha.md"');
		expect(out).toContain('<span class="prop-item">x</span>');
		expect(renderMarkdown('---\na: 1\n---\nB', env(), { properties: false }).html).not.toContain('properties');
	});

	it('embeds notes as blocks and keeps images as images', () => {
		const out = html('![[Beta#Some Part]]');
		expect(out).toContain('class="embed" data-embed="topics/deep/Beta.md" data-heading="some-part"');
		expect(out).not.toContain('<p>');
		expect(html('![[pic.png]]')).toContain('<img');
		expect(html('![[Nowhere]]')).toContain('data-missing="Nowhere"');
	});
});

describe('sectionOf', () => {
	it('cuts a note at the next heading of the same level', async () => {
		const { sectionOf } = await import('./render');
		const src = '# A\nintro\n## Part one\ntext\n```\n# not a heading\n```\n### Sub\nmore\n## Part two\nend';
		expect(sectionOf(src, 'part-one')).toBe('## Part one\ntext\n```\n# not a heading\n```\n### Sub\nmore');
		expect(sectionOf(src, 'part-two')).toBe('## Part two\nend');
		expect(sectionOf(src, 'missing')).toBe(src);
	});
});

describe('emoji headings', () => {
	it('give the same anchor as GitHub, with shortcodes or the emoji itself', () => {
		expect(html('## :wrench: Skills')).toContain('id="-skills"');
		expect(html('## 🔧 Skills')).toContain('id="-skills"');
		expect(renderMarkdown('## :wrench: Skills', env()).headings[0].text).toBe('🔧 Skills');
		expect(html('[Ver más abajo](#-skills)')).toContain('data-heading="-skills"');
	});

	it('are found by sections and loose ids too', async () => {
		const { sectionOf } = await import('./render');
		const { sameSlug } = await import('./links');
		expect(sectionOf('# A\n## :wrench: Skills\nx\n## B', '-skills')).toBe('## :wrench: Skills\nx');
		expect(sectionOf('# A\n## :wrench: Skills\nx\n## B', 'skills')).toBe('## :wrench: Skills\nx');
		expect(sameSlug('-skills', 'skills')).toBe(true);
		expect(sameSlug('21--title', '21-title')).toBe(true);
		expect(sameSlug('skills', 'skill')).toBe(false);
	});
});

describe('diagram templates', () => {
	it('render as Mermaid diagrams in both languages', () => {
		for (const lang of ['en', 'es'] as const)
			for (const kind of DIAGRAMS) {
				const out = html(diagramTemplate(kind, lang));
				expect(out, `${lang} ${kind}`).toContain('<pre class="mermaid">');
			}
	});
});

describe('raw HTML cannot imitate app controls', () => {
	it('strips control attributes from author HTML', () => {
		const out = html(
			'<a href="#" data-note="../../.ssh/id_rsa.md" data-heading="x">a</a>\n\n' +
				'<span class="embed" data-embed="secret.md"><span class="embed-body"></span></span>\n\n' +
				'<a data-external="file:///etc/passwd">b</a> <a data-missing="x" data-sm-mark="guess">c</a>'
		);
		for (const attr of ['data-note', 'data-embed', 'data-heading', 'data-external', 'data-missing', 'data-sm-mark']) {
			expect(out, attr).not.toContain(attr);
		}
	});

	it('keeps the attributes on links and embeds the renderer made', () => {
		const out = html('[[Beta]] ![[Beta]] [ext](https://example.com) [Beta](topics/deep/Beta.md#Part) [[Nope]]');
		expect(out).toContain('data-note="topics/deep/Beta.md"');
		expect(out).toContain('data-embed="topics/deep/Beta.md"');
		expect(out).toContain('data-external="https://example.com"');
		expect(out).toContain('data-heading="part"');
		expect(out).toContain('data-missing="Nope"');
		expect(out).not.toContain('data-sm-mark');
	});
});

describe('internet images', () => {
	const src = '![a](https://tracker.example/a.png) <img src="//x.example/b.png"> <img srcset="https://x.example/c.png 2x">\n\n' +
		'<p style="background:url(https://x.example/d.png)">t</p>\n\n![local](img/e.png)';

	it('are not loaded by default', () => {
		const r = renderMarkdown(src, env());
		expect(r.html).not.toContain('tracker.example');
		expect(r.html).not.toContain('x.example');
		expect(r.html).toContain('asset://localhost/vault/img/e.png');
		expect(r.blocked).toBe(4);
	});

	it('load when allowed', () => {
		const r = renderMarkdown(src, env(), { remoteImages: true });
		expect(r.html).toContain('https://tracker.example/a.png');
		expect(r.blocked).toBe(0);
	});

	it('leaves links alone', () => {
		const r = renderMarkdown('[site](https://example.com) <a href="https://example.com">x</a>', env());
		expect(r.blocked).toBe(0);
		expect(r.html).toContain('href="https://example.com"');
	});
});
