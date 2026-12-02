// Typed wrappers around the Tauri commands in src-tauri/src/{github,vault}.rs.
import { invoke } from '@tauri-apps/api/core';

export interface User {
	login: string;
	name: string | null;
	avatar_url: string;
}

export interface Repo {
	full_name: string;
	name: string;
	private: boolean;
	description: string | null;
	updated_at: string;
}

export interface DeviceCode {
	device_code: string;
	user_code: string;
	verification_uri: string;
	expires_in: number;
	interval: number;
}

export type PollResult =
	| { status: 'pending' }
	| { status: 'slow_down'; interval: number }
	| { status: 'success'; user: User };

export interface Vault {
	full_name: string;
	path: string;
}

export const github = {
	deviceStart: () => invoke<DeviceCode>('github_device_start'),
	devicePoll: (deviceCode: string) => invoke<PollResult>('github_device_poll', { deviceCode }),
	currentUser: () => invoke<User | null>('github_current_user'),
	logout: () => invoke<void>('github_logout'),
	listRepos: () => invoke<Repo[]>('github_list_repos'),
	createRepo: (name: string, isPrivate: boolean) =>
		invoke<Repo>('github_create_repo', { name, private: isPrivate })
};

export const vault = {
	get: () => invoke<Vault | null>('vault_get'),
	select: (fullName: string) => invoke<Vault>('vault_select', { fullName }),
	forget: () => invoke<void>('vault_forget')
};

export interface SyncStatus {
	changed: number;
	ahead: number;
	behind: number;
}

export type SyncResult =
	| { result: 'synced'; status: SyncStatus; pulled: boolean; pushed: boolean }
	| { result: 'conflict'; files: string[] };

export const sync = {
	status: () => invoke<SyncStatus>('sync_status'),
	run: (login: string, name: string) => invoke<SyncResult>('sync_run', { login, name })
};
