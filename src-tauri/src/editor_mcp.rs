//! Lumina's editor as an MCP server for the Claude CLI.
//!
//! Claude reads and edits files on disk, but the editor knows more: unsaved
//! text, the live selection, and preview render errors. This module serves a
//! small Model Context Protocol endpoint (Streamable HTTP transport, JSON
//! responses only) on 127.0.0.1 with a random bearer token. Tool calls are
//! forwarded to the window's webview as `lumina-mcp-request` events and the
//! webview answers through the `editor_mcp_respond` command; see
//! `src/editorMcpTools.ts` for the tool implementations.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;

/// Newest first; the server answers with the client's version when supported.
const PROTOCOL_VERSIONS: &[&str] = &["2025-06-18", "2025-03-26", "2024-11-05"];
const TOOL_TIMEOUT: Duration = Duration::from_secs(20);
const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;
pub const SERVER_NAME: &str = "lumina";

const INSTRUCTIONS: &str = "Tools for the document open in the Lumina Markdown editor. \
The editor can hold unsaved changes the file on disk doesn't have yet: read_document \
returns exactly what the user sees. Prefer propose_edit for changes to the open \
document; it edits the editor buffer (saved to disk too) and shows the user a diff \
they can keep or revert. Use get_preview_diagnostics to check Mermaid and LaTeX \
render errors after editing diagrams or math.";

/// Tool names as the Claude CLI exposes them (`mcp__<server>__<tool>`), for
/// `--allowedTools`: headless sessions can't answer permission prompts.
pub fn allowed_tool_names() -> Vec<String> {
    tool_definitions()
        .as_array()
        .map(|tools| {
            tools
                .iter()
                .filter_map(|tool| tool["name"].as_str())
                .map(|name| format!("mcp__{SERVER_NAME}__{name}"))
                .collect()
        })
        .unwrap_or_default()
}

pub fn tool_definitions() -> Value {
    json!([
        {
            "name": "get_editor_state",
            "description": "Current editor state: open file path, cursor line/column, the heading trail of the cursor's section, the selected text with its 1-based line range, line count, and whether there are unsaved changes. Call this when the user refers to \"this\", \"here\" or \"the selection\" and the message's <editor_context> may be out of date.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "read_document",
            "description": "Text of the open document as it is in the editor, including unsaved changes. Optionally a 1-based inclusive line range.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "start_line": { "type": "integer", "minimum": 1 },
                    "end_line": { "type": "integer", "minimum": 1 }
                },
                "additionalProperties": false
            },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "get_preview_diagnostics",
            "description": "Problems in the rendered preview: Mermaid diagrams that failed to render and LaTeX that KaTeX couldn't parse, with source line numbers and error messages.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "propose_edit",
            "description": "Replace one exact occurrence of old_text with new_text in the open document (the editor buffer, including unsaved changes). The change is applied and saved, and the user sees a diff with Keep / Revert. old_text must match exactly once; include surrounding lines if it is ambiguous. For several separate changes, call this once per change.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "old_text": { "type": "string", "description": "Exact text to replace (must occur exactly once)." },
                    "new_text": { "type": "string", "description": "Replacement text." }
                },
                "required": ["old_text", "new_text"],
                "additionalProperties": false
            },
            "annotations": { "destructiveHint": false }
        }
    ])
}

type Pending = Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>>;

/// Sends a tool request to the webview: (request id, tool name, arguments).
pub type Forward = Arc<dyn Fn(u64, &str, &Value) -> Result<(), String> + Send + Sync>;

/// Shared by every window's server; `editor_mcp_respond` resolves requests here.
#[derive(Default)]
pub struct EditorMcpState {
    pending: Pending,
    next_id: Arc<AtomicU64>,
    servers: Mutex<HashMap<String, ServerInfo>>,
}

#[derive(Clone)]
pub struct ServerInfo {
    pub port: u16,
    pub token: String,
}

impl ServerInfo {
    /// JSON for `claude --mcp-config`.
    pub fn mcp_config(&self) -> String {
        json!({
            "mcpServers": {
                SERVER_NAME: {
                    "type": "http",
                    "url": format!("http://127.0.0.1:{}/mcp", self.port),
                    "headers": { "Authorization": format!("Bearer {}", self.token) }
                }
            }
        })
        .to_string()
    }
}

