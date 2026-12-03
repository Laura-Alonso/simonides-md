// Minimal i18n: every user-facing string lives here, in English and Spanish.
// Usage: t('login.title') or t('repos.cloning', { repo: 'a/b' }).

const en = {
	'app.name': 'simonides-md',
	'app.language': 'Language',
	'login.title': 'Your notes, synced with GitHub',
	'login.subtitle': 'Log in with GitHub to choose the repository where your notes live.',
	'login.button': 'Log in with GitHub',
	'login.waiting': 'Waiting for you to authorize in the browser…',
	'login.code': 'Your code (already copied to the clipboard):',
	'login.copy': 'Copy code',
	'login.copied': 'Code copied',
	'login.reopen': 'Open GitHub again',
	'login.cancel': 'Cancel',
	'login.success': 'Logged in as {login}',
	'repos.title': 'Choose your notes repository',
	'repos.subtitle': 'Everything you write is stored in this repository.',
	'repos.search': 'Search repositories…',
	'repos.private': 'Private',
	'repos.public': 'Public',
	'repos.empty': 'No repositories found.',
	'repos.new': 'New repository',
	'repos.newTitle': 'Create a notes repository',
	'repos.newName': 'Repository name',
	'repos.newPrivate': 'Private (recommended)',
	'repos.create': 'Create and use',
	'repos.cancel': 'Cancel',
	'repos.cloning': 'Downloading {repo}…',
	'repos.logout': 'Log out',
	'vault.ready': 'Notes repository ready',
	'vault.location': 'Local folder',
	'vault.change': 'Change repository',
	'nav.back': 'Back',
	'graph.title': 'Graph',
	'graph.open': 'Open the graph',
	'graph.counts': '{notes} notes · {links} links',
	'graph.showMissing': 'Show missing notes',
	'graph.fit': 'Fit',
	'tabs.new': 'New tab',
	'tabs.close': 'Close tab',
	'sync.auto': 'Sync automatically',
	'sync.every': 'Every {n} minutes',
	'sync.autoHint': 'Also syncs when you close the app.',
	'sync.closing': 'Syncing before closing…',
	'theme.toLight': 'Switch to light mode',
	'theme.toDark': 'Switch to dark mode',
	'sidebar.toggle': 'Show or hide the sidebar',
	'sync.button': 'Sync',
	'sync.syncing': 'Syncing…',
	'sync.done': 'Synced with GitHub',
	'sync.upToDate': 'Everything is up to date',
	'sync.pending': '{n} change(s) not on GitHub yet',
	'sync.clean': 'All changes are on GitHub',
	'sync.conflict':
		'This computer and GitHub changed the same part of: {files}. Nothing was overwritten. Your version is kept here and was not uploaded.',
	'error.push_rejected': 'GitHub refused the upload (it changed meanwhile). Press Sync again.',
	'nav.forward': 'Forward',
	'note.edit': 'Edit',
	'note.read': 'Read',
	'note.new': 'New note',
	'note.newTitle': 'Create a note',
	'note.newName': 'Note name',
	'note.newHint': 'Use "/" for folders, e.g. projects/idea',
	'note.create': 'Create',
	'note.cancel': 'Cancel',
	'note.exists': 'A note with that name already exists.',
	'rename.action': 'Rename',
	'rename.noteTitle': 'Rename note',
	'rename.folderTitle': 'Rename folder',
	'rename.hint': 'Links to it in other notes are updated automatically.',
	'rename.linksUpdated': '{links} link(s) updated in {notes} note(s)',
	'rename.name': 'New name',
	'rename.button': 'Rename',
	'rename.invalid': 'The name can\'t be empty, contain "/" or "\\", or start with ".".',
	'note.saving': 'Saving…',
	'note.saved': 'Saved',
	'note.empty': 'No notes yet',
	'note.emptyHint': 'Create your first note to get started.',
	'note.pick': 'Pick a note from the sidebar.',
	'note.contents': 'Contents',
	'note.contentsHide': 'Hide contents',
	'note.contentsShow': 'Show contents',
	'fold.code': 'Code',
	'fold.image': 'Image',
	'fold.diagram': 'Diagram',
	'note.missing': 'Click to create this note',
	'tree.notes': 'Notes',
	'tree.refresh': 'Refresh',
	'callout.note': 'Note',
	'callout.tip': 'Tip',
	'callout.important': 'Important',
	'callout.warning': 'Warning',
	'callout.caution': 'Caution',
	'callout.info': 'Info',
	'callout.danger': 'Danger',
	'callout.example': 'Example',
	'callout.quote': 'Quote',
	'error.missing_client_id':
		'The GitHub client ID is not configured. Set SIMONIDESMD_GITHUB_CLIENT_ID and restart.',
	'error.not_logged_in': 'You are not logged in to GitHub.',
	'error.login_expired': 'The login code expired. Please try again.',
	'error.login_denied': 'The login was cancelled on GitHub.',
	'error.device_flow_disabled':
		'Device flow is not enabled for this GitHub OAuth App (Settings → Developer settings).',
	'error.token_rejected': 'Your GitHub session expired. Please log in again.',
	'error.repo_exists': 'A repository with that name already exists.',
	'error.folder_in_use': 'The local folder is already used by something else.',
	'error.invalid_repo_name': 'Use only letters, numbers, "-", "_" and ".".',
	'error.path_exists': 'A note or folder with that name already exists here.',
	'error.network': 'Could not reach GitHub. Check your connection.'
} as const;

