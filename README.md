# AI Pet Antigravity (Mèo Đen)

Ứng dụng Desktop Pet chạy nền trên Windows (Tauri v2 + React + TypeScript), hiển thị chú **Mèo đen Kuro** lơ lửng không trọng lực để nhắc bạn về các todos và tự động khởi chạy khi bật máy.

## Tính năng chính
- **Mèo đen Antigravity**: Cửa sổ trong suốt, luôn nổi trên màn hình, kéo thả tự do, có 4 trạng thái (`idle`, `reminding`, `happy`, `sleeping`) + icon System Tray.
- **Cấu hình `setting.json` riêng**: Tự động tạo tại `%APPDATA%\com.antigravity.pet\setting.json`, hỗ trợ danh sách `todoSources` (thư mục hoặc file `.md` / `.json`).
- **Tự động chạy khi bật Windows**: Dùng `tauri-plugin-autostart` (có nút bật/tắt ngay trong giao diện Pet).
- **Nhắc việc AI (Gemini)**: Nhập `apiKey` trong `setting.json` để Mèo đen nhắc việc tự nhiên bằng Gemini API (hoặc dùng nhắc việc local mặc định nếu chưa có key).

## Chạy và đóng gói `.exe`

1. Cài đặt **Rust** (`winget install Rustlang.Rustup`) và **Microsoft C++ Build Tools** (Desktop development with C++).
2. Cài dependencies và chạy thử:
   ```powershell
   npm install
   npm run tauri dev
   ```
3. Build file cài đặt Windows (`.exe` / `.msi`):
   ```powershell
   npm run tauri build
   ```
# ai-pet-antigravity
