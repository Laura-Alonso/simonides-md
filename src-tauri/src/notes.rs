//! Reading and writing notes inside the selected vault. All paths coming
//! from the frontend are vault-relative with `/` separators and are checked
//! so they can never escape the vault folder: no `..`, no absolute paths, no
//! hidden entries (which covers Git's own `.git` data), and no symbolic links
//! or Windows reparse points anywhere along the way.

use std::io::Write;
use std::path::{Component, Path, PathBuf};

use serde::Serialize;
use tauri::AppHandle;

use crate::error::{Error, Result};
use crate::vault;

/// Is this one path component allowed? Hidden names (`.git`, `.obsidian`…)
/// are the app's business only, and on Windows `name.` / `name ` / `a:b`
/// would reach a different file than the name says.
fn allowed_component(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && !name.ends_with('.')
        && !name.ends_with(' ')
        && !name.contains(['\\', ':', '\0'])
        // Windows 8.3 short names such as `GIT~1` can name `.git`.
        && !name.to_ascii_lowercase().starts_with("git~")
}

/// Does this entry, as it is on disk, lead somewhere else (a symbolic link,
/// or on Windows any reparse point such as a junction)?
fn is_link(meta: &std::fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return true;
        }
    }
    meta.file_type().is_symlink()
}

/// Join a vault-relative path onto the vault root. Rejects anything absolute,
/// with `..`, hidden, or passing through a link, so the result is always a
/// real path inside the vault (the parts that don't exist yet are created by
/// the caller as plain folders and files).
fn resolve(root: &Path, rel: &str) -> Result<PathBuf> {
    let denied = || Error::PathNotAllowed(rel.to_string());
    if rel.is_empty() {
        return Err(denied());
    }
    let mut path = root.to_path_buf();
    for c in Path::new(rel).components() {
        let Component::Normal(name) = c else {
            return Err(denied());
        };
        let Some(name) = name.to_str().filter(|n| allowed_component(n)) else {
            return Err(denied());
        };
        path.push(name);
        match std::fs::symlink_metadata(&path) {
            Ok(meta) if is_link(&meta) => return Err(denied()),
            Ok(_) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
    }
    Ok(path)
}

fn is_note(path: &str) -> bool {
    path.to_ascii_lowercase().ends_with(".md")
}

fn is_hidden(name: &str) -> bool {
    name.starts_with('.')
}

fn walk(root: &Path, dir: &Path, out: &mut Vec<String>) -> Result<()> {
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        if is_hidden(name) || name == "node_modules" {
            continue;
        }
        let path = entry.path();
        // Not followed: a link is neither a dir nor a file here.
        let meta = std::fs::symlink_metadata(&path)?;
        if is_link(&meta) {
            continue;
        }
        if meta.is_dir() {
            walk(root, &path, out)?;
        } else if meta.is_file() && is_note(name) {
            if let Ok(rel) = path.strip_prefix(root) {
                let parts: Vec<_> = rel
                    .components()
                    .filter_map(|c| c.as_os_str().to_str())
                    .collect();
                out.push(parts.join("/"));
            }
        }
    }
    Ok(())
}

fn root(app: &AppHandle) -> Result<PathBuf> {
    Ok(vault::current(app)?.path)
}

/// All `.md` files in the vault, as sorted vault-relative `/` paths.
#[tauri::command]
pub fn notes_list(app: AppHandle) -> Result<Vec<String>> {
    let root = root(&app)?;
    let mut out = Vec::new();
    walk(&root, &root, &mut out)?;
    out.sort_by_key(|p| p.to_lowercase());
    Ok(out)
}

/// A note's text. Only `.md` regular files inside the vault.
fn read_in(root: &Path, path: &str) -> Result<String> {
    if !is_note(path) {
        return Err(Error::PathNotAllowed(path.to_string()));
    }
    let file = resolve(root, path)?;
    if !std::fs::symlink_metadata(&file)?.is_file() {
        return Err(Error::PathNotAllowed(path.to_string()));
    }
    Ok(std::fs::read_to_string(file)?)
}

#[tauri::command]
pub fn notes_read(app: AppHandle, path: String) -> Result<String> {
    read_in(&root(&app)?, &path)
}

