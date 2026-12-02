//! Git sync for the vault: commit everything, fetch, merge, push.
//!
//! Conflicts are never resolved silently: if GitHub and this computer
//! changed the same lines, nothing is merged or pushed and the conflicting
//! files are reported. The local commit stays, so no work is lost.

use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Mutex;

use git2::{
    build::CheckoutBuilder, AutotagOption, ErrorCode, FetchOptions, IndexAddOption, Oid, PushOptions,
    Repository, Signature, StatusOptions,
};
use serde::Serialize;
use tauri::AppHandle;

use crate::error::{Error, Result};
use crate::{github, vault};

/// Only one sync at a time.
static SYNC_LOCK: Mutex<()> = Mutex::new(());

#[derive(Serialize)]
pub struct SyncStatus {
    /// Files changed locally and not yet committed.
    pub changed: usize,
    /// Local commits not yet on GitHub.
    pub ahead: usize,
    /// GitHub commits not yet here (as of the last fetch).
    pub behind: usize,
}

#[derive(Serialize)]
#[serde(tag = "result", rename_all = "snake_case")]
pub enum SyncResult {
    Synced { status: SyncStatus, pulled: bool, pushed: bool },
    Conflict { files: Vec<String> },
}

fn open(app: &AppHandle) -> Result<Repository> {
    Ok(Repository::open(vault::current(app)?.path)?)
}

fn branch_name(repo: &Repository) -> Result<String> {
    match repo.head() {
        Ok(head) => Ok(head.shorthand().unwrap_or("main").to_owned()),
        Err(e) if e.code() == ErrorCode::UnbornBranch => {
            let head = repo.find_reference("HEAD")?;
            let target = head.symbolic_target()?.unwrap_or("refs/heads/main");
            Ok(target.trim_start_matches("refs/heads/").to_owned())
        }
        Err(e) => Err(e.into()),
    }
}

fn changed_count(repo: &Repository) -> Result<usize> {
    let mut opts = StatusOptions::new();
    opts.include_untracked(true).recurse_untracked_dirs(true).include_ignored(false);
    Ok(repo.statuses(Some(&mut opts))?.len())
}

fn local_oid(repo: &Repository, branch: &str) -> Option<Oid> {
    repo.refname_to_id(&format!("refs/heads/{branch}")).ok()
}

fn remote_oid(repo: &Repository, branch: &str) -> Option<Oid> {
    repo.refname_to_id(&format!("refs/remotes/origin/{branch}")).ok()
}

fn ahead_behind(repo: &Repository, branch: &str) -> Result<(usize, usize)> {
    match (local_oid(repo, branch), remote_oid(repo, branch)) {
        (Some(l), Some(r)) => Ok(repo.graph_ahead_behind(l, r)?),
        (Some(l), None) => {
            let mut walk = repo.revwalk()?;
            walk.push(l)?;
            Ok((walk.count(), 0))
        }
        _ => Ok((0, 0)),
    }
}

fn status(repo: &Repository) -> Result<SyncStatus> {
    let branch = branch_name(repo)?;
    let (ahead, behind) = ahead_behind(repo, &branch)?;
    Ok(SyncStatus { changed: changed_count(repo)?, ahead, behind })
}

/// Stage every change (including deletions) and commit if anything changed.
fn commit_all(repo: &Repository, sig: &Signature) -> Result<bool> {
    let mut index = repo.index()?;
    index.add_all(["*"].iter(), IndexAddOption::DEFAULT, None)?;
    index.update_all(["*"].iter(), None)?;
    index.write()?;
    let tree_id = index.write_tree()?;
    let parent = repo.head().ok().and_then(|h| h.peel_to_commit().ok());
    if parent.as_ref().is_some_and(|p| p.tree_id() == tree_id) {
        return Ok(false);
    }
    let tree = repo.find_tree(tree_id)?;
    let parents: Vec<_> = parent.iter().collect();
    repo.commit(Some("HEAD"), sig, sig, "Update notes", &tree, &parents)?;
    Ok(true)
}

