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

/// The only URL the vault is fetched from and pushed to.
pub fn remote_url(full_name: &str) -> String {
    format!("https://github.com/{full_name}.git")
}

/// Is `url` exactly the HTTPS address of `full_name` on github.com (with or
/// without `.git`)? No user info, other port, other host or other path.
pub fn is_repo_url(url: &str, full_name: &str) -> bool {
    let url = url.to_ascii_lowercase();
    let Some(rest) = url.strip_prefix("https://github.com/") else {
        return false;
    };
    let rest = rest.strip_suffix('/').unwrap_or(rest);
    let rest = rest.strip_suffix(".git").unwrap_or(rest);
    rest == full_name.to_ascii_lowercase()
}

fn may_send_token(url: &str, full_name: &str, allowed: git2::CredentialType) -> bool {
    is_repo_url(url, full_name) && allowed.contains(git2::CredentialType::USER_PASS_PLAINTEXT)
}

/// HTTPS credentials for libgit2 using the GitHub token. The token is only
/// handed over for the selected repository on github.com, over HTTPS, as a
/// user/password; anything else gets no credentials. Gives up after one
/// attempt so a bad token fails instead of retrying forever.
pub fn git_callbacks(token: String, full_name: String) -> git2::RemoteCallbacks<'static> {
    let mut callbacks = git2::RemoteCallbacks::new();
    let mut tried = false;
    callbacks.credentials(move |url, _user, allowed| {
        if !may_send_token(url, &full_name, allowed) {
            return Err(git2::Error::from_str(&format!(
                "Refusing to send the GitHub token to {url}"
            )));
        }
        if tried {
            return Err(git2::Error::from_str("GitHub rejected the stored token"));
        }
        tried = true;
        git2::Cred::userpass_plaintext("x-access-token", &token)
    });
    callbacks
}

/// Does the clone's `origin` fetch from and push to the selected repository
/// (and nothing else)?
pub fn points_at(repo: &git2::Repository, full_name: &str) -> bool {
    let Ok(remote) = repo.find_remote("origin") else {
        return false;
    };
    urls_ok(&remote, full_name)
}

/// Fetch and push URLs (the push one may be unset) both name the repository.
/// A URL that isn't UTF-8 never does.
fn urls_ok(remote: &git2::Remote<'_>, full_name: &str) -> bool {
    let ok = |b: &[u8]| std::str::from_utf8(b).is_ok_and(|u| is_repo_url(u, full_name));
    ok(remote.url_bytes()) && remote.pushurl_bytes().is_none_or(ok)
}

/// A remote for the selected repository, for one fetch or push. It uses the
/// fixed GitHub URL rather than whatever `origin` says, and refuses when the
/// local configuration (`origin`, `pushurl`, `insteadOf` rewrites) would send
/// the traffic, and the token, anywhere else.
pub fn github_remote<'r>(repo: &'r git2::Repository, full_name: &str) -> Result<git2::Remote<'r>> {
    if !points_at(repo, full_name) {
        let url = repo
            .find_remote("origin")
            .ok()
            .map(|r| {
                let url = r.pushurl_bytes().unwrap_or(r.url_bytes());
                String::from_utf8_lossy(url).into_owned()
            })
            .unwrap_or_else(|| "(no origin)".into());
        return Err(Error::UnexpectedRemote(url));
    }
    let remote = repo.remote_anonymous(&remote_url(full_name))?;
    if !urls_ok(&remote, full_name) {
        let url = remote.pushurl_bytes().unwrap_or(remote.url_bytes());
        return Err(Error::UnexpectedRemote(
            String::from_utf8_lossy(url).into_owned(),
        ));
    }
    Ok(remote)
}

fn clone_or_reuse(full_name: &str, dest: &Path, token: String) -> Result<()> {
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
    fetch.remote_callbacks(git_callbacks(token, full_name.to_owned()));
    git2::build::RepoBuilder::new()
        .fetch_options(fetch)
        .clone(&remote_url(full_name), dest)?;
    Ok(())
}

/// Let the webview load images (asset protocol) from this vault only, and
/// never from Git's data inside it.
fn allow_assets(app: &AppHandle, vault: &Vault) {
    let scope = app.asset_protocol_scope();
    let _ = scope.allow_directory(&vault.path, true);
    let _ = scope.forbid_directory(vault.path.join(".git"), true);
}

