# Security

## Reporting a problem

Please report security problems privately through GitHub's **Report a vulnerability** button on the Security tab of this repository, not in a public issue.

## How releases are protected

- Installers are built by `.github/workflows/release.yml` from a `v*` tag only. Every third-party action in the workflows is pinned to a commit SHA, and each job gets only the permissions it needs.
- Each release has a `SHA256SUMS.txt` computed by that workflow (see "Checking a download" in the README).
- Updates are signed with the updater key (`plugins.updater.pubkey` in `tauri.conf.json`). The app refuses unsigned or wrongly signed updates.
- The installers are not yet signed by Apple or Microsoft (no paid certificates).

### Repository settings the workflow expects

These live in GitHub's settings, not in the code:

1. **Settings → Environments → New environment `release`.** Under *Deployment branches and tags*, allow only tags matching `v*`. Optionally add yourself as a required reviewer.
2. Move `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` from the repository secrets into that environment's secrets, so only an approved release job can read them.
3. **Settings → Rules → Rulesets**: protect `main` (no force pushes or deletions, changes through pull requests) and the `v*` tags (only you can create them).
4. **Settings → Code security**: turn on Dependabot alerts and Dependabot security updates.

## What the app does to keep notes safe

- The GitHub token stays in the system keychain and is only sent to `https://github.com/<owner>/<repo>` for the repository you picked. If the local clone's remote points anywhere else, sync stops instead of sending it.
- Opening the app only downloads. Uploading happens with **Sync** or automatic sync, and the first upload from a computer shows the repository, whether it is public, and every file that will be published.
- File commands only touch notes and images inside the vault: no `..`, no hidden folders such as `.git`, and no symbolic links or junctions.
- Raw HTML in a note can't imitate the app's own links or embeds, and images from the internet aren't loaded until you allow them.