fn fetch(repo: &Repository, branch: &str, token: &str) -> Result<()> {
    let mut remote = repo.find_remote("origin")?;
    let mut opts = FetchOptions::new();
    opts.remote_callbacks(vault::git_callbacks(token.to_owned()));
    opts.download_tags(AutotagOption::None);
    remote.fetch(&[format!("+refs/heads/{branch}:refs/remotes/origin/{branch}")], Some(&mut opts), None)?;
    Ok(())
}

enum Merge {
    Nothing,
    Updated,
    Conflict(Vec<String>),
}

/// Bring GitHub's commits into the local branch. The working tree is clean
/// at this point (everything was just committed), so checkout is safe.
fn merge_remote(repo: &Repository, branch: &str, sig: &Signature) -> Result<Merge> {
    let Some(theirs_oid) = remote_oid(repo, branch) else { return Ok(Merge::Nothing) };
    let annotated = repo.find_annotated_commit(theirs_oid)?;
    let (analysis, _) = repo.merge_analysis(&[&annotated])?;
    let refname = format!("refs/heads/{branch}");
    let theirs = repo.find_commit(theirs_oid)?;

    if analysis.is_up_to_date() {
        return Ok(Merge::Nothing);
    }

    if analysis.is_fast_forward() || analysis.is_unborn() {
        repo.checkout_tree(theirs.as_object(), Some(CheckoutBuilder::new().safe()))?;
        match repo.find_reference(&refname) {
            Ok(mut r) => {
                r.set_target(theirs_oid, "simonides-md: fast-forward")?;
            }
            Err(_) => {
                repo.reference(&refname, theirs_oid, true, "simonides-md: init from GitHub")?;
            }
        }
        repo.set_head(&refname)?;
        return Ok(Merge::Updated);
    }

    let ours = repo.head()?.peel_to_commit()?;
    let mut index = repo.merge_commits(&ours, &theirs, None)?;
    if index.has_conflicts() {
        let mut files: Vec<String> = index
            .conflicts()?
            .filter_map(|c| c.ok())
            .filter_map(|c| c.our.or(c.their).or(c.ancestor))
            .map(|e| String::from_utf8_lossy(&e.path).into_owned())
            .collect();
        files.sort();
        files.dedup();
        return Ok(Merge::Conflict(files));
    }
    let tree = repo.find_tree(index.write_tree_to(repo)?)?;
    repo.checkout_tree(tree.as_object(), Some(CheckoutBuilder::new().safe()))?;
    repo.commit(Some("HEAD"), sig, sig, "Merge notes from GitHub", &tree, &[&ours, &theirs])?;
    Ok(Merge::Updated)
}

fn push(repo: &Repository, branch: &str, token: &str) -> Result<()> {
    let mut remote = repo.find_remote("origin")?;
    let rejected: Rc<RefCell<Option<String>>> = Rc::default();
    let mut callbacks = vault::git_callbacks(token.to_owned());
    let sink = rejected.clone();
    callbacks.push_update_reference(move |_refname, status| {
        if let Some(msg) = status {
            *sink.borrow_mut() = Some(msg.to_owned());
        }
        Ok(())
    });
    let mut opts = PushOptions::new();
    opts.remote_callbacks(callbacks);
    remote.push(&[format!("refs/heads/{branch}:refs/heads/{branch}")], Some(&mut opts))?;
    if let Some(msg) = rejected.take() {
        return Err(Error::PushRejected(msg));
    }
    // Keep the remote-tracking ref current so ahead/behind is right.
    if let Some(oid) = local_oid(repo, branch) {
        repo.reference(&format!("refs/remotes/origin/{branch}"), oid, true, "simonides-md: pushed")?;
    }
    Ok(())
}

fn run_sync(repo: &Repository, token: &str, login: &str, name: &str) -> Result<SyncResult> {
    let _guard = SYNC_LOCK.lock().map_err(|_| Error::Other("sync lock poisoned".into()))?;
    let sig = Signature::now(name, &format!("{login}@users.noreply.github.com"))?;
    let branch = branch_name(repo)?;

    commit_all(repo, &sig)?;
    fetch(repo, &branch, token)?;
    let pulled = match merge_remote(repo, &branch, &sig)? {
        Merge::Conflict(files) => return Ok(SyncResult::Conflict { files }),
        Merge::Updated => true,
        Merge::Nothing => false,
    };
    let (ahead, _) = ahead_behind(repo, &branch)?;
    let pushed = ahead > 0;
    if pushed {
        push(repo, &branch, token)?;
    }
    Ok(SyncResult::Synced { status: status(repo)?, pulled, pushed })
}

