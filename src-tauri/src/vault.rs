//! The vault is one GitHub repo cloned to this machine. Which repo is
//! selected is machine-local state, kept in the OS app-config dir and
//! never written into the repo itself.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::error::{Error, Result};
use crate::github;

#[derive(Serialize, Deserialize, Clone)]
pub struct Vault {
    /// `owner/name` on GitHub.
    pub full_name: String,
    /// Local clone location.
    pub path: PathBuf,
}

#[derive(Serialize, Deserialize, Default)]
struct Config {
    vault: Option<Vault>,
}

fn config_path(app: &AppHandle) -> Result<PathBuf> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| Error::Other(e.to_string()))?;
    Ok(dir.join("config.json"))
}

fn load_config(app: &AppHandle) -> Result<Config> {
    match std::fs::read(config_path(app)?) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes).unwrap_or_default()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Config::default()),
        Err(e) => Err(e.into()),
    }
}

fn save_config(app: &AppHandle, config: &Config) -> Result<()> {
    let path = config_path(app)?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let json = serde_json::to_vec_pretty(config).map_err(|e| Error::Other(e.to_string()))?;
    std::fs::write(path, json)?;
    Ok(())
}

fn parse_full_name(full_name: &str) -> Result<(&str, &str)> {
    let (owner, name) = full_name.split_once('/').ok_or(Error::InvalidRepoName)?;
    if !github::valid_repo_name(owner) || !github::valid_repo_name(name) {
        return Err(Error::InvalidRepoName);
    }
    Ok((owner, name))
}

/// HTTPS credentials for libgit2 using the GitHub token. Gives up after one
/// attempt so a bad token fails instead of retrying forever.
pub fn git_callbacks(token: String) -> git2::RemoteCallbacks<'static> {
    let mut callbacks = git2::RemoteCallbacks::new();
    let mut tried = false;
    callbacks.credentials(move |_url, _user, _allowed| {
        if tried {
            return Err(git2::Error::from_str("GitHub rejected the stored token"));
        }
        tried = true;
        git2::Cred::userpass_plaintext("x-access-token", &token)
    });
    callbacks
}

fn points_at(repo: &git2::Repository, full_name: &str) -> bool {
    repo.find_remote("origin")
        .ok()
        .and_then(|r| {
            r.url()
                .ok()
                .map(|u| u.trim_end_matches(".git").to_ascii_lowercase())
        })
        .is_some_and(|u| u.ends_with(&format!("github.com/{}", full_name.to_ascii_lowercase())))
}

fn clone_or_reuse(url: &str, full_name: &str, dest: &Path, token: String) -> Result<()> {
    if dest.exists() {
        if let Ok(repo) = git2::Repository::open(dest) {
            if points_at(&repo, full_name) {
                return Ok(());
            }
        }
        if std::fs::read_dir(dest)?.next().is_some() {
            return Err(Error::FolderInUse(dest.display().to_string()));
        }
    }
    std::fs::create_dir_all(dest)?;
    let mut fetch = git2::FetchOptions::new();
    fetch.remote_callbacks(git_callbacks(token));
    git2::build::RepoBuilder::new()
        .fetch_options(fetch)
        .clone(url, dest)?;
    Ok(())
}

/// The selected vault, if any and if its folder still exists.
#[tauri::command]
pub fn vault_get(app: AppHandle) -> Result<Option<Vault>> {
    Ok(load_config(&app)?
        .vault
        .filter(|v| v.path.join(".git").exists()))
}

/// The selected vault, or an error when none is selected.
pub fn current(app: &AppHandle) -> Result<Vault> {
    vault_get(app.clone())?.ok_or_else(|| Error::Other("No notes repository selected".into()))
}

/// Clone the repo (or reuse an existing clone) and make it the vault.
#[tauri::command]
pub async fn vault_select(app: AppHandle, full_name: String) -> Result<Vault> {
    let (owner, name) = parse_full_name(&full_name)?;
    let token = github::require_token()?;
    let docs = app
        .path()
        .document_dir()
        .map_err(|e| Error::Other(e.to_string()))?;
    let dest = docs.join("simonides-md").join(owner).join(name);
    let url = format!("https://github.com/{owner}/{name}.git");

    let (fname, d) = (full_name.clone(), dest.clone());
    tauri::async_runtime::spawn_blocking(move || clone_or_reuse(&url, &fname, &d, token))
        .await
        .map_err(|e| Error::Other(e.to_string()))??;

    let vault = Vault {
        full_name,
        path: dest,
    };
    let mut config = load_config(&app)?;
    config.vault = Some(vault.clone());
    save_config(&app, &config)?;
    Ok(vault)
}

/// Forget the selected vault (the local clone is left on disk).
#[tauri::command]
pub fn vault_forget(app: AppHandle) -> Result<()> {
    let mut config = load_config(&app)?;
    config.vault = None;
    save_config(&app, &config)
}
