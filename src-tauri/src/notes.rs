//! Reading and writing notes inside the selected vault. All paths coming
//! from the frontend are vault-relative with `/` separators and are checked
//! so they can never escape the vault folder.

use std::path::{Component, Path, PathBuf};

use tauri::AppHandle;

use crate::error::{Error, Result};
use crate::vault;

/// Join a vault-relative path onto the vault root, rejecting anything that
/// is absolute or contains `..`, so a path can't escape the vault.
fn resolve(root: &Path, rel: &str) -> Result<PathBuf> {
    let rel_path = Path::new(rel);
    let ok = !rel.is_empty()
        && rel_path
            .components()
            .all(|c| matches!(c, Component::Normal(_)));
    if !ok {
        return Err(Error::Other(format!("Invalid note path: {rel}")));
    }
    Ok(root.join(rel_path))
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
        let ft = entry.file_type()?;
        if ft.is_dir() {
            walk(root, &path, out)?;
        } else if ft.is_file() && name.to_ascii_lowercase().ends_with(".md") {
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

#[tauri::command]
pub fn notes_read(app: AppHandle, path: String) -> Result<String> {
    Ok(std::fs::read_to_string(resolve(&root(&app)?, &path)?)?)
}

/// Every note with its text, for building the link graph.
#[tauri::command]
pub fn notes_read_all(app: AppHandle) -> Result<Vec<(String, String)>> {
    let root = root(&app)?;
    let mut paths = Vec::new();
    walk(&root, &root, &mut paths)?;
    Ok(paths
        .into_iter()
        .filter_map(|p| {
            std::fs::read_to_string(root.join(&p))
                .ok()
                .map(|text| (p, text))
        })
        .collect())
}

/// Write a note, creating parent folders as needed.
#[tauri::command]
pub fn notes_write(app: AppHandle, path: String, content: String) -> Result<()> {
    if !path.to_ascii_lowercase().ends_with(".md") {
        return Err(Error::Other("Notes must end in .md".into()));
    }
    let file = resolve(&root(&app)?, &path)?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::write(file, content)?;
    Ok(())
}

/// Rename (or move) a note or folder inside the vault. Fails if the target
/// already exists, except for a case-only change of the same entry
/// (`idea.md` → `Idea.md`), which case-insensitive file systems report as
/// existing.
fn rename_in(root: &Path, from: &str, to: &str) -> Result<()> {
    let src = resolve(root, from)?;
    let dst = resolve(root, to)?;
    if !src.exists() {
        return Err(Error::Other(format!("Not found: {from}")));
    }
    if src.is_file() && !to.to_ascii_lowercase().ends_with(".md") {
        return Err(Error::Other("Notes must end in .md".into()));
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
        if entry.file_type()?.is_dir() {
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

/// Delete a note, or a folder with everything in it. Git keeps the history,
/// so a deleted note can still be found in earlier commits.
fn delete_in(root: &Path, path: &str) -> Result<()> {
    let target = resolve(root, path)?;
    let meta = std::fs::symlink_metadata(&target)?;
    if meta.is_dir() {
        std::fs::remove_dir_all(target)?;
    } else if path.to_ascii_lowercase().ends_with(".md") {
        std::fs::remove_file(target)?;
    } else {
        return Err(Error::Other(format!("Not a note: {path}")));
    }
    Ok(())
}

#[tauri::command]
pub fn notes_delete(app: AppHandle, path: String) -> Result<()> {
    delete_in(&root(&app)?, &path)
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
    let ext = rel.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    if !IMAGE_EXTENSIONS.contains(&ext.as_str()) {
        return Err(Error::Other(format!("Not an image: {rel}")));
    }
    let root = root(&app)?;
    let rel = free_path(&root, &rel)?;
    let file = resolve(&root, &rel)?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::write(file, data)?;
    Ok(rel)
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

        delete_in(&root, "b.md").unwrap();
        assert!(!root.join("b.md").exists());
        delete_in(&root, "folder").unwrap();
        assert!(!root.join("folder").exists());
        assert!(delete_in(&root, "../x").is_err());
        std::fs::write(root.join("img.png"), "").unwrap();
        assert!(delete_in(&root, "img.png").is_err());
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
    }
}