/// Notes bigger than this are left out of search and the graph.
const MAX_NOTE_BYTES: u64 = 4 * 1024 * 1024;
/// And all notes together stop here, so a huge vault can't exhaust memory.
const MAX_TOTAL_BYTES: u64 = 128 * 1024 * 1024;

#[derive(Serialize)]
pub struct AllNotes {
    pub notes: Vec<(String, String)>,
    /// Notes left out because of their size (or the total budget).
    pub skipped: Vec<String>,
}

fn read_all_in(root: &Path, max_note: u64, max_total: u64) -> Result<AllNotes> {
    let mut paths = Vec::new();
    walk(root, root, &mut paths)?;
    let mut total = 0u64;
    let mut out = AllNotes {
        notes: Vec::new(),
        skipped: Vec::new(),
    };
    for p in paths {
        let file = root.join(&p);
        let Ok(meta) = std::fs::symlink_metadata(&file) else {
            continue;
        };
        let size = meta.len();
        if size > max_note || total + size > max_total {
            out.skipped.push(p);
            continue;
        }
        if let Ok(text) = std::fs::read_to_string(&file) {
            total += size;
            out.notes.push((p, text));
        }
    }
    Ok(out)
}

/// Every note with its text, for search and the link graph.
#[tauri::command]
pub fn notes_read_all(app: AppHandle) -> Result<AllNotes> {
    read_all_in(&root(&app)?, MAX_NOTE_BYTES, MAX_TOTAL_BYTES)
}

/// Write `bytes` to `file` all or nothing: a temporary file next to it, then
/// a rename over the old one. A full disk or a crash leaves the old note.
fn write_atomic(file: &Path, bytes: &[u8]) -> Result<()> {
    let dir = file
        .parent()
        .ok_or_else(|| Error::Other("No folder for the note".into()))?;
    let name = file
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| Error::Other("Bad note name".into()))?;
    let tmp = dir.join(format!(".{name}.{}.simonides-tmp", std::process::id()));
    let result = (|| -> Result<()> {
        let mut f = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        std::fs::rename(&tmp, file)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

fn write_in(root: &Path, path: &str, content: &str) -> Result<()> {
    if !is_note(path) {
        return Err(Error::Other("Notes must end in .md".into()));
    }
    let file = resolve(root, path)?;
    if std::fs::symlink_metadata(&file).is_ok_and(|meta| !meta.is_file()) {
        return Err(Error::PathNotAllowed(path.to_string()));
    }
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    write_atomic(&file, content.as_bytes())
}

/// Add a note brought in from outside (a `.md` dropped from another app)
/// at `path`, or at `name-1.md`, `name-2.md`… if that is taken. Never
/// overwrites. Returns the path actually written.
fn import_in(root: &Path, path: &str, content: &str) -> Result<String> {
    if !is_note(path) {
        return Err(Error::Other("Notes must end in .md".into()));
    }
    let rel = free_path(root, path)?;
    let file = resolve(root, &rel)?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut f = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&file)?;
    f.write_all(content.as_bytes())?;
    f.sync_all()?;
    Ok(rel)
}

#[tauri::command]
pub fn notes_import(app: AppHandle, path: String, content: String) -> Result<String> {
    import_in(&root(&app)?, &path, &content)
}

/// Write a note, creating parent folders as needed.
#[tauri::command]
pub fn notes_write(app: AppHandle, path: String, content: String) -> Result<()> {
    write_in(&root(&app)?, &path, &content)
}

/// Rename (or move) a note or folder inside the vault. Fails if the target
/// already exists, except for a case-only change of the same entry
/// (`idea.md` → `Idea.md`), which case-insensitive file systems report as
/// existing.
fn rename_in(root: &Path, from: &str, to: &str) -> Result<()> {
    let src = resolve(root, from)?;
    let dst = resolve(root, to)?;
    let Ok(meta) = std::fs::symlink_metadata(&src) else {
        return Err(Error::Other(format!("Not found: {from}")));
    };
    if meta.is_file() && !(is_note(from) && is_note(to)) {
        return Err(Error::Other("Notes must end in .md".into()));
    }
    if !meta.is_file() && !meta.is_dir() {
        return Err(Error::PathNotAllowed(from.to_string()));
    }
    let same_entry = from.eq_ignore_ascii_case(to)
        && std::fs::canonicalize(&src).ok() == std::fs::canonicalize(&dst).ok();
    if dst.exists() && !same_entry {
        return Err(Error::PathExists(to.to_string()));
    }
    if let Some(dir) = dst.parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::rename(src, dst)?;
    Ok(())
}

#[tauri::command]
pub fn notes_rename(app: AppHandle, from: String, to: String) -> Result<()> {
    rename_in(&root(&app)?, &from, &to)
}

/// Folders with nothing in them (except hidden files), so a folder just
/// created from the app shows in the tree before it has notes.
fn walk_empty_dirs(root: &Path, dir: &Path, out: &mut Vec<String>) -> Result<bool> {
    let mut empty = true;
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        if is_hidden(name) {
            continue;
        }
        if name == "node_modules" {
            empty = false;
            continue;
        }
        let meta = std::fs::symlink_metadata(entry.path())?;
        if meta.is_dir() && !is_link(&meta) {
            if !walk_empty_dirs(root, &entry.path(), out)? {
                empty = false;
            }
        } else {
            empty = false;
        }
    }
    if empty && dir != root {
        if let Ok(rel) = dir.strip_prefix(root) {
            let parts: Vec<_> = rel
                .components()
                .filter_map(|c| c.as_os_str().to_str())
                .collect();
            out.push(parts.join("/"));
        }
    }
    Ok(empty)
}

