# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

Built: GitHub login, repo picker/clone, file tree, Markdown viewer (wiki links, hover previews, callouts, Mermaid, code highlighting, images, TOC that highlights the section being read, front matter shown as folded properties via `markdown/frontmatter.ts`, `![[Note]]` / `![[Note#Heading]]` embeds filled in by `MarkdownView` up to 3 levels deep, reading column limited to ~46rem unless `settings.fullWidth`, scroll position remembered per tab and note for the session), side-by-side editor with autosave, emoji autocomplete (`:` + 2 letters, `src/lib/editor/emoji.ts`), `[[` note/heading autocomplete (`editor/wikilinks.ts`), ⌘B/⌘I/⌘U (`<u>`)/⌘⇧X/⌘⇧C formatting and paste-URL-over-selection links (`editor/format.ts`), pasted/dropped images saved to `attachments/` next to the note (`editor/attachments.ts` → `attachment_save`, raw-body IPC), and editor ↔ preview scroll sync (`src/lib/scrollsync.ts`, using the `data-line` attributes the renderer puts on every block), a preview in a second window (`src/lib/reader.ts` + `components/ReaderWindow.svelte`, window label `reader`: the main window sends the note and editor line through Tauri events, the reader never writes and sends clicked links back; `notes.remote`/`notes.mirror`; settings and language follow across windows through `storage` events), a spell-checker toggle (`settings.spellcheck`, the system's checker via CodeMirror `spellcheck` attribute; on macOS WKWebView needs the `WebContinuousSpellCheckingEnabled` user default, which `enable_spell_checking()` in `lib.rs` turns on at startup), tabs (each with its own back/forward history), graph view (all notes, or "around" the last note viewed, 1–3 links away: `neighborhood()` in `graph.ts`), recent notes in the empty ⌘K palette, breadcrumb segments that reveal the folder/note in the tree (`notes.revealInTree`), drag notes/folders in the tree to move them (dragging a note into the editor inserts its `[[link]]`), rename notes/folders from the file tree (pencil on hover; every link into the renamed path is rewritten by `src/lib/markdown/rename.ts`), right-click menus in the file tree (open, copy `[[link]]`, rename, new note/folder here, delete), create folders (empty ones come from `notes_empty_dirs`) and delete notes/folders with a confirmation that counts incoming links, a command palette (type `>` in ⌘K or press ⇧⌘P; commands are defined in `VaultView.svelte`, filtered by `src/lib/commands.ts`), Mermaid diagram templates in the palette ("Insert diagram: …", 9 kinds with en/es example text in `src/lib/editor/diagrams.ts`, inserted as their own paragraph by `insertBlock`; from read mode they open the editor and go at the end of the note), Git Sync (button, optional every N minutes + on open + on close; with auto-sync off, opening only downloads), ⌘F find bar inside the note, ⌘K/⌘P search palette across all notes (name + full text).
VS Code-style tree selection (`notes.treeSelected`/`treeDir`: follows the open note, a clicked folder selects it, empty space = root; new notes/folders go there; hover + on folders), `.md` files dropped from other apps become notes (`src/lib/importer.ts` → `notes.importFiles` → `notes_import`, which never overwrites; the main window has `dragDropEnabled: false` so HTML5 drops carry `File`s, and `VaultView` stops any other file drop from navigating the webview), version in the avatar menu with "Check for updates" and a one-time "updated to vX" toast + avatar dot (`src/lib/updater.svelte.ts`, last version in localStorage).
Not built yet: backlinks, file watching.

## Commands

Rust comes from Homebrew's keg-only `rustup`. Its bin dir must be on PATH: `export PATH="/opt/homebrew/opt/rustup/bin:$PATH"`.

- `tauri` crate is pinned to `~2.12` to match `@tauri-apps/api` (pnpm's minimum-release-age policy holds back newer npm releases). Bump both together.
- `pnpm tauri dev`: run the app with hot reload. GitHub login needs `SIMONIDESMD_GITHUB_CLIENT_ID=<client id>` in the environment.
- `pnpm tauri build`: release installers. The client ID is baked in at compile time from the same env var.
- `pnpm check`: svelte-check / TypeScript.
- `pnpm build`: frontend-only build (to `build/`).
- `pnpm test`: Vitest (renderer tests in `src/lib/markdown/render.test.ts`, search in `src/lib/search.test.ts`, jsdom). Run one test with `pnpm test -t "<name>"`.
- `cargo check` / `cargo test` (run from `src-tauri/`): Rust backend. Run a single test with `cargo test <name>`.
- `pnpm dlx shadcn-svelte@latest add <component>`: add a shadcn-svelte component under `src/lib/components/ui/`. Do not hand-edit those generated files unless you have to.

## Code layout

- `src-tauri/src/github.rs`: OAuth device flow, token in the OS keychain (`keyring` crate), and the GitHub REST calls (user, list/create repos). An HTTP 401 deletes the stored token.
- `src-tauri/src/vault.rs`: clones the chosen repo to `~/Documents/simonides-md/<owner>/<repo>` with `git2`, authenticating with the token as `x-access-token`. The selection is saved in `<app config dir>/config.json`. `git_callbacks(token, full_name)` is the shared auth for pull/push: it hands the token only to `https://github.com/<full_name>` (`is_repo_url`) as user/password. Fetch and push go through `github_remote()`, an anonymous remote on the fixed GitHub URL that is refused (`Error::UnexpectedRemote`) when `origin`'s url/pushurl or an `insteadOf` rewrite points elsewhere.
- `src-tauri/src/notes.rs`: list/read/write/rename `.md` files (rename refuses an existing target, except a case-only change). Paths are vault-relative with `/`; `resolve()` rejects `..`, absolute paths, hidden components (so `.git`), Windows-ambiguous names, and any symlink/reparse point along the path (checked with `symlink_metadata`), returning `Error::PathNotAllowed`. Reads/writes are `.md` only; writes are atomic (temp file + rename); `notes_delete` moves to the OS trash (`trash` crate, NSFileManager on macOS); `notes_read_all` has per-note and total byte budgets and returns `{ notes, skipped }`. Images load through Tauri's asset protocol: the static scope is empty and `vault.rs` allows only the open vault at runtime (`allow_assets`, `.git` forbidden). Tests with symlinks are `cfg(unix)`.
- `src-tauri/src/sync.rs`: commit all, fetch, merge (fast-forward or merge commit), push. On conflict nothing is merged or pushed and the files are returned. `sync_pull` only fetches and fast-forwards when there is nothing local (used on open when auto-sync is off: opening the app never publishes). `sync_preview` lists what a sync would upload; `VaultView` shows it (with the repo's visibility from `github_repo`) before the first upload per repo on this machine (`simonides-md:upload-approved:<repo>` in localStorage). `sync_conflicts` returns both versions of each conflicting file (plus a text with conflict markers, and the blob ids `ours_id`/`theirs_id`); `sync_resolve` commits, fetches again and merges with the user's `Choice` per file (`ours`/`theirs` reuse that exact index entry, so binaries keep their bytes and mode; `text`; `delete`), refusing (returning the files again) if either blob id changed since they were shown, then pushes. The UI is `components/ConflictDialog.svelte` (side-by-side line diff from `src/lib/diff.ts`), opened from the conflict toast or the red header button while `notes.conflicts` is non-empty. Tests use local bare repos (`cargo test sync`). Commits are authored as `<login>@users.noreply.github.com`.
- `src-tauri/src/error.rs`: every command returns `Result<T, Error>`, which serializes to `{ code, message }`. The frontend translates `code` through `error.<code>` keys in `src/lib/i18n.svelte.ts`. When you add an error variant, add its `code()` and both translations.
- `src/lib/api.ts`: typed `invoke` wrappers. Keep them in sync with the Rust command signatures. Tauri converts camelCase JS args to snake_case Rust params.
- `src/lib/i18n.svelte.ts`: all UI strings (`en` is the source of truth and `es` must have the same keys, which the type system enforces). Use `t(key, params)`.
- `src/routes/+page.svelte`: the startup state machine (login → repo picker → `VaultView`).
- `src/lib/markdown/render.ts`: the single markdown-it renderer (wiki links, callouts, GitHub `:emoji:` shortcodes, heading ids, link/image rewriting, Mermaid fences; code blocks, diagrams and image-only paragraphs are wrapped in an open `<details class="fold">` so they can be collapsed), sanitized with DOMPurify (its URI regex allows `asset:`). Links render as `href="#"` with `data-note` / `data-missing` / `data-external` / `data-heading` / `data-embed` (`CONTROL_ATTRS`), and `MarkdownView.svelte` handles clicks and hover previews from those attributes. The renderer marks its own elements with a per-render nonce (`data-sm-mark`) and a DOMPurify hook strips control attributes from anything unmarked, so raw HTML can't fake them; MarkdownView also only reads paths in `notes.files`. Remote media (img/srcset/poster/CSS `url()`) is stripped unless `settings.remoteImages` or the note is in `remoteAllowed`; `renderMarkdown` returns `blocked` for the "Load them" bar. A CSP is set in `tauri.conf.json` (`devCsp` for the Vite server; `style-src` keeps `'unsafe-inline'` for Mermaid/CodeMirror, hence `dangerousDisableAssetCspModification: ["style-src"]`).
- `src/lib/markdown/links.ts`: `LinkIndex`, the shared link resolver. `[[Name]]` matches by file name, preferring the same folder and then the shortest path.
- `src/lib/notes.svelte.ts`: the `notes` singleton holds the file list, the tabs (`Tab` = `note` with its own `history`/`pos`, or `graph`), the note loaded in the active tab (`current`/`content`), debounced autosave (`edit` / `flush`), and sync. Only the active tab's note is in memory; switching tabs flushes and reloads from disk. Call `flush()` before anything that leaves the note. `contentVersion` bumps whenever note text on disk changes (the graph rebuilds on it). Open tabs persist per vault in localStorage.
- `src/lib/graph.ts` + `components/GraphView.svelte`: nodes and edges come from `extractLinks()` in `render.ts` (the same parser as the viewer), drawn on a canvas with d3-force. Colours are read from the CSS theme variables on each draw.
- `src/lib/search.ts`: keyword matching shared by the palette and the find bar. `fold()` lower-cases and strips accents **keeping the string length**, so offsets in folded text map back to the original. `prepare()` folds a note once; `searchNotes()` needs every term in the path or text, ranks notes holding the whole query as a phrase first (`phraseHits`, found in `Doc.fPlain`, the text without Markdown syntax, so `**Ventana** de [[Contexto]]` counts; whitespace-flexible, so it spans line breaks; their lines become the first snippets), then name matches, and returns highlighted snippets with their heading. `folder` limits it to a folder and its subfolders (`inFolder`).
- `components/SearchPalette.svelte` (⌘K, ⌘P, ⇧⌘F): reads all notes through `notes.readAll()` (cached until `contentVersion` changes, the open note uses its live text). Picking a result opens the note and opens the find bar with the same query. A scope row (breadcrumb of the open note's folders, or the last viewed note's) limits the search to one of them; Tab / ⇧Tab narrow / widen, and the depth is remembered as `settings.searchDepth` (0 = all notes), so it follows whichever note is open.
- `components/FindBar.svelte` (⌘F): searches the rendered `article.markdown` text nodes and paints matches with the CSS Custom Highlight API (`::highlight(find-all|find-current)` in `layout.css`), so the rendered HTML is never modified. It unfolds a closed `details.fold` holding the current match and draws a rail of match positions. In edit mode, ⌘F with the editor focused is CodeMirror's own panel (themed in `Editor.svelte`); the window handler skips ⌘F when `defaultPrevented`.
- `src/lib/updater.svelte.ts`: on startup (not in dev, not in the reader window) the Tauri updater plugin reads `latest.json` from the latest published GitHub Release and offers "Update and restart" in a toast. Updates are signed: the public key is `plugins.updater.pubkey` in `tauri.conf.json` (`requireSignedVersion` on), the private key is the `TAURI_SIGNING_PRIVATE_KEY` secret used by `release.yml`. Because `createUpdaterArtifacts` is on, a local `pnpm tauri build` needs `TAURI_SIGNING_PRIVATE_KEY` (from `~/.tauri/simonides-md.key`) and its password in the environment.
- `src/lib/settings.svelte.ts`: per-machine preferences in localStorage (auto-sync is **off by default**, interval 5/15/30 min; `remoteImages` off by default). Closing the window flushes (a failed save cancels the close and offers retry / copy text; `notes.saveState === 'error'`), and syncs if auto-sync is on (`onCloseRequested`, which needs the `core:window:allow-destroy` capability).
- The whole UI is scaled with the webview zoom (`settings.zoom`, default 0.9, applied in `+layout.svelte`; needs `core:webview:allow-set-webview-zoom`). Font sizes in the Theme note below are before that zoom.
- The manual (⌘/Ctrl+/, the ? button in the header, or the palette) is `components/HelpPanel.svelte`, a side panel fed by `src/lib/help.ts` (`Mod` = ⌘ on macOS, Ctrl elsewhere). **When you add or change a shortcut or feature, add it there too** (with `help.*` strings in both languages).
- Shortcuts: ⌘/Ctrl+/ manual, ⇧⌘/Ctrl+P command palette, ⌘/Ctrl+K or P search notes, ⌘/Ctrl+F find in note, ⌘/Ctrl+T new tab, Ctrl+Tab cycle tabs, ⌘/Ctrl+G graph, ⌘/Ctrl + − / = / 0 zoom out / in / reset, opening a note (tree, link, graph, search) goes to the tab already showing it, fills an empty active tab, or opens a new tab right after the active one; ⌘/Ctrl+click (⌘↵ in the palette) replaces the active tab's note instead, adding to its back/forward history. Don't bind ⌘W: the default macOS menu uses it to close the window.
- Theme ("Grey and petrol blue"): all colours are CSS variables in `src/routes/layout.css` (`:root` = light, `.dark` = dark), including extra tokens `heading`, `link`, `tertiary`, `nested`, `header`/`header-fg`, `tab-active`/`tab-active-fg`, `code-bg`/`code-fg`, exposed as Tailwind colours (`bg-header`, `text-link`…). Use tokens, never hard-coded colours; the CodeMirror theme in `Editor.svelte` uses the same vars. Fonts: IBM Plex Sans / Mono (bundled via @fontsource), reading text 11.5pt / 1.65 (hover previews 10pt), radius 4px. Light/dark/system is chosen in the avatar menu (mode-watcher).
- markdown-it 15 ships its own types. Don't install `@types/markdown-it`.
- SvelteKit 3 runs as a static SPA (`adapter-static`, `ssr = false`). Its config lives in the `sveltekit({...})` call in `vite.config.js` (there is no `svelte.config.js`), which also keeps the `$lib` alias that SvelteKit 3 renamed to `#lib`. There is no server side, so all filesystem, git, and network work goes through Rust commands.

## Name and identity

The app is **simonides-md** (after Simonides of Ceos, who invented the memory-palace technique). It was called md-visor until December 2026. The bundle `identifier` is `io.github.laura-alonso.simonides-md`; `KEYRING_SERVICE` in `github.rs` must stay equal to it. Never change either after the first public release: the app config dir, the WebView's localStorage and the keychain entry are all keyed on them.

## Aim

simonides-md is a lightweight, local-first viewer and editor for Markdown (`.md`) files. Its notes link to each other like Wikipedia articles. **Visualization is the top priority.** Rendering quality and reading experience come before editing features.

- Runs fully locally. There is no cloud service or account.
- Cross-platform: macOS and Windows, with a small, light app.
- Notes move between computers through **Git**. The notes folder is a git repository.

## Stack

- **Tauri** (Rust backend + system webview) for a small cross-platform desktop app.
- **Svelte** frontend with **shadcn-svelte** for UI components.
- UI is translatable, with **English and Spanish** from the start. Never hard-code user-facing strings.

## Core concepts

### Vault = one git repo, many folders
The app opens one git repository. Its folders act as separate sections or collections of notes inside that single repo. The repo holds only notes, and at most a small optional config. Everything else is machine-local (see below).

### Machine-local app data
The search index, link graph cache, recent files, and window state live in the OS app-data directory, **not in the repo**. All of it must be rebuildable from the `.md` files. Never write caches into the vault, because they would pollute git diffs and conflict across machines.

### References (Wikipedia-style)
- `[[Note]]` wiki links (also `[[Note|label]]`, `[[Note#Heading]]`). They are clickable in the viewer. A link to a missing note is shown distinctly and can create the note.
- Hover previews of the linked note.
- Graph view of how notes connect.
- Link resolution and the backlink/graph index belong in one shared module that the renderer, previews, graph, and search all use.

### Rendering (the priority)
- GitHub-flavored Markdown: tables, task lists, footnotes.
- Syntax-highlighted code blocks.
- Mermaid diagrams (` ```mermaid ` blocks).
- Images resolved relative to the note's own location.
- Callouts (`> [!NOTE]`, `> [!WARNING]`, etc.).
- Auto-generated table of contents from headings.

### Editing
Side-by-side: a raw Markdown editor on the left and a live rendered preview on the right, using the same renderer as read mode.

### Navigation
File tree sidebar, full-text search, quick-open by note name (Cmd/Ctrl+P), tabs, and back/forward history.

### GitHub login and repo selection
GitHub is the sync backend, and setup should feel like one click:
1. **"Log in with GitHub"** button. It uses the GitHub **OAuth device flow**: the app opens the browser on GitHub's authorize page and copies the code to the clipboard, the user approves, and the app polls for the token. The device flow needs no client secret, so nothing secret ships inside the desktop binary. Only the OAuth App's client ID is embedded.
2. Store the access token in the **OS keychain** (macOS Keychain, Windows Credential Manager), never in the repo, plain files, or app settings.
3. **Repo picker**: list the user's repos, or create a new (private by default) repo from the app. The chosen repo is cloned into a local folder and becomes the vault. All notes live in that one repo.
4. On a second computer, log in, pick the same repo, and it gets cloned there.

Git operations authenticate over HTTPS with the stored token. Logging out removes the token from the keychain.

### Git sync
A single **Sync** button that commits all changes, pulls, then pushes. It shows status: changed files and ahead/behind counts. The remote is set automatically from the repo chosen at login. Conflicts must be shown to the user and never resolved silently.
