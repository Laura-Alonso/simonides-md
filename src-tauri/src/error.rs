use serde::ser::SerializeStruct;

/// Errors returned to the frontend as `{ code, message }`.
/// The frontend translates known `code`s and falls back to `message`.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("The GitHub client ID is not configured (set SIMONIDESMD_GITHUB_CLIENT_ID)")]
    MissingClientId,
    #[error("Not logged in to GitHub")]
    NotLoggedIn,
    #[error("The GitHub login code expired")]
    LoginExpired,
    #[error("The GitHub login was cancelled")]
    LoginDenied,
    #[error("Device flow is not enabled for this GitHub OAuth App")]
    DeviceFlowDisabled,
    #[error("GitHub rejected the stored token")]
    TokenRejected,
    #[error("A repository with that name already exists")]
    RepoExists,
    #[error("The folder {0} already exists and is not a clone of this repository")]
    FolderInUse(String),
    #[error("Invalid repository name")]
    InvalidRepoName,
    #[error("{0} already exists")]
    PathExists(String),
    #[error("{0} is not allowed: it is outside the notes, a link, or Git's own data")]
    PathNotAllowed(String),
    #[error("Refusing to send the GitHub token to {0}")]
    UnexpectedRemote(String),
    #[error("GitHub rejected the upload: {0}")]
    PushRejected(String),
    #[error("GitHub: {0}")]
    GitHub(String),
    #[error("Network error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("Keychain error: {0}")]
    Keyring(#[from] keyring::Error),
    #[error("Git error: {0}")]
    Git(#[from] git2::Error),
    #[error("File error: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Other(String),
}

impl Error {
    fn code(&self) -> &'static str {
        match self {
            Error::MissingClientId => "missing_client_id",
            Error::NotLoggedIn => "not_logged_in",
            Error::LoginExpired => "login_expired",
            Error::LoginDenied => "login_denied",
            Error::DeviceFlowDisabled => "device_flow_disabled",
            Error::TokenRejected => "token_rejected",
            Error::RepoExists => "repo_exists",
            Error::FolderInUse(_) => "folder_in_use",
            Error::InvalidRepoName => "invalid_repo_name",
            Error::PathExists(_) => "path_exists",
            Error::PathNotAllowed(_) => "path_not_allowed",
            Error::UnexpectedRemote(_) => "unexpected_remote",
            Error::PushRejected(_) => "push_rejected",
            Error::GitHub(_) => "github",
            Error::Http(_) => "network",
            Error::Keyring(_) => "keychain",
            Error::Git(_) => "git",
            Error::Io(_) => "io",
            Error::Other(_) => "other",
        }
    }
}

impl serde::Serialize for Error {
    fn serialize<S: serde::Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        let mut st = s.serialize_struct("Error", 2)?;
        st.serialize_field("code", self.code())?;
        st.serialize_field("message", &self.to_string())?;
        st.end()
    }
}

pub type Result<T> = std::result::Result<T, Error>;
