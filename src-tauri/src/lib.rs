mod settings;
mod todos;
mod usage;

use settings::{
    get_config_dir, get_settings_path, load_or_create_settings, save_settings, AppSettings,
};
use serde::Serialize;
use std::fs;
use std::process::{Command, Stdio};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use todos::{
    append_todo_to_source, scan_todo_files, scan_todos, toggle_markdown_todo,
    TodoFileDocument, TodoItem,
};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn hide_console_window(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    #[cfg(not(target_os = "windows"))]
    let _ = cmd;
}

#[tauri::command]
fn get_settings(app: AppHandle) -> Result<AppSettings, String> {
    load_or_create_settings(&app)
}

#[tauri::command]
fn update_settings(app: AppHandle, settings: AppSettings) -> Result<(), String> {
    save_settings(&app, &settings)?;

    let autostart = app.autolaunch();
    if settings.startup.auto_start_with_windows {
        let _ = autostart.enable();
    } else {
        let _ = autostart.disable();
    }

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(settings.general.always_on_top);
    }
    if let Some(popup) = app.get_webview_window("popup") {
        let _ = popup.set_always_on_top(settings.general.always_on_top);
    }

    sync_companion_windows(&app, &settings);
    let _ = app.emit("settings-updated", &settings);

    Ok(())
}

#[tauri::command]
fn open_settings_file(app: AppHandle) -> Result<(), String> {
    let p = get_settings_path(&app)?;
    let _ = load_or_create_settings(&app)?;

    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("cmd");
        cmd.args(["/C", "start", "", &p.to_string_lossy()]);
        hide_console_window(&mut cmd);
        cmd.spawn()
            .map_err(|e| format!("Failed to open setting.json: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = p;
    }

    Ok(())
}

#[tauri::command]
fn get_todos(app: AppHandle) -> Result<Vec<TodoItem>, String> {
    let settings = load_or_create_settings(&app)?;
    Ok(scan_todos(&settings.todo_sources))
}

#[tauri::command]
fn get_todo_files(app: AppHandle) -> Result<Vec<TodoFileDocument>, String> {
    let settings = load_or_create_settings(&app)?;
    Ok(scan_todo_files(&settings.todo_sources))
}

#[tauri::command]
fn toggle_todo_item(file_path: String, line_number: usize, completed: bool) -> Result<(), String> {
    if file_path.to_lowercase().ends_with(".md") {
        toggle_markdown_todo(&file_path, line_number, completed)
    } else {
        Err("Only .md todo files support inline toggling".to_string())
    }
}

#[tauri::command]
fn add_todo_to_project(app: AppHandle, source_name: String, text: String) -> Result<String, String> {
    let settings = load_or_create_settings(&app)?;
    append_todo_to_source(&settings.todo_sources, &source_name, &text)
}

#[derive(Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct AgyEventPayload {
    title: Option<String>,
    message: Option<String>,
    timestamp: u64,
}

#[tauri::command]
fn poll_agy_event(app: AppHandle, last_timestamp: u64) -> Result<Option<AgyEventPayload>, String> {
    let event_path = get_config_dir(&app)?.join("agy-events.json");
    if !event_path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&event_path).map_err(|e| e.to_string())?;
    let clean = raw.trim_start_matches('\u{feff}').trim();
    let Ok(ev) = serde_json::from_str::<AgyEventPayload>(clean) else {
        return Ok(None);
    };
    if ev.timestamp > last_timestamp {
        Ok(Some(ev))
    } else {
        Ok(None)
    }
}

fn find_agy_exe() -> String {
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let candidate = std::path::PathBuf::from(local_app)
            .join("agy")
            .join("bin")
            .join("agy.exe");
        if candidate.exists() {
            return candidate.to_string_lossy().to_string();
        }
    }
    "agy".to_string()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AgyStatus {
    installed: bool,
    path: String,
}

#[tauri::command]
fn check_agy_status() -> AgyStatus {
    let agy_cmd = find_agy_exe();
    let mut cmd = Command::new(&agy_cmd);
    cmd.arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    hide_console_window(&mut cmd);
    let installed = cmd.status().map(|s| s.success()).unwrap_or(false);
    AgyStatus {
        installed,
        path: agy_cmd,
    }
}

fn get_agy_hooks_path() -> Result<std::path::PathBuf, String> {
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .map_err(|_| "Không tìm thấy thư mục người dùng".to_string())?;
    Ok(std::path::PathBuf::from(home)
        .join(".gemini")
        .join("config")
        .join("hooks.json"))
}

