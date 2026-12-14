mod error;
mod github;
mod notes;
mod sync;
mod vault;

/// WKWebView only underlines misspelled words when the app's
/// `WebContinuousSpellCheckingEnabled` default is on, and it starts off. Turn it
/// on unless it was set before; the editor's `spellcheck` attribute (the
/// app's own setting) still decides whether its text is checked.
#[cfg(target_os = "macos")]
fn enable_spell_checking() {
    use objc2_foundation::{NSString, NSUserDefaults};
    let defaults = NSUserDefaults::standardUserDefaults();
    let key = NSString::from_str("WebContinuousSpellCheckingEnabled");
    if defaults.objectForKey(&key).is_none() {
        defaults.setBool_forKey(true, &key);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "macos")]
    enable_spell_checking();
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            github::github_device_start,
            github::github_device_poll,
            github::github_current_user,
            github::github_logout,
            github::github_list_repos,
            github::github_create_repo,
            github::github_repo,
            vault::vault_get,
            vault::vault_select,
            vault::vault_forget,
            notes::notes_list,
            notes::notes_read,
            notes::notes_read_all,
            notes::notes_write,
            notes::notes_import,
            notes::notes_rename,
            notes::attachment_save,
            notes::notes_empty_dirs,
            notes::notes_mkdir,
            notes::notes_delete,
            notes::notes_untracked,
            sync::sync_status,
            sync::sync_run,
            sync::sync_pull,
            sync::sync_preview,
            sync::sync_conflicts,
            sync::sync_resolve,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
