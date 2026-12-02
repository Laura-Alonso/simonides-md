<script lang="ts">
	import './layout.css';
	import { ModeWatcher } from 'mode-watcher';
	import { Toaster } from '$lib/components/ui/sonner/index.js';

	import { getCurrentWebview } from '@tauri-apps/api/webview';
	import { settings, update, DEFAULT_ZOOM } from '$lib/settings.svelte';

	const { children } = $props();

	// Whole-interface zoom, kept per machine. ⌘/Ctrl + − / = / 0 changes it.
	$effect(() => {
		getCurrentWebview()
			.setZoom(settings.zoom)
			.catch(() => {});
	});

	function onkeydown(e: KeyboardEvent) {
		if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
		let zoom: number;
		if (e.key === '-') zoom = settings.zoom - 0.1;
		else if (e.key === '=' || e.key === '+') zoom = settings.zoom + 0.1;
		else if (e.key === '0') zoom = DEFAULT_ZOOM;
		else return;
		e.preventDefault();
		update({ zoom: Math.round(Math.min(1.5, Math.max(0.6, zoom)) * 100) / 100 });
	}
</script>

<svelte:window {onkeydown} />

<ModeWatcher />
<Toaster richColors />
{@render children()}
