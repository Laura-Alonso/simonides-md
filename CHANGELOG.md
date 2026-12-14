# Changelog

All notable changes to simonides-md are listed here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.0] - 2026-12-14

### Added

- New notes go into the folder selected in the file tree, as in VS Code: click a folder, then + or ⌘/Ctrl+N. Each folder also shows a + button on hover.
- Drag `.md` files from Finder, Explorer or another app onto the file tree (or anywhere in the window) to add them as notes. Existing notes are never overwritten.
- The version is shown in the avatar menu, with "Check for updates". After an update the app says so once, and a dot on the avatar leads to the release notes.

### Security

- Opening the app no longer uploads anything when automatic sync is off: it only downloads. The first upload from a computer shows the repository, whether it is public, and every file that will be published.
- The GitHub token is only sent to the selected repository on github.com. If the local clone's remote points anywhere else, sync stops.
- File operations stay inside the vault: symbolic links, junctions and Git's own `.git` folder are refused.
- Raw HTML in a note can no longer imitate the app's links and embeds.
- Images from the internet are not loaded until you allow them (per note, or always from the avatar menu), so sites can't see when you read a note.
- A content security policy now applies to both windows, and image access is limited to the open vault.
- `serde_json` updated to 1.0.157.
- Release workflow: actions pinned to commits, least-privilege permissions, builds only from `v*` tags, and a `SHA256SUMS.txt` with each release.

### Changed

- Deleting a note or folder moves it to the system trash. The dialog warns about files Git can't bring back.
- Notes are saved atomically. A failed save keeps the window open and offers retry or copying the text.
- Keeping one side of a conflict keeps that exact file, including images and other binary files.
- Very large notes are left out of search and the graph instead of slowing the app down.
- Renaming keeps going if a link can't be rewritten, and lists the notes left to fix.

## [0.2.0] - 2026-12-13

### Added

- Automatic updates: when a new version is published, the app offers to install it and restart. Updates are signed and checked before they are installed.

## [0.1.0] - 2026-12-13

First public release.

### Added

- Markdown viewer: tables, task lists, footnotes, highlighted code, Mermaid diagrams, callouts, images and an automatic table of contents.
- `[[Note]]` links between notes, with previews on hover. Links to missing notes look different and can create the note.
- Graph view of how notes connect.
- Side-by-side editor with live preview, autosave, and pasted images saved next to the note.
- Search across all notes and inside the open note.
- Tabs with back/forward history.
- Git sync with your own GitHub repository, with conflicts shown to you, never resolved silently.
- English and Spanish interface, light and dark mode.

[Unreleased]: https://github.com/Laura-Alonso/simonides-md/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/Laura-Alonso/simonides-md/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Laura-Alonso/simonides-md/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Laura-Alonso/simonides-md/releases/tag/v0.1.0
