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
        && rel_path.components().all(|c| matches!(c, Component::Normal(_)));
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
                let parts: Vec<_> = rel.components().filter_map(|c| c.as_os_str().to_str()).collect();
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
        .filter_map(|p| std::fs::read_to_string(root.join(&p)).ok().map(|text| (p, text)))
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

#[cfg(test)]
mod tests {
    use super::*;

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