impl EditorMcpState {
    /// The server for `window_label`, started on first use.
    pub fn ensure_server(&self, window_label: &str, forward: Forward) -> Result<ServerInfo, String> {
        let mut servers = self
            .servers
            .lock()
            .map_err(|_| "Editor MCP state is unavailable.".to_string())?;
        if let Some(info) = servers.get(window_label) {
            return Ok(info.clone());
        }
        let info = start_server(self.pending.clone(), self.next_id.clone(), forward)?;
        servers.insert(window_label.to_string(), info.clone());
        Ok(info)
    }

    /// Delivers the webview's answer to a waiting tool call.
    pub fn respond(&self, id: u64, result: Value) -> Result<(), String> {
        let sender = self
            .pending
            .lock()
            .map_err(|_| "Editor MCP state is unavailable.".to_string())?
            .remove(&id);
        match sender {
            Some(sender) => sender.send(result).map_err(|_| "Tool call already timed out.".to_string()),
            None => Err("Unknown or expired tool call.".to_string()),
        }
    }
}

fn random_token() -> Result<String, String> {
    let mut bytes = [0u8; 24];
    File::open("/dev/urandom")
        .and_then(|mut file| file.read_exact(&mut bytes))
        .map_err(|error| format!("Couldn't generate MCP token: {error}"))?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn start_server(pending: Pending, next_id: Arc<AtomicU64>, forward: Forward) -> Result<ServerInfo, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|error| error.to_string())?;
    let port = listener.local_addr().map_err(|error| error.to_string())?.port();
    let token = random_token()?;
    let ctx = Arc::new(ServerCtx { token: token.clone(), pending, next_id, forward });
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let ctx = ctx.clone();
            thread::spawn(move || {
                let _ = handle_connection(stream, &ctx);
            });
        }
    });
    Ok(ServerInfo { port, token })
}

struct ServerCtx {
    token: String,
    pending: Pending,
    next_id: Arc<AtomicU64>,
    forward: Forward,
}

struct HttpRequest {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

fn read_request(stream: &TcpStream) -> Result<HttpRequest, String> {
    stream.set_read_timeout(Some(Duration::from_secs(30))).ok();
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    reader.read_line(&mut line).map_err(|e| e.to_string())?;
    let mut parts = line.split_whitespace();
    let method = parts.next().unwrap_or_default().to_string();
    let path = parts.next().unwrap_or_default().to_string();
    let mut headers = HashMap::new();
    loop {
        let mut header = String::new();
        if reader.read_line(&mut header).map_err(|e| e.to_string())? == 0 {
            break;
        }
        let header = header.trim_end();
        if header.is_empty() {
            break;
        }
        if let Some((name, value)) = header.split_once(':') {
            headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_string());
        }
    }
    let length: usize = headers
        .get("content-length")
        .and_then(|value| value.parse().ok())
        .unwrap_or(0);
    if length > MAX_BODY_BYTES {
        return Err("Request body too large.".to_string());
    }
    let mut body = vec![0u8; length];
    reader.read_exact(&mut body).map_err(|e| e.to_string())?;
    Ok(HttpRequest { method, path, headers, body })
}

