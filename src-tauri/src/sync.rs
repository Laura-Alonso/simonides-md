//! Git sync for the vault: commit everything, fetch, merge, push.
//!
//! Conflicts are never resolved silently: if GitHub and this computer
//! changed the same lines, nothing is merged or pushed and the conflicting
//! files are reported. The local commit stays, so no work is lost.

use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Mutex;

use std::path::Path;

use git2::{
    AutotagOption, ErrorCode, FetchOptions, Index, IndexAddOption, IndexEntry, IndexTime,
    MergeFileInput, MergeFileOptions, Oid, PushOptions, Repository, Signature, StatusOptions,
    build::CheckoutBuilder,
};
use serde::{Deserialize, Serialize};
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
    Synced {
        status: SyncStatus,
        pulled: bool,
        pushed: bool,
    },
    Conflict {
        files: Vec<String>,
    },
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
    opts.include_untracked(true)
        .recurse_untracked_dirs(true)
        .include_ignored(false);
    Ok(repo.statuses(Some(&mut opts))?.len())
}

fn local_oid(repo: &Repository, branch: &str) -> Option<Oid> {
    repo.refname_to_id(&format!("refs/heads/{branch}")).ok()
}

fn remote_oid(repo: &Repository, branch: &str) -> Option<Oid> {
    repo.refname_to_id(&format!("refs/remotes/origin/{branch}"))
        .ok()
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
    Ok(SyncStatus {
        changed: changed_count(repo)?,
        ahead,
        behind,
    })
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
    remote.fetch(
        &[format!("+refs/heads/{branch}:refs/remotes/origin/{branch}")],
        Some(&mut opts),
        None,
    )?;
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
    let Some(theirs_oid) = remote_oid(repo, branch) else {
        return Ok(Merge::Nothing);
    };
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
    repo.commit(
        Some("HEAD"),
        sig,
        sig,
        "Merge notes from GitHub",
        &tree,
        &[&ours, &theirs],
    )?;
    Ok(Merge::Updated)
}

// ---------- conflicts ----------

/// A file both computers changed in ways Git can't combine on its own.
#[derive(Serialize, Debug)]
pub struct ConflictFile {
    pub path: String,
    /// This computer's version (None: deleted here).
    pub ours: Option<String>,
    /// GitHub's version (None: deleted on GitHub).
    pub theirs: Option<String>,
    /// Both versions combined, with `<<<<<<<` / `=======` / `>>>>>>>` markers
    /// around the parts that differ, as a starting point for editing by hand.
    pub merged: String,
    /// Not text (e.g. an image): only "keep one" makes sense.
    pub binary: bool,
}

/// The user's choice for one conflicting file: its final text, or None to delete it.
#[derive(Deserialize, Debug)]
pub struct Resolution {
    pub path: String,
    pub content: Option<String>,
}

fn entry_bytes(repo: &Repository, entry: Option<&IndexEntry>) -> Result<Option<Vec<u8>>> {
    match entry {
        Some(e) => Ok(Some(repo.find_blob(e.id)?.content().to_vec())),
        None => Ok(None),
    }
}

fn is_binary(bytes: &Option<Vec<u8>>) -> bool {
    bytes
        .as_ref()
        .is_some_and(|b| b.contains(&0) || std::str::from_utf8(b).is_err())
}

/// HEAD merged in memory with GitHub's branch (as last fetched).
fn merge_index<'r>(
    repo: &'r Repository,
    branch: &str,
) -> Result<Option<(git2::Commit<'r>, git2::Commit<'r>, Index)>> {
    let Some(theirs_oid) = remote_oid(repo, branch) else {
        return Ok(None);
    };
    let ours = repo.head()?.peel_to_commit()?;
    let theirs = repo.find_commit(theirs_oid)?;
    let index = repo.merge_commits(&ours, &theirs, None)?;
    Ok(Some((ours, theirs, index)))
}

