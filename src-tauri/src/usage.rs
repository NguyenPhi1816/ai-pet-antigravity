use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableModelInfo {
    pub id: String,
    pub display_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuotaEntry {
    pub group: String,
    pub window_label: String,
    pub remaining_percent: u8,
    pub reset_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelUsageSummary {
    pub model_id: String,
    pub display_name: String,
    pub requests: u64,
    pub input_tokens: u64,
    pub cache_read_tokens: u64,
    pub output_tokens: u64,
    pub total_tokens: u64,
    pub last_used_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenUsageReport {
    pub total_requests: u64,
    pub total_input_tokens: u64,
    pub total_cache_read_tokens: u64,
    pub total_output_tokens: u64,
    pub total_tokens: u64,
    pub today_tokens: u64,
    pub today_requests: u64,
    pub conversation_count: usize,
    pub models: Vec<ModelUsageSummary>,
    pub available_models: Vec<AvailableModelInfo>,
    pub scanned_at_ms: u64,
}

#[derive(Deserialize)]
struct TranscriptLine {
    model: Option<String>,
    created_at: Option<String>,
    input_tokens: Option<u64>,
    cache_read_tokens: Option<u64>,
    output_tokens: Option<u64>,
}

fn utc_today_prefix() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let days = (secs / 86_400) as i64;
    // Civil date from Unix epoch days (Howard Hinnant's algorithm)
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    format!("{:04}-{:02}-{:02}", year, m, d)
}

fn format_model_fallback(id: &str) -> String {
    id.split('-')
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                None => String::new(),
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn fetch_available_models(agy_cmd: &str) -> Vec<AvailableModelInfo> {
    let mut cmd = Command::new(agy_cmd);
    cmd.arg("models").stdin(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000);
    }

    let Ok(output) = cmd.output() else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout
        .lines()
        .filter_map(|line| {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with("Fetching") {
                return None;
            }
            let (id, name) = trimmed.split_once('\t')?;
            Some(AvailableModelInfo {
                id: id.trim().to_string(),
                display_name: name.trim().to_string(),
            })
        })
        .collect()
}

pub fn fetch_agy_quota(agy_cmd: &str) -> Result<Vec<QuotaEntry>, String> {
    let mut cmd = Command::new(agy_cmd);
    cmd.args(["-p", "/quota", "--print-timeout", "15s"])
        .stdin(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Không thể chạy agy /quota: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("agy /quota lỗi: {}", stderr.trim()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let entries: Vec<QuotaEntry> = stdout
        .lines()
        .filter_map(|line| {
            let cols: Vec<&str> = line.trim().split('\t').collect();
            if cols.len() < 4 {
                return None;
            }
            let pct = cols[2].trim().trim_end_matches('%').parse::<u8>().ok()?;
            Some(QuotaEntry {
                group: cols[0].trim().to_string(),
                window_label: cols[1].trim().to_string(),
                remaining_percent: pct.min(100),
                reset_at: cols[3].trim().to_string(),
            })
        })
        .collect();

    Ok(entries)
}

fn get_antigravity_brain_dir() -> Option<PathBuf> {
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .ok()?;
    Some(PathBuf::from(home).join(".gemini").join("antigravity").join("brain"))
}

pub fn scan_agy_token_usage(agy_cmd: &str) -> TokenUsageReport {
    let available_models = fetch_available_models(agy_cmd);
    let display_map: HashMap<String, String> = available_models
        .iter()
        .map(|m| (m.id.clone(), m.display_name.clone()))
        .collect();

    let today_prefix = utc_today_prefix();
    let mut per_model: HashMap<String, ModelUsageSummary> = HashMap::new();
    let mut total_requests: u64 = 0;
    let mut total_input_tokens: u64 = 0;
    let mut total_cache_read_tokens: u64 = 0;
    let mut total_output_tokens: u64 = 0;
    let mut today_tokens: u64 = 0;
    let mut today_requests: u64 = 0;
    let mut conversation_count: usize = 0;

    if let Some(brain_dir) = get_antigravity_brain_dir() {
        if let Ok(entries) = fs::read_dir(&brain_dir) {
            for entry in entries.flatten() {
                let transcript = entry
                    .path()
                    .join(".system_generated")
                    .join("logs")
                    .join("transcript.jsonl");
                if !transcript.is_file() {
                    continue;
                }
                let Ok(file) = File::open(&transcript) else {
                    continue;
                };
                conversation_count += 1;

                let reader = BufReader::new(file);
                for line in reader.lines().map_while(Result::ok) {
                    if !line.contains("\"model\"") {
                        continue;
                    }
                    let Ok(parsed) = serde_json::from_str::<TranscriptLine>(&line) else {
                        continue;
                    };
                    let Some(model_id) = parsed.model else {
                        continue;
                    };
                    if model_id.is_empty() {
                        continue;
                    }
                    let inp = parsed.input_tokens.unwrap_or(0);
                    let cache = parsed.cache_read_tokens.unwrap_or(0);
                    let out = parsed.output_tokens.unwrap_or(0);
                    if inp == 0 && cache == 0 && out == 0 {
                        continue;
                    }
                    let step_total = inp + cache + out;

                    total_requests += 1;
                    total_input_tokens += inp;
                    total_cache_read_tokens += cache;
                    total_output_tokens += out;

                    if let Some(ref ts) = parsed.created_at {
                        if ts.starts_with(&today_prefix) {
                            today_requests += 1;
                            today_tokens += step_total;
                        }
                    }

                    let entry = per_model.entry(model_id.clone()).or_insert_with(|| {
                        let display_name = display_map
                            .get(&model_id)
                            .cloned()
                            .unwrap_or_else(|| format_model_fallback(&model_id));
                        ModelUsageSummary {
                            model_id: model_id.clone(),
                            display_name,
                            requests: 0,
                            input_tokens: 0,
                            cache_read_tokens: 0,
                            output_tokens: 0,
                            total_tokens: 0,
                            last_used_at: None,
                        }
                    });
                    entry.requests += 1;
                    entry.input_tokens += inp;
                    entry.cache_read_tokens += cache;
                    entry.output_tokens += out;
                    entry.total_tokens += step_total;
                    if let Some(ts) = parsed.created_at {
                        if entry
                            .last_used_at
                            .as_ref()
                            .map(|prev| ts > *prev)
                            .unwrap_or(true)
                        {
                            entry.last_used_at = Some(ts);
                        }
                    }
                }
            }
        }
    }

    let mut models: Vec<ModelUsageSummary> = per_model.into_values().collect();
    models.sort_by_key(|a| std::cmp::Reverse(a.total_tokens));

    let total_tokens = total_input_tokens + total_cache_read_tokens + total_output_tokens;
    let scanned_at_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    TokenUsageReport {
        total_requests,
        total_input_tokens,
        total_cache_read_tokens,
        total_output_tokens,
        total_tokens,
        today_tokens,
        today_requests,
        conversation_count,
        models,
        available_models,
        scanned_at_ms,
    }
}
