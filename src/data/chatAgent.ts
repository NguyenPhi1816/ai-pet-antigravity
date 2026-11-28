import { invoke } from "@tauri-apps/api/core";

const isTauri = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type ChatAction = {
  type: "reply";
  message: string;
  refresh?: boolean;
};

export async function processPetChat(input: string): Promise<ChatAction> {
  const raw = input.trim();

  if (!isTauri()) {
    return {
      type: "reply",
      message: "Meow~ Cần chạy trong app Tauri để kết nối với agy CLI.",
    };
  }

  try {
    const agyReply = await invoke<string>("chat_with_antigravity", {
      message: raw,
    });
    return {
      type: "reply",
      message: agyReply.trim() || "Meow~ Đã xử lý xong!",
      refresh: true,
    };
  } catch (err) {
    return {
      type: "reply",
      message: `Lỗi gọi agy: ${String(err)}`,
    };
  }
}
