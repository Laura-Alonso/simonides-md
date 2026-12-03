import { describe, expect, it } from 'vitest';
import { LinkIndex } from './links';
import { mover, relativePath, rewriteLinks } from './rename';

/** Rewrite `text` (written in note `path`) for renaming `from` → `to`. */
function rewrite(files: string[], from: string, to: string, path: string, text: string) {
	const move = mover(from, to);
	return rewriteLinks(text, {
		oldPath: path,
		newPath: move(path),
		oldIndex: new LinkIndex(files),
		newIndex: new LinkIndex(files.map(move)),
		move
	}).text;
}

describe('relativePath', () => {
	it('walks up and down folders', () => {
		expect(relativePath('', 'a/b.md')).toBe('a/b.md');
		expect(relativePath('a', 'a/b.md')).toBe('b.md');
		expect(relativePath('a/x', 'b/c.md')).toBe('../../b/c.md');
		expect(relativePath('a', 'c.md')).toBe('../c.md');
	});
});

describe('rewriteLinks: wiki links', () => {
	const files = ['index.md', 'ideas/Old.md', 'ideas/other.md'];

	it('renames [[name]] keeping heading and label', () => {
		const text = 'See [[Old]], [[Old#Intro]] and [[Old|the note]].';
		expect(rewrite(files, 'ideas/Old.md', 'ideas/New.md', 'index.md', text)).toBe(
			'See [[New]], [[New#Intro]] and [[New|the note]].'
		);
	});

	it('updates path-style links in the same style and keeps .md', () => {
		const text = '[[ideas/Old]] [[ideas/Old.md]]';
		expect(rewrite(files, 'ideas/Old.md', 'ideas/New.md', 'index.md', text)).toBe(
			'[[ideas/New]] [[ideas/New.md]]'
		);
	});

	it('follows a folder rename only where the link names the folder', () => {
		const text = '[[Old]] and [[ideas/other]]';
		expect(rewrite(files, 'ideas', 'thoughts', 'index.md', text)).toBe(
			'[[Old]] and [[thoughts/other]]'
		);
	});

	it('uses a path when the new name is ambiguous', () => {
		const withDup = [...files, 'New.md'];
		const text = '[[Old]]';
		expect(rewrite(withDup, 'ideas/Old.md', 'ideas/New.md', 'index.md', text)).toBe('[[ideas/New]]');
	});

	it('keeps a link pointing at the note it meant when another note takes its name', () => {
		// [[b]] in x/ meant the root b.md; renaming x/a.md to x/b.md would steal it.
		const f = ['b.md', 'x/a.md', 'x/c.md'];
		expect(rewrite(f, 'x/a.md', 'x/b.md', 'x/c.md', '[[b]]')).toBe('[[../b]]');
	});

	it('leaves missing links, other notes and code alone', () => {
		const text = '[[Nope]] [[other]]\n`[[Old]]`\n```\n[[Old]]\n```\n[[Old]]';
		expect(rewrite(files, 'ideas/Old.md', 'ideas/New.md', 'index.md', text)).toBe(
			'[[Nope]] [[other]]\n`[[Old]]`\n```\n[[Old]]\n```\n[[New]]'
		);
	});

	it('does nothing for a case-only rename', () => {
		expect(rewrite(files, 'ideas/Old.md', 'ideas/old.md', 'index.md', '[[Old]]')).toBe('[[Old]]');
	});
});

describe('rewriteLinks: relative links and images', () => {
	const files = ['index.md', 'a/note.md', 'a/sub/deep.md'];

	it('updates links to the renamed note', () => {
		const text = '[x](a/note.md) [y](a/note.md#part) [z](<a/note.md>)';
		expect(rewrite(files, 'a/note.md', 'a/renamed.md', 'index.md', text)).toBe(
			'[x](a/renamed.md) [y](a/renamed.md#part) [z](<a/renamed.md>)'
		);
	});

	it('updates links written inside a moved folder that point outside it', () => {
		const text = '[home](../../index.md) [here](../note.md) ![img](pic.png)';
		expect(rewrite(files, 'a/sub', 'a/other/sub', 'a/sub/deep.md', text)).toBe(
			'[home](../../../index.md) [here](../../note.md) ![img](pic.png)'
		);
	});

	it('updates images and embeds inside a renamed folder', () => {
		const text = '![p](a/img/p.png) ![[a/img/p.png]] ![q](/a/img/q.png)';
		expect(rewrite(files, 'a', 'b', 'index.md', text)).toBe(
			'![p](b/img/p.png) ![[b/img/p.png]] ![q](/b/img/q.png)'
		);
	});

	it('keeps percent-encoding and reference definitions', () => {
		const f = ['index.md', 'My Notes/x.md'];
		const text = '[a](My%20Notes/x.md)\n\n[ref]: My%20Notes/x.md "title"';
		expect(rewrite(f, 'My Notes', 'Our Notes', 'index.md', text)).toBe(
			'[a](Our%20Notes/x.md)\n\n[ref]: Our%20Notes/x.md "title"'
		);
	});

	it('ignores external links and anchors', () => {
		const text = '[w](https://a/note.md) [h](#a) [m](mailto:x@y)';
		expect(rewrite(files, 'a', 'b', 'index.md', text)).toBe(text);
	});
});
