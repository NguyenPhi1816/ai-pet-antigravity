import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { BlackCat } from "./components/BlackCat";
import { processPetChat } from "./data/chatAgent";
import { pickDialogue } from "./data/dialogues";
import { getResolvedPetConfig } from "./data/pets";
import {
  playCatSound,
  setCatMasterVolume,
  startPurrSound,
  stopPurrSound,
} from "./utils/catSound";
import {
  AppSettings,
  CatMood,
  TodoFileDocument,
  TodoItem,
  WorkAreaInfo,
} from "./types";

const isTauri = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function generateAiReminder(
  todos: TodoItem[],
  petName: string
): Promise<string> {
  const pending = todos.filter((t) => !t.completed);
  if (pending.length === 0) {
    return "Meow~ Bạn đã hoàn thành hết todos rồi! Nghỉ ngơi chút nhé ✨";
  }

  if (isTauri()) {
    try {
      const reply = await invoke<string>("chat_with_antigravity", {
        message: `Nhắc mình ngắn gọn (tối đa 2 câu tiếng Việt, giọng điệu mèo đen ${petName} dễ thương) về 1-2 việc cần ưu tiên làm nhất lúc này, không sửa file.`,
      });
      if (reply.trim()) {
        return reply.trim();
      }
    } catch {
      // Fallback to local reminder
    }
  }

  const first = pending[0];
  return `Meow! Bạn còn ${pending.length} việc chưa xong. Ưu tiên: "${first.text.replace(/\*\*/g, "")}" (${first.sourceName})`;
}

