# <span style="color: darkgoldenrod;">simonides-md</span>


**A memory palace made of Markdown.** Read, write and link your notes like Wikipedia articles, synced with your own GitHub repository.

> Simonides of Ceos (5th century BC) invented the memory palace: keeping each memory in a place. Here every note is a room and every link a door.

Lightweight, local, for macOS and Windows. Your notes are plain `.md` files on your computer; there is no server and no extra account.

<!-- Replace <your-username> with your GitHub username throughout this file. -->

### [⬇️ Download the latest version](https://github.com/Laura-Alonso/simonides-md/releases/latest)

---

## What it does

- 📖 **Careful reading**: tables, task lists, footnotes, highlighted code, Mermaid diagrams, callouts, images and an automatic table of contents.
- 🔗 **Links between notes**, previewed on hover. Links to notes that don't exist yet look different and let you create them.
- 🕸️ **Graph** of how your notes connect.
- ✏️ **Side-by-side editor** with live preview and autosave.
- 🗂️ **Tabs** with back/forward history.
- 🔄 **Git sync**: your notes live in a GitHub repository of your own and sync between computers with one button.
- 🌍 English and Spanish · light and dark mode.

## Installation

Go to **[Releases](https://github.com/Laura-Alonso/simonides-md/releases/latest)** and download the file for your system:

| System | File |
|--------|------|
| Mac with Apple silicon (M1, M2, M3, M4…) | `simonides-md_…_aarch64.dmg` |
| Mac with an Intel processor | `simonides-md_…_x64.dmg` |
| Windows 10/11 | `simonides-md_…_x64-setup.exe` |

Not sure which Mac you have? Apple menu  → **About This Mac**. If it says "Chip Apple M…", it's the first one; if it says "Processor Intel…", the second.

### macOS

1. Open the `.dmg` and drag **simonides-md** to **Applications**.
2. Open simonides-md. Because the app isn't signed by Apple, a warning appears: click **Done**.
3. Go to **System Settings → Privacy & Security**, scroll down to **Security** and click **Open Anyway** next to "simonides-md".
4. Confirm with your password. You only need to do this the first time.

If you see *"simonides-md is damaged and can't be opened"*, open the **Terminal** app and run:

```bash
xattr -cr /Applications/simonides-md.app
```

### Windows

1. Run `simonides-md_…_x64-setup.exe`.
2. If **"Windows protected your PC"** appears, click **More info** → **Run anyway**.
3. Follow the installer.

> These warnings appear because simonides-md is a small project without a paid code-signing certificate. The code is public and you can review it in this repository.

## Getting started

1. Click **Log in with GitHub**. Your browser opens; paste the code (it's already copied) and authorize.
2. Pick the repository where you want to keep your notes, or create a new one (private by default).
3. Done! Your notes are stored in `Documents/simonides-md/<user>/<repo>`.

On another computer: install simonides-md, log in and pick the same repository.

## Shortcuts

| Action | Mac | Windows |
|--------|-----|---------|
| New tab | ⌘T | Ctrl+T |
| Switch tab | Ctrl+Tab | Ctrl+Tab |
| Graph | ⌘G | Ctrl+G |
| Open link in the current tab | ⌘+click | Ctrl+click |

## Problems or ideas?

Open an [issue](https://github.com/Laura-Alonso/simonides-md/issues) with your **<span style="color: darkgoldenrod;">simonides-md</span>** version, your system and the steps to reproduce the problem.

## Build from source

You need [Node.js](https://nodejs.org/), [pnpm](https://pnpm.io/) and [Rust](https://rustup.rs/).

```bash
pnpm install
SIMONIDESMD_GITHUB_CLIENT_ID=<your-oauth-app-client-id> pnpm tauri dev     # development
SIMONIDESMD_GITHUB_CLIENT_ID=<your-oauth-app-client-id> pnpm tauri build   # installer
```

You need a [GitHub OAuth App](https://github.com/settings/developers) with **Device Flow** enabled.

## License

[MIT](LICENSE)
