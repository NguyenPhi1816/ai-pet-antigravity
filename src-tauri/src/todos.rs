use crate::settings::TodoSource;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoItem {
    pub id: String,
    pub source_name: String,
    pub file_path: String,
    pub line_number: usize,
    pub text: String,
    pub completed: bool,
    pub level: usize,
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoFileDocument {
    pub source_name: String,
    pub file_path: String,
    pub file_name: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
struct JsonTodoEntry {
    text: String,
    #[serde(default)]
    completed: bool,
}

fn collect_files(path: &Path) -> Vec<PathBuf> {
    if !path.exists() {
        return Vec::new();
    }
    if path.is_file() {
        return vec![path.to_path_buf()];
    }
    let mut files = Vec::new();
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_file() {
                if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
                    let lower = ext.to_lowercase();
                    if lower == "md" || lower == "json" {
                        files.push(p);
                    }
                }
            }
        }
    }
    files.sort();
    files
}

fn parse_markdown_file(source_name: &str, file_path: &Path) -> Vec<TodoItem> {
    let Ok(content) = fs::read_to_string(file_path) else {
        return Vec::new();
    };
    let path_str = file_path.to_string_lossy().replace('\\', "/");
    let mut items = Vec::new();
    let mut current_parent_id: Option<String> = None;

    for (idx, line) in content.lines().enumerate() {
        let trimmed = line.trim_start();
        let leading_spaces = line.len().saturating_sub(trimmed.len());
        let level = if leading_spaces >= 2 { 1 } else { 0 };

        let parsed = if let Some(rest) = trimmed
            .strip_prefix("- [ ] ")
            .or_else(|| trimmed.strip_prefix("* [ ] "))
        {
            Some((rest.trim().to_string(), false))
        } else {
            trimmed
                .strip_prefix("- [x] ")
                .or_else(|| trimmed.strip_prefix("- [X] "))
                .or_else(|| trimmed.strip_prefix("* [x] "))
                .or_else(|| trimmed.strip_prefix("* [X] "))
                .map(|rest| (rest.trim().to_string(), true))
        };

        if let Some((text, completed)) = parsed {
            if text.is_empty() {
                continue;
            }
            let id = format!("{path_str}:{}", idx + 1);
            let parent_id = if level == 0 {
                current_parent_id = Some(id.clone());
                None
            } else {
                current_parent_id.clone()
            };

            items.push(TodoItem {
                id,
                source_name: source_name.to_string(),
                file_path: path_str.clone(),
                line_number: idx + 1,
                text,
                completed,
                level,
                parent_id,
            });
        }
    }
    items
}

fn parse_json_file(source_name: &str, file_path: &Path) -> Vec<TodoItem> {
    let Ok(content) = fs::read_to_string(file_path) else {
        return Vec::new();
    };
    let Ok(entries) = serde_json::from_str::<Vec<JsonTodoEntry>>(&content) else {
        return Vec::new();
    };
    let path_str = file_path.to_string_lossy().replace('\\', "/");

    entries
        .into_iter()
        .enumerate()
        .filter(|(_, e)| !e.text.trim().is_empty())
        .map(|(idx, e)| TodoItem {
            id: format!("{path_str}:json:{idx}"),
            source_name: source_name.to_string(),
            file_path: path_str.clone(),
            line_number: idx + 1,
            text: e.text.trim().to_string(),
            completed: e.completed,
            level: 0,
            parent_id: None,
        })
        .collect()
}

pub fn scan_todos(sources: &[TodoSource]) -> Vec<TodoItem> {
    let mut all = Vec::new();
    for source in sources.iter().filter(|s| s.enabled) {
        let files = collect_files(Path::new(&source.path));
        for file in files {
            match file.extension().and_then(|e| e.to_str()).map(|e| e.to_lowercase()).as_deref() {
                Some("md") => all.extend(parse_markdown_file(&source.name, &file)),
                Some("json") => all.extend(parse_json_file(&source.name, &file)),
                _ => {}
            }
        }
    }
    all
}

pub fn scan_todo_files(sources: &[TodoSource]) -> Vec<TodoFileDocument> {
    let mut docs = Vec::new();
    for source in sources.iter().filter(|s| s.enabled) {
        let files = collect_files(Path::new(&source.path));
        for file in files {
            let Ok(content) = fs::read_to_string(&file) else {
                continue;
            };
            let file_name = file
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("todos.md")
                .to_string();
            docs.push(TodoFileDocument {
                source_name: source.name.clone(),
                file_path: file.to_string_lossy().replace('\\', "/"),
                file_name,
                content,
            });
        }
    }
    docs
}

pub fn toggle_markdown_todo(file_path: &str, line_number: usize, completed: bool) -> Result<(), String> {
    let content = fs::read_to_string(file_path)
        .map_err(|e| format!("Cannot read todo file {file_path}: {e}"))?;
    let mut lines: Vec<String> = content.lines().map(|l| l.to_string()).collect();

    if line_number == 0 || line_number > lines.len() {
        return Err("Line number out of range".to_string());
    }

    let line = &lines[line_number - 1];
    let updated = if completed {
        if line.contains("- [ ] ") {
            line.replacen("- [ ] ", "- [x] ", 1)
        } else {
            line.replacen("* [ ] ", "* [x] ", 1)
        }
    } else if line.contains("- [x] ") || line.contains("- [X] ") {
        line.replacen("- [x] ", "- [ ] ", 1)
            .replacen("- [X] ", "- [ ] ", 1)
    } else {
        line.replacen("* [x] ", "* [ ] ", 1)
            .replacen("* [X] ", "* [ ] ", 1)
    };
    lines[line_number - 1] = updated;

    let line_ending = if content.contains("\r\n") { "\r\n" } else { "\n" };
    let mut out = lines.join(line_ending);
    if content.ends_with('\n') {
        out.push_str(line_ending);
    }
    fs::write(file_path, out).map_err(|e| format!("Cannot write todo file {file_path}: {e}"))
}

pub fn append_markdown_todo(file_path: &str, text: &str) -> Result<(), String> {
    let clean = text.trim();
    if clean.is_empty() {
        return Err("Todo text cannot be empty".to_string());
    }

    let path = Path::new(file_path);
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
        }
    }

    let existing = fs::read_to_string(path).unwrap_or_default();
    let mut out = existing;
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
    out.push_str(&format!("- [ ] {clean}\n"));
    fs::write(path, out).map_err(|e| format!("Failed to append todo: {e}"))
}

pub fn append_todo_to_source(
    sources: &[TodoSource],
    source_name: &str,
    text: &str,
) -> Result<String, String> {
    let source = sources
        .iter()
        .find(|s| s.enabled && s.name.eq_ignore_ascii_case(source_name))
        .ok_or_else(|| format!("Source '{source_name}' is not enabled in todoSources"))?;

    let src_path = Path::new(&source.path);
    let target_file = if src_path.is_file() || source.path.to_lowercase().ends_with(".md") {
        src_path.to_path_buf()
    } else {
        // Folder source: pick existing TODOS.md / first .md file, or create TODOS.md inside it
        let existing_md = collect_files(src_path)
            .into_iter()
            .find(|p| p.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("md")).unwrap_or(false));
        existing_md.unwrap_or_else(|| src_path.join("TODOS.md"))
    };

    let target_str = target_file.to_string_lossy().replace('\\', "/");
    append_markdown_todo(&target_str, text)?;
    Ok(target_str)
}