fn conflict_files(
    repo: &Repository,
    our_label: &str,
    their_label: &str,
) -> Result<Vec<ConflictFile>> {
    let branch = branch_name(repo)?;
    let Some((_, _, index)) = merge_index(repo, &branch)? else {
        return Ok(vec![]);
    };
    let mut out = Vec::new();
    for conflict in index.conflicts()? {
        let c = conflict?;
        let Some(any) = c.our.as_ref().or(c.their.as_ref()).or(c.ancestor.as_ref()) else {
            continue;
        };
        let path = String::from_utf8_lossy(&any.path).into_owned();
        let base = entry_bytes(repo, c.ancestor.as_ref())?;
        let ours = entry_bytes(repo, c.our.as_ref())?;
        let theirs = entry_bytes(repo, c.their.as_ref())?;
        let binary = is_binary(&base) || is_binary(&ours) || is_binary(&theirs);
        let merged = if binary {
            String::new()
        } else {
            let empty = Vec::new();
            let mut a = MergeFileInput::new();
            a.content(base.as_ref().unwrap_or(&empty));
            let mut o = MergeFileInput::new();
            o.content(ours.as_ref().unwrap_or(&empty));
            let mut t = MergeFileInput::new();
            t.content(theirs.as_ref().unwrap_or(&empty));
            let mut opts = MergeFileOptions::new();
            opts.our_label(our_label).their_label(their_label);
            let res = git2::merge_file(&a, &o, &t, Some(&mut opts))?;
            String::from_utf8_lossy(res.content()).into_owned()
        };
        let text = |b: Option<Vec<u8>>| b.map(|b| String::from_utf8_lossy(&b).into_owned());
        out.push(ConflictFile {
            path,
            ours: text(ours),
            theirs: text(theirs),
            merged,
            binary,
        });
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

/// Merge GitHub's branch using the user's choices for the conflicting files.
/// Local changes are committed first. If a conflicting file has no choice
/// (e.g. GitHub changed again since the files were shown), nothing is merged
/// and the new list is returned.
fn resolve_merge(repo: &Repository, sig: &Signature, resolutions: &[Resolution]) -> Result<Merge> {
    let branch = branch_name(repo)?;
    commit_all(repo, sig)?;
    let Some((ours, theirs, mut index)) = merge_index(repo, &branch)? else {
        return Ok(Merge::Nothing);
    };
    if repo.graph_descendant_of(ours.id(), theirs.id())? || ours.id() == theirs.id() {
        return Ok(Merge::Nothing);
    }
    let mut paths: Vec<String> = index
        .conflicts()?
        .filter_map(|c| c.ok())
        .filter_map(|c| c.our.or(c.their).or(c.ancestor))
        .map(|e| String::from_utf8_lossy(&e.path).into_owned())
        .collect();
    paths.sort();
    paths.dedup();
    let unresolved: Vec<String> = paths
        .iter()
        .filter(|p| !resolutions.iter().any(|r| &r.path == *p))
        .cloned()
        .collect();
    if !unresolved.is_empty() {
        return Ok(Merge::Conflict(unresolved));
    }
    for path in &paths {
        index.conflict_remove(Path::new(path))?;
        let res = resolutions
            .iter()
            .find(|r| &r.path == path)
            .expect("checked above");
        if let Some(content) = &res.content {
            let id = repo.blob(content.as_bytes())?;
            let zero = IndexTime::new(0, 0);
            index.add(&IndexEntry {
                ctime: zero,
                mtime: zero,
                dev: 0,
                ino: 0,
                mode: 0o100644,
                uid: 0,
                gid: 0,
                file_size: content.len() as u32,
                id,
                flags: path.len().min(0xfff) as u16,
                flags_extended: 0,
                path: path.as_bytes().to_vec(),
            })?;
        }
    }
    if index.has_conflicts() {
        return Err(Error::Other("Some conflicts are still unresolved".into()));
    }
    let tree = repo.find_tree(index.write_tree_to(repo)?)?;
    repo.checkout_tree(tree.as_object(), Some(CheckoutBuilder::new().safe()))?;
    repo.commit(
        Some("HEAD"),
        sig,
        sig,
        "Merge notes from GitHub (conflicts resolved)",
        &tree,
        &[&ours, &theirs],
    )?;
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
    remote.push(
        &[format!("refs/heads/{branch}:refs/heads/{branch}")],
        Some(&mut opts),
    )?;
    if let Some(msg) = rejected.take() {
        return Err(Error::PushRejected(msg));
    }
    // Keep the remote-tracking ref current so ahead/behind is right.
    if let Some(oid) = local_oid(repo, branch) {
        repo.reference(
            &format!("refs/remotes/origin/{branch}"),
            oid,
            true,
            "simonides-md: pushed",
        )?;
    }
    Ok(())
}

fn run_sync(repo: &Repository, token: &str, login: &str, name: &str) -> Result<SyncResult> {
    let _guard = SYNC_LOCK
        .lock()
        .map_err(|_| Error::Other("sync lock poisoned".into()))?;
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
    Ok(SyncResult::Synced {
        status: status(repo)?,
        pulled,
        pushed,
    })
}

/// The files in conflict with GitHub (as of the last sync), with both versions.
/// `ours_label` / `theirs_label` name the sides in the combined text.
#[tauri::command]
pub fn sync_conflicts(
    app: AppHandle,
    ours_label: String,
    theirs_label: String,
) -> Result<Vec<ConflictFile>> {
    conflict_files(&open(&app)?, &ours_label, &theirs_label)
}

/// Finish a sync that stopped on conflicts: fetch again, merge with the
/// user's choices, then push.
#[tauri::command]
pub async fn sync_resolve(
    app: AppHandle,
    login: String,
    name: String,
    resolutions: Vec<Resolution>,
) -> Result<SyncResult> {
    let path = vault::current(&app)?.path;
    let token = github::require_token()?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::open(path)?;
        let _guard = SYNC_LOCK
            .lock()
            .map_err(|_| Error::Other("sync lock poisoned".into()))?;
        let sig = Signature::now(&name, &format!("{login}@users.noreply.github.com"))?;
        let branch = branch_name(&repo)?;
        commit_all(&repo, &sig)?;
        fetch(&repo, &branch, &token)?;
        let pulled = match resolve_merge(&repo, &sig, &resolutions)? {
            Merge::Conflict(files) => return Ok(SyncResult::Conflict { files }),
            Merge::Updated => true,
            Merge::Nothing => false,
        };
        let (ahead, _) = ahead_behind(&repo, &branch)?;
        if ahead > 0 {
            push(&repo, &branch, &token)?;
        }
        Ok(SyncResult::Synced {
            status: status(&repo)?,
            pulled,
            pushed: ahead > 0,
        })
    })
    .await
    .map_err(|e| Error::Other(e.to_string()))?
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
        a.find_remote("origin")
            .unwrap()
            .push(&["refs/heads/main:refs/heads/main"], None)
            .ok();
        let b = Repository::clone(url, &dirs.b).unwrap();
        (dirs, a, b)
    }

    fn local_sync(repo: &Repository) -> Merge {
        let branch = branch_name(repo).unwrap();
        commit_all(repo, &sig()).unwrap();
        repo.find_remote("origin")
            .unwrap()
            .fetch(
                &[format!("+refs/heads/{branch}:refs/remotes/origin/{branch}")],
                None,
                None,
            )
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

    #[test]
    fn lists_and_resolves_conflicts() {
        let (dirs, a, b) = setup();
        write(&dirs.a, "README.md", "# Hi\n\nfrom a\n");
        local_sync(&a);
        write(&dirs.b, "README.md", "# Hi\n\nfrom b\n");
        write(&dirs.b, "other.md", "only b\n");
        assert!(matches!(local_sync(&b), Merge::Conflict(_)));

        let files = conflict_files(&b, "mine", "github").unwrap();
        assert_eq!(files.len(), 1);
        let f = &files[0];
        assert_eq!(f.path, "README.md");
        assert_eq!(f.ours.as_deref(), Some("# Hi\n\nfrom b\n"));
        assert_eq!(f.theirs.as_deref(), Some("# Hi\n\nfrom a\n"));
        assert!(
            f.merged.contains("<<<<<<< mine") && f.merged.contains(">>>>>>> github"),
            "{}",
            f.merged
        );
        assert!(!f.binary);

        // No choice given: nothing is merged.
        assert!(
            matches!(resolve_merge(&b, &sig(), &[]).unwrap(), Merge::Conflict(p) if p == vec!["README.md"])
        );

        let choice = vec![Resolution {
            path: "README.md".into(),
            content: Some("# Hi\n\nboth\n".into()),
        }];
        assert!(matches!(
            resolve_merge(&b, &sig(), &choice).unwrap(),
            Merge::Updated
        ));
        assert_eq!(
            std::fs::read_to_string(dirs.b.join("README.md")).unwrap(),
            "# Hi\n\nboth\n"
        );
        assert!(dirs.b.join("other.md").exists());
        let head = b.head().unwrap().peel_to_commit().unwrap();
        assert_eq!(head.parent_count(), 2);
        assert_eq!(changed_count(&b).unwrap(), 0);
        assert!(conflict_files(&b, "mine", "github").unwrap().is_empty());
    }

    #[test]
    fn resolving_can_delete_a_file() {
        let (dirs, a, b) = setup();
        // Both computers start from the same README.
        local_sync(&a);
        local_sync(&b);
        assert!(dirs.b.join("README.md").exists());
        write(&dirs.a, "README.md", "# Hi\n\nfrom a\n");
        local_sync(&a);
        std::fs::remove_file(dirs.b.join("README.md")).unwrap();
        assert!(matches!(local_sync(&b), Merge::Conflict(_)));
        let files = conflict_files(&b, "mine", "github").unwrap();
        assert_eq!(files[0].ours, None);
        let choice = vec![Resolution {
            path: "README.md".into(),
            content: None,
        }];
        assert!(matches!(
            resolve_merge(&b, &sig(), &choice).unwrap(),
            Merge::Updated
        ));
        assert!(!dirs.b.join("README.md").exists());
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
                    std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .unwrap()
                        .as_nanos()
                ));
                let d = Dirs {
                    remote: root.join("remote.git"),
                    a: root.join("a"),
                    b: root.join("b"),
                    root,
                };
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
