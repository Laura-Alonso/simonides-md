//! GitHub login (OAuth device flow), token storage in the OS keychain,
//! and the repo API calls the vault picker needs.
//!
//! The device flow needs only the OAuth App's public client ID, so no
//! client secret is ever shipped inside the binary.

use std::sync::LazyLock;

use reqwest::StatusCode;
use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

/// Same as the app `identifier` in tauri.conf.json; never change it after a release.
const KEYRING_SERVICE: &str = "io.github.laura-alonso.simonides-md";
const KEYRING_USER: &str = "github-token";
/// `repo` is required to list, create, clone and push private repositories.
const SCOPES: &str = "repo";
const API: &str = "https://api.github.com";

static HTTP: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .user_agent(concat!("simonides-md/", env!("CARGO_PKG_VERSION")))
        .build()
        .expect("failed to build HTTP client")
});

/// Baked in at build time (`SIMONIDESMD_GITHUB_CLIENT_ID=... pnpm tauri build`),
/// with a runtime env var fallback for development.
fn client_id() -> Result<String> {
    option_env!("SIMONIDESMD_GITHUB_CLIENT_ID")
        .map(str::to_owned)
        .or_else(|| std::env::var("SIMONIDESMD_GITHUB_CLIENT_ID").ok())
        .filter(|s| !s.trim().is_empty())
        .ok_or(Error::MissingClientId)
}

// ---------- token storage ----------

fn entry() -> Result<keyring::Entry> {
    Ok(keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)?)
}