export default function App({ companionPetId }: { companionPetId?: string } = {}) {
  const isCompanion = Boolean(companionPetId);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [todoFiles, setTodoFiles] = useState<TodoFileDocument[]>([]);
  const [mood, setMood] = useState<CatMood>("walk");
  const [panelOpen, setPanelOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<
    Array<{ id: string; role: "user" | "cat"; text: string }>
  >([
    {
      id: "welcome",
      role: "cat",
      text: "Meow~ Bạn muốn hỏi tiến độ hay nhờ mình thêm/tick task nào không?",
    },
  ]);
  const [chatLoading, setChatLoading] = useState(false);
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const dirRef = useRef<number>(isCompanion && Math.random() < 0.5 ? -1 : 1);
  const [facingLeft, setFacingLeft] = useState(() => dirRef.current < 0);
  const walkOnTaskbar = settings?.general.walkOnTaskbar ?? true;

  // Refs so the walking loop never resets position when mood/panel changes
  const catCenterXRef = useRef<number | null>(null);
  const currentYRef = useRef<number | null>(null);
  const vxRef = useRef<number>(0);
  const vyRef = useRef<number>(0);
  const dragSamplesRef = useRef<Array<{ x: number; y: number; t: number }>>([]);
  const isDraggingRef = useRef<boolean>(false);
  const happyUntilRef = useRef<number>(0);
  const sitEnterUntilRef = useRef<number>(0);
  const sitExitUntilRef = useRef<number>(0);
  const dragOriginRef = useRef<{
    screenX: number;
    screenY: number;
    winX: number;
    winY: number;
  } | null>(null);
  const dragMoveInFlightRef = useRef<boolean>(false);
  const panelOpenRef = useRef(panelOpen);
  const moodRef = useRef(mood);
  const settingsRef = useRef(settings);
  const todosRef = useRef(todos);
  const todoFilesRef = useRef(todoFiles);
  const chatMessagesRef = useRef(chatMessages);
  const chatLoadingRef = useRef(chatLoading);
  const loadingRef = useRef(loading);
  const bubbleTextRef = useRef(bubbleText);
  const bubbleTimerRef = useRef<number | null>(null);
  const lastLineRef = useRef<string | null>(null);
  const pendingCountRef = useRef(0);
  const soundEnabledRef = useRef(true);
  const workAreaRef = useRef<WorkAreaInfo | null>(null);

  panelOpenRef.current = panelOpen;
  moodRef.current = mood;
  settingsRef.current = settings;
  todosRef.current = todos;
  todoFilesRef.current = todoFiles;
  chatMessagesRef.current = chatMessages;
  chatLoadingRef.current = chatLoading;
  loadingRef.current = loading;
  bubbleTextRef.current = bubbleText;
  pendingCountRef.current = todos.filter((t) => !t.completed).length;
  soundEnabledRef.current = settings?.general.soundEnabled ?? true;

  useEffect(() => {
    setCatMasterVolume(settings?.general.soundVolume ?? 80);
    if (!(settings?.general.soundEnabled ?? true)) {
      stopPurrSound();
    }
  }, [settings?.general.soundVolume, settings?.general.soundEnabled]);

  const primaryPetId =
    settings?.pets.find((p) => p.enabled)?.id ??
    settings?.pets[0]?.id ??
    "mochi";
  const activePetId = companionPetId ?? primaryPetId;
  const resolvedConfig = getResolvedPetConfig(settings?.pets, activePetId);
  const petName = resolvedConfig.name;
  const assignedMenuId = resolvedConfig.menuId;
  const activePetIdRef = useRef(activePetId);
  const assignedMenuIdRef = useRef(assignedMenuId);
  const petNameRef = useRef(petName);
  const activePopupOwnerRef = useRef<string | null>(null);
  const activeBubbleOwnerRef = useRef<string | null>(null);
  const isHoveredRef = useRef<boolean>(false);
  const hoverLeaveTimerRef = useRef<number | null>(null);
  activePetIdRef.current = activePetId;
  assignedMenuIdRef.current = assignedMenuId;
  petNameRef.current = petName;

  const setMoodSafe = useCallback(
    (nextMood: CatMood, silentSound = false): boolean => {
      if (nextMood === moodRef.current) return false;
      moodRef.current = nextMood;
      setMood(nextMood);
      if (nextMood !== "sleeping") {
        stopPurrSound();
      }
      if (!silentSound && soundEnabledRef.current) {
        if (nextMood === "reminding") void playCatSound("remind");
        else if (nextMood === "happy") void playCatSound("happy");
        else if (nextMood === "dragging") void playCatSound("drag");
        else if (nextMood === "sit-enter") void playCatSound("sit");
        else if (nextMood === "sleeping") void startPurrSound();
      }
      return true;
    },
    []
  );

  const showBubble = useCallback(
    (text: string, autoHideMs = 5500) => {
      if (isCompanion || panelOpenRef.current) return;
      if (activePopupOwnerRef.current !== null) return;
      lastLineRef.current = text;
      activeBubbleOwnerRef.current = activePetIdRef.current;
      if (isTauri()) {
        emit("bubble-owner-changed", {
          ownerPetId: activePetIdRef.current,
        }).catch(() => {});
      }
      setBubbleText(text);
      if (bubbleTimerRef.current) {
        window.clearTimeout(bubbleTimerRef.current);
      }
      if (autoHideMs > 0) {
        bubbleTimerRef.current = window.setTimeout(() => {
          if (!isHoveredRef.current) {
            if (activeBubbleOwnerRef.current === activePetIdRef.current) {
              activeBubbleOwnerRef.current = null;
            }
            setBubbleText(null);
          }
        }, autoHideMs);
      }
    },
    [isCompanion]
  );

  const handleHoverChange = useCallback((hovered: boolean) => {
    if (hoverLeaveTimerRef.current) {
      window.clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
    if (hovered) {
      if (isHoveredRef.current) return;
      isHoveredRef.current = true;
      if (bubbleTimerRef.current) {
        window.clearTimeout(bubbleTimerRef.current);
        bubbleTimerRef.current = null;
      }
      if (panelOpenRef.current || activePopupOwnerRef.current !== null) return;
      if (bubbleTextRef.current) return;
      const line = pickDialogue(
        moodRef.current,
        todosRef.current,
        lastLineRef.current
      );
      lastLineRef.current = line;
      activeBubbleOwnerRef.current = activePetIdRef.current;
      if (isTauri()) {
        emit("bubble-owner-changed", {
          ownerPetId: activePetIdRef.current,
        }).catch(() => {});
      }
      setBubbleText(line);
    } else {
      hoverLeaveTimerRef.current = window.setTimeout(() => {
        hoverLeaveTimerRef.current = null;
        isHoveredRef.current = false;
        if (activeBubbleOwnerRef.current === activePetIdRef.current) {
          activeBubbleOwnerRef.current = null;
          if (isTauri()) {
            emit("bubble-owner-changed", { ownerPetId: null }).catch(() => {});
          }
        }
        setBubbleText(null);
      }, 120);
    }
  }, []);

  const syncPopupWindow = useCallback(
    async (focus = false) => {
      if (!isTauri()) return;
      if (
        activePopupOwnerRef.current !== null &&
        activePopupOwnerRef.current !== activePetIdRef.current
      ) {
        return;
      }
      if (
        !panelOpenRef.current &&
        activeBubbleOwnerRef.current !== null &&
        activeBubbleOwnerRef.current !== activePetIdRef.current
      ) {
        return;
      }
      if (isCompanion && !panelOpenRef.current && !bubbleTextRef.current) {
        return;
      }
      const area = workAreaRef.current;
      if (!area || catCenterXRef.current === null || currentYRef.current === null) return;

      const visible = panelOpenRef.current || Boolean(bubbleTextRef.current);
      const width = panelOpenRef.current ? 380 : 340;
      const height = panelOpenRef.current ? 360 : 95;

    const dpr = window.devicePixelRatio || 1;
    const catVisualTopY = Math.round(currentYRef.current + 62 * dpr);

    try {
      await invoke("sync_popup_window", {
        params: {
          catCenterX: catCenterXRef.current,
          catTopY: catVisualTopY,
          width,
          height,
          visible,
          focus,
        },
      });
    } catch {
      // ignore popup sync errors
    }
  }, [isCompanion]);

  // Push state & bounds to popup window whenever UI state changes (main window NEVER resizes!)
  const prevPanelOpenRef = useRef(false);
  const displacedByOtherCatRef = useRef(false);
  useEffect(() => {
    const wasPanelOpen = prevPanelOpenRef.current;
    if (panelOpen && !wasPanelOpen) {
      displacedByOtherCatRef.current = false;
      sitExitUntilRef.current = 0;
      sitEnterUntilRef.current = performance.now() + 900;
      setMoodSafe("sit-enter");
    } else if (!panelOpen && wasPanelOpen) {
      sitEnterUntilRef.current = 0;
      sitExitUntilRef.current = performance.now() + 810;
      setMoodSafe("sit-exit");
    }
    prevPanelOpenRef.current = panelOpen;

    if (!isTauri()) return;
    if (!panelOpen && displacedByOtherCatRef.current) {
      displacedByOtherCatRef.current = false;
      return;
    }
    if (
      activePopupOwnerRef.current !== null &&
      activePopupOwnerRef.current !== activePetId
    ) {
      return;
    }
    if (
      !panelOpen &&
      !wasPanelOpen &&
      activeBubbleOwnerRef.current !== null &&
      activeBubbleOwnerRef.current !== activePetId
    ) {
      return;
    }
    if (isCompanion && !panelOpen && !wasPanelOpen && !bubbleText && activeBubbleOwnerRef.current !== null) {
      return;
    }
    if (!panelOpen && wasPanelOpen) {
      activePopupOwnerRef.current = null;
      emit("popup-owner-changed", { ownerPetId: null }).catch(() => {});
    }
    emit("popup-state", {
      ownerPetId: activePetId,
      ownerPetName: petName,
      menuId: assignedMenuId,
      bubbleText,
      chatMessages,
      chatLoading,
      panelOpen,
      todos,
      todoFiles,
      settings,
      loading,
    }).catch(() => {});
    syncPopupWindow(panelOpen);
  }, [
    activePetId,
    petName,
    assignedMenuId,
    bubbleText,
    chatMessages,
    chatLoading,
    panelOpen,
    todos,
    todoFiles,
    settings,
    walkOnTaskbar,
    loading,
    isCompanion,
    syncPopupWindow,
  ]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (!isTauri()) return;
      const [loadedSettings, loadedTodos, loadedFiles] = await Promise.all([
        invoke<AppSettings>("get_settings"),
        invoke<TodoItem[]>("get_todos"),
        invoke<TodoFileDocument[]>("get_todo_files"),
      ]);
      setSettings(loadedSettings);
      setTodos(loadedTodos);
      setTodoFiles(loadedFiles);
    } catch (err) {
      showBubble(`Lỗi đọc dữ liệu: ${String(err)}`);
    } finally {
      setLoading(false);
    }
  }, [showBubble]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Initial placement of fixed 140x140 cat window on Taskbar
  useEffect(() => {
    if (!isTauri()) return;
    (async () => {
      try {
        const area = await invoke<WorkAreaInfo>("get_work_area");
        workAreaRef.current = area;
        if (catCenterXRef.current === null) {
          const ratio = isCompanion ? 0.25 + Math.random() * 0.5 : 0.7;
          catCenterXRef.current = Math.round(area.x + area.width * ratio);
        }
        const taskbarY = area.y + area.height - area.windowHeight;
        currentYRef.current = taskbarY;
        const minX = area.x;
        const maxX = Math.max(area.x, area.x + area.width - area.windowWidth);
        const winX = Math.max(
          minX,
          Math.min(maxX, Math.round(catCenterXRef.current - area.windowWidth / 2))
        );
        await invoke("set_window_position", { x: winX, y: taskbarY });
        await syncPopupWindow(false);
      } catch {
        // ignore
      }
    })();
  }, [syncPopupWindow]);

  const handleToggleTodo = useCallback(
    async (item: TodoItem) => {
      const nextState = !item.completed;
      setTodos((prev) =>
        prev.map((t) => (t.id === item.id ? { ...t, completed: nextState } : t))
      );

      if (nextState) {
        happyUntilRef.current = performance.now() + 2800;
        setMoodSafe("happy");
        showBubble(
          pickDialogue("happy", todosRef.current, lastLineRef.current),
          3500
        );
      }

      if (isTauri()) {
        try {
          await invoke("toggle_todo_item", {
            filePath: item.filePath,
            lineNumber: item.lineNumber,
            completed: nextState,
          });
          await loadData();
        } catch (err) {
          showBubble(`Không thể cập nhật file: ${String(err)}`);
          loadData();
        }
      }
    },
    [loadData, showBubble, setMoodSafe]
  );

  const handleChatSubmit = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;

      setChatMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", text: clean },
      ]);
      setChatLoading(true);

      try {
        const action = await processPetChat(clean);
        if (action.refresh && isTauri()) {
          await loadData();
        }
        setChatMessages((prev) => [
          ...prev,
          { id: `c-${Date.now()}`, role: "cat", text: action.message },
        ]);
      } catch (err) {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `c-${Date.now()}`,
            role: "cat",
            text: `Meow... có lỗi xảy ra: ${String(err)}`,
          },
        ]);
      } finally {
        setChatLoading(false);
      }
    },
    [loadData]
  );

  // Poll Antigravity IDE completion events (written by Antigravity Stop hook)
  useEffect(() => {
    if (isCompanion || !isTauri()) return;
    let lastTs = Date.now();
    const timer = window.setInterval(async () => {
      try {
        const ev = await invoke<{
          title?: string;
          message?: string;
          timestamp: number;
        } | null>("poll_agy_event", { lastTimestamp: lastTs });
        if (ev && ev.timestamp > lastTs) {
          lastTs = ev.timestamp;
          const msg =
            ev.message ||
            (ev.title && ev.title !== "Antigravity"
              ? `Meow~ "${ev.title}" đã hoàn thành task!`
              : "Meow~ Antigravity đã hoàn thành task!");
          setMoodSafe("reminding", true);
          if (soundEnabledRef.current) {
            void playCatSound("happy");
          }
          showBubble(msg, 7000);
        }
      } catch {
        // ignore
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [isCompanion, setMoodSafe, showBubble]);

  // Listen for immediate settings updates + fallback poll for manual setting.json edits
  useEffect(() => {
    if (!isTauri()) return;
    const unlistenSettings = listen<AppSettings>("settings-updated", (event) => {
      setSettings(event.payload);
    });
    const id = setInterval(async () => {
      try {
        const latest = await invoke<AppSettings>("get_settings");
        const prev = settingsRef.current;
        if (prev && JSON.stringify(prev) === JSON.stringify(latest)) {
          return;
        }
        const sourcesChanged =
          !prev ||
          JSON.stringify(prev.todoSources) !== JSON.stringify(latest.todoSources);
        setSettings(latest);
        if (sourcesChanged) {
          loadData();
        }
      } catch {
        // ignore transient read errors
      }
    }, 5000);
    return () => {
      clearInterval(id);
      unlistenSettings.then((fn) => fn());
    };
  }, [loadData]);

  // Listen to events from popup window & coordinate popup ownership across cats
  useEffect(() => {
    if (!isTauri()) return;
    const unlistenOwner = listen<{ ownerPetId: string | null }>(
      "popup-owner-changed",
      (e) => {
        activePopupOwnerRef.current = e.payload.ownerPetId;
        if (
          e.payload.ownerPetId !== null &&
          e.payload.ownerPetId !== activePetIdRef.current &&
          panelOpenRef.current
        ) {
          displacedByOtherCatRef.current = true;
          setPanelOpen(false);
        }
      }
    );

    const unlistenBubbleOwner = listen<{ ownerPetId: string | null }>(
      "bubble-owner-changed",
      (e) => {
        activeBubbleOwnerRef.current = e.payload.ownerPetId;
        if (
          e.payload.ownerPetId !== null &&
          e.payload.ownerPetId !== activePetIdRef.current &&
          bubbleTextRef.current
        ) {
          setBubbleText(null);
        }
      }
    );

    const unlistenReady = listen("popup-ready", () => {
      if (isCompanion && !panelOpenRef.current && !bubbleTextRef.current) return;
      if (
        activePopupOwnerRef.current !== null &&
        activePopupOwnerRef.current !== activePetIdRef.current
      ) {
        return;
      }
      if (
        !panelOpenRef.current &&
        activeBubbleOwnerRef.current !== null &&
        activeBubbleOwnerRef.current !== activePetIdRef.current
      ) {
        return;
      }
      emit("popup-state", {
        ownerPetId: activePetIdRef.current,
        ownerPetName: petNameRef.current,
        menuId: assignedMenuIdRef.current,
        bubbleText: bubbleTextRef.current,
        chatMessages: chatMessagesRef.current,
        chatLoading: chatLoadingRef.current,
        panelOpen: panelOpenRef.current,
        todos: todosRef.current,
        todoFiles: todoFilesRef.current,
        settings: settingsRef.current,
        loading: loadingRef.current,
      }).catch(() => {});
    });

    const unlistenAction = listen<{
      type: string;
      targetPetId?: string;
      item?: TodoItem;
      text?: string;
    }>("popup-action", async (e) => {
      const act = e.payload;
      if (act.targetPetId && act.targetPetId !== activePetIdRef.current) return;
      if (!act.targetPetId && isCompanion) return;
      switch (act.type) {
        case "close-bubble":
          setBubbleText(null);
          break;
        case "close-panel":
          setPanelOpen(false);
          break;
        case "toggle-todo":
          if (act.item) handleToggleTodo(act.item);
          break;
        case "add-todo":
          if (act.text) handleChatSubmit(act.text);
          break;
        case "refresh":
          loadData();
          break;
      }
    });

    return () => {
      unlistenOwner.then((fn) => fn());
      unlistenBubbleOwner.then((fn) => fn());
      unlistenReady.then((fn) => fn());
      unlistenAction.then((fn) => fn());
    };
  }, [isCompanion, handleToggleTodo, handleChatSubmit, loadData]);

  const handleDragStart = useCallback(async (screenX: number, screenY: number) => {
    isDraggingRef.current = true;
    vxRef.current = 0;
    vyRef.current = 0;
    dragSamplesRef.current = [{ x: screenX, y: screenY, t: performance.now() }];
    setMoodSafe("dragging");
    dragOriginRef.current = null;
    if (!isTauri()) return;
    try {
      const [pos, area] = await Promise.all([
        invoke<{ x: number; y: number }>("get_window_position"),
        invoke<WorkAreaInfo>("get_work_area"),
      ]);
      if (!isDraggingRef.current) return;
      workAreaRef.current = area;
      dragOriginRef.current = {
        screenX,
        screenY,
        winX: pos.x,
        winY: pos.y,
      };
    } catch {
      dragOriginRef.current = null;
    }
  }, []);

  const handleDragMove = useCallback((screenX: number, screenY: number) => {
    if (!isTauri() || !dragOriginRef.current || dragMoveInFlightRef.current) return;
    const dpr = window.devicePixelRatio || 1;
    const now = performance.now();
    dragSamplesRef.current.push({ x: screenX, y: screenY, t: now });
    if (dragSamplesRef.current.length > 5) {
      dragSamplesRef.current.shift();
    }
    const dx = Math.round((screenX - dragOriginRef.current.screenX) * dpr);
    const dy = Math.round((screenY - dragOriginRef.current.screenY) * dpr);
    const nextX = dragOriginRef.current.winX + dx;
    const nextY = dragOriginRef.current.winY + dy;

    const area = workAreaRef.current;
    if (area) {
      catCenterXRef.current = nextX + area.windowWidth / 2;
    }
    currentYRef.current = nextY;

    dragMoveInFlightRef.current = true;
    invoke("set_window_position", { x: nextX, y: nextY })
      .then(() => {
        if (panelOpenRef.current || bubbleTextRef.current) {
          syncPopupWindow(false);
        }
      })
      .catch(() => {})
      .finally(() => {
        dragMoveInFlightRef.current = false;
      });
  }, [syncPopupWindow]);

  const syncPosAfterDrag = useCallback(async () => {
    dragOriginRef.current = null;
    const samples = dragSamplesRef.current;
    dragSamplesRef.current = [];

    let throwVx = 0;
    let throwVy = 0;
    if (samples.length >= 2) {
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dtSec = Math.max(0.016, (last.t - first.t) / 1000);
      const dpr = window.devicePixelRatio || 1;
      throwVx = Math.max(-1400, Math.min(1400, ((last.x - first.x) * dpr) / dtSec));
      throwVy = Math.max(-1200, Math.min(900, ((last.y - first.y) * dpr) / dtSec));
    }

    if (!isTauri()) {
      isDraggingRef.current = false;
      return;
    }
    try {
      const [pos, area] = await Promise.all([
        invoke<{ x: number; y: number }>("get_window_position"),
        invoke<WorkAreaInfo>("get_work_area"),
      ]);
      workAreaRef.current = area;
      catCenterXRef.current = pos.x + area.windowWidth / 2;
      currentYRef.current = pos.y;
      vxRef.current = Math.abs(throwVx) > 80 ? throwVx : 0;
      vyRef.current = throwVy;
    } catch {
      // ignore
    } finally {
      isDraggingRef.current = false;
    }
  }, []);

  // Ensure drag ends cleanly even if mouse is released outside webview
  useEffect(() => {
    if (!isTauri()) return;
    const handleEnd = () => {
      if (isDraggingRef.current) {
        syncPosAfterDrag();
      }
    };
    window.addEventListener("mouseup", handleEnd);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("blur", handleEnd);
    return () => {
      window.removeEventListener("mouseup", handleEnd);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("blur", handleEnd);
    };
  }, [syncPosAfterDrag]);

  // Continuous Taskbar patrol (walk <-> idle / reminding) + gravity drop
  useEffect(() => {
    if (!isTauri() || !walkOnTaskbar) return;

    let cancelled = false;
    let rafId = 0;
    let phase: "walk" | "idle" | "reminding" | "sleeping" = "walk";
    let phaseElapsedMs = 0;
    let lastTime = performance.now();
    let lastSentWinX = -99999;
    let lastSentWinY = -99999;
    let inFlight = false;

    const SPEED_PX_PER_SEC = 58;
    const GRAVITY = 2200;

    const loop = (now: number) => {
      if (cancelled) return;
      rafId = window.requestAnimationFrame(loop);

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (isDraggingRef.current) return;

      const area = workAreaRef.current;
      if (!area) return;

      if (catCenterXRef.current === null) {
        catCenterXRef.current = area.x + area.width * 0.7;
      }

      const taskbarY = area.y + area.height - area.windowHeight;
      if (currentYRef.current === null) {
        currentYRef.current = taskbarY;
      }

      // Toss arc & gravity drop if cat is in the air
      if (currentYRef.current < taskbarY - 1 || vyRef.current < -10) {
        setMoodSafe("dragging");
        vyRef.current += GRAVITY * dt;
        currentYRef.current = Math.min(taskbarY, currentYRef.current + vyRef.current * dt);

        if (Math.abs(vxRef.current) > 5) {
          const dpr = window.devicePixelRatio || 1;
          const halfBound = Math.round(170 * dpr);
          const minCenter = area.x + halfBound;
          const maxCenter = Math.max(minCenter, area.x + area.width - halfBound);

          catCenterXRef.current += vxRef.current * dt;
          vxRef.current *= Math.pow(0.25, dt); // air friction
          if (catCenterXRef.current >= maxCenter) {
            catCenterXRef.current = maxCenter;
            vxRef.current = -Math.abs(vxRef.current) * 0.5;
            dirRef.current = -1;
            setFacingLeft(true);
          } else if (catCenterXRef.current <= minCenter) {
            catCenterXRef.current = minCenter;
            vxRef.current = Math.abs(vxRef.current) * 0.5;
            dirRef.current = 1;
            setFacingLeft(false);
          }
        }

        const minWinX = area.x;
        const maxWinX = Math.max(area.x, area.x + area.width - area.windowWidth);
        const winX = Math.max(
          minWinX,
          Math.min(maxWinX, Math.round(catCenterXRef.current - area.windowWidth / 2))
        );
        const winY = Math.round(currentYRef.current);

        if ((winX !== lastSentWinX || winY !== lastSentWinY) && !inFlight) {
          lastSentWinX = winX;
          lastSentWinY = winY;
          inFlight = true;
          invoke("set_window_position", { x: winX, y: winY })
            .then(() => {
              if (panelOpenRef.current || bubbleTextRef.current) {
                syncPopupWindow(false);
              }
            })
            .catch(() => {})
            .finally(() => {
              inFlight = false;
            });
        }
        return;
      }

      vxRef.current = 0;
      vyRef.current = 0;
      currentYRef.current = taskbarY;

      if (performance.now() < happyUntilRef.current) {
        setMoodSafe("happy");
        return;
      }

      if (panelOpenRef.current) {
        if (performance.now() < sitEnterUntilRef.current) {
          setMoodSafe("sit-enter");
        } else {
          setMoodSafe("sit-loop");
        }
        return;
      }

      if (performance.now() < sitExitUntilRef.current) {
        setMoodSafe("sit-exit");
        return;
      }

      if (moodRef.current === "dragging") {
        setMoodSafe(phase);
      }

      phaseElapsedMs += dt * 1000;
      if (phase === "walk" && phaseElapsedMs >= 6500) {
        const r = Math.random();
        const nextPhase: "idle" | "reminding" | "sleeping" =
          pendingCountRef.current === 0 && r < 0.45
            ? "sleeping"
            : r < 0.25
            ? "sleeping"
            : r < 0.55
            ? "reminding"
            : "idle";
        if (setMoodSafe(nextPhase)) {
          phase = nextPhase;
          phaseElapsedMs = 0;
        }
        return;
      }

      if (
        (phase === "idle" && phaseElapsedMs >= 3000) ||
        (phase === "reminding" && phaseElapsedMs >= 3000) ||
        (phase === "sleeping" && phaseElapsedMs >= 10500)
      ) {
        if (setMoodSafe("walk")) {
          phase = "walk";
          phaseElapsedMs = 0;
        }
      }

      if (phase !== "walk") return;

      if (moodRef.current !== "walk") {
        if (!setMoodSafe("walk")) return;
      }

      const dpr = window.devicePixelRatio || 1;
      const halfBubbleBound = Math.round(170 * dpr);
      const minCenter = area.x + halfBubbleBound;
      const maxCenter = Math.max(minCenter, area.x + area.width - halfBubbleBound);

      catCenterXRef.current += dirRef.current * SPEED_PX_PER_SEC * dt;
      if (catCenterXRef.current >= maxCenter) {
        catCenterXRef.current = maxCenter;
        dirRef.current = -1;
        setFacingLeft(true);
      } else if (catCenterXRef.current <= minCenter) {
        catCenterXRef.current = minCenter;
        dirRef.current = 1;
        setFacingLeft(false);
      }

      const minWinX = area.x;
      const maxWinX = Math.max(area.x, area.x + area.width - area.windowWidth);
      const winX = Math.max(
        minWinX,
        Math.min(maxWinX, Math.round(catCenterXRef.current - area.windowWidth / 2))
      );
      const winY = taskbarY;

      if ((winX !== lastSentWinX || winY !== lastSentWinY) && !inFlight) {
        lastSentWinX = winX;
        lastSentWinY = winY;
        inFlight = true;
        invoke("set_window_position", { x: winX, y: winY })
          .then(() => {
            if (bubbleTextRef.current && !panelOpenRef.current) {
              syncPopupWindow(false);
            }
          })
          .catch(() => {})
          .finally(() => {
            inFlight = false;
          });
      }
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [walkOnTaskbar, showBubble, setMoodSafe, syncPopupWindow]);

  // Periodic reminder timer
  const reminderMinutes = settings?.reminder.intervalMinutes ?? 30;
  useEffect(() => {
    if (isCompanion) return;
    const ms = Math.max(1, reminderMinutes) * 60 * 1000;

    const timer = window.setInterval(async () => {
      if (!settingsRef.current) return;
      const currentTodos = todosRef.current;
      const msg = await generateAiReminder(currentTodos, petNameRef.current);
      showBubble(msg, 6000);
      const pending = currentTodos.some((t) => !t.completed);
      setMoodSafe(pending ? "reminding" : "idle");
    }, ms);

    return () => window.clearInterval(timer);
  }, [isCompanion, reminderMinutes, showBubble, setMoodSafe]);

  return (
    <div
      className="pet-root"
      style={{ padding: 0, justifyContent: "flex-end", overflow: "hidden" }}
    >
      <div style={{ transform: "translateY(3px)" }}>
        <BlackCat
          petId={activePetId}
          mood={mood}
          facingLeft={facingLeft}
          onHoverChange={handleHoverChange}
          onClick={() => {
            if (assignedMenuId === "none") {
              happyUntilRef.current = performance.now() + 2000;
              setMoodSafe("happy");
              return;
            }
            setPanelOpen((v) => {
              const next = !v;
              if (next) {
                setBubbleText(null);
                activePopupOwnerRef.current = activePetId;
                if (isTauri()) {
                  emit("popup-owner-changed", { ownerPetId: activePetId }).catch(
                    () => {}
                  );
                }
              }
              return next;
            });
          }}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragEnd={syncPosAfterDrag}
        />
      </div>
    </div>
  );
}
