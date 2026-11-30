import React, { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import {
  Cat,
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  X,
} from "lucide-react";
import {
  AppSettings,
  PetMenuId,
  QuotaEntry,
  TodoFileDocument,
  TodoItem,
  TokenUsageReport,
} from "./types";

export interface ChatMessageItem {
  id: string;
  role: "user" | "cat";
  text: string;
}

export interface PopupStatePayload {
  ownerPetId?: string;
  ownerPetName?: string;
  menuId?: PetMenuId;
  bubbleText: string | null;
  chatMessages?: ChatMessageItem[];
  chatLoading?: boolean;
  panelOpen: boolean;
  todos: TodoItem[];
  todoFiles?: TodoFileDocument[];
  settings: AppSettings | null;
  loading: boolean;
}

function formatCompactTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatResetTime(iso: string): string {
  if (!iso || iso.startsWith("1970-01-01")) return "Chưa kích hoạt";
  const targetMs = Date.parse(iso);
  if (Number.isNaN(targetMs)) return iso;
  const diffMs = targetMs - Date.now();
  if (diffMs <= 0) return "Sắp reset";
  const totalMin = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `Reset sau ${days}n ${hours}g`;
  if (hours > 0) return `Reset sau ${hours}g ${mins}p`;
  return `Reset sau ${mins}p`;
}

function getQuotaColor(pct: number): string {
  if (pct >= 50) return "#10b981";
  if (pct >= 20) return "#f59e0b";
  return "#ef4444";
}

function cleanTodoText(raw: string): string {
  return raw.replace(/\*\*(.*?)\*\*/g, "$1").trim();
}

function formatChatMessage(raw: string): string {
  return raw
    .replace(/\(\[[^\]]+\]\(file:\/\/\/[^)]+\)\)/g, "")
    .replace(/\[([^\]]+)\]\(file:\/\/\/[^)]+\)/g, "$1")
    .replace(/file:\/\/\/[^\s)]+/g, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function stripMarkdownCommentsPreservingLines(content: string): Array<string | null> {
  const lines = content.split(/\r?\n/);
  let inComment = false;
  return lines.map((line) => {
    let out = "";
    let i = 0;
    while (i < line.length) {
      if (inComment) {
        const endIdx = line.indexOf("-->", i);
        if (endIdx === -1) {
          i = line.length;
          break;
        }
        inComment = false;
        i = endIdx + 3;
      } else {
        const startIdx = line.indexOf("<!--", i);
        if (startIdx === -1) {
          out += line.slice(i);
          break;
        }
        out += line.slice(i, startIdx);
        inComment = true;
        i = startIdx + 4;
      }
    }
    if (out.trim() === "" && line.trim() !== "") {
      return null;
    }
    return out;
  });
}

