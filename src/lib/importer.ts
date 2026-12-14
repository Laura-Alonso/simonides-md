// Markdown files dragged in from other apps (Finder, Explorer, an editor…).
import { toast } from 'svelte-sonner';
import { notes } from '$lib/notes.svelte';
import { errorText, t } from '$lib/i18n.svelte';

export const isMarkdownFile = (f: File) => /\.(md|markdown)$/i.test(f.name);

/** Files dropped from outside the app (not a drag inside the page). */
export const droppedFiles = (e: DragEvent): File[] => [...(e.dataTransfer?.files ?? [])];

/**
 * Add the Markdown files among `files` to folder `dir` (vault-relative, '' =
 * top level). Other files are skipped with a warning. Returns the paths added.
 */
export async function importMarkdown(files: File[], dir: string): Promise<string[]> {
	const md = files.filter(isMarkdownFile);
	if (md.length < files.length) toast.warning(t('import.onlyMarkdown'));
	if (!md.length) return [];
	try {
		const added = await notes.importFiles(dir, md);
		toast.success(t('import.done', { n: String(added.length) }));
		return added;
	} catch (err) {
		toast.error(errorText(err));
		return [];
	}
}
