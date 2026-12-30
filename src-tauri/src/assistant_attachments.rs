use crate::security::validate_pasted_image_attachment_path;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::fs;

fn image(bytes: &[u8]) -> Result<Value, String> {
    let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        "image/png"
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        "image/jpeg"
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        "image/gif"
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        "image/webp"
    } else {
        return Err("Unsupported clipboard image. Paste a PNG, JPEG, GIF or WebP.".into());
    };
    Ok(
        json!({"type":"image","source":{"type":"base64","media_type":mime,"data":STANDARD.encode(bytes)}}),
    )
}

// Only attach images selected in the composer. Document context can contain
// marker-like text, which must never cause another file to be transmitted.
pub fn claude_content(text: String, paths: Vec<String>) -> Result<Value, String> {
    if paths.is_empty() {
        return Ok(Value::String(text));
    }
    let mut parts = Vec::new();
    let mut remaining = 24 * 1024 * 1024u64;
    for path in paths {
        let file = validate_pasted_image_attachment_path(&path)?;
        let size = fs::metadata(&file).map_err(|e| e.to_string())?.len();
        if size > remaining {
            return Err(
                "Pasted images exceed Lumina's 24 MiB limit. Try a smaller screenshot.".into(),
            );
        }
        remaining -= size;
        parts.push(image(&fs::read(file).map_err(|e| e.to_string())?)?);
    }
    parts.push(json!({"type":"text","text":text}));
    Ok(Value::Array(parts))
}

#[tauri::command]
pub fn composer_paste() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let mtm = objc2::MainThreadMarker::new().ok_or("Paste requires the main thread")?;
        let app = objc2_app_kit::NSApplication::sharedApplication(mtm);
        // Use the same responder chain and WKWebView paste event as Edit > Paste.
        if unsafe { app.sendAction_to_from(objc2::sel!(paste:), None, None) } {
            return Ok(());
        }
    }
    Err("Paste unavailable. Use Edit > Paste.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn claude_image_source_is_binary_and_not_a_local_path() {
        let block = image(b"\x89PNG\r\n\x1a\n").unwrap();
        assert_eq!(block["source"]["media_type"], "image/png");
        assert_eq!(block["source"]["data"], "iVBORw0KGgo=");
        assert!(image(b"bad").is_err());
        let text = "[Image #1: /tmp/example]";
        assert_eq!(claude_content(text.into(), vec![]).unwrap(), text);
    }
}