function renderMarkdownDocument(
  doc: TodoFileDocument,
  onToggleLine: (item: TodoItem) => void
) {
  const lines = stripMarkdownCommentsPreservingLines(doc.content);
  return (
    <div key={doc.filePath} className="md-doc">
      {lines.map((rawLine, idx) => {
        if (rawLine === null) return null;
        const lineNumber = idx + 1;
        const checkMatch = rawLine.match(/^(\s*)[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (checkMatch) {
          const indentSpaces = checkMatch[1].length;
          const completed = checkMatch[2].toLowerCase() === "x";
          const text = checkMatch[3];
          const item: TodoItem = {
            id: `${doc.filePath}:${lineNumber}`,
            sourceName: doc.sourceName,
            filePath: doc.filePath,
            lineNumber,
            text,
            completed,
            level: indentSpaces >= 2 ? 1 : 0,
          };
          return (
            <div
              key={lineNumber}
              className={`todo-item ${completed ? "done" : ""}`}
              style={{ paddingLeft: `${Math.min(indentSpaces, 8) * 6 + 4}px` }}
            >
              <button
                type="button"
                className={`checkbox ${completed ? "checked" : ""}`}
                onClick={() => onToggleLine(item)}
              >
                {completed && <Check size={11} />}
              </button>
              <span
                className="todo-text"
                onClick={() => onToggleLine(item)}
              >
                {cleanTodoText(text)}
              </span>
            </div>
          );
        }

        const trimmed = rawLine.trim();
        if (!trimmed) {
          return <div key={lineNumber} className="md-spacer" />;
        }
        if (/^([-*_]){3,}$/.test(trimmed)) {
          return <hr key={lineNumber} className="md-hr" />;
        }
        const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
        if (headingMatch) {
          const level = headingMatch[1].length;
          return (
            <div key={lineNumber} className={`md-heading md-h${level}`}>
              {cleanTodoText(headingMatch[2])}
            </div>
          );
        }
        if (trimmed.startsWith(">")) {
          return (
            <div key={lineNumber} className="md-quote">
              {cleanTodoText(trimmed.slice(1).trim())}
            </div>
          );
        }
        const bulletMatch = rawLine.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
        if (bulletMatch) {
          const indentSpaces = bulletMatch[1].length;
          return (
            <div
              key={lineNumber}
              className="md-bullet"
              style={{ paddingLeft: `${Math.min(indentSpaces, 8) * 6 + 6}px` }}
            >
              <span className="md-bullet-mark">
                {bulletMatch[2] === "-" || bulletMatch[2] === "*" ? "•" : bulletMatch[2]}
              </span>
              <span>{cleanTodoText(bulletMatch[3])}</span>
            </div>
          );
        }

        return (
          <div key={lineNumber} className="md-line">
            {cleanTodoText(trimmed)}
          </div>
        );
      })}
    </div>
  );
}

export default function PopupApp() {
  const [state, setState] = useState<PopupStatePayload>({
    bubbleText: null,
    chatMessages: [],
    chatLoading: false,
    panelOpen: false,
    todos: [],
    todoFiles: [],
    settings: null,
    loading: false,
  });
  const [activeTab, setActiveTab] = useState<"todos" | "chat">("todos");
  const [tokenTab, setTokenTab] = useState<"quota" | "usage">("quota");
  const [newTodo, setNewTodo] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [usageReport, setUsageReport] = useState<TokenUsageReport | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [quotaEntries, setQuotaEntries] = useState<QuotaEntry[] | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [showAvailableModels, setShowAvailableModels] = useState(false);
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unlistenPromise = listen<PopupStatePayload>("popup-state", (e) => {
      setState(e.payload);
    });
    emit("popup-ready").catch(() => {});
    return () => {
      unlistenPromise.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    if (activeTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeTab, state.chatMessages, state.chatLoading]);

  const pendingTodos = useMemo(
    () => state.todos.filter((t) => !t.completed),
    [state.todos]
  );

  const fileGroups = useMemo(() => {
    const docs = state.todoFiles ?? [];
    const byProject = new Map<string, TodoFileDocument[]>();

    for (const src of state.settings?.todoSources ?? []) {
      if (src.enabled && !byProject.has(src.name)) {
        byProject.set(src.name, []);
      }
    }

    for (const doc of docs) {
      const list = byProject.get(doc.sourceName) ?? [];
      list.push(doc);
      byProject.set(doc.sourceName, list);
    }

    return Array.from(byProject.entries()).map(([projectName, files]) => ({
      projectName,
      files,
      pendingCount: pendingTodos.filter((t) => t.sourceName === projectName).length,
    }));
  }, [state.todoFiles, state.settings?.todoSources, pendingTodos]);

  const sendAction = (action: Record<string, unknown>) => {
    emit("popup-action", {
      ...action,
      targetPetId: state.ownerPetId,
    }).catch(() => {});
  };

  const handleAddTodo = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newTodo.trim();
    if (!text) return;
    setNewTodo("");
    sendAction({ type: "add-todo", text: `thêm task: ${text}` });
  };

  const submitChatMessage = (text: string) => {
    const clean = text.trim();
    if (!clean || state.chatLoading) return;
    setState((prev) => ({
      ...prev,
      chatLoading: true,
      chatMessages: [
        ...(prev.chatMessages ?? []),
        { id: `opt-${Date.now()}`, role: "user", text: clean },
      ],
    }));
    sendAction({ type: "add-todo", text: clean });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || state.chatLoading) return;
    setChatInput("");
    submitChatMessage(text);
  };

  const toggleProject = (name: string) => {
    setCollapsedProjects((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const petName =
    state.ownerPetName?.trim() ||
    state.settings?.pets.find((p) => p.enabled)?.name?.trim() ||
    "Mochi";
  const activeMenuId = state.menuId ?? "todos";

  const loadTokenUsage = async () => {
    setUsageLoading(true);
    setQuotaLoading(true);
    setQuotaError(null);

    const usagePromise = invoke<TokenUsageReport>("get_agy_token_usage")
      .then((report) => setUsageReport(report))
      .catch(() => {})
      .finally(() => setUsageLoading(false));

    const quotaPromise = invoke<QuotaEntry[]>("get_agy_quota")
      .then((entries) => setQuotaEntries(entries))
      .catch((err) => setQuotaError(String(err)))
      .finally(() => setQuotaLoading(false));

    await Promise.all([usagePromise, quotaPromise]);
  };

  useEffect(() => {
    if (state.panelOpen && activeMenuId === "token-usage") {
      void loadTokenUsage();
    }
  }, [state.panelOpen, activeMenuId]);

  return (
    <div
      className="pet-root"
      style={{ justifyContent: "flex-end", paddingBottom: "4px" }}
    >
      {state.panelOpen && (
        <div className="todo-panel">
          <div className="panel-header">
            <div className="panel-tabs">
              {activeMenuId === "token-usage" ? (
                <>
                  <button
                    type="button"
                    className={`tab-btn ${tokenTab === "quota" ? "active" : ""}`}
                    onClick={() => setTokenTab("quota")}
                  >
                    ⚡ Quota
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${tokenTab === "usage" ? "active" : ""}`}
                    onClick={() => setTokenTab("usage")}
                  >
                    📊 Usage
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={`tab-btn ${activeTab === "todos" ? "active" : ""}`}
                    onClick={() => setActiveTab("todos")}
                  >
                    🐾 Todos ({pendingTodos.length})
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${activeTab === "chat" ? "active" : ""}`}
                    onClick={() => setActiveTab("chat")}
                  >
                    <MessageCircle size={12} />
                    <span>Chat</span>
                  </button>
                </>
              )}
            </div>
            <div className="panel-actions">
              <button
                className="icon-btn"
                onClick={() =>
                  activeMenuId === "token-usage"
                    ? void loadTokenUsage()
                    : sendAction({ type: "refresh" })
                }
                title="Làm mới dữ liệu"
              >
                <RefreshCw
                  size={14}
                  className={
                    (activeMenuId === "token-usage"
                      ? usageLoading || quotaLoading
                      : state.loading)
                      ? "spin"
                      : ""
                  }
                />
              </button>
              <button
                className="icon-btn"
                onClick={() => invoke("open_manager_window")}
                title="Mở Dashboard Quản lý Mèo & Cài đặt"
              >
                <Cat size={14} />
              </button>
              <button
                className="icon-btn"
                onClick={() => sendAction({ type: "close-panel" })}
                title="Đóng"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {activeMenuId === "token-usage" ? (
            <div
              className="todo-list"
              style={{
                padding: "10px 12px",
                gap: "10px",
                maxHeight: "265px",
              }}
            >
              {tokenTab === "quota" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: "11px",
                      fontWeight: 600,
                      color: "#a1a1aa",
                    }}
                  >
                    <span>Hạn mức Quota còn lại (/quota)</span>
                    {quotaLoading && (
                      <span style={{ color: "#fbbf24", fontWeight: 400 }}>
                        Đang kiểm tra...
                      </span>
                    )}
                  </div>

                  {quotaError && !quotaEntries ? (
                    <div style={{ fontSize: "11.5px", color: "#f87171" }}>
                      {quotaError}
                    </div>
                  ) : !quotaEntries || quotaEntries.length === 0 ? (
                    <div
                      style={{
                        fontSize: "11.5px",
                        color: "#71717a",
                        background: "rgba(255,255,255,0.03)",
                        border: "1px solid rgba(255,255,255,0.06)",
                        borderRadius: "8px",
                        padding: "8px 10px",
                      }}
                    >
                      {quotaLoading
                        ? "Đang lấy % quota từ agy..."
                        : "Không có dữ liệu quota."}
                    </div>
                  ) : (
                    quotaEntries.map((q, idx) => {
                      const color = getQuotaColor(q.remainingPercent);
                      const shortWindow = q.windowLabel.replace(
                        " Limit Remaining",
                        ""
                      );
                      return (
                        <div
                          key={`${q.group}-${q.windowLabel}-${idx}`}
                          style={{
                            background: "rgba(255,255,255,0.04)",
                            border: "1px solid rgba(255,255,255,0.08)",
                            borderRadius: "9px",
                            padding: "7px 9px",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              fontSize: "11.5px",
                              marginBottom: "4px",
                            }}
                          >
                            <span style={{ fontWeight: 600, color: "#f4f4f5" }}>
                              {q.group}{" "}
                              <span style={{ fontWeight: 400, color: "#a1a1aa" }}>
                                • {shortWindow}
                              </span>
                            </span>
                            <span style={{ fontWeight: 700, color }}>
                              {q.remainingPercent}%
                            </span>
                          </div>
                          <div
                            style={{
                              height: "5px",
                              borderRadius: "999px",
                              background: "rgba(255,255,255,0.08)",
                              overflow: "hidden",
                              marginBottom: "4px",
                            }}
                          >
                            <div
                              style={{
                                width: `${q.remainingPercent}%`,
                                height: "100%",
                                background: color,
                                transition: "width 0.3s ease",
                              }}
                            />
                          </div>
                          <div style={{ fontSize: "10px", color: "#71717a" }}>
                            {formatResetTime(q.resetAt)}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : usageLoading && !usageReport ? (
                <div
                  style={{
                    fontSize: "12.5px",
                    color: "#a1a1aa",
                    padding: "12px 0",
                    textAlign: "center",
                  }}
                >
                  Đang quét dữ liệu token từ Antigravity...
                </div>
              ) : !usageReport ? (
                <div
                  style={{
                    fontSize: "12.5px",
                    color: "#a1a1aa",
                    padding: "12px 0",
                    textAlign: "center",
                  }}
                >
                  Chưa có dữ liệu token Antigravity.
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: "8px",
                    }}
                  >
                    <div
                      style={{
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid rgba(255,255,255,0.08)",
                        borderRadius: "10px",
                        padding: "8px 10px",
                      }}
                    >
                      <div style={{ fontSize: "10.5px", color: "#a1a1aa" }}>
                        Hôm nay (UTC)
                      </div>
                      <div
                        style={{
                          fontSize: "16px",
                          fontWeight: 700,
                          color: "#f59e0b",
                        }}
                      >
                        {formatCompactTokens(usageReport.todayTokens)}
                      </div>
                      <div style={{ fontSize: "10.5px", color: "#71717a" }}>
                        {usageReport.todayRequests} lượt gọi
                      </div>
                    </div>
                    <div
                      style={{
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid rgba(255,255,255,0.08)",
                        borderRadius: "10px",
                        padding: "8px 10px",
                      }}
                    >
                      <div style={{ fontSize: "10.5px", color: "#a1a1aa" }}>
                        Tổng ({usageReport.conversationCount} phiên)
                      </div>
                      <div
                        style={{
                          fontSize: "16px",
                          fontWeight: 700,
                          color: "#e4e4e7",
                        }}
                      >
                        {formatCompactTokens(usageReport.totalTokens)}
                      </div>
                      <div style={{ fontSize: "10.5px", color: "#71717a" }}>
                        {usageReport.totalRequests} lượt gọi
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "7px",
                    }}
                  >
                    <div
                      style={{
                        fontSize: "11px",
                        fontWeight: 600,
                        color: "#a1a1aa",
                      }}
                    >
                      Token theo Model ({usageReport.models.length})
                    </div>
                    {usageReport.models.length === 0 ? (
                      <div style={{ fontSize: "12px", color: "#71717a" }}>
                        Chưa ghi nhận lượt gọi model nào trong
                        ~/.gemini/antigravity/brain.
                      </div>
                    ) : (
                      usageReport.models.map((m) => {
                        const pct =
                          usageReport.totalTokens > 0
                            ? Math.round(
                                (m.totalTokens / usageReport.totalTokens) * 100
                              )
                            : 0;
                        return (
                          <div
                            key={m.modelId}
                            style={{
                              background: "rgba(255,255,255,0.03)",
                              border: "1px solid rgba(255,255,255,0.06)",
                              borderRadius: "9px",
                              padding: "7px 9px",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                fontSize: "12px",
                                fontWeight: 600,
                                marginBottom: "4px",
                              }}
                            >
                              <span style={{ color: "#f4f4f5" }}>
                                {m.displayName}
                              </span>
                              <span style={{ color: "#fbbf24" }}>
                                {formatCompactTokens(m.totalTokens)} ({pct}%)
                              </span>
                            </div>
                            <div
                              style={{
                                height: "4px",
                                borderRadius: "999px",
                                background: "rgba(255,255,255,0.08)",
                                overflow: "hidden",
                                marginBottom: "5px",
                              }}
                            >
                              <div
                                style={{
                                  width: `${Math.max(3, pct)}%`,
                                  height: "100%",
                                  background:
                                    "linear-gradient(90deg, #8b5cf6, #f59e0b)",
                                }}
                              />
                            </div>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: "10.5px",
                                color: "#a1a1aa",
                              }}
                            >
                              <span>
                                In {formatCompactTokens(m.inputTokens)} • Cache{" "}
                                {formatCompactTokens(m.cacheReadTokens)} • Out{" "}
                                {formatCompactTokens(m.outputTokens)}
                              </span>
                              <span>{m.requests} lượt</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {usageReport.availableModels.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowAvailableModels((v) => !v)}
                        style={{
                          background: "none",
                          border: "none",
                          color: "#a1a1aa",
                          fontSize: "11px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "2px 0",
                        }}
                      >
                        {showAvailableModels ? (
                          <ChevronDown size={12} />
                        ) : (
                          <ChevronRight size={12} />
                        )}
                        <span>
                          Models khả dụng từ agy (
                          {usageReport.availableModels.length})
                        </span>
                      </button>
                      {showAvailableModels && (
                        <div
                          style={{
                            marginTop: "6px",
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "4px",
                          }}
                        >
                          {usageReport.availableModels.map((am) => (
                            <span
                              key={am.id}
                              style={{
                                fontSize: "10.5px",
                                padding: "2px 6px",
                                borderRadius: "6px",
                                background: "rgba(139, 92, 246, 0.14)",
                                border: "1px solid rgba(139, 92, 246, 0.25)",
                                color: "#ddd6fe",
                              }}
                            >
                              {am.displayName}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : activeTab === "todos" ? (
            <>
              <form className="add-todo-form" onSubmit={handleAddTodo}>
                <input
                  type="text"
                  placeholder="Thêm nhanh todo cá nhân..."
                  value={newTodo}
                  onChange={(e) => setNewTodo(e.target.value)}
                />
                <button type="submit" title="Thêm">
                  <Plus size={15} />
                </button>
              </form>

              <div className="todo-list">
                {fileGroups.length === 0 ? (
                  <div className="empty-state">
                    Chưa có file todo nào. Nhấn 🐱 để cấu hình nguồn dữ liệu trong Dashboard.
                  </div>
                ) : (
                  fileGroups.map((proj) => {
                    const isProjCollapsed = !!collapsedProjects[proj.projectName];
                    return (
                      <div key={proj.projectName} className="project-group">
                        <button
                          type="button"
                          className="project-header"
                          onClick={() => toggleProject(proj.projectName)}
                        >
                          <span className="project-header-left">
                            {isProjCollapsed ? (
                              <ChevronRight size={13} />
                            ) : (
                              <ChevronDown size={13} />
                            )}
                            <Folder size={12} />
                            <span>{proj.projectName}</span>
                          </span>
                          <span className="project-badge">{proj.pendingCount}</span>
                        </button>

                        {!isProjCollapsed && (
                          <div className="project-body">
                            {proj.files.length === 0 ? (
                              <div className="md-empty-project">
                                <span>Chưa có file .md trong thư mục này.</span>
                                <button
                                  type="button"
                                  className="md-create-btn"
                                  onClick={() => {
                                    invoke("add_todo_to_project", {
                                      sourceName: proj.projectName,
                                      text: "Việc cần làm đầu tiên",
                                    })
                                      .then(() => sendAction({ type: "refresh" }))
                                      .catch(() => {});
                                  }}
                                >
                                  + Tạo TODOS.md
                                </button>
                              </div>
                            ) : (
                              proj.files.map((doc) => (
                                <div key={doc.filePath} className="md-file-wrap">
                                  {proj.files.length > 1 && (
                                    <div className="md-file-name">{doc.fileName}</div>
                                  )}
                                  {renderMarkdownDocument(doc, (item) =>
                                    sendAction({ type: "toggle-todo", item })
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div className="chat-view">
              <div className="chat-messages">
                {(state.chatMessages ?? []).map((m) => (
                  <div key={m.id} className={`chat-msg ${m.role}`}>
                    <div className="chat-bubble">
                      {m.role === "cat" ? formatChatMessage(m.text) : m.text}
                    </div>
                  </div>
                ))}
                {state.chatLoading && (
                  <div className="chat-msg cat">
                    <div className="chat-bubble typing">{petName} đang suy nghĩ...</div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="chat-chips">
                <button
                  type="button"
                  disabled={state.chatLoading}
                  onClick={() => submitChatMessage("Còn bao nhiêu task?")}
                >
                  Còn bao nhiêu task?
                </button>
                <button
                  type="button"
                  disabled={state.chatLoading}
                  onClick={() => {
                    const customProj = fileGroups.find(
                      (g) => g.projectName.toLowerCase() !== "personal"
                    );
                    submitChatMessage(
                      customProj
                        ? `${customProj.projectName} còn mấy việc?`
                        : "Hôm nay nên làm gì trước?"
                    );
                  }}
                >
                  {fileGroups.find((g) => g.projectName.toLowerCase() !== "personal")
                    ? `${fileGroups.find((g) => g.projectName.toLowerCase() !== "personal")!.projectName}?`
                    : "Làm gì trước?"}
                </button>
              </div>

              <form className="add-todo-form chat-input-form" onSubmit={handleSendChat}>
                <input
                  type="text"
                  placeholder={`Nhắn với ${petName} (thêm, tick, hỏi task)...`}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button type="submit" title="Gửi" disabled={state.chatLoading}>
                  <Send size={14} />
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {!state.panelOpen && state.bubbleText && (
        <div
          className="speech-bubble"
          onClick={() => sendAction({ type: "close-bubble" })}
        >
          <p>{state.bubbleText}</p>
        </div>
      )}
    </div>
  );
}