#[tauri::command]
pub fn notes_empty_dirs(app: AppHandle) -> Result<Vec<String>> {
    let root = root(&app)?;
    let mut out = Vec::new();
    walk_empty_dirs(&root, &root, &mut out)?;
    out.sort_by_key(|p| p.to_lowercase());
    Ok(out)
}

fn mkdir_in(root: &Path, path: &str) -> Result<()> {
    let dir = resolve(root, path)?;
    if dir.exists() {
        return Err(Error::PathExists(path.to_string()));
    }
    std::fs::create_dir_all(dir)?;
    Ok(())
}

#[tauri::command]
pub fn notes_mkdir(app: AppHandle, path: String) -> Result<()> {
    mkdir_in(&root(&app)?, &path)
}

/// The note or folder to delete, after checking it is one.
fn delete_target(root: &Path, path: &str) -> Result<PathBuf> {
    let target = resolve(root, path)?;
    let meta = std::fs::symlink_metadata(&target)?;
    if meta.is_dir() || (meta.is_file() && is_note(path)) {
        Ok(target)
    } else {
        Err(Error::Other(format!("Not a note: {path}")))
    }
}

/// Move a note, or a folder with everything in it, to the system trash, so
/// it can be restored from there (including files Git doesn't track).
#[tauri::command]
pub fn notes_delete(app: AppHandle, path: String) -> Result<()> {
    let target = delete_target(&root(&app)?, &path)?;
    let mut trash = trash::TrashContext::default();
    #[cfg(target_os = "macos")]
    {
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        // The default asks Finder, which needs an automation permission.
        trash.set_delete_method(DeleteMethod::NsFileManager);
    }
    trash
        .delete(&target)
        .map_err(|e| Error::Other(format!("Could not move {path} to the trash: {e}")))
}

/// Files in a folder that Git can't bring back (untracked or ignored), so
/// the delete dialog can say so.
fn untracked_in(root: &Path, path: &str) -> Result<usize> {
    resolve(root, path)?;
    let Ok(repo) = git2::Repository::open(root) else {
        return Ok(0);
    };
    let mut opts = git2::StatusOptions::new();
    opts.include_untracked(true)
        .recurse_untracked_dirs(true)
        .include_ignored(true)
        .recurse_ignored_dirs(true)
        .pathspec(format!("{path}/"));
    let count = repo
        .statuses(Some(&mut opts))?
        .iter()
        .filter(|e| {
            let s = e.status();
            s.is_wt_new() || s.is_ignored() || s.is_wt_modified()
        })
        .count();
    Ok(count)
}

