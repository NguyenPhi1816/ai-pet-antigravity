export type PetMenuId = "todos" | "token-usage" | "none" | (string & {});

export interface GeneralPetSettings {
  alwaysOnTop: boolean;
  walkOnTaskbar: boolean;
  soundEnabled: boolean;
  soundVolume: number;
}

export interface PetProfileConfig {
  id: string;
  name: string;
  menuId: PetMenuId;
  enabled: boolean;
}

export interface StartupSettings {
  autoStartWithWindows: boolean;
}

export interface ReminderSettings {
  intervalMinutes: number;
}

export interface TodoSource {
  name: string;
  path: string;
  enabled: boolean;
}

export interface AppSettings {
  general: GeneralPetSettings;
  pets: PetProfileConfig[];
  startup: StartupSettings;
  reminder: ReminderSettings;
  todoSources: TodoSource[];
}

export interface TodoItem {
  id: string;
  sourceName: string;
  filePath: string;
  lineNumber: number;
  text: string;
  completed: boolean;
  level: number;
  parentId?: string | null;
}

export interface TodoFileDocument {
  sourceName: string;
  filePath: string;
  fileName: string;
  content: string;
}

export type CatMood =
  | "idle"
  | "walk"
  | "reminding"
  | "happy"
  | "sleeping"
  | "dragging"
  | "sit-enter"
  | "sit-loop"
  | "sit-exit";

export interface WorkAreaInfo {
  x: number;
  y: number;
  width: number;
  height: number;
  windowWidth: number;
  windowHeight: number;
}

export interface AvailableModelInfo {
  id: string;
  displayName: string;
}

export interface QuotaEntry {
  group: string;
  windowLabel: string;
  remainingPercent: number;
  resetAt: string;
}

export interface ModelUsageSummary {
  modelId: string;
  displayName: string;
  requests: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  totalTokens: number;
  lastUsedAt?: string | null;
}

export interface TokenUsageReport {
  totalRequests: number;
  totalInputTokens: number;
  totalCacheReadTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  todayTokens: number;
  todayRequests: number;
  conversationCount: number;
  models: ModelUsageSummary[];
  availableModels: AvailableModelInfo[];
  scannedAtMs: number;
}