pub fn token() -> Result<Option<String>> {
    match entry()?.get_password() {
        Ok(t) => Ok(Some(t)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

pub fn require_token() -> Result<String> {
    token()?.ok_or(Error::NotLoggedIn)
}

fn save_token(token: &str) -> Result<()> {
    Ok(entry()?.set_password(token)?)
}

fn delete_token() -> Result<()> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}

// ---------- device flow ----------

/// Responses from github.com/login/* come back as HTTP 200 with either the
/// payload or an `{ error, error_description }` object.
#[derive(Deserialize)]
#[serde(untagged)]
enum OAuthResponse<T> {
    Ok(T),
    Err {
        error: String,
        error_description: Option<String>,
        interval: Option<u64>,
    },
}

#[derive(Serialize, Deserialize)]
pub struct DeviceCode {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Deserialize)]
struct AccessToken {
    access_token: String,
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum PollResult {
    Pending,
    SlowDown { interval: u64 },
    Success { user: User },
}

#[tauri::command]
pub async fn github_device_start() -> Result<DeviceCode> {
    let client_id = client_id()?;
    let res: OAuthResponse<DeviceCode> = HTTP
        .post("https://github.com/login/device/code")
        .header("Accept", "application/json")
        .form(&[("client_id", client_id.as_str()), ("scope", SCOPES)])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    match res {
        OAuthResponse::Ok(code) => Ok(code),
        OAuthResponse::Err {
            error,
            error_description,
            ..
        } => Err(match error.as_str() {
            "device_flow_disabled" => Error::DeviceFlowDisabled,
            _ => Error::GitHub(error_description.unwrap_or(error)),
        }),
    }
}

/// Called repeatedly by the frontend every `interval` seconds until it
/// returns `Success` or an error.
#[tauri::command]
pub async fn github_device_poll(device_code: String) -> Result<PollResult> {
    let client_id = client_id()?;
    let res: OAuthResponse<AccessToken> = HTTP
        .post("https://github.com/login/oauth/access_token")
        .header("Accept", "application/json")
        .form(&[
            ("client_id", client_id.as_str()),
            ("device_code", device_code.as_str()),
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
        ])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    match res {
        OAuthResponse::Ok(t) => {
            let user = fetch_user(&t.access_token).await?;
            save_token(&t.access_token)?;
            Ok(PollResult::Success { user })
        }
        OAuthResponse::Err {
            error,
            error_description,
            interval,
        } => match error.as_str() {
            "authorization_pending" => Ok(PollResult::Pending),
            "slow_down" => Ok(PollResult::SlowDown {
                interval: interval.unwrap_or(10),
            }),
            "expired_token" => Err(Error::LoginExpired),
            "access_denied" => Err(Error::LoginDenied),
            "device_flow_disabled" => Err(Error::DeviceFlowDisabled),
            _ => Err(Error::GitHub(error_description.unwrap_or(error))),
        },
    }
}

// ---------- REST API ----------

#[derive(Serialize, Deserialize, Clone)]
pub struct User {
    pub login: String,
    pub name: Option<String>,
    pub avatar_url: String,
}

#[derive(Serialize, Deserialize)]
pub struct Repo {
    pub full_name: String,
    pub name: String,
    pub private: bool,
    pub description: Option<String>,
    pub updated_at: String,
}

/// Map API failures to errors. A 401 means the stored token was revoked,
/// so it is removed and the user has to log in again.
async fn check(res: reqwest::Response) -> Result<reqwest::Response> {
    match res.status() {
        s if s.is_success() => Ok(res),
        StatusCode::UNAUTHORIZED => {
            delete_token()?;
            Err(Error::TokenRejected)
        }
        _ => {
            #[derive(Deserialize)]
            struct ApiError {
                message: String,
            }
            let status = res.status();
            let msg = res
                .json::<ApiError>()
                .await
                .map(|e| e.message)
                .unwrap_or_else(|_| status.to_string());
            Err(Error::GitHub(msg))
        }
    }
}

fn api(method: reqwest::Method, path: &str, token: &str) -> reqwest::RequestBuilder {
    HTTP.request(method, format!("{API}{path}"))
        .bearer_auth(token)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
}

async fn fetch_user(token: &str) -> Result<User> {
    let res = api(reqwest::Method::GET, "/user", token).send().await?;
    Ok(check(res).await?.json().await?)
}

/// The logged-in user, or `None` when there is no stored token.
#[tauri::command]
pub async fn github_current_user() -> Result<Option<User>> {
    let Some(token) = token()? else {
        return Ok(None);
    };
    match fetch_user(&token).await {
        Ok(user) => Ok(Some(user)),
        Err(Error::TokenRejected) => Ok(None),
        Err(e) => Err(e),
    }
}

#[tauri::command]
pub fn github_logout() -> Result<()> {
    delete_token()
}

/// Repos the user owns or collaborates on, most recently updated first.
#[tauri::command]
pub async fn github_list_repos() -> Result<Vec<Repo>> {
    let token = require_token()?;
    let mut repos = Vec::new();
    // Up to 500 repos; enough for a picker, avoids unbounded paging.
    for page in 1..=5u32 {
        let res = api(reqwest::Method::GET, "/user/repos", &token)
            .query(&[
                ("per_page", "100"),
                ("sort", "updated"),
                ("affiliation", "owner,collaborator"),
                ("page", &page.to_string()),
            ])
            .send()
            .await?;
        let batch: Vec<Repo> = check(res).await?.json().await?;
        let done = batch.len() < 100;
        repos.extend(batch);
        if done {
            break;
        }
    }
    Ok(repos)
}

pub fn valid_repo_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 100
        && name != "."
        && name != ".."
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

/// Creates a repo under the user's account. `auto_init` gives it an
/// initial commit so it can be cloned and pushed to straight away.
#[tauri::command]
pub async fn github_create_repo(name: String, private: bool) -> Result<Repo> {
    if !valid_repo_name(&name) {
        return Err(Error::InvalidRepoName);
    }
    let token = require_token()?;
    let res = api(reqwest::Method::POST, "/user/repos", &token)
        .json(&serde_json::json!({
            "name": name,
            "private": private,
            "auto_init": true,
            "description": "Notes managed with simonides-md",
        }))
        .send()
        .await?;
    if res.status() == StatusCode::UNPROCESSABLE_ENTITY {
        return Err(Error::RepoExists);
    }
    Ok(check(res).await?.json().await?)
}

/// One repository, to show where a sync uploads to and whether it is public.
#[tauri::command]
pub async fn github_repo(full_name: String) -> Result<Repo> {
    let (owner, name) = full_name.split_once('/').ok_or(Error::InvalidRepoName)?;
    if !valid_repo_name(owner) || !valid_repo_name(name) {
        return Err(Error::InvalidRepoName);
    }
    let token = require_token()?;
    let res = api(
        reqwest::Method::GET,
        &format!("/repos/{owner}/{name}"),
        &token,
    )
    .send()
    .await?;
    Ok(check(res).await?.json().await?)
}
