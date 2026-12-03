import { describe, expect, it } from 'vitest';
import { parseFrontmatter } from './frontmatter';

describe('parseFrontmatter', () => {
	it('reads values, lists and block text', () => {
		const src = [
			'---',
			'title: "My note"',
			'tags: [a, "b, c"]',
			'aliases:',
			'  - One',
			'  - [[Two]]',
			'url: https://x.org/a:b',
			'summary: |',
			'  line 1',
			'  line 2',
			'empty:',
			'---',
			'# Body'
		].join('\n');
		expect(parseFrontmatter(src)).toEqual([
			{ key: 'title', value: 'My note' },
			{ key: 'tags', value: ['a', 'b, c'] },
			{ key: 'aliases', value: ['One', '[[Two]]'] },
			{ key: 'url', value: 'https://x.org/a:b' },
			{ key: 'summary', value: 'line 1\nline 2' },
			{ key: 'empty', value: '' }
		]);
	});

	it('returns nothing without front matter', () => {
		expect(parseFrontmatter('# Title\n\ntitle: no')).toEqual([]);
	});
});