#[tauri::command]
async fn get_agy_token_usage() -> Result<usage::TokenUsageReport, String> {
    let agy_cmd = find_agy_exe();
    tauri::async_runtime::spawn_blocking(move || usage::scan_agy_token_usage(&agy_cmd))
        .await
        .map_err(|e| format!("Failed to scan token usage: {e}"))
}

#[tauri::command]
async fn get_agy_quota() -> Result<Vec<usage::QuotaEntry>, String> {
    let agy_cmd = find_agy_exe();
    tauri::async_runtime::spawn_blocking(move || usage::fetch_agy_quota(&agy_cmd))
        .await
        .map_err(|e| format!("Failed to fetch quota: {e}"))?
}

#[tauri::command]
fn check_agy_hook_status() -> bool {
    let Ok(path) = get_agy_hooks_path() else {
        return false;
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return false;
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return false;
    };
    val.get("ai-pet-notify").is_some()
}

#[tauri::command]
fn toggle_agy_hook(enable: bool) -> Result<bool, String> {
    let path = get_agy_hooks_path()?;
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }

    let mut root = if path.exists() {
        let raw = fs::read_to_string(&path).unwrap_or_default();
        serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(&raw)
            .unwrap_or_default()
    } else {
        serde_json::Map::new()
    };

    if enable {
        let hook_entry = serde_json::json!({
            "Stop": [
                {
                    "type": "command",
                    "command": "powershell -NoProfile -ExecutionPolicy Bypass -Command \"$p=Join-Path $env:APPDATA 'com.antigravity.pet';if(!(Test-Path $p)){New-Item -ItemType Directory -Force $p|Out-Null};$j=@{title='Antigravity';message='';timestamp=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}|ConvertTo-Json -Compress;[System.IO.File]::WriteAllText((Join-Path $p 'agy-events.json'),$j,(New-Object System.Text.UTF8Encoding($false)))\"",
                    "timeout": 5
                }
            ]
        });
        root.insert("ai-pet-notify".to_string(), hook_entry);
    } else {
        root.remove("ai-pet-notify");
    }

    let json = serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| e.to_string())?;
    Ok(enable)
}

