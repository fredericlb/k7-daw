//! git_clone.rs — `POST /git/clone` runs a clone as a job of the front, `GET /git/clone` lists this account's jobs.
//! What a reader gets wrong: a job outlives its request; with `background` the answer comes once the remote has let the
//! device in, and a cut-off clone resumes in its own staging folder after a pause (`docs/files/git.md`, "Clone").

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use axum::response::Response;
use git_rules::{CloneJob, ClonePhase, CloneState, clone_retry_after};
use k7_file_service::paths::resolve;
use k7_git::{Error, Origin, Progress};
use serde_json::{Value, json};

use super::git::{Ctx, answer_error, field, origin_of};
use super::git_connect;
use super::git_key_retry::retrying;
use super::git_lock::{self, Guard};
use super::git_roam;
use crate::routes::files::json_answer;
use crate::routes::files::service::workspace_name_ok;

/// How long an ended job stays listed, so a poll every second or two sees it end.
const KEPT: Duration = Duration::from_secs(15);
/// How often the request that started a job looks whether the remote let it in.
const LOOK: Duration = Duration::from_millis(50);

/// One clone: its counters, and what the job says between and after its attempts.
struct Job {
    name: String,
    progress: Arc<Progress>,
    said: Mutex<Said>,
}

struct Said {
    state: CloneState,
    attempt: u32,
    error: Option<String>,
    /// The typed failure, for the request that waits for the end.
    failure: Option<Error>,
    ended: Option<Instant>,
}

impl Job {
    fn view(&self) -> CloneJob {
        let s = self.progress.snapshot();
        let said = self.said();
        CloneJob {
            name: self.name.clone(),
            state: said.state,
            phase: s.phase,
            done: s.done,
            total: s.total,
            attempt: said.attempt,
            error: said.error.clone(),
        }
    }

    fn said(&self) -> std::sync::MutexGuard<'_, Said> {
        self.said.lock().unwrap_or_else(|p| p.into_inner())
    }

    fn set(&self, state: CloneState, error: Option<String>) {
        let mut s = self.said();
        s.state = state;
        s.error = error;
        if matches!(state, CloneState::Done | CloneState::Failed) {
            s.ended = Some(Instant::now());
        }
    }
}

type Table = Mutex<HashMap<String, Arc<Job>>>;

fn table() -> std::sync::MutexGuard<'static, HashMap<String, Arc<Job>>> {
    static T: OnceLock<Table> = OnceLock::new();
    T.get_or_init(Default::default)
        .lock()
        .unwrap_or_else(|p| p.into_inner())
}

fn target(ctx: &Ctx, name: &str) -> PathBuf {
    PathBuf::from(resolve(&format!("{}/{name}", ctx.workspaces), ""))
}

pub(super) async fn clone(ctx: &Ctx, b: &Value) -> Response {
    match start(ctx, b).await {
        Ok(v) => json_answer(200, &v),
        Err(e) => answer_error(&e),
    }
}

async fn start(ctx: &Ctx, b: &Value) -> Result<Value, Error> {
    let origin = origin_of(b)?;
    let name = field(b, "name").ok_or_else(|| Error::BadPath("a name is required".into()))?;
    if !workspace_name_ok(name) {
        return Err(Error::BadPath(format!("invalid workspace name: {name}")));
    }
    let background = b.get("background").and_then(Value::as_bool) == Some(true);
    let target = target(ctx, name);
    let key = target.display().to_string();
    let held = git_lock::try_take(&key).ok_or(Error::Busy)?;
    let temp = k7_git::Repo::clone_staging(&target)?;
    let staged = git_connect::keep_trust(ctx, &origin, b)?;
    let job = Arc::new(Job {
        name: name.to_string(),
        progress: Arc::new(Progress::default()),
        said: Mutex::new(Said {
            state: CloneState::Running,
            attempt: 1,
            error: None,
            failure: None,
            ended: None,
        }),
    });
    table().insert(key.clone(), job.clone());
    let (first_tx, first_rx) = tokio::sync::oneshot::channel();
    let run = Run {
        ctx: ctx.clone(),
        origin,
        target,
        temp,
        job: job.clone(),
    };
    let task = tokio::spawn(run.drive(held, first_tx));
    // The first attempt's failure is the form's, as it was before the job: the host key, the sign-in, the address.
    let first = async {
        loop {
            if job.progress.snapshot().phase != ClonePhase::Connect {
                return;
            }
            tokio::time::sleep(LOOK).await;
        }
    };
    let failed_first = tokio::select! {
        e = first_rx => e.ok(),
        () = first, if background => None,
    };
    if let Some(e) = failed_first {
        staged.restore(ctx);
        table().remove(&key);
        return Err(e);
    }
    if !background {
        let _ = task.await;
        let v = job.view();
        table().remove(&key);
        let failure = job.said().failure.take();
        return match (v.state, failure) {
            (CloneState::Done, _) => Ok(json!({ "ok": true, "name": name })),
            (_, Some(e)) => Err(e),
            (_, None) => Err(Error::Io(v.error.unwrap_or_default())),
        };
    }
    Ok(json!({ "ok": true, "name": name, "job": job.view() }))
}