export type Key = keyof typeof en;

const es: Record<Key, string> = {
	'app.name': 'simonides-md',
	'app.language': 'Idioma',
	'login.title': 'Tus notas, sincronizadas con GitHub',
	'login.subtitle': 'Inicia sesión con GitHub para elegir el repositorio donde viven tus notas.',
	'login.button': 'Iniciar sesión con GitHub',
	'login.waiting': 'Esperando a que autorices en el navegador…',
	'login.code': 'Tu código (ya copiado al portapapeles):',
	'login.copy': 'Copiar código',
	'login.copied': 'Código copiado',
	'login.reopen': 'Abrir GitHub de nuevo',
	'login.cancel': 'Cancelar',
	'login.success': 'Sesión iniciada como {login}',
	'repos.title': 'Elige tu repositorio de notas',
	'repos.subtitle': 'Todo lo que escribas se guarda en este repositorio.',
	'repos.search': 'Buscar repositorios…',
	'repos.private': 'Privado',
	'repos.public': 'Público',
	'repos.empty': 'No se encontraron repositorios.',
	'repos.new': 'Nuevo repositorio',
	'repos.newTitle': 'Crear un repositorio de notas',
	'repos.newName': 'Nombre del repositorio',
	'repos.newPrivate': 'Privado (recomendado)',
	'repos.create': 'Crear y usar',
	'repos.cancel': 'Cancelar',
	'repos.cloning': 'Descargando {repo}…',
	'repos.logout': 'Cerrar sesión',
	'vault.ready': 'Repositorio de notas listo',
	'vault.location': 'Carpeta local',
	'vault.change': 'Cambiar repositorio',
	'nav.back': 'Atrás',
	'graph.title': 'Grafo',
	'graph.open': 'Abrir el grafo',
	'graph.counts': '{notes} notas · {links} enlaces',
	'graph.showMissing': 'Mostrar notas que faltan',
	'graph.fit': 'Ajustar',
	'tabs.new': 'Nueva pestaña',
	'tabs.close': 'Cerrar pestaña',
	'sync.auto': 'Sincronizar automáticamente',
	'sync.every': 'Cada {n} minutos',
	'sync.autoHint': 'También sincroniza al cerrar la app.',
	'sync.closing': 'Sincronizando antes de cerrar…',
	'theme.toLight': 'Cambiar a modo claro',
	'theme.toDark': 'Cambiar a modo oscuro',
	'sidebar.toggle': 'Mostrar u ocultar la barra lateral',
	'sync.button': 'Sincronizar',
	'sync.syncing': 'Sincronizando…',
	'sync.done': 'Sincronizado con GitHub',
	'sync.upToDate': 'Todo está al día',
	'sync.pending': '{n} cambio(s) aún no están en GitHub',
	'sync.clean': 'Todos los cambios están en GitHub',
	'sync.conflict':
		'Este ordenador y GitHub cambiaron la misma parte de: {files}. No se sobrescribió nada. Tu versión se mantiene aquí y no se subió.',
	'error.push_rejected': 'GitHub rechazó la subida (cambió mientras tanto). Pulsa Sincronizar otra vez.',
	'nav.forward': 'Adelante',
	'note.edit': 'Editar',
	'note.read': 'Leer',
	'note.new': 'Nueva nota',
	'note.newTitle': 'Crear una nota',
	'note.newName': 'Nombre de la nota',
	'note.newHint': 'Usa "/" para carpetas, p. ej. proyectos/idea',
	'note.create': 'Crear',
	'note.cancel': 'Cancelar',
	'note.exists': 'Ya existe una nota con ese nombre.',
	'rename.action': 'Renombrar',
	'rename.noteTitle': 'Renombrar nota',
	'rename.folderTitle': 'Renombrar carpeta',
	'rename.hint': 'Los enlaces desde otras notas se actualizan automáticamente.',
	'rename.linksUpdated': '{links} enlace(s) actualizado(s) en {notes} nota(s)',
	'rename.name': 'Nuevo nombre',
	'rename.button': 'Renombrar',
	'rename.invalid': 'El nombre no puede estar vacío, contener "/" o "\\", ni empezar por ".".',
	'note.saving': 'Guardando…',
	'note.saved': 'Guardado',
	'note.empty': 'Aún no hay notas',
	'note.emptyHint': 'Crea tu primera nota para empezar.',
	'note.pick': 'Elige una nota en la barra lateral.',
	'note.contents': 'Contenido',
	'note.contentsHide': 'Ocultar contenido',
	'note.contentsShow': 'Mostrar contenido',
	'fold.code': 'Código',
	'fold.image': 'Imagen',
	'fold.diagram': 'Diagrama',
	'note.missing': 'Haz clic para crear esta nota',
	'tree.notes': 'Notas',
	'tree.refresh': 'Actualizar',
	'callout.note': 'Nota',
	'callout.tip': 'Consejo',
	'callout.important': 'Importante',
	'callout.warning': 'Advertencia',
	'callout.caution': 'Precaución',
	'callout.info': 'Información',
	'callout.danger': 'Peligro',
	'callout.example': 'Ejemplo',
	'callout.quote': 'Cita',
	'error.missing_client_id':
		'El client ID de GitHub no está configurado. Define SIMONIDESMD_GITHUB_CLIENT_ID y reinicia.',
	'error.not_logged_in': 'No has iniciado sesión en GitHub.',
	'error.login_expired': 'El código de acceso caducó. Inténtalo de nuevo.',
	'error.login_denied': 'El inicio de sesión se canceló en GitHub.',
	'error.device_flow_disabled':
		'El "device flow" no está activado en esta OAuth App de GitHub (Settings → Developer settings).',
	'error.token_rejected': 'Tu sesión de GitHub caducó. Vuelve a iniciar sesión.',
	'error.repo_exists': 'Ya existe un repositorio con ese nombre.',
	'error.folder_in_use': 'La carpeta local ya la está usando otra cosa.',
	'error.invalid_repo_name': 'Usa solo letras, números, "-", "_" y ".".',
	'error.path_exists': 'Ya existe una nota o carpeta con ese nombre aquí.',
	'error.network': 'No se pudo conectar con GitHub. Revisa tu conexión.'
};

export const locales = { en, es } as const;
export type Locale = keyof typeof locales;

function initialLocale(): Locale {
	try {
		const saved = localStorage.getItem('locale');
		if (saved === 'en' || saved === 'es') return saved;
	} catch {
		/* storage unavailable */
	}
	return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export const i18n = $state({ locale: initialLocale() });

export function setLocale(locale: Locale) {
	i18n.locale = locale;
	try {
		localStorage.setItem('locale', locale);
	} catch {
		/* storage unavailable */
	}
}

export function t(key: Key, params: Record<string, string> = {}): string {
	const text: string = locales[i18n.locale][key] ?? en[key];
	return text.replace(/\{(\w+)\}/g, (_, p) => params[p] ?? `{${p}}`);
}

/** Translate a backend error `{ code, message }`, falling back to its message. */
export function errorText(err: unknown): string {
	if (err && typeof err === 'object' && 'code' in err) {
		const { code, message } = err as { code: string; message: string };
		const key = `error.${code}` as Key;
		return key in en ? t(key) : message;
	}
	return String(err);
}
