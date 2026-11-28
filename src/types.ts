export interface PetSettings {
  activePetId?: string;
  name: string;
  alwaysOnTop: boolean;
  walkOnTaskbar?: boolean;
  soundEnabled?: boolean;
  soundVolume?: number;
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
  pet: PetSettings;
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