/// Local status only (no network): changed files and ahead/behind.
#[tauri::command]
pub fn sync_status(app: AppHandle) -> Result<SyncStatus> {
    status(&open(&app)?)
}

/// Commit all local changes, pull from GitHub, then push.
#[tauri::command]
pub async fn sync_run(app: AppHandle, login: String, name: String) -> Result<SyncResult> {
    let path = vault::current(&app)?.path;
    let token = github::require_token()?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::open(path)?;
        run_sync(&repo, &token, &login, &name)
    })
    .await
    .map_err(|e| Error::Other(e.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn sig() -> Signature<'static> {
        Signature::now("Test", "test@example.com").unwrap()
    }

    fn write(dir: &Path, name: &str, text: &str) {
        std::fs::write(dir.join(name), text).unwrap();
    }

    /// Two clones of a bare "GitHub" repo; sync = commit + fetch + merge (no auth needed locally).
    fn setup() -> (tempdir::Dirs, Repository, Repository) {
        let dirs = tempdir::Dirs::new();
        Repository::init_bare(&dirs.remote).unwrap();
        let url = dirs.remote.to_str().unwrap();
        let a = Repository::clone(url, &dirs.a).unwrap();
        write(&dirs.a, "README.md", "# Hi\n\nline\n");
        commit_all(&a, &sig()).unwrap();
        a.find_remote("origin").unwrap().push(&["refs/heads/main:refs/heads/main"], None).ok();
        let b = Repository::clone(url, &dirs.b).unwrap();
        (dirs, a, b)
    }

    fn local_sync(repo: &Repository) -> Merge {
        let branch = branch_name(repo).unwrap();
        commit_all(repo, &sig()).unwrap();
        repo.find_remote("origin")
            .unwrap()
            .fetch(&[format!("+refs/heads/{branch}:refs/remotes/origin/{branch}")], None, None)
            .unwrap();
        let m = merge_remote(repo, &branch, &sig()).unwrap();
        if !matches!(m, Merge::Conflict(_)) {
            repo.find_remote("origin")
                .unwrap()
                .push(&[format!("refs/heads/{branch}:refs/heads/{branch}")], None)
                .unwrap();
        }
        m
    }

    #[test]
    fn merges_edits_to_different_files() {
        let (dirs, a, b) = setup();
        write(&dirs.a, "a.md", "from a\n");
        assert!(matches!(local_sync(&a), Merge::Nothing));
        write(&dirs.b, "b.md", "from b\n");
        assert!(matches!(local_sync(&b), Merge::Updated));
        assert!(dirs.b.join("a.md").exists());
        assert!(matches!(local_sync(&a), Merge::Updated));
        assert!(dirs.a.join("b.md").exists());
    }

    #[test]
    fn reports_conflicts_without_touching_files() {
        let (dirs, a, b) = setup();
        write(&dirs.a, "README.md", "# Hi\n\nfrom a\n");
        local_sync(&a);
        write(&dirs.b, "README.md", "# Hi\n\nfrom b\n");
        match local_sync(&b) {
            Merge::Conflict(files) => assert_eq!(files, vec!["README.md"]),
            _ => panic!("expected a conflict"),
        }
        let text = std::fs::read_to_string(dirs.b.join("README.md")).unwrap();
        assert_eq!(text, "# Hi\n\nfrom b\n");
    }

    mod tempdir {
        use std::path::PathBuf;
        pub struct Dirs {
            root: PathBuf,
            pub remote: PathBuf,
            pub a: PathBuf,
            pub b: PathBuf,
        }
        impl Dirs {
            pub fn new() -> Self {
                let root = std::env::temp_dir().join(format!(
                    "simonides-md-sync-{}-{}",
                    std::process::id(),
                    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
                ));
                let d = Dirs { remote: root.join("remote.git"), a: root.join("a"), b: root.join("b"), root };
                std::fs::create_dir_all(&d.root).unwrap();
                d
            }
        }
        impl Drop for Dirs {
            fn drop(&mut self) {
                let _ = std::fs::remove_dir_all(&self.root);
            }
        }
    }
}
