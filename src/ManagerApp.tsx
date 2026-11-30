import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Bot,
  Cat,
  Settings,
  Eye,
  EyeOff,
  FileJson,
  Plus,
  Trash2,
  Sparkles,
  RotateCw,
} from "lucide-react";
import { PET_MENU_REGISTRY } from "./data/menus";
import { PET_REGISTRY, getPetProfile, getResolvedPetConfig } from "./data/pets";
import appIcon from "./assets/app-icon.png";
import { AppSettings, CatMood, PetMenuId } from "./types";
import "./manager.css";

type NavTab = "cats" | "settings" | "ai-guide";

const PREVIEW_MOODS: { mood: CatMood; label: string }[] = [
  { mood: "idle", label: "Đứng yên" },
  { mood: "walk", label: "Đi bộ" },
  { mood: "happy", label: "Vui vẻ" },
  { mood: "sit-loop", label: "Ngồi chờ" },
  { mood: "reminding", label: "Nhắc việc" },
  { mood: "sleeping", label: "Ngủ" },
];

export default function ManagerApp() {
  const [tab, setTab] = useState<NavTab>("cats");
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [selectedPetId, setSelectedPetId] = useState<string>("mochi");
  const [petVisible, setPetVisible] = useState(true);
  const [previewMood, setPreviewMood] = useState<CatMood>("idle");
  const [nameDraft, setNameDraft] = useState("");
  const [newSourceName, setNewSourceName] = useState("");
  const [newSourcePath, setNewSourcePath] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [agyStatus, setAgyStatus] = useState<{ installed: boolean; path: string } | null>(null);
  const [agyHookEnabled, setAgyHookEnabled] = useState<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  const checkAgyStatus = async () => {
    try {
      const [res, hookOn] = await Promise.all([
        invoke<{ installed: boolean; path: string }>("check_agy_status"),
        invoke<boolean>("check_agy_hook_status"),
      ]);
      setAgyStatus(res);
      setAgyHookEnabled(hookOn);
    } catch {
      setAgyStatus({ installed: false, path: "agy" });
    }
  };

  const handleToggleAgyHook = async () => {
    try {
      const next = await invoke<boolean>("toggle_agy_hook", { enable: !agyHookEnabled });
      setAgyHookEnabled(next);
      showToast(
        next
          ? "Đã bật Hook thông báo Antigravity (~/.gemini/config/hooks.json)"
          : "Đã tắt Hook thông báo Antigravity"
      );
    } catch (e) {
      showToast(`Lỗi cấu hình Hook: ${String(e)}`);
    }
  };

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
      toastTimerRef.current = null;
    }, 2600);
  };

  const refreshPetVisibility = async () => {
    try {
      const visible = await invoke<boolean>("is_pet_visible");
      setPetVisible(visible);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    invoke<AppSettings>("get_settings").then((loaded) => {
      setSettings(loaded);
      const firstId = loaded.pets[0]?.id ?? "mochi";
      setSelectedPetId(firstId);
      setNameDraft(getResolvedPetConfig(loaded.pets, firstId).name);
    });
    refreshPetVisibility();
    checkAgyStatus();
    const id = setInterval(refreshPetVisibility, 2000);
    return () => clearInterval(id);
  }, []);

  const persistSettings = async (next: AppSettings, toast = "Đã lưu cài đặt") => {
    setSettings(next);
    try {
      await invoke("update_settings", { settings: next });
      showToast(toast);
    } catch (e) {
      showToast(`Lỗi lưu: ${String(e)}`);
    }
  };

  const handleTogglePetVisible = async () => {
    try {
      const next = await invoke<boolean>("toggle_pet_visible");
      setPetVisible(next);
      showToast(next ? "Đã hiện bé mèo trên màn hình" : "Đã ẩn bé mèo");
    } catch (e) {
      showToast(String(e));
    }
  };

  const upsertPetConfig = (
    pets: AppSettings["pets"],
    petId: string,
    updater: (prev: ReturnType<typeof getResolvedPetConfig>) => ReturnType<typeof getResolvedPetConfig>
  ) => {
    const resolved = getResolvedPetConfig(pets, petId);
    const updated = updater(resolved);
    const exists = pets.some((p) => p.id === petId);
    return exists
      ? pets.map((p) => (p.id === petId ? updated : p))
      : [...pets, updated];
  };

  const handleTogglePetEnabled = async (petId: string) => {
    if (!settings) return;
    const resolved = getResolvedPetConfig(settings.pets, petId);
    const nextEnabled = !resolved.enabled;
    const nextPets = upsertPetConfig(settings.pets, petId, (prev) => ({
      ...prev,
      enabled: nextEnabled,
    }));

    await persistSettings(
      { ...settings, pets: nextPets },
      nextEnabled
        ? `Đã bật hiển thị ${resolved.name} trên màn hình`
        : `Đã ẩn ${resolved.name}`
    );
  };

  const handleChangePetMenu = async (petId: string, menuId: PetMenuId) => {
    if (!settings) return;
    const resolved = getResolvedPetConfig(settings.pets, petId);
    const menuLabel =
      PET_MENU_REGISTRY.find((m) => m.id === menuId)?.label ?? menuId;
    const nextPets = upsertPetConfig(settings.pets, petId, (prev) => ({
      ...prev,
      menuId,
    }));
    await persistSettings(
      { ...settings, pets: nextPets },
      `Đã gắn menu "${menuLabel}" cho ${resolved.name}`
    );
  };

  const handleSaveName = async () => {
    if (!settings) return;
    const profile = getPetProfile(selectedPetId);
    const trimmed = nameDraft.trim() || profile.defaultName;
    const nextPets = upsertPetConfig(settings.pets, profile.id, (prev) => ({
      ...prev,
      name: trimmed,
    }));
    await persistSettings(
      { ...settings, pets: nextPets },
      `Đã đổi tên thành ${trimmed}`
    );
  };

  const handleAddSource = async () => {
    if (!settings) return;
    const name = newSourceName.trim();
    const path = newSourcePath.trim();
    if (!name || !path) return;
    await persistSettings(
      {
        ...settings,
        todoSources: [...settings.todoSources, { name, path, enabled: true }],
      },
      `Đã thêm nguồn ${name}`
    );
    setNewSourceName("");
    setNewSourcePath("");
  };

  const selectedPet = getPetProfile(selectedPetId);
  const selectedConfig = getResolvedPetConfig(settings?.pets, selectedPet.id);

  return (
    <div className="mgr-shell">
      <aside className="mgr-sidebar">
        <div className="mgr-brand">
          <img src={appIcon} alt="AI Pet Manager" className="mgr-brand-icon" />
          <div>
            <div className="mgr-brand-title">AI Pet Manager</div>
            <div className="mgr-brand-sub">Quản lý Mèo Desktop</div>
          </div>
        </div>

        <div className="mgr-process-card">
          <div className="mgr-process-header">
            <span className="mgr-process-label">Hiển thị trên màn hình</span>
            <span className={`mgr-dot ${petVisible ? "on" : "off"}`}>
              {petVisible ? "Đang hiện" : "Đang ẩn"}
            </span>
          </div>
          <div className="mgr-process-actions">
            <button className="mgr-btn primary full" onClick={handleTogglePetVisible}>
              {petVisible ? (
                <>
                  <EyeOff size={14} /> Ẩn Bé Mèo
                </>
              ) : (
                <>
                  <Eye size={14} /> Hiện Bé Mèo
                </>
              )}
            </button>
          </div>
        </div>

        <nav className="mgr-nav">
          <button
            className={`mgr-nav-item ${tab === "cats" ? "active" : ""}`}
            onClick={() => setTab("cats")}
          >
            <Cat size={16} /> Quản lý Mèo
          </button>
          <button
            className={`mgr-nav-item ${tab === "settings" ? "active" : ""}`}
            onClick={() => setTab("settings")}
          >
            <Settings size={16} /> Cài đặt chung
          </button>
          <button
            className={`mgr-nav-item ${tab === "ai-guide" ? "active" : ""}`}
            onClick={() => setTab("ai-guide")}
          >
            <Bot size={16} /> Hướng dẫn cài đặt
          </button>
        </nav>

        <div className="mgr-sidebar-footer">
          <button
            className="mgr-btn ghost full"
            onClick={() => invoke("open_settings_file")}
          >
            <FileJson size={14} /> Mở setting.json
          </button>
        </div>
      </aside>

      <main className="mgr-main">
        {statusMessage && <div className="mgr-toast">{statusMessage}</div>}

        {!settings ? (
          <div className="mgr-loading">Đang tải dữ liệu...</div>
        ) : tab === "cats" ? (
          <div className="mgr-page">
            <header className="mgr-page-header">
              <h1>Quản lý Mèo</h1>
              <p>Chọn bé mèo hiển thị trên màn hình, xem trước chuyển động và tùy chỉnh tên gọi.</p>
            </header>

            <section className="mgr-hero">
              <div className="mgr-hero-stage">
                <img
                  src={selectedPet.animations[previewMood]}
                  alt={selectedConfig.name}
                  className="mgr-hero-img"
                />
              </div>
              <div className="mgr-hero-body">
                <div className="mgr-hero-badge">
                  <Sparkles size={13} />{" "}
                  {selectedConfig.enabled
                    ? "Đang hiển thị trên màn hình"
                    : "Đang ẩn"}
                </div>
                <h2>{selectedConfig.name}</h2>
                <p className="mgr-hero-desc">{selectedPet.description}</p>

                <div className="mgr-name-row">
                  <input
                    className="mgr-input"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder="Tên gọi của bé..."
                    onKeyDown={(e) => e.key === "Enter" && handleSaveName()}
                  />
                  <button className="mgr-btn primary" onClick={handleSaveName}>
                    Lưu tên
                  </button>
                </div>

                <div className="mgr-mood-strip">
                  <span className="mgr-mood-label">Xem thử hành động:</span>
                  <div className="mgr-mood-pills">
                    {PREVIEW_MOODS.map((m) => (
                      <button
                        key={m.mood}
                        className={`mgr-pill ${previewMood === m.mood ? "active" : ""}`}
                        onClick={() => setPreviewMood(m.mood)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="mgr-section">
              <div className="mgr-section-title">Danh sách các bé mèo ({PET_REGISTRY.length})</div>
              <div className="mgr-cat-grid">
                {PET_REGISTRY.map((pet) => {
                  const isSelected = selectedPet.id === pet.id;
                  const resolved = getResolvedPetConfig(settings?.pets, pet.id);
                  return (
                    <div
                      key={pet.id}
                      className={`mgr-cat-card ${isSelected ? "active" : ""}`}
                      onClick={() => {
                        setSelectedPetId(pet.id);
                        setNameDraft(resolved.name);
                      }}
                    >
                      <div className="mgr-cat-thumb">
                        <img src={pet.preview} alt={resolved.name} />
                      </div>
                      <div className="mgr-cat-info">
                        <div className="mgr-cat-top">
                          <span className="mgr-cat-name">{resolved.name}</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={resolved.enabled}
                            title={
                              resolved.enabled
                                ? "Đang hiện — nhấn để ẩn"
                                : "Đang ẩn — nhấn để hiện"
                            }
                            className={`mgr-toggle-pill ${resolved.enabled ? "on" : ""}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePetEnabled(pet.id);
                            }}
                          >
                            <span className="mgr-toggle-knob" />
                          </button>
                        </div>
                        <p className="mgr-cat-desc">{pet.description}</p>
                        <div onClick={(e) => e.stopPropagation()}>
                          <label
                            style={{
                              display: "block",
                              fontSize: "11px",
                              color: "#a1a1aa",
                              marginBottom: "4px",
                            }}
                          >
                            Menu công việc
                          </label>
                          <select
                            className="mgr-input"
                            style={{ width: "100%", padding: "6px 8px", fontSize: "12px" }}
                            value={resolved.menuId}
                            onChange={(e) =>
                              handleChangePetMenu(pet.id, e.target.value)
                            }
                          >
                            {PET_MENU_REGISTRY.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        ) : tab === "settings" ? (
          <div className="mgr-page">
            <header className="mgr-page-header">
              <h1>Cài đặt chung</h1>
              <p>Các thiết lập được lưu vào setting.json và áp dụng ngay cho bé mèo.</p>
            </header>

            <section className="mgr-card-group">
              <div className="mgr-setting-row">
                <div>
                  <div className="mgr-setting-title">Luôn hiển thị trên cùng (Always on Top)</div>
                  <div className="mgr-setting-sub">Giữ bé mèo nổi trên các cửa sổ ứng dụng khác</div>
                </div>
                <input
                  type="checkbox"
                  className="mgr-switch"
                  checked={settings.general.alwaysOnTop}
                  onChange={(e) =>
                    persistSettings({
                      ...settings,
                      general: { ...settings.general, alwaysOnTop: e.target.checked },
                    })
                  }
                />
              </div>

              <div className="mgr-setting-row">
                <div>
                  <div className="mgr-setting-title">Đi lại trên thanh Taskbar</div>
                  <div className="mgr-setting-sub">Cho phép mèo đi dạo dọc theo mép dưới màn hình</div>
                </div>
                <input
                  type="checkbox"
                  className="mgr-switch"
                  checked={settings.general.walkOnTaskbar}
                  onChange={(e) =>
                    persistSettings({
                      ...settings,
                      general: { ...settings.general, walkOnTaskbar: e.target.checked },
                    })
                  }
                />
              </div>

              <div className="mgr-setting-row">
                <div>
                  <div className="mgr-setting-title">Âm thanh tiếng mèo (Meo meo)</div>
                  <div className="mgr-setting-sub">Phát tiếng kêu nhẹ khi mèo chào, vui vẻ, ngồi xuống hoặc được nhấc lên</div>
                </div>
                <input
                  type="checkbox"
                  className="mgr-switch"
                  checked={settings.general.soundEnabled ?? true}
                  onChange={(e) =>
                    persistSettings({
                      ...settings,
                      general: { ...settings.general, soundEnabled: e.target.checked },
                    })
                  }
                />
              </div>

              <div className="mgr-setting-row">
                <div>
                  <div className="mgr-setting-title">Độ lớn âm thanh chung</div>
                  <div className="mgr-setting-sub">Điều chỉnh âm lượng tiếng mèo kêu và tiếng rừ rừ khi ngủ</div>
                </div>
                <div className="mgr-volume-wrap">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    className="mgr-range"
                    disabled={!(settings.general.soundEnabled ?? true)}
                    value={settings.general.soundVolume ?? 80}
                    onChange={(e) =>
                      persistSettings({
                        ...settings,
                        general: { ...settings.general, soundVolume: Number(e.target.value) },
                      })
                    }
                  />
                  <span className="mgr-volume-val">{settings.general.soundVolume ?? 80}%</span>
                </div>
              </div>

              <div className="mgr-setting-row">
                <div>
                  <div className="mgr-setting-title">Khởi động cùng Windows</div>
                  <div className="mgr-setting-sub">Tự bật bé mèo khi mở máy tính</div>
                </div>
                <input
                  type="checkbox"
                  className="mgr-switch"
                  checked={settings.startup.autoStartWithWindows}
                  onChange={(e) =>
                    persistSettings({
                      ...settings,
                      startup: { autoStartWithWindows: e.target.checked },
                    })
                  }
                />
              </div>

              <div className="mgr-setting-row">
                <div>
                  <div className="mgr-setting-title">Chu kỳ nhắc nhở công việc (phút)</div>
                  <div className="mgr-setting-sub">Khoảng thời gian mèo tự nhắc việc chưa hoàn thành</div>
                </div>
                <input
                  type="number"
                  min={1}
                  max={480}
                  className="mgr-input num"
                  value={settings.reminder.intervalMinutes}
                  onChange={(e) =>
                    persistSettings({
                      ...settings,
                      reminder: {
                        intervalMinutes: Math.max(1, Number(e.target.value) || 30),
                      },
                    })
                  }
                />
              </div>
            </section>

            <section className="mgr-section">
              <div className="mgr-section-title">Nguồn dữ liệu Todo ({settings.todoSources.length})</div>
              <div className="mgr-card-group">
                {settings.todoSources.map((src, idx) => (
                  <div key={`${src.name}-${idx}`} className="mgr-source-row">
                    <input
                      type="checkbox"
                      checked={src.enabled}
                      onChange={(e) => {
                        const next = [...settings.todoSources];
                        next[idx] = { ...src, enabled: e.target.checked };
                        persistSettings({ ...settings, todoSources: next });
                      }}
                    />
                    <div className="mgr-source-info">
                      <div className="mgr-source-name">{src.name}</div>
                      <div className="mgr-source-path">{src.path}</div>
                    </div>
                    <button
                      className="mgr-icon-btn"
                      title="Xóa nguồn"
                      onClick={() => {
                        const next = settings.todoSources.filter((_, i) => i !== idx);
                        persistSettings({ ...settings, todoSources: next });
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}

                <div className="mgr-add-source">
                  <input
                    className="mgr-input"
                    placeholder="Tên dự án (vd: my-app)"
                    value={newSourceName}
                    onChange={(e) => setNewSourceName(e.target.value)}
                  />
                  <input
                    className="mgr-input flex-2"
                    placeholder="Đường dẫn thư mục hoặc file .md"
                    value={newSourcePath}
                    onChange={(e) => setNewSourcePath(e.target.value)}
                  />
                  <button className="mgr-btn primary" onClick={handleAddSource}>
                    <Plus size={14} /> Thêm
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : tab === "ai-guide" ? (
          <div className="mgr-page">
            <header className="mgr-page-header">
              <h1>Hướng dẫn cài đặt</h1>
              <p>
                Thiết lập tính năng Chat AI quản lý Todo và thông báo tự động khi Antigravity hoàn
                thành task.
              </p>
            </header>

            {/* Vùng 1: Chat AI */}
            <section className="mgr-section">
              <div className="mgr-section-title">1. Cài đặt Chat AI với bé mèo</div>

              <div className="mgr-agy-banner">
                <div className="mgr-banner-text">
                  <div className="mgr-setting-title">Trạng thái Antigravity CLI (agy)</div>
                  <div className="mgr-setting-sub">
                    {agyStatus === null
                      ? "Đang kiểm tra..."
                      : agyStatus.installed
                      ? `Đã sẵn sàng (${agyStatus.path})`
                      : "Chưa phát hiện agy CLI trên máy này"}
                  </div>
                </div>
                <div className="mgr-banner-actions">
                  <span className={`mgr-dot ${agyStatus?.installed ? "on" : "off"}`}>
                    {agyStatus?.installed ? "Đã cài đặt" : "Chưa có agy"}
                  </span>
                  <button className="mgr-btn ghost" onClick={checkAgyStatus}>
                    <RotateCw size={13} /> Kiểm tra lại
                  </button>
                </div>
              </div>

              <div className="mgr-guide-list">
                <div className="mgr-guide-step">
                  <div className="mgr-step-num">1</div>
                  <div className="mgr-step-body">
                    <h3>Cài đặt Antigravity (agy CLI)</h3>
                    <p>
                      Tính năng Chat AI sử dụng công cụ dòng lệnh <code>agy.exe</code>. Hãy cài đặt
                      Antigravity trên Windows sao cho có file{" "}
                      <code>%LOCALAPPDATA%\agy\bin\agy.exe</code> hoặc lệnh <code>agy</code> chạy
                      được trong Terminal / PowerShell.
                    </p>
                  </div>
                </div>

                <div className="mgr-guide-step">
                  <div className="mgr-step-num">2</div>
                  <div className="mgr-step-body">
                    <h3>Đăng nhập tài khoản Antigravity</h3>
                    <p>
                      Mở Antigravity hoặc chạy <code>agy</code> trong Terminal và đăng nhập tài
                      khoản của bạn. Sau khi đăng nhập thành công, bé mèo có thể gọi AI tự động mà
                      không cần cấu hình API key thủ công.
                    </p>
                  </div>
                </div>

                <div className="mgr-guide-step">
                  <div className="mgr-step-num">3</div>
                  <div className="mgr-step-body">
                    <h3>Bật thư mục / file Todo cho AI quản lý</h3>
                    <p>
                      Vào mục <strong>Cài đặt chung</strong> → <strong>Nguồn dữ liệu Todo</strong>,
                      thêm đường dẫn thư mục dự án hoặc file <code>.md</code> và bật dấu tick. AI
                      chỉ được phép đọc và cập nhật các file nằm trong danh sách bạn đã bật.
                    </p>
                  </div>
                </div>

                <div className="mgr-guide-step">
                  <div className="mgr-step-num">4</div>
                  <div className="mgr-step-body">
                    <h3>Bắt đầu trò chuyện với bé mèo</h3>
                    <p>
                      Nhấn vào bé mèo trên màn hình → chọn tab <strong>Chat</strong>. Bạn có thể ra
                      lệnh bằng tiếng Việt tự nhiên, ví dụ:
                    </p>
                    <ul className="mgr-guide-examples">
                      <li>
                        <code>Hôm nay mình còn việc gì cần ưu tiên?</code>
                      </li>
                      <li>
                        <code>Thêm task hoàn thiện báo cáo vào dự án personal</code>
                      </li>
                      <li>
                        <code>Đánh dấu hoàn thành task kiểm tra danh sách công việc</code>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </section>

            {/* Vùng 2: Thông báo hoàn thành task Antigravity */}
            <section className="mgr-section">
              <div className="mgr-section-title">
                2. Cài đặt thông báo khi Antigravity hoàn thành task (Hook)
              </div>

              <div className="mgr-agy-banner">
                <div className="mgr-banner-text">
                  <div className="mgr-setting-title">Trạng thái Hook thông báo Antigravity</div>
                  <div className="mgr-setting-sub">
                    Tự động ghi sự kiện vào <code>~/.gemini/config/hooks.json</code> để bé mèo báo
                    ngay khi Antigravity chạy xong.
                  </div>
                </div>
                <div className="mgr-banner-actions">
                  <span className={`mgr-dot ${agyHookEnabled ? "on" : "off"}`}>
                    {agyHookEnabled ? "Đã bật Hook" : "Chưa bật"}
                  </span>
                  <button className="mgr-btn primary" onClick={handleToggleAgyHook}>
                    {agyHookEnabled ? "Tắt Hook" : "Cài Hook tự động"}
                  </button>
                </div>
              </div>

              <div className="mgr-guide-list">
                <div className="mgr-guide-step">
                  <div className="mgr-step-num">1</div>
                  <div className="mgr-step-body">
                    <h3>Cài đặt nhanh bằng 1 nút bấm</h3>
                    <p>
                      Bấm nút <strong>Cài Hook tự động</strong> ở khung phía trên. App sẽ tự thêm
                      mục <code>ai-pet-notify</code> vào file{" "}
                      <code>%USERPROFILE%\.gemini\config\hooks.json</code> mà không ảnh hưởng các
                      hook khác.
                    </p>
                  </div>
                </div>

                <div className="mgr-guide-step">
                  <div className="mgr-step-num">2</div>
                  <div className="mgr-step-body">
                    <h3>Hoạt động khi Antigravity chạy xong</h3>
                    <p>
                      Mỗi khi Antigravity kết thúc lượt trả lời (sự kiện <code>Stop</code>), hook
                      sẽ ghi sự kiện vào <code>%APPDATA%\com.antigravity.pet\agy-events.json</code>.
                      Bé mèo tự kiểm tra mỗi 2 giây, giơ tay chào, kêu <em>"happy meow"</em> và hiện
                      bong bóng thông báo ngay trên màn hình.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
