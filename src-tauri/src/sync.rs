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

fn fetch(repo: &Repository, branch: &str, token: &str, full_name: &str) -> Result<()> {
    let mut remote = vault::github_remote(repo, full_name)?;
    let mut opts = FetchOptions::new();
    opts.remote_callbacks(vault::git_callbacks(token.to_owned(), full_name.to_owned()));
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
    /// Git object IDs of the two sides as shown, so a choice is never applied
    /// to a version the user didn't see.
    pub ours_id: Option<String>,
    pub theirs_id: Option<String>,
}

/// What to do with one conflicting file.
#[derive(Deserialize, Debug, Clone)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Choice {
    /// Keep this computer's version exactly (bytes and file mode).
    Ours,
    /// Keep GitHub's version exactly.
    Theirs,
    /// Use this text (edited by hand).
    Text { content: String },
    /// Delete the file.
    Delete,
}

/// The user's choice for one conflicting file, with the versions it was made on.
#[derive(Deserialize, Debug, Clone)]
pub struct Resolution {
    pub path: String,
    pub choice: Choice,
    pub ours_id: Option<String>,
    pub theirs_id: Option<String>,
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

fn entry_id(entry: Option<&IndexEntry>) -> Option<String> {
    entry.map(|e| e.id.to_string())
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

/// One conflicting path with its three sides.
struct Conflicted {
    path: String,
    ancestor: Option<IndexEntry>,
    ours: Option<IndexEntry>,
    theirs: Option<IndexEntry>,
}

fn conflicts_of(index: &Index) -> Result<Vec<Conflicted>> {
    let mut out = Vec::new();
    for conflict in index.conflicts()? {
        let c = conflict?;
        let Some(any) = c.our.as_ref().or(c.their.as_ref()).or(c.ancestor.as_ref()) else {
            continue;
        };
        out.push(Conflicted {
            path: String::from_utf8_lossy(&any.path).into_owned(),
            ancestor: c.ancestor,
            ours: c.our,
            theirs: c.their,
        });
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    out.dedup_by(|a, b| a.path == b.path);
    Ok(out)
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
    for c in conflicts_of(&index)? {
        let base = entry_bytes(repo, c.ancestor.as_ref())?;
        let ours = entry_bytes(repo, c.ours.as_ref())?;
        let theirs = entry_bytes(repo, c.theirs.as_ref())?;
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
        // Binary sides are not sent as text: they are kept by object ID.
        let text = |b: Option<Vec<u8>>| {
            b.map(|b| {
                if binary {
                    String::new()
                } else {
                    String::from_utf8_lossy(&b).into_owned()
                }
            })
        };
        out.push(ConflictFile {
            ours_id: entry_id(c.ours.as_ref()),
            theirs_id: entry_id(c.theirs.as_ref()),
            path: c.path,
            ours: text(ours),
            theirs: text(theirs),
            merged,
            binary,
        });
    }
    Ok(out)
}

/// The index entry to store for a file, at stage 0 (resolved).
fn resolved_entry(path: &str, id: Oid, mode: u32, size: u32) -> IndexEntry {
    let zero = IndexTime::new(0, 0);
    IndexEntry {
        ctime: zero,
        mtime: zero,
        dev: 0,
        ino: 0,
        mode,
        uid: 0,
        gid: 0,
        file_size: size,
        id,
        flags: path.len().min(0xfff) as u16,
        flags_extended: 0,
        path: path.as_bytes().to_vec(),
    }
}

/// Merge GitHub's branch using the user's choices for the conflicting files.
/// Local changes are committed first. If a conflicting file has no choice,
/// or either side changed since the choice was made (e.g. GitHub changed
/// again), nothing is merged and those files are returned to be shown again.
fn resolve_merge(repo: &Repository, sig: &Signature, resolutions: &[Resolution]) -> Result<Merge> {
    let branch = branch_name(repo)?;
    commit_all(repo, sig)?;
    let Some((ours, theirs, mut index)) = merge_index(repo, &branch)? else {
        return Ok(Merge::Nothing);
    };
    if repo.graph_descendant_of(ours.id(), theirs.id())? || ours.id() == theirs.id() {
        return Ok(Merge::Nothing);
    }
    let conflicts = conflicts_of(&index)?;
    let stale: Vec<String> = conflicts
        .iter()
        .filter(|c| {
            !resolutions.iter().any(|r| {
                r.path == c.path
                    && r.ours_id == entry_id(c.ours.as_ref())
                    && r.theirs_id == entry_id(c.theirs.as_ref())
            })
        })
        .map(|c| c.path.clone())
        .collect();
    if !stale.is_empty() {
        return Ok(Merge::Conflict(stale));
    }
    for c in &conflicts {
        index.conflict_remove(Path::new(&c.path))?;
        let res = resolutions
            .iter()
            .find(|r| r.path == c.path)
            .expect("checked above");
        let keep = match &res.choice {
            Choice::Ours => c.ours.as_ref().map(|e| (e.id, e.mode, e.file_size)),
            Choice::Theirs => c.theirs.as_ref().map(|e| (e.id, e.mode, e.file_size)),
            Choice::Text { content } => {
                let mode = c
                    .ours
                    .as_ref()
                    .or(c.theirs.as_ref())
                    .map_or(0o100644, |e| e.mode);
                Some((repo.blob(content.as_bytes())?, mode, content.len() as u32))
            }
            Choice::Delete => None,
        };
        if let Some((id, mode, size)) = keep {
            index.add(&resolved_entry(&c.path, id, mode, size))?;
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

fn push(repo: &Repository, branch: &str, token: &str, full_name: &str) -> Result<()> {
    let mut remote = vault::github_remote(repo, full_name)?;
    let rejected: Rc<RefCell<Option<String>>> = Rc::default();
    let mut callbacks = vault::git_callbacks(token.to_owned(), full_name.to_owned());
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

fn run_sync(
    repo: &Repository,
    full_name: &str,
    token: &str,
    login: &str,
    name: &str,
) -> Result<SyncResult> {
    let _guard = SYNC_LOCK
        .lock()
        .map_err(|_| Error::Other("sync lock poisoned".into()))?;
    let sig = Signature::now(name, &format!("{login}@users.noreply.github.com"))?;
    let branch = branch_name(repo)?;

    commit_all(repo, &sig)?;
    fetch(repo, &branch, token, full_name)?;
    let pulled = match merge_remote(repo, &branch, &sig)? {
        Merge::Conflict(files) => return Ok(SyncResult::Conflict { files }),
        Merge::Updated => true,
        Merge::Nothing => false,
    };
    let (ahead, _) = ahead_behind(repo, &branch)?;
    let pushed = ahead > 0;
    if pushed {
        push(repo, &branch, token, full_name)?;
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
    let vault = vault::current(&app)?;
    let token = github::require_token()?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::open(&vault.path)?;
        let full_name = vault.full_name;
        let _guard = SYNC_LOCK
            .lock()
            .map_err(|_| Error::Other("sync lock poisoned".into()))?;
        let sig = Signature::now(&name, &format!("{login}@users.noreply.github.com"))?;
        let branch = branch_name(&repo)?;
        commit_all(&repo, &sig)?;
        fetch(&repo, &branch, &token, &full_name)?;
        let pulled = match resolve_merge(&repo, &sig, &resolutions)? {
            Merge::Conflict(files) => return Ok(SyncResult::Conflict { files }),
            Merge::Updated => true,
            Merge::Nothing => false,
        };
        let (ahead, _) = ahead_behind(&repo, &branch)?;
        if ahead > 0 {
            push(&repo, &branch, &token, &full_name)?;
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

/// What a sync would upload: the changed files (not yet committed) and the
/// local commits not yet on GitHub, shown before the first upload.
#[derive(Serialize)]
pub struct SyncPreview {
    pub full_name: String,
    pub changed: Vec<String>,
    pub ahead: usize,
}

fn preview(repo: &Repository) -> Result<(Vec<String>, usize)> {
    let mut opts = StatusOptions::new();
    opts.include_untracked(true)
        .recurse_untracked_dirs(true)
        .include_ignored(false);
    let mut changed: Vec<String> = repo
        .statuses(Some(&mut opts))?
        .iter()
        .filter_map(|e| e.path().ok().map(str::to_owned))
        .collect();
    changed.sort();
    let (ahead, _) = ahead_behind(repo, &branch_name(repo)?)?;
    Ok((changed, ahead))
}

#[tauri::command]
pub fn sync_preview(app: AppHandle) -> Result<SyncPreview> {
    let vault = vault::current(&app)?;
    let (changed, ahead) = preview(&Repository::open(&vault.path)?)?;
    Ok(SyncPreview {
        full_name: vault.full_name,
        changed,
        ahead,
    })
}

/// Local status only (no network): changed files and ahead/behind.
#[tauri::command]
pub fn sync_status(app: AppHandle) -> Result<SyncStatus> {
    status(&open(&app)?)
}

/// Commit all local changes, pull from GitHub, then push.
#[tauri::command]
pub async fn sync_run(app: AppHandle, login: String, name: String) -> Result<SyncResult> {
    let vault = vault::current(&app)?;
    let token = github::require_token()?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::open(&vault.path)?;
        run_sync(&repo, &vault.full_name, &token, &login, &name)
    })
    .await
    .map_err(|e| Error::Other(e.to_string()))?
}

/// Download only: fetch GitHub's branch and, when this computer has nothing
/// of its own (no changed files, no unpushed commits), fast-forward to it.
/// Never commits or pushes, so nothing local is published.
fn pull_only(repo: &Repository, full_name: &str, token: &str) -> Result<SyncResult> {
    let _guard = SYNC_LOCK
        .lock()
        .map_err(|_| Error::Other("sync lock poisoned".into()))?;
    let branch = branch_name(repo)?;
    fetch(repo, &branch, token, full_name)?;
    let (ahead, behind) = ahead_behind(repo, &branch)?;
    let mut pulled = false;
    if ahead == 0 && behind > 0 && changed_count(repo)? == 0 {
        // A fast-forward needs no signature; this one is never used.
        let sig = Signature::now("simonides-md", "simonides-md@localhost")?;
        pulled = matches!(merge_remote(repo, &branch, &sig)?, Merge::Updated);
    }
    Ok(SyncResult::Synced {
        status: status(repo)?,
        pulled,
        pushed: false,
    })
}

#[tauri::command]
pub async fn sync_pull(app: AppHandle) -> Result<SyncResult> {
    let vault = vault::current(&app)?;
    let token = github::require_token()?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::open(&vault.path)?;
        pull_only(&repo, &vault.full_name, &token)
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

        // A choice made on other versions than the current ones is refused.
        let stale = vec![Resolution {
            path: "README.md".into(),
            choice: Choice::Ours,
            ours_id: f.theirs_id.clone(),
            theirs_id: f.ours_id.clone(),
        }];
        assert!(matches!(
            resolve_merge(&b, &sig(), &stale).unwrap(),
            Merge::Conflict(_)
        ));

        let choice = vec![Resolution {
            path: "README.md".into(),
            choice: Choice::Text {
                content: "# Hi\n\nboth\n".into(),
            },
            ours_id: f.ours_id.clone(),
            theirs_id: f.theirs_id.clone(),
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
            choice: Choice::Delete,
            ours_id: files[0].ours_id.clone(),
            theirs_id: files[0].theirs_id.clone(),
        }];
        assert!(matches!(
            resolve_merge(&b, &sig(), &choice).unwrap(),
            Merge::Updated
        ));
        assert!(!dirs.b.join("README.md").exists());
    }

    #[test]
    fn keeping_one_side_keeps_binary_bytes_exactly() {
        let (dirs, a, b) = setup();
        let mine: Vec<u8> = vec![0x89, b'P', b'N', b'G', 0xff, 0xfe, 0x00, 0x80, 1];
        let theirs: Vec<u8> = vec![0x89, b'P', b'N', b'G', 0xc3, 0x28, 0x00, 2];
        std::fs::write(dirs.a.join("img.png"), &theirs).unwrap();
        local_sync(&a);
        std::fs::write(dirs.b.join("img.png"), &mine).unwrap();
        assert!(matches!(local_sync(&b), Merge::Conflict(_)));
        let files = conflict_files(&b, "mine", "github").unwrap();
        let f = &files[0];
        assert!(f.binary);
        let choice = vec![Resolution {
            path: "img.png".into(),
            choice: Choice::Ours,
            ours_id: f.ours_id.clone(),
            theirs_id: f.theirs_id.clone(),
        }];
        assert!(matches!(
            resolve_merge(&b, &sig(), &choice).unwrap(),
            Merge::Updated
        ));
        assert_eq!(std::fs::read(dirs.b.join("img.png")).unwrap(), mine);
        let tree = b.head().unwrap().peel_to_tree().unwrap();
        let entry = tree.get_path(Path::new("img.png")).unwrap();
        assert_eq!(Some(entry.id().to_string()), f.ours_id);
    }

    #[test]
    fn pull_only_publishes_nothing() {
        // Without GitHub the fetch can't run, so check the pieces it relies
        // on: changed files are counted and nothing is committed by status.
        let (dirs, a, _b) = setup();
        let head = a.head().unwrap().target();
        write(&dirs.a, "README.md", "# Hi\n\nlocal edit\n");
        write(&dirs.a, "untracked.md", "new\n");
        let (changed, _) = preview(&a).unwrap();
        assert_eq!(
            changed,
            vec!["README.md".to_string(), "untracked.md".to_string()]
        );
        // The fetch is refused before any network for a non-GitHub origin.
        assert!(matches!(
            pull_only(&a, "Laura/notes", "token"),
            Err(Error::UnexpectedRemote(_))
        ));
        assert_eq!(a.head().unwrap().target(), head);
        assert_eq!(changed_count(&a).unwrap(), 2);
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
                // Tests run in parallel and the macOS clock only ticks in
                // microseconds, so a counter keeps two tests apart.
                static NEXT: std::sync::atomic::AtomicUsize =
                    std::sync::atomic::AtomicUsize::new(0);
                let root = std::env::temp_dir().join(format!(
                    "simonides-md-sync-{}-{}-{}",
                    std::process::id(),
                    NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed),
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