struct Run {
    ctx: Ctx,
    origin: Origin,
    target: PathBuf,
    temp: PathBuf,
    job: Arc<Job>,
}

impl Run {
    /// Attempts until one lands or a failure is not the network's; the first attempt's connect failure goes to `first`.
    async fn drive(self, _held: Guard, first: tokio::sync::oneshot::Sender<Error>) {
        let mut first = Some(first);
        let mut attempt = 1;
        let end = loop {
            let tried = retrying(&self.ctx, &self.origin.url, || {
                self.ctx.net.clone_attempt(
                    self.origin.clone(),
                    self.target.clone(),
                    self.temp.clone(),
                    self.job.progress.clone(),
                )
            })
            .await;
            let connected = self.job.progress.snapshot().phase != ClonePhase::Connect;
            match tried {
                Ok(()) => break Ok(()),
                Err(e) if attempt == 1 && !connected => {
                    if let Some(tx) = first.take() {
                        let _ = tx.send(e.clone());
                    }
                    break Err(e);
                }
                Err(e) if e.transient() => match clone_retry_after(attempt) {
                    Some(wait) => {
                        self.job.set(CloneState::Waiting, Some(e.to_string()));
                        tokio::time::sleep(Duration::from_secs(wait)).await;
                        attempt += 1;
                        self.job.said().attempt = attempt;
                        self.job.set(CloneState::Running, None);
                    }
                    None => break Err(e),
                },
                Err(e) => break Err(e),
            }
        };
        let end = match end {
            Ok(()) => self.landed().await,
            Err(e) => Err(e),
        };
        match end {
            Ok(()) => self.job.set(CloneState::Done, None),
            Err(e) => {
                let _ = std::fs::remove_dir_all(&self.temp);
                self.job.set(CloneState::Failed, Some(e.to_string()));
                self.job.said().failure = Some(e);
            }
        }
    }

    /// The new workspace joins the account's capture, and the roaming list learns of it.
    async fn landed(&self) -> Result<(), Error> {
        if let Some(a) = &self.ctx.account
            && let Err(e) = a
                .attach(&self.target.display().to_string(), &self.job.name)
                .await
        {
            return Err(Error::Io(e));
        }
        git_roam::sweep_later(self.ctx.workspaces.clone(), self.ctx.account_home.clone());
        Ok(())
    }
}

/// `{ jobs }`: this account's clones, running or ended in the last seconds.
pub(super) fn list(ctx: &Ctx) -> Response {
    let root = target(ctx, "x");
    let mine = root
        .parent()
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    let mut t = table();
    t.retain(|_, j| j.said().ended.is_none_or(|at| at.elapsed() < KEPT));
    let mut jobs: Vec<CloneJob> = t
        .iter()
        .filter(|(k, _)| {
            PathBuf::from(k)
                .parent()
                .is_some_and(|p| p.display().to_string() == mine)
        })
        .map(|(_, j)| j.view())
        .collect();
    jobs.sort_by(|a, b| a.name.cmp(&b.name));
    json_answer(200, &json!({ "jobs": jobs }))
}
