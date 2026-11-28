import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { BlackCat } from "./components/BlackCat";
import { processPetChat } from "./data/chatAgent";
import { pickDialogue } from "./data/dialogues";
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

export default function App() {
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
  const [bubbleText, setBubbleText] = useState<string | null>(
    "Meow~ Nhấn vào mình để xem todos nhé!"
  );
  const [loading, setLoading] = useState(false);
  const [facingLeft, setFacingLeft] = useState(false);
  const walkOnTaskbar = settings?.pet.walkOnTaskbar ?? true;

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
  const dirRef = useRef<number>(1);
  const panelOpenRef = useRef(panelOpen);
  const moodRef = useRef(mood);
  const todosRef = useRef(todos);
  const todoFilesRef = useRef(todoFiles);
  const bubbleTextRef = useRef(bubbleText);
  const bubbleTimerRef = useRef<number | null>(null);
  const lastLineRef = useRef<string | null>(null);
  const pendingCountRef = useRef(0);
  const soundEnabledRef = useRef(true);
  const workAreaRef = useRef<WorkAreaInfo | null>(null);

  panelOpenRef.current = panelOpen;
  moodRef.current = mood;
  todosRef.current = todos;
  todoFilesRef.current = todoFiles;
  bubbleTextRef.current = bubbleText;
  pendingCountRef.current = todos.filter((t) => !t.completed).length;
  soundEnabledRef.current = settings?.pet.soundEnabled ?? true;
  setCatMasterVolume(settings?.pet.soundVolume ?? 80);
  if (!soundEnabledRef.current) {
    stopPurrSound();
  }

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

  const showBubble = useCallback((text: string, autoHideMs = 5500) => {
    if (panelOpenRef.current) return;
    lastLineRef.current = text;
    setBubbleText(text);
    if (bubbleTimerRef.current) {
      window.clearTimeout(bubbleTimerRef.current);
    }
    if (autoHideMs > 0) {
      bubbleTimerRef.current = window.setTimeout(() => {
        setBubbleText(null);
      }, autoHideMs);
    }
  }, []);

  const syncPopupWindow = useCallback(async (focus = false) => {
    if (!isTauri()) return;
    const area = workAreaRef.current;
    if (!area || catCenterXRef.current === null || currentYRef.current === null) return;

    const visible = panelOpenRef.current || Boolean(bubbleTextRef.current);
    const width = panelOpenRef.current ? 380 : 340;
    const height = panelOpenRef.current ? 360 : 95;

    const dpr = window.devicePixelRatio || 1;
    const catVisualTopY = Math.round(currentYRef.current + 62 * dpr);

    try {
      await invoke("sync_popup_window", {
        catCenterX: catCenterXRef.current,
        catTopY: catVisualTopY,
        width,
        height,
        visible,
        focus,
      });
    } catch {
      // ignore popup sync errors
    }
  }, []);

  // Push state & bounds to popup window whenever UI state changes (main window NEVER resizes!)
  const prevPanelOpenRef = useRef(false);
  useEffect(() => {
    if (panelOpen && !prevPanelOpenRef.current) {
      sitExitUntilRef.current = 0;
      sitEnterUntilRef.current = performance.now() + 900;
      setMoodSafe("sit-enter");
    } else if (!panelOpen && prevPanelOpenRef.current) {
      sitEnterUntilRef.current = 0;
      sitExitUntilRef.current = performance.now() + 810;
      setMoodSafe("sit-exit");
    }
    prevPanelOpenRef.current = panelOpen;

    if (!isTauri()) return;
    emit("popup-state", {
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
    bubbleText,
    chatMessages,
    chatLoading,
    panelOpen,
    todos,
    todoFiles,
    settings,
    walkOnTaskbar,
    loading,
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
          catCenterXRef.current = Math.round(area.x + area.width * 0.7);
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
    [loadData, showBubble]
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
    if (!isTauri()) return;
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
  }, [setMoodSafe, showBubble]);

  const petName = settings?.pet.name?.trim() || "Mochi";

  // Poll shared setting.json so changes from Dashboard apply live
  useEffect(() => {
    if (!isTauri()) return;
    const id = setInterval(async () => {
      try {
        const latest = await invoke<AppSettings>("get_settings");
        let sourcesChanged = false;
        setSettings((prev) => {
          if (!prev) return latest;
          if (JSON.stringify(prev) === JSON.stringify(latest)) return prev;
          if (prev.pet.alwaysOnTop !== latest.pet.alwaysOnTop) {
            invoke("update_settings", { settings: latest }).catch(() => {});
          }
          if (JSON.stringify(prev.todoSources) !== JSON.stringify(latest.todoSources)) {
            sourcesChanged = true;
          }
          return latest;
        });
        if (sourcesChanged) {
          loadData();
        }
      } catch {
        // ignore transient read errors
      }
    }, 2000);
    return () => clearInterval(id);
  }, [loadData]);

  // Listen to events from popup window
  useEffect(() => {
    if (!isTauri()) return;
    const unlistenReady = listen("popup-ready", () => {
      emit("popup-state", {
        bubbleText: bubbleTextRef.current,
        chatMessages,
        chatLoading,
        panelOpen: panelOpenRef.current,
        todos: todosRef.current,
        todoFiles: todoFilesRef.current,
        settings,
        loading,
      }).catch(() => {});
    });

    const unlistenAction = listen<{
      type: string;
      item?: TodoItem;
      text?: string;
    }>("popup-action", async (e) => {
      const act = e.payload;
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
      unlistenReady.then((fn) => fn());
      unlistenAction.then((fn) => fn());
    };
  }, [
    settings,
    chatMessages,
    chatLoading,
    loading,
    handleToggleTodo,
    handleChatSubmit,
    loadData,
  ]);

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
          if (nextPhase === "reminding") {
            showBubble(
              pickDialogue("reminding", todosRef.current, lastLineRef.current),
              4500
            );
          } else if (nextPhase === "sleeping") {
            showBubble(
              pickDialogue("sleeping", todosRef.current, lastLineRef.current),
              4000
            );
          } else if (Math.random() < 0.65) {
            showBubble(
              pickDialogue("idle", todosRef.current, lastLineRef.current),
              3400
            );
          }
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
          if (Math.random() < 0.4) {
            showBubble(
              pickDialogue("walk", todosRef.current, lastLineRef.current),
              3500
            );
          }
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
  useEffect(() => {
    const minutes = settings?.reminder.intervalMinutes ?? 30;
    const ms = Math.max(1, minutes) * 60 * 1000;

    const timer = window.setInterval(async () => {
      if (!settings) return;
      const msg = await generateAiReminder(todos, petName);
      showBubble(msg, 6000);
      const pending = todos.some((t) => !t.completed);
      setMoodSafe(pending ? "reminding" : "idle");
    }, ms);

    return () => window.clearInterval(timer);
  }, [settings, todos, showBubble, setMoodSafe]);

  return (
    <div
      className="pet-root"
      style={{ padding: 0, justifyContent: "flex-end", overflow: "hidden" }}
    >
      <div style={{ transform: "translateY(3px)" }}>
        <BlackCat
          petId={settings?.pet.activePetId}
          mood={mood}
        facingLeft={facingLeft}
        onClick={() =>
          setPanelOpen((v) => {
            const next = !v;
            if (next) setBubbleText(null);
            return next;
          })
        }
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={syncPosAfterDrag}
      />
      </div>
    </div>
  );
}
