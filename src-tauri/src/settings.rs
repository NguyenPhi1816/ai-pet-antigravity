use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn default_true() -> bool {
    true
}

fn default_sound_volume() -> u8 {
    80
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneralPetSettings {
    #[serde(default = "default_true")]
    pub always_on_top: bool,
    #[serde(default = "default_true")]
    pub walk_on_taskbar: bool,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default = "default_sound_volume")]
    pub sound_volume: u8,
}

impl Default for GeneralPetSettings {
    fn default() -> Self {
        Self {
            always_on_top: true,
            walk_on_taskbar: true,
            sound_enabled: true,
            sound_volume: 80,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PetProfileConfig {
    pub id: String,
    pub name: String,
    pub menu_id: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_pets() -> Vec<PetProfileConfig> {
    vec![
        PetProfileConfig {
            id: "mochi".to_string(),
            name: "Mochi".to_string(),
            menu_id: "todos".to_string(),
            enabled: true,
        },
        PetProfileConfig {
            id: "chaneo".to_string(),
            name: "Chà Neo".to_string(),
            menu_id: "token-usage".to_string(),
            enabled: true,
        },
    ]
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
    #[serde(default)]
    pub general: GeneralPetSettings,
    #[serde(default = "default_pets")]
    pub pets: Vec<PetProfileConfig>,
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
        general: GeneralPetSettings::default(),
        pets: default_pets(),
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
    let val: serde_json::Value = serde_json::from_str(&raw)
        .map_err(|e| format!("Invalid setting.json format: {e}"))?;

    // Auto-migrate legacy "pet" object to "general" + "pets" array
    if val.get("pet").is_some() && (val.get("general").is_none() || val.get("pets").is_none()) {
        let mut settings: AppSettings = serde_json::from_value(val.clone())
            .map_err(|e| format!("Failed to migrate setting.json: {e}"))?;

        if let Some(pet_obj) = val.get("pet").and_then(|v| v.as_object()) {
            if let Some(v) = pet_obj.get("alwaysOnTop").and_then(|v| v.as_bool()) {
                settings.general.always_on_top = v;
            }
            if let Some(v) = pet_obj.get("walkOnTaskbar").and_then(|v| v.as_bool()) {
                settings.general.walk_on_taskbar = v;
            }
            if let Some(v) = pet_obj.get("soundEnabled").and_then(|v| v.as_bool()) {
                settings.general.sound_enabled = v;
            }
            if let Some(v) = pet_obj.get("soundVolume").and_then(|v| v.as_u64()) {
                settings.general.sound_volume = v.min(100) as u8;
            }

            let active_id = pet_obj
                .get("activePetId")
                .and_then(|v| v.as_str())
                .unwrap_or("mochi");
            let active_name = pet_obj
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("Mochi");
            let companions: Vec<String> = pet_obj
                .get("companionPetIds")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_else(|| vec!["chaneo".to_string()]);

            for p in &mut settings.pets {
                if p.id == active_id {
                    p.name = active_name.to_string();
                    p.enabled = true;
                } else {
                    p.enabled = companions.contains(&p.id);
                }
            }
        }

        let _ = save_settings(app, &settings);
        return Ok(settings);
    }

    serde_json::from_value::<AppSettings>(val)
        .map_err(|e| format!("Invalid setting.json format: {e}"))
}

pub fn save_settings(app: &AppHandle, settings: &AppSettings) -> Result<(), String> {
    let settings_path = get_settings_path(app)?;
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {e}"))?;
    fs::write(&settings_path, json).map_err(|e| format!("Failed to save setting.json: {e}"))
}
