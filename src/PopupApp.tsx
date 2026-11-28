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
import { AppSettings, TodoFileDocument, TodoItem } from "./types";

export interface ChatMessageItem {
  id: string;
  role: "user" | "cat";
  text: string;
}

export interface PopupStatePayload {
  bubbleText: string | null;
  chatMessages?: ChatMessageItem[];
  chatLoading?: boolean;
  panelOpen: boolean;
  todos: TodoItem[];
  todoFiles?: TodoFileDocument[];
  settings: AppSettings | null;
  loading: boolean;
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
  const [newTodo, setNewTodo] = useState("");
  const [chatInput, setChatInput] = useState("");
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
    emit("popup-action", action).catch(() => {});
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

  const petName = state.settings?.pet.name?.trim() || "Mochi";

  return (
    <div
      className="pet-root"
      style={{ justifyContent: "flex-end", paddingBottom: "4px" }}
    >
      {state.panelOpen && (
        <div className="todo-panel">
          <div className="panel-header">
            <div className="panel-tabs">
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
            </div>
            <div className="panel-actions">
              <button
                className="icon-btn"
                onClick={() => sendAction({ type: "refresh" })}
                title="Làm mới danh sách"
              >
                <RefreshCw size={14} className={state.loading ? "spin" : ""} />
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

          {activeTab === "todos" ? (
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
                  onClick={() => submitChatMessage("2b-carelink còn mấy việc?")}
                >
                  2b-carelink?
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
