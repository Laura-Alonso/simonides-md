// A small reader for the YAML front matter at the top of a note, enough for
// showing it as "properties": `key: value`, lists (`- item` or `[a, b]`),
// block text (`|` / `>`) and nested keys (shown as text). Not a full YAML parser.

export interface Property {
	key: string;
	value: string | string[];
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;

/** The raw front matter block (without the `---` lines), or null. */
export function frontmatterText(source: string): string | null {
	return FRONTMATTER.exec(source)?.[1] ?? null;
}

function unquote(s: string): string {
	const t = s.trim();
	if (t.length >= 2 && ((t[0] === '"' && t.endsWith('"')) || (t[0] === "'" && t.endsWith("'")))) {
		return t.slice(1, -1);
	}
	return t;
}

/** `[a, "b, c", d]` → ['a', 'b, c', 'd'] */
function inlineList(s: string): string[] {
	const out: string[] = [];
	let cur = '';
	let quote = '';
	for (const ch of s.slice(1, -1)) {
		if (quote) {
			if (ch === quote) quote = '';
			cur += ch;
		} else if (ch === '"' || ch === "'") {
			quote = ch;
			cur += ch;
		} else if (ch === ',') {
			out.push(cur);
			cur = '';
		} else cur += ch;
	}
	out.push(cur);
	return out.map(unquote).filter(Boolean);
}

export function parseFrontmatter(source: string): Property[] {
	const text = frontmatterText(source);
	if (text === null) return [];
	const lines = text.split(/\r?\n/);
	const props: Property[] = [];
	for (let i = 0; i < lines.length; i++) {
		const m = /^([^\s#:-][^:]*):(?:\s+(.*))?\s*$/.exec(lines[i]);
		if (!m) continue;
		const key = m[1].trim();
		const raw = (m[2] ?? '').trim();
		// Indented lines that belong to this key.
		const block: string[] = [];
		while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || /^-\s/.test(lines[i + 1]) || !lines[i + 1].trim())) {
			block.push(lines[++i]);
		}
		while (block.length && !block[block.length - 1].trim()) block.pop();
		let value: string | string[];
		if (raw === '|' || raw === '>' || /^[|>][+-]?$/.test(raw)) {
			const body = block.map((l) => l.trim());
			value = raw.startsWith('|') ? body.join('\n') : body.join(' ');
		} else if (raw.startsWith('[') && raw.endsWith(']') && !/^\[\[[^\]]*\]\]$/.test(raw)) {
			// (an unquoted `[[Note]]` is meant as a link, not a nested list)
			value = inlineList(raw);
		} else if (!raw && block.length && block.every((l) => /^\s*-\s/.test(l) || !l.trim())) {
			value = block.filter((l) => l.trim()).map((l) => unquote(l.replace(/^\s*-\s+/, '')));
		} else if (!raw && block.length) {
			value = block.map((l) => l.trim()).filter(Boolean).join('\n');
		} else {
			value = unquote(raw);
		}
		props.push({ key, value });
	}
	return props;
}