fn write_response(mut stream: &TcpStream, status: &str, content_type: Option<&str>, body: &[u8], extra: &str) {
    let mut head = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n{extra}", body.len());
    if let Some(content_type) = content_type {
        head.push_str(&format!("Content-Type: {content_type}\r\n"));
    }
    head.push_str("\r\n");
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn handle_connection(stream: TcpStream, ctx: &ServerCtx) -> Result<(), String> {
    let request = read_request(&stream)?;
    if request.path.split('?').next() != Some("/mcp") {
        write_response(&stream, "404 Not Found", None, b"", "");
        return Ok(());
    }
    let authorized = request
        .headers
        .get("authorization")
        .is_some_and(|value| value == &format!("Bearer {}", ctx.token));
    if !authorized {
        write_response(&stream, "401 Unauthorized", None, b"", "");
        return Ok(());
    }
    // Only localhost callers with the token get here, but refuse browser
    // origins outright (DNS-rebinding defence, per the MCP transport spec).
    if request.headers.get("origin").is_some_and(|origin| {
        !(origin.starts_with("http://127.0.0.1") || origin.starts_with("http://localhost"))
    }) {
        write_response(&stream, "403 Forbidden", None, b"", "");
        return Ok(());
    }
    if request.method != "POST" {
        // No server-initiated stream: the spec allows 405 for GET.
        write_response(&stream, "405 Method Not Allowed", None, b"", "Allow: POST\r\n");
        return Ok(());
    }
    let message: Value = match serde_json::from_slice(&request.body) {
        Ok(value) => value,
        Err(_) => {
            let body = json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": "Parse error" } });
            write_response(&stream, "400 Bad Request", Some("application/json"), body.to_string().as_bytes(), "");
            return Ok(());
        }
    };
    let responses: Vec<Value> = match &message {
        Value::Array(batch) => batch.iter().filter_map(|item| handle_message(item, ctx)).collect(),
        single => handle_message(single, ctx).into_iter().collect(),
    };
    if responses.is_empty() {
        // Notifications and client responses only.
        write_response(&stream, "202 Accepted", None, b"", "");
    } else {
        let body = if message.is_array() { Value::Array(responses) } else { responses.into_iter().next().unwrap_or(Value::Null) };
        write_response(&stream, "200 OK", Some("application/json"), body.to_string().as_bytes(), "");
    }
    Ok(())
}

/// One JSON-RPC message in, an optional response out (None for notifications).
fn handle_message(message: &Value, ctx: &ServerCtx) -> Option<Value> {
    let id = message.get("id")?.clone();
    let method = message.get("method").and_then(Value::as_str)?;
    let params = message.get("params").cloned().unwrap_or(Value::Null);
    let result = match method {
        "initialize" => Ok(initialize_result(&params)),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tool_definitions() })),
        "tools/call" => Ok(call_tool(&params, ctx)),
        _ => Err(json!({ "code": -32601, "message": format!("Method not found: {method}") })),
    };
    Some(match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": error }),
    })
}

pub fn initialize_result(params: &Value) -> Value {
    let requested = params.get("protocolVersion").and_then(Value::as_str).unwrap_or_default();
    let version = PROTOCOL_VERSIONS
        .iter()
        .find(|version| **version == requested)
        .unwrap_or(&PROTOCOL_VERSIONS[0]);
    json!({
        "protocolVersion": version,
        "capabilities": { "tools": { "listChanged": false } },
        "serverInfo": { "name": SERVER_NAME, "title": "Lumina editor", "version": env!("CARGO_PKG_VERSION") },
        "instructions": INSTRUCTIONS
    })
}

fn tool_error(text: &str) -> Value {
    json!({ "content": [{ "type": "text", "text": text }], "isError": true })
}

