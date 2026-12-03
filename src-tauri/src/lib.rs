mod error;
mod github;
mod notes;
mod sync;
mod vault;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            github::github_device_start,
            github::github_device_poll,
            github::github_current_user,
            github::github_logout,
            github::github_list_repos,
            github::github_create_repo,
            vault::vault_get,
            vault::vault_select,
            vault::vault_forget,
            notes::notes_list,
            notes::notes_read,
            notes::notes_read_all,
            notes::notes_write,
            notes::notes_rename,
            notes::attachment_save,
            notes::notes_empty_dirs,
            notes::notes_mkdir,
            notes::notes_delete,
            sync::sync_status,
            sync::sync_run,
            sync::sync_conflicts,
            sync::sync_resolve,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
