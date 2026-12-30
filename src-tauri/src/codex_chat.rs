use super::{terminal_path, validate_pasted_image_attachment_path, WindowEmitter, WindowSession};
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Command, Stdio},
    sync::{Arc, Mutex},
    thread,
};

#[derive(Default)]
pub struct Chat {
    // Never resume the global last thread or carry permissions between modes.
    session: Mutex<Option<(String, String)>>,
}

impl Chat {
    pub fn clear(&self) {
        *self.session.lock().unwrap() = None;
    }
}

fn command(write: bool, resume: Option<&str>) -> Command {
    let mut cmd = Command::new("codex");
    cmd.args([
        "exec",
        "--sandbox",
        if write {
            "workspace-write"
        } else {
            "read-only"
        },
    ]);
    if resume.is_some() {
        cmd.arg("resume");
    }
    cmd.args(["--json", "--skip-git-repo-check"]);
    if let Some(id) = resume {
        cmd.arg(id);
    }
    cmd
}

fn response(event: &Value) -> Option<Value> {
    match event["type"].as_str()? {
        "item.completed" if event["item"]["type"] == "agent_message" => {
            Some(json!({"type":"plain_text","text":event["item"]["text"].as_str()?}))
        }
        "turn.failed" => Some(
            json!({"type":"__stderr","text":event["error"]["message"].as_str().unwrap_or("Codex failed. Check codex login status.")}),
        ),
        _ => None,
    }
}

pub fn send(
    app: WindowEmitter,
    state: Arc<WindowSession>,
    cwd: PathBuf,
    file: Option<String>,
    write: bool,
    text: String,
    images: Vec<String>,
) -> Result<(), String> {
    let write = write && file.is_some();
    let key = format!("{cwd:?}:{file:?}:{write}");
    let previous = state.codex.session.lock().unwrap().clone();
    let resume = previous
        .as_ref()
        .filter(|(k, _)| k == &key)
        .map(|(_, id)| id.as_str());
    let mut cmd = command(write, resume);
    for path in images {
        cmd.arg("--image")
            .arg(validate_pasted_image_attachment_path(&path)?);
    }
    let mut child = cmd
        .arg("-")
        .current_dir(cwd)
        .env("PATH", terminal_path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            format!("Cannot start OpenAI Codex ({e}). Install the Codex CLI and run codex login.")
        })?;
    let mut stdin = child.stdin.take().unwrap();
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    let pid = child.id();
    *state.cursor_agent.child.lock().unwrap() = Some(child);
    thread::spawn(move || {
        let _ = stdin.write_all(text.as_bytes());
    });
    let errors = thread::spawn(move || BufReader::new(stderr).lines().map_while(Result::ok).last());
    thread::spawn(move || {
        let emit = |value: Value| {
            let _ = app.emit("cursor-agent-chat", value.to_string());
        };
        let mut answered = false;
        let mut failure = None;
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let Ok(event) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            let guard = state.cursor_agent.child.lock().unwrap();
            if guard.as_ref().map(|c| c.id()) != Some(pid) {
                return;
            }
            if event["type"] == "thread.started" {
                if let Some(id) = event["thread_id"].as_str() {
                    *state.codex.session.lock().unwrap() = Some((key.clone(), id.to_string()));
                }
            }
            if let Some(value) = response(&event) {
                if value["type"] == "__stderr" {
                    failure = Some(value);
                } else {
                    answered = true;
                    emit(value);
                }
            }
        }
        let last_error = errors.join().ok().flatten();
        let mut guard = state.cursor_agent.child.lock().unwrap();
        if guard.as_ref().map(|c| c.id()) != Some(pid) {
            return;
        }
        let success = guard
            .take()
            .unwrap()
            .wait()
            .is_ok_and(|status| status.success());
        if let Some(error) = failure {
            emit(error);
        } else if !success || !answered {
            emit(
                json!({"type":"__stderr","text":last_error.unwrap_or_else(|| "Codex returned no answer. Check codex login status.".into())}),
            );
        }
        emit(json!({"type":"__exit"}));
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn codex_scoped_resume_and_events() {
        let cmd = command(false, Some("thread-1"));
        let args: Vec<_> = cmd.get_args().collect();
        assert_eq!(
            args,
            [
                "exec",
                "--sandbox",
                "read-only",
                "resume",
                "--json",
                "--skip-git-repo-check",
                "thread-1"
            ]
        );
        let event = json!({"type":"item.completed","item":{"type":"agent_message","text":"hello"}});
        assert_eq!(response(&event).unwrap()["text"], "hello");
        assert!(response(&json!({"type":"item.completed","item":{"type":"reasoning"}})).is_none());
        assert_eq!(
            response(&json!({"type":"turn.failed","error":{"message":"offline"}})).unwrap()["text"],
            "offline"
        );
    }
}