fn call_tool(params: &Value, ctx: &ServerCtx) -> Value {
    let Some(name) = params.get("name").and_then(Value::as_str) else {
        return tool_error("Missing tool name.");
    };
    let known = tool_definitions()
        .as_array()
        .is_some_and(|tools| tools.iter().any(|tool| tool["name"] == name));
    if !known {
        return tool_error(&format!("Unknown tool: {name}"));
    }
    let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
    let id = ctx.next_id.fetch_add(1, Ordering::Relaxed) + 1;
    let (sender, receiver) = mpsc::channel();
    if let Ok(mut pending) = ctx.pending.lock() {
        pending.insert(id, sender);
    }
    if let Err(error) = (ctx.forward)(id, name, &args) {
        if let Ok(mut pending) = ctx.pending.lock() {
            pending.remove(&id);
        }
        return tool_error(&format!("The Lumina window is unavailable: {error}"));
    }
    match receiver.recv_timeout(TOOL_TIMEOUT) {
        Ok(result) => result,
        Err(_) => {
            if let Ok(mut pending) = ctx.pending.lock() {
                pending.remove(&id);
            }
            tool_error("The Lumina editor didn't answer in time.")
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_ctx(forward: Forward) -> ServerCtx {
        ServerCtx {
            token: "t".into(),
            pending: Arc::default(),
            next_id: Arc::default(),
            forward,
        }
    }

    #[test]
    fn initialize_negotiates_protocol_version() {
        let result = initialize_result(&json!({ "protocolVersion": "2025-03-26" }));
        assert_eq!(result["protocolVersion"], "2025-03-26");
        let result = initialize_result(&json!({ "protocolVersion": "1999-01-01" }));
        assert_eq!(result["protocolVersion"], PROTOCOL_VERSIONS[0]);
        assert!(result["capabilities"]["tools"].is_object());
    }

    #[test]
    fn notifications_get_no_response_and_unknown_methods_error() {
        let ctx = test_ctx(Arc::new(|_, _, _| Ok(())));
        assert!(handle_message(&json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }), &ctx).is_none());
        let response = handle_message(&json!({ "jsonrpc": "2.0", "id": 1, "method": "nope" }), &ctx).unwrap();
        assert_eq!(response["error"]["code"], -32601);
        let response = handle_message(&json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }), &ctx).unwrap();
        assert_eq!(response["result"]["tools"].as_array().unwrap().len(), 4);
    }

    #[test]
    fn tool_calls_round_trip_through_the_webview() {
        let pending: Pending = Arc::default();
        let responder = pending.clone();
        let forward: Forward = Arc::new(move |id, name, _args| {
            let responder = responder.clone();
            let name = name.to_string();
            thread::spawn(move || {
                let sender = responder.lock().unwrap().remove(&id).unwrap();
                sender.send(json!({ "content": [{ "type": "text", "text": name }] })).unwrap();
            });
            Ok(())
        });
        let ctx = ServerCtx { token: "t".into(), pending, next_id: Arc::default(), forward };
        let response = handle_message(
            &json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": { "name": "get_editor_state", "arguments": {} } }),
            &ctx,
        )
        .unwrap();
        assert_eq!(response["result"]["content"][0]["text"], "get_editor_state");
        let response = handle_message(
            &json!({ "jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": { "name": "rm_rf", "arguments": {} } }),
            &ctx,
        )
        .unwrap();
        assert_eq!(response["result"]["isError"], true);
    }

    #[test]
    fn allowed_tools_are_namespaced_for_the_cli() {
        assert!(allowed_tool_names().contains(&"mcp__lumina__propose_edit".to_string()));
    }

    /// End-to-end against the real Claude CLI (costs API usage):
    /// `cargo test editor_mcp -- --ignored`.
    #[test]
    #[ignore]
    fn claude_cli_calls_the_editor_tools() {
        let pending: Pending = Arc::default();
        let responder = pending.clone();
        let forward: Forward = Arc::new(move |id, name, _args| {
            let responder = responder.clone();
            let name = name.to_string();
            thread::spawn(move || {
                let text = if name == "get_editor_state" {
                    r#"{"file":"/tmp/book.md","selection":{"start_line":3,"end_line":3,"text":"MAGIC-PHRASE-42"}}"#
                } else {
                    "unexpected tool"
                };
                if let Some(sender) = responder.lock().unwrap().remove(&id) {
                    let _ = sender.send(json!({ "content": [{ "type": "text", "text": text }] }));
                }
            });
            Ok(())
        });
        let info = start_server(pending, Arc::default(), forward).unwrap();
        let output = std::process::Command::new("claude")
            .args([
                "-p",
                "Call the lumina get_editor_state tool and reply with only the selected text it reports.",
                "--mcp-config",
                &info.mcp_config(),
                "--strict-mcp-config",
                "--allowedTools",
                &allowed_tool_names().join(","),
                "--setting-sources",
                "project",
                "--no-session-persistence",
            ])
            .current_dir(std::env::temp_dir())
            .output()
            .expect("claude CLI on PATH");
        let stdout = String::from_utf8_lossy(&output.stdout);
        assert!(stdout.contains("MAGIC-PHRASE-42"), "stdout: {stdout}\nstderr: {}", String::from_utf8_lossy(&output.stderr));
    }

    #[test]
    fn http_requires_the_bearer_token() {
        let state = EditorMcpState::default();
        let info = state.ensure_server("w", Arc::new(|_, _, _| Ok(()))).unwrap();
        let send = |auth: &str| {
            let mut stream = TcpStream::connect(("127.0.0.1", info.port)).unwrap();
            let body = r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#;
            write!(
                stream,
                "POST /mcp HTTP/1.1\r\nHost: x\r\n{auth}Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
            let mut response = String::new();
            stream.read_to_string(&mut response).unwrap();
            response
        };
        assert!(send("").starts_with("HTTP/1.1 401"));
        let ok = send(&format!("Authorization: Bearer {}\r\n", info.token));
        assert!(ok.starts_with("HTTP/1.1 200"), "{ok}");
        assert!(ok.contains(r#""result":{}"#));
    }
}