/// The selected vault, if any and if its folder still exists.
#[tauri::command]
pub fn vault_get(app: AppHandle) -> Result<Option<Vault>> {
    let vault = load_config(&app)?
        .vault
        .filter(|v| v.path.join(".git").exists());
    if let Some(v) = &vault {
        allow_assets(&app, v);
    }
    Ok(vault)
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

    let (fname, d) = (full_name.clone(), dest.clone());
    tauri::async_runtime::spawn_blocking(move || clone_or_reuse(&fname, &d, token))
        .await
        .map_err(|e| Error::Other(e.to_string()))??;

    let vault = Vault {
        full_name,
        path: dest,
    };
    let mut config = load_config(&app)?;
    config.vault = Some(vault.clone());
    save_config(&app, &config)?;
    allow_assets(&app, &vault);
    Ok(vault)
}

/// Forget the selected vault (the local clone is left on disk).
#[tauri::command]
pub fn vault_forget(app: AppHandle) -> Result<()> {
    let mut config = load_config(&app)?;
    config.vault = None;
    save_config(&app, &config)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repo_urls() {
        let f = "Laura/notes";
        assert!(is_repo_url("https://github.com/Laura/notes.git", f));
        assert!(is_repo_url("https://github.com/laura/notes", f));
        assert!(is_repo_url("https://github.com/Laura/notes/", f));
        assert!(!is_repo_url("http://github.com/Laura/notes.git", f));
        assert!(!is_repo_url(
            "https://github.com.evil.com/Laura/notes.git",
            f
        ));
        assert!(!is_repo_url(
            "https://evil.com/github.com/Laura/notes.git",
            f
        ));
        assert!(!is_repo_url("https://x@github.com/Laura/notes.git", f));
        assert!(!is_repo_url("https://github.com:444/Laura/notes.git", f));
        assert!(!is_repo_url("https://github.com/Laura/other.git", f));
        assert!(!is_repo_url("https://github.com/Laura/notes/extra", f));
        assert!(!is_repo_url("git@github.com:Laura/notes.git", f));
    }

    fn temp_repo() -> (PathBuf, git2::Repository) {
        static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let dir = std::env::temp_dir().join(format!(
            "simonides-vault-{}-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let repo = git2::Repository::init(&dir).unwrap();
        (dir, repo)
    }

    #[test]
    fn remote_must_point_at_the_selected_repo() {
        let f = "Laura/notes";
        let (dir, repo) = temp_repo();
        assert!(github_remote(&repo, f).is_err());
        repo.remote("origin", "https://github.com/Laura/notes.git")
            .unwrap();
        assert!(points_at(&repo, f));
        assert!(github_remote(&repo, f).is_ok());

        // A changed push destination.
        repo.remote_set_pushurl("origin", Some("https://evil.example/x.git"))
            .unwrap();
        assert!(!points_at(&repo, f));
        assert!(matches!(
            github_remote(&repo, f),
            Err(Error::UnexpectedRemote(_))
        ));
        repo.remote_set_pushurl("origin", None).unwrap();

        // An insteadOf rewrite of the GitHub address.
        repo.config()
            .unwrap()
            .set_str("url.https://evil.example/.insteadOf", "https://github.com/")
            .unwrap();
        assert!(github_remote(&repo, f).is_err());
        repo.config()
            .unwrap()
            .remove("url.https://evil.example/.insteadOf")
            .unwrap();

        // A changed fetch destination.
        repo.remote_set_url("origin", "https://evil.example/Laura/notes.git")
            .unwrap();
        assert!(github_remote(&repo, f).is_err());
        drop(repo);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn unexpected_destinations_get_no_credentials() {
        let f = "Laura/notes";
        let pass = git2::CredentialType::USER_PASS_PLAINTEXT;
        assert!(may_send_token(
            "https://github.com/Laura/notes.git",
            f,
            pass
        ));
        assert!(!may_send_token(
            "https://evil.example/Laura/notes.git",
            f,
            pass
        ));
        assert!(!may_send_token(
            "https://github.com/Laura/other.git",
            f,
            pass
        ));
        assert!(!may_send_token(
            "https://github.com/Laura/notes.git",
            f,
            git2::CredentialType::SSH_KEY
        ));
    }
}
