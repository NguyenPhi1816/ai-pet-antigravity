use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn default_true() -> bool {
    true
}

fn default_pet_id() -> String {
    "mochi".to_string()
}

fn default_pet_name() -> String {
    "Mochi".to_string()
}

fn default_sound_volume() -> u8 {
    80
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PetSettings {
    #[serde(default = "default_pet_id")]
    pub active_pet_id: String,
    #[serde(default = "default_pet_name")]
    pub name: String,
    pub always_on_top: bool,
    #[serde(default = "default_true")]
    pub walk_on_taskbar: bool,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default = "default_sound_volume")]
    pub sound_volume: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupSettings {
    pub auto_start_with_windows: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderSettings {
    pub interval_minutes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoSource {
    pub name: String,
    pub path: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub pet: PetSettings,
    pub startup: StartupSettings,
    pub reminder: ReminderSettings,
    pub todo_sources: Vec<TodoSource>,
}

pub fn get_config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed to resolve app_config_dir: {e}"))?;
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| format!("Failed to create config dir: {e}"))?;
    }
    Ok(dir)
}

pub fn get_settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(get_config_dir(app)?.join("setting.json"))
}

pub fn default_personal_todo_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(get_config_dir(app)?.join("personal-todos.md"))
}

fn default_settings(personal_todo_path: &str) -> AppSettings {
    AppSettings {
        pet: PetSettings {
            active_pet_id: "mochi".to_string(),
            name: "Mochi".to_string(),
            always_on_top: true,
            walk_on_taskbar: true,
            sound_enabled: true,
            sound_volume: 80,
        },
        startup: StartupSettings {
            auto_start_with_windows: true,
        },
        reminder: ReminderSettings {
            interval_minutes: 30,
        },
        todo_sources: vec![TodoSource {
            name: "personal".to_string(),
            path: personal_todo_path.to_string(),
            enabled: true,
        }],
    }
}

pub fn load_or_create_settings(app: &AppHandle) -> Result<AppSettings, String> {
    let settings_path = get_settings_path(app)?;
    let personal_path = default_personal_todo_path(app)?;

    if !personal_path.exists() {
        let starter = "# Personal Todos\n\n- [ ] Kiểm tra danh sách công việc hôm nay\n- [ ] Thêm các thư mục todos của bạn vào setting.json\n";
        let _ = fs::write(&personal_path, starter);
    }

    if !settings_path.exists() {
        let defaults = default_settings(&personal_path.to_string_lossy().replace('\\', "/"));
        let json = serde_json::to_string_pretty(&defaults)
            .map_err(|e| format!("Failed to serialize default settings: {e}"))?;
        fs::write(&settings_path, json)
            .map_err(|e| format!("Failed to write setting.json: {e}"))?;
        return Ok(defaults);
    }

    let raw = fs::read_to_string(&settings_path)
        .map_err(|e| format!("Failed to read setting.json: {e}"))?;
    serde_json::from_str::<AppSettings>(&raw)
        .map_err(|e| format!("Invalid setting.json format: {e}"))
}

pub fn save_settings(app: &AppHandle, settings: &AppSettings) -> Result<(), String> {
    let settings_path = get_settings_path(app)?;
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {e}"))?;
    fs::write(&settings_path, json).map_err(|e| format!("Failed to save setting.json: {e}"))
}
