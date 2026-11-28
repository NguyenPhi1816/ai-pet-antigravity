# 🐾 AI Pet Antigravity

[![Latest Release](https://img.shields.io/github/v/release/NguyenPhi1816/ai-pet-antigravity?label=Download%20Release&color=f59e0b&style=for-the-badge)](https://github.com/NguyenPhi1816/ai-pet-antigravity/releases/latest)
![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20(x64)-0078D6?style=for-the-badge)
![Tauri](https://img.shields.io/badge/Tauri-v2-24C8D8?style=for-the-badge)

Ứng dụng Desktop Pet chạy nền trên Windows (Tauri v2 + React + TypeScript), hiển thị bé **Mèo đen Mochi** đi dạo trên thanh Taskbar để nhắc nhở công việc (todos), trò chuyện qua Antigravity AI và thông báo khi Antigravity IDE hoàn thành tác vụ.

---

## 📥 Tải về & Cài đặt (Windows)

Truy cập trang [**GitHub Releases**](https://github.com/NguyenPhi1816/ai-pet-antigravity/releases/latest) và tải bộ cài đặt phù hợp:

| File tải về | Mô tả |
| :--- | :--- |
| **`AI Pet Antigravity_<version>_x64-setup.exe`** | Bộ cài đặt nhanh NSIS **(Khuyên dùng)** |
| **`AI Pet Antigravity_<version>_x64_en-US.msi`** | Bộ cài đặt chuẩn Windows Installer (`.msi`) |

> **Lưu ý khi chạy lần đầu:** Vì file chưa được ký số (Code Signing), Windows SmartScreen có thể hiển thị cảnh báo *"Windows protected your PC"*. Bạn chỉ cần bấm **More info** → **Run anyway** để cài đặt bình thường.

---

## ✨ Tính năng chính

- **Desktop Pet trên Taskbar:** Cửa sổ trong suốt, luôn nổi (`Always on Top`), kéo thả & tung ném theo vật lý trọng lực, đi tuần tra trên Taskbar với bộ chuyển động `.webp` mượt mà (`idle`, `walk`, `reminding`, `happy`, `sleeping`, `dragging`, `sit-enter`, `sit-loop`, `sit-exit`).
- **Quản lý Todo Markdown (`.md` / `.json`):** Đọc danh sách todo từ nhiều thư mục/file cấu hình trong `setting.json`, hỗ trợ tick hoàn thành và thêm task trực tiếp.
- **Chat AI qua Antigravity CLI (`agy`):** Trò chuyện tiếng Việt tự nhiên để hỏi tiến độ, thêm hoặc cập nhật todo ngay trong phạm vi các nguồn đã bật — không cần cấu hình API key thủ công.
- **Hook thông báo Antigravity:** Cài 1-click trong Dashboard để bé mèo tự động reo vui và hiện bong bóng thông báo ngay khi Antigravity kết thúc lượt chạy.
- **Dashboard AI Pet Manager:** Giao diện quản lý riêng (mở từ System Tray hoặc nút 🐱 trên popup) để xem trước chuyển động, đổi tên mèo, chỉnh âm lượng tiếng mèo kêu/rừ rừ, bật/tắt khởi động cùng Windows và quản lý nguồn dữ liệu todo.

---

## 🛠️ Phát triển & Tự build từ mã nguồn

**Yêu cầu:** Node.js 20+, [Rust](https://rustup.rs/) và Microsoft C++ Build Tools (Desktop development with C++).

```powershell
# 1. Cài đặt dependencies
npm install

# 2. Chạy chế độ phát triển
npm run tauri dev

# 3. Build file cài đặt Windows (.exe / .msi)
npm run tauri build
```

File sau khi build nằm tại `src-tauri/target/release/bundle/nsis/` và `src-tauri/target/release/bundle/msi/`.