#[tauri::command]
async fn chat_with_antigravity(app: AppHandle, message: String) -> Result<String, String> {
    let settings = load_or_create_settings(&app)?;

    tauri::async_runtime::spawn_blocking(move || {
        let todos = scan_todos(&settings.todo_sources);

        let allowed_sources_desc = settings
            .todo_sources
            .iter()
            .filter(|s| s.enabled)
            .map(|s| format!("- {}: {}", s.name, s.path))
            .collect::<Vec<_>>()
            .join("\n");

        let todos_summary = todos
            .iter()
            .filter(|t| !t.completed)
            .take(30)
            .map(|t| format!("[{}] ({}) {}", t.file_path, t.source_name, t.text))
            .collect::<Vec<_>>()
            .join("\n");

        let pet_name = settings
            .pets
            .iter()
            .find(|p| p.enabled)
            .map(|p| p.name.as_str())
            .unwrap_or("Mochi");
        let prompt = format!(
            "Bạn là {}, trợ lý mèo Antigravity quản lý todos bằng tiếng Việt ngắn gọn, thân thiện.\n\
             QUY TẮC BẮT BUỘC (KHÔNG ĐƯỢC VI PHẠM):\n\
             1. Phạm vi được phép ĐỌC và SỬA DUY NHẤT là các thư mục/file trong danh sách todoSources sau:\n{}\n\
             2. TUYỆT ĐỐI KHÔNG đọc, sửa, tạo hoặc xóa bất kỳ file nào nằm ngoài các đường dẫn trên.\n\
             3. Chỉ thao tác trên file todo (.md / .json), giữ nguyên định dạng checklist Markdown (`- [ ]` / `- [x]`) và cấu trúc cha-con hiện có.\n\
             4. Nếu người dùng yêu cầu thêm, sửa, hoàn thành hoặc sắp xếp task, hãy thực hiện trực tiếp vào đúng file trong danh sách trên rồi trả lời ngắn gọn kết quả bằng tiếng Việt (tối đa 3-4 câu).\n\
             5. Định dạng trả lời: Trả lời bằng văn bản thuần tự nhiên, KHÔNG dùng link markdown ([text](file:///...)), KHÔNG chèn đường dẫn file dài, KHÔNG dùng dấu ** thừa — chỉ nêu tên dự án và nội dung ngắn gọn.\n\n\
             Danh sách todos chưa hoàn thành hiện tại:\n{}\n\n\
             Yêu cầu của người dùng: {}",
            pet_name,
            allowed_sources_desc,
            todos_summary,
            message
        );

        let dirs: Vec<std::path::PathBuf> = settings
            .todo_sources
            .iter()
            .filter(|s| s.enabled)
            .filter_map(|src| {
                let p = std::path::Path::new(&src.path);
                let dir = if p.is_file() || src.path.to_lowercase().ends_with(".md") {
                    p.parent().unwrap_or(p)
                } else {
                    p
                };
                if dir.exists() {
                    Some(dir.to_path_buf())
                } else {
                    None
                }
            })
            .collect();

        let agy_bin = find_agy_exe();
        let mut cmd = Command::new(agy_bin);
        cmd.args([
            "--print",
            &prompt,
            "--mode",
            "accept-edits",
            "--dangerously-skip-permissions",
            "--disable-slash-commands",
            "--output-format",
            "text",
            "--print-timeout",
            "60s",
        ]);

        for dir in dirs {
            cmd.arg("--add-dir").arg(dir);
        }

        cmd.stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        hide_console_window(&mut cmd);

        let output = cmd
            .output()
            .map_err(|e| format!("Không thể chạy agy CLI: {e}"))?;

        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            return Err(format!("agy CLI error: {err}"));
        }

        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkAreaInfo {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    window_width: u32,
    window_height: u32,
}

#[tauri::command]
fn get_work_area(window: WebviewWindow) -> Result<WorkAreaInfo, String> {
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("No active monitor")?;
    let area = monitor.work_area();
    let win_size = window.outer_size().map_err(|e| e.to_string())?;
    Ok(WorkAreaInfo {
        x: area.position.x,
        y: area.position.y,
        width: area.size.width,
        height: area.size.height,
        window_width: win_size.width,
        window_height: win_size.height,
    })
}

#[derive(Serialize)]
struct WindowPosInfo {
    x: i32,
    y: i32,
}

#[tauri::command]
fn get_window_position(window: WebviewWindow) -> Result<WindowPosInfo, String> {
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    Ok(WindowPosInfo { x: pos.x, y: pos.y })
}

#[tauri::command]
fn set_window_position(window: WebviewWindow, x: i32, y: i32) -> Result<(), String> {
    window
        .set_position(PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncPopupParams {
    cat_center_x: f64,
    cat_top_y: i32,
    width: f64,
    height: f64,
    visible: bool,
    focus: bool,
}

#[tauri::command]
fn sync_popup_window(
    app: AppHandle,
    window: WebviewWindow,
    params: SyncPopupParams,
) -> Result<(), String> {
    let popup = app
        .get_webview_window("popup")
        .ok_or("Popup window not found")?;

    if !params.visible {
        let _ = popup.set_focusable(false);
        let _ = popup.hide();
        return Ok(());
    }

    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("No active monitor")?;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();

    let phys_w = (params.width * scale).round() as i32;
    let phys_h = (params.height * scale).round() as i32;

    let min_x = area.position.x;
    let max_x = (area.position.x + area.size.width as i32 - phys_w).max(min_x);
    let pop_x = (params.cat_center_x - phys_w as f64 / 2.0)
        .round()
        .clamp(min_x as f64, max_x as f64) as i32;
    let pop_y = (params.cat_top_y - phys_h).max(area.position.y);

    let _ = popup.set_size(LogicalSize::new(params.width, params.height));
    let _ = popup.set_position(PhysicalPosition::new(pop_x, pop_y));
    let _ = popup.set_ignore_cursor_events(!params.focus);
    let _ = popup.set_focusable(params.focus);
    if !popup.is_visible().unwrap_or(false) {
        let _ = popup.show();
    }
    if params.focus {
        let _ = popup.set_focus();
    }
    Ok(())
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let autostart = app.autolaunch();
    if enabled {
        autostart.enable().map_err(|e| e.to_string())?;
    } else {
        autostart.disable().map_err(|e| e.to_string())?;
    }

    let mut settings = load_or_create_settings(&app)?;
    settings.startup.auto_start_with_windows = enabled;
    save_settings(&app, &settings)?;
    Ok(enabled)
}

#[tauri::command]
fn is_pet_visible(app: AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(true)
}

fn sync_companion_windows(app: &AppHandle, settings: &AppSettings) {
    let enabled_ids: Vec<String> = settings
        .pets
        .iter()
        .filter(|p| p.enabled)
        .map(|p| p.id.clone())
        .collect();

    if let Some(main_win) = app.get_webview_window("main") {
        if !enabled_ids.is_empty() {
            let _ = main_win.show();
        } else {
            let _ = main_win.hide();
            if let Some(popup) = app.get_webview_window("popup") {
                let _ = popup.hide();
            }
        }
    }

    let companion_ids: Vec<String> = enabled_ids.into_iter().skip(1).collect();

    for (label, win) in app.webview_windows() {
        if let Some(pet_id) = label.strip_prefix("companion-") {
            if !companion_ids.iter().any(|id| id == pet_id) {
                let _ = win.hide();
            } else {
                let _ = win.set_always_on_top(settings.general.always_on_top);
                let _ = win.show();
            }
        }
    }

    for pet_id in companion_ids {
        let label = format!("companion-{pet_id}");
        if let Some(win) = app.get_webview_window(&label) {
            let _ = win.set_always_on_top(settings.general.always_on_top);
            let _ = win.show();
        } else {
            let url = WebviewUrl::App(format!("index.html?companion={pet_id}").into());
            if let Ok(win) = WebviewWindowBuilder::new(app, &label, url)
                .title(format!("AI Pet Companion ({pet_id})"))
                .inner_size(140.0, 140.0)
                .transparent(true)
                .decorations(false)
                .shadow(false)
                .always_on_top(settings.general.always_on_top)
                .resizable(false)
                .skip_taskbar(true)
                .build()
            {
                let _ = win.set_shadow(false);
                let _ = win.show();
            }
        }
    }
}

fn toggle_main_window_visibility(app: &AppHandle) -> bool {
    if let Some(win) = app.get_webview_window("main") {
        if win.is_visible().unwrap_or(true) {
            let _ = win.hide();
            if let Some(popup) = app.get_webview_window("popup") {
                let _ = popup.hide();
            }
            for (label, companion) in app.webview_windows() {
                if label.starts_with("companion-") {
                    let _ = companion.hide();
                }
            }
            return false;
        } else {
            let _ = win.show();
            let _ = win.set_focus();
            for (label, companion) in app.webview_windows() {
                if label.starts_with("companion-") {
                    let _ = companion.show();
                }
            }
            return true;
        }
    }
    true
}

#[tauri::command]
fn toggle_pet_visible(app: AppHandle) -> bool {
    toggle_main_window_visibility(&app)
}

fn show_manager_window(app: &AppHandle) {
    if let Some(mgr) = app.get_webview_window("manager") {
        let _ = mgr.show();
        let _ = mgr.unminimize();
        let _ = mgr.set_focus();
    }
}

#[tauri::command]
fn open_manager_window(app: AppHandle) {
    show_manager_window(&app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_manager_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .on_window_event(|window, event| {
            if window.label() == "manager" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let settings = load_or_create_settings(&handle)?;

            let autostart = handle.autolaunch();
            if settings.startup.auto_start_with_windows {
                let _ = autostart.enable();
            }

            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_always_on_top(settings.general.always_on_top);
                let _ = win.set_shadow(false);
            }
            if let Some(popup) = app.get_webview_window("popup") {
                let _ = popup.set_always_on_top(settings.general.always_on_top);
                let _ = popup.set_shadow(false);
            }
            sync_companion_windows(&handle, &settings);

            let toggle_item = MenuItem::with_id(app, "toggle", "Hiện / Ẩn Mèo", true, None::<&str>)?;
            let manager_item = MenuItem::with_id(app, "open_manager", "Mở Quản lý Mèo", true, None::<&str>)?;
            let settings_item = MenuItem::with_id(app, "open_settings", "Mở setting.json", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Thoát", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle_item, &manager_item, &settings_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("AI Pet Antigravity")
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_manager_window(tray.app_handle());
                    }
                })
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => {
                        toggle_main_window_visibility(app);
                    }
                    "open_manager" => {
                        show_manager_window(app);
                    }
                    "open_settings" => {
                        let _ = open_settings_file(app.clone());
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            open_settings_file,
            get_todos,
            get_todo_files,
            toggle_todo_item,
            add_todo_to_project,
            poll_agy_event,
            check_agy_status,
            get_agy_token_usage,
            get_agy_quota,
            check_agy_hook_status,
            toggle_agy_hook,
            chat_with_antigravity,
            set_autostart,
            get_work_area,
            get_window_position,
            set_window_position,
            sync_popup_window,
            is_pet_visible,
            toggle_pet_visible,
            open_manager_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AI Pet Antigravity");
}