#[tauri::command]
pub fn notes_untracked(app: AppHandle, path: String) -> Result<usize> {
    untracked_in(&root(&app)?, &path)
}

const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp"];

/// First free path for `rel`: `img.png`, else `img-1.png`, `img-2.png`…
fn free_path(root: &Path, rel: &str) -> Result<String> {
    if !resolve(root, rel)?.exists() {
        return Ok(rel.to_string());
    }
    let (stem, ext) = match rel.rfind('.') {
        Some(i) if i > rel.rfind('/').map_or(0, |s| s + 1) => (&rel[..i], &rel[i..]),
        _ => (rel, ""),
    };
    (1..10_000)
        .map(|n| format!("{stem}-{n}{ext}"))
        .find(|p| resolve(root, p).map(|f| !f.exists()).unwrap_or(false))
        .ok_or_else(|| Error::PathExists(rel.to_string()))
}

fn percent_decode(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = std::str::from_utf8(bytes.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn save_attachment_in(root: &Path, rel: &str, data: &[u8]) -> Result<String> {
    let ext = rel.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    if !rel.contains('.') || !IMAGE_EXTENSIONS.contains(&ext.as_str()) {
        return Err(Error::Other(format!("Not an image: {rel}")));
    }
    let rel = free_path(root, rel)?;
    let file = resolve(root, &rel)?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    // `create_new` never replaces an existing file (nor follows a link).
    let mut f = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&file)?;
    f.write_all(data)?;
    Ok(rel)
}

/// Save an image pasted or dropped into the editor. The body is the raw file;
/// the `path` header is the wanted vault-relative path (percent-encoded).
/// Never overwrites: returns the path actually written.
#[tauri::command]
pub fn attachment_save(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err(Error::Other("Expected the image bytes".into()));
    };
    let rel = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .and_then(percent_decode)
        .ok_or_else(|| Error::Other("Missing attachment path".into()))?;
    save_attachment_in(&root(&app)?, &rel, data)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_vault() -> PathBuf {
        // Tests run in parallel and the macOS clock only ticks in microseconds,
        // so a counter keeps two tests from sharing a folder.
        static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let dir = std::env::temp_dir().join(format!(
            "simonides-rename-{}-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(dir.join("folder")).unwrap();
        std::fs::write(dir.join("folder/a.md"), "a").unwrap();
        std::fs::write(dir.join("b.md"), "b").unwrap();
        dir
    }

    #[test]
    fn rename_note_and_folder() {
        let root = temp_vault();
        rename_in(&root, "folder/a.md", "folder/c.md").unwrap();
        assert_eq!(
            std::fs::read_to_string(root.join("folder/c.md")).unwrap(),
            "a"
        );
        rename_in(&root, "folder", "renamed").unwrap();
        assert!(root.join("renamed/c.md").is_file());
        assert!(!root.join("folder").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rename_refuses_bad_targets() {
        let root = temp_vault();
        assert!(matches!(
            rename_in(&root, "folder/a.md", "b.md"),
            Err(Error::PathExists(_))
        ));
        assert!(rename_in(&root, "b.md", "b.txt").is_err());
        assert!(rename_in(&root, "b.md", "../b.md").is_err());
        assert!(rename_in(&root, "missing.md", "x.md").is_err());
        assert_eq!(std::fs::read_to_string(root.join("b.md")).unwrap(), "b");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rename_allows_case_change() {
        let root = temp_vault();
        rename_in(&root, "b.md", "B.md").unwrap();
        let names: Vec<_> = std::fs::read_dir(&root)
            .unwrap()
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .collect();
        assert!(names.contains(&"B.md".to_string()), "{names:?}");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn free_path_never_overwrites() {
        let root = temp_vault();
        assert_eq!(free_path(&root, "new.md").unwrap(), "new.md");
        assert_eq!(free_path(&root, "b.md").unwrap(), "b-1.md");
        std::fs::write(root.join("b-1.md"), "").unwrap();
        assert_eq!(free_path(&root, "b.md").unwrap(), "b-2.md");
        assert_eq!(free_path(&root, "folder/a.md").unwrap(), "folder/a-1.md");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn mkdir_delete_and_empty_dirs() {
        let root = temp_vault();
        mkdir_in(&root, "new/inner").unwrap();
        assert!(matches!(
            mkdir_in(&root, "folder"),
            Err(Error::PathExists(_))
        ));
        let mut empty = Vec::new();
        walk_empty_dirs(&root, &root, &mut empty).unwrap();
        empty.sort();
        assert_eq!(empty, vec!["new".to_string(), "new/inner".to_string()]);

        assert!(delete_target(&root, "b.md").is_ok());
        assert!(delete_target(&root, "folder").is_ok());
        assert!(delete_target(&root, "../x").is_err());
        std::fs::write(root.join("img.png"), "").unwrap();
        assert!(delete_target(&root, "img.png").is_err());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn percent_decoding() {
        assert_eq!(
            percent_decode("a%2Fb%20c.png").as_deref(),
            Some("a/b c.png")
        );
        assert_eq!(percent_decode("%C3%B1.png").as_deref(), Some("ñ.png"));
        assert_eq!(percent_decode("%zz"), None);
    }

    #[test]
    fn resolve_rejects_escapes() {
        let root = Path::new("/vault");
        assert!(resolve(root, "a/b.md").is_ok());
        assert!(resolve(root, "../x.md").is_err());
        assert!(resolve(root, "a/../../x.md").is_err());
        assert!(resolve(root, "/etc/passwd").is_err());
        assert!(resolve(root, "").is_err());
        assert!(resolve(root, ".git/config").is_err());
        assert!(resolve(root, "a/.git/config").is_err());
        assert!(resolve(root, ".GIT/HEAD").is_err());
        assert!(resolve(root, "GIT~1/config").is_err());
        assert!(resolve(root, "a./b.md").is_err());
        assert!(resolve(root, "a:b.md").is_err());
    }

    #[test]
    fn ordinary_note_and_attachment_operations() {
        let root = temp_vault();
        write_in(&root, "new/dir/n.md", "hello").unwrap();
        assert_eq!(read_in(&root, "new/dir/n.md").unwrap(), "hello");
        write_in(&root, "new/dir/n.md", "again").unwrap();
        assert_eq!(read_in(&root, "new/dir/n.md").unwrap(), "again");
        // No temporary file is left behind.
        let names: Vec<_> = std::fs::read_dir(root.join("new/dir"))
            .unwrap()
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .collect();
        assert_eq!(names, vec!["n.md".to_string()]);
        assert!(write_in(&root, "x.txt", "no").is_err());
        assert!(read_in(&root, "folder").is_err());
        std::fs::write(root.join("secret.txt"), "s").unwrap();
        assert!(read_in(&root, "secret.txt").is_err());

        let rel = save_attachment_in(&root, "folder/attachments/i.png", b"png").unwrap();
        assert_eq!(rel, "folder/attachments/i.png");
        let rel = save_attachment_in(&root, "folder/attachments/i.png", b"png2").unwrap();
        assert_eq!(rel, "folder/attachments/i-1.png");
        assert_eq!(
            std::fs::read(root.join("folder/attachments/i.png")).unwrap(),
            b"png"
        );
        assert!(save_attachment_in(&root, "x.md", b"").is_err());
        assert!(save_attachment_in(&root, ".git/x.png", b"").is_err());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn protected_git_directory() {
        let root = temp_vault();
        std::fs::create_dir_all(root.join(".git")).unwrap();
        std::fs::write(root.join(".git/config"), "[core]").unwrap();
        assert!(read_in(&root, ".git/config.md").is_err());
        assert!(write_in(&root, ".git/hooks/x.md", "x").is_err());
        assert!(delete_target(&root, ".git").is_err());
        assert!(rename_in(&root, ".git", "g").is_err());
        assert!(rename_in(&root, "b.md", ".git/b.md").is_err());
        assert!(mkdir_in(&root, ".git/x").is_err());
        assert!(root.join(".git/config").is_file());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn counts_files_git_cannot_restore() {
        let root = temp_vault();
        let repo = git2::Repository::init(&root).unwrap();
        let mut index = repo.index().unwrap();
        index.add_path(Path::new("folder/a.md")).unwrap();
        index.write().unwrap();
        let tree = repo.find_tree(index.write_tree().unwrap()).unwrap();
        let sig = git2::Signature::now("t", "t@example.com").unwrap();
        repo.commit(Some("HEAD"), &sig, &sig, "init", &tree, &[])
            .unwrap();
        assert_eq!(untracked_in(&root, "folder").unwrap(), 0);
        std::fs::write(root.join("folder/new.md"), "n").unwrap();
        std::fs::write(root.join("folder/a.md"), "changed").unwrap();
        std::fs::write(root.join("b-other.md"), "outside the folder").unwrap();
        assert_eq!(untracked_in(&root, "folder").unwrap(), 2);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn import_never_overwrites() {
        let root = temp_vault();
        assert_eq!(
            import_in(&root, "folder/new.md", "x").unwrap(),
            "folder/new.md"
        );
        assert_eq!(
            import_in(&root, "folder/a.md", "y").unwrap(),
            "folder/a-1.md"
        );
        assert_eq!(
            std::fs::read_to_string(root.join("folder/a.md")).unwrap(),
            "a"
        );
        assert_eq!(
            import_in(&root, "sub/dir/n.md", "z").unwrap(),
            "sub/dir/n.md"
        );
        assert!(import_in(&root, "x.txt", "").is_err());
        assert!(import_in(&root, ".git/x.md", "").is_err());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn read_all_budget() {
        let root = temp_vault();
        std::fs::write(root.join("big.md"), "x".repeat(100)).unwrap();
        let all = read_all_in(&root, 50, 1000).unwrap();
        assert_eq!(all.skipped, vec!["big.md".to_string()]);
        assert_eq!(all.notes.len(), 2);
        let all = read_all_in(&root, 1000, 101).unwrap();
        assert_eq!(all.notes.len() + all.skipped.len(), 3);
        assert!(!all.skipped.is_empty());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn links_are_never_followed() {
        use std::os::unix::fs::symlink;
        let root = temp_vault();
        let outside = root.with_extension("outside");
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(outside.join("o.md"), "outside").unwrap();
        // A linked parent folder and a linked leaf file.
        symlink(&outside, root.join("linked")).unwrap();
        symlink(outside.join("o.md"), root.join("leaf.md")).unwrap();
        // A link into Git's data under an innocent name.
        std::fs::create_dir_all(root.join(".git")).unwrap();
        symlink(root.join(".git"), root.join("meta")).unwrap();

        assert!(read_in(&root, "linked/o.md").is_err());
        assert!(read_in(&root, "leaf.md").is_err());
        assert!(write_in(&root, "linked/o.md", "pwned").is_err());
        assert!(write_in(&root, "linked/new.md", "pwned").is_err());
        assert!(write_in(&root, "leaf.md", "pwned").is_err());
        assert!(write_in(&root, "meta/x.md", "pwned").is_err());
        assert!(rename_in(&root, "linked", "other").is_err());
        assert!(rename_in(&root, "b.md", "linked/b.md").is_err());
        assert!(delete_target(&root, "linked").is_err());
        assert!(delete_target(&root, "leaf.md").is_err());
        assert!(mkdir_in(&root, "linked/sub").is_err());
        assert!(save_attachment_in(&root, "linked/i.png", b"x").is_err());
        assert_eq!(
            std::fs::read_to_string(outside.join("o.md")).unwrap(),
            "outside"
        );
        assert!(!outside.join("new.md").exists());
        assert!(!root.join(".git/x.md").exists());

        // Listing skips links too.
        let mut listed = Vec::new();
        walk(&root, &root, &mut listed).unwrap();
        listed.sort();
        assert_eq!(listed, vec!["b.md".to_string(), "folder/a.md".to_string()]);
        let all = read_all_in(&root, MAX_NOTE_BYTES, MAX_TOTAL_BYTES).unwrap();
        assert!(all.notes.iter().all(|(_, t)| t != "outside"));

        std::fs::remove_dir_all(root).unwrap();
        std::fs::remove_dir_all(outside).unwrap();
    }
}
