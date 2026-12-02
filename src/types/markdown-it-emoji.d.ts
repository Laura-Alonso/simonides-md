declare module 'markdown-it-emoji' {
	import type { PluginWithOptions } from 'markdown-it';
	interface EmojiOptions {
		defs?: Record<string, string>;
		enabled?: string[];
		shortcuts?: Record<string, string | string[]>;
	}
	export const full: PluginWithOptions<EmojiOptions>;
	export const light: PluginWithOptions<EmojiOptions>;
	export const bare: PluginWithOptions<EmojiOptions>;
}
