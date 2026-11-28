import { CatMood, TodoItem } from "../types";

export const MOOD_DIALOGUES: Record<CatMood, string[]> = {
  walk: [
    "Meow~ Đi tuần tra Taskbar xem hôm nay có gì mới nào!",
    "Lạch bạch lạch bạch... Chân ngắn nhưng đi hơi bị nhanh đó nha!",
    "Đang đi dạo hóng gió, bạn tập trung làm việc nhé~",
    "Một bước, hai bước... còn {count} todo đang chờ bạn kìa!",
    "Áo hươu cao cổ hôm nay đẹp ghê, đi khoe khắp màn hình thôi!",
    "Meow! Nhớ uống ngụm nước trong lúc mình đi dạo nha.",
    "Đi qua đi lại kiểm tra xem bạn có lén lười không nè...",
    "Chân ngắn nhưng ý chí dài, cố lên bạn ơi!",
    "Tới mép màn hình rồi, quay đầu đi tiếp thôi~",
    "Đang tuần tra khu vực Taskbar, mọi thứ vẫn ổn áp!",
  ],
  idle: [
    "Meow... Đứng nghỉ chút cho đỡ mỏi chân ngắn nè.",
    "Chớp mắt cái~ Bạn làm xong việc nào chưa?",
    "Ngồi hóng bạn gõ phím nãy giờ luôn đó.",
    "Hiện tại còn {count} việc chưa xong, từ từ giải quyết nhé!",
    "Mắt mình vẫn đang dõi theo bạn đó... đừng lướt web nữa nha!",
    "Hít sâu thở đều, làm tiếp một chút nữa thôi nào.",
    "Meow? Nhấn vào mình để mở nhanh danh sách todos nha.",
    "Đứng chill một tí rồi mình đi dạo tiếp~",
    "Bạn ơi, chỉnh sửa thêm nguồn todos trong setting.json được luôn đó!",
    "Trông mặt mình hơi quạu vậy thôi chứ thương bạn lắm á!",
  ],
  reminding: [
    "Này bạn ơi! Còn {count} việc đang chờ: \"{firstTodo}\" nè!",
    "Vẫy tay gọi nhẹ~ Đừng quên xử lý \"{firstTodo}\" nhé!",
    "Meow meow! Việc ưu tiên ngay lúc này: \"{firstTodo}\".",
    "Nhắc khéo lần một: vẫn còn {count} todo chưa tick xong đó nha!",
    "Ê chủ nhân, mình giơ chân nhắc rồi đó: \"{firstTodo}\"!",
    "Xử lý gọn \"{firstTodo}\" rồi mình cùng nghỉ ngơi nhé!",
    "Đừng để {count} việc dồn tới cuối ngày nha bạn ơi~",
    "Ting ting! Mèo đen nhắc bạn check lại todo \"{firstTodo}\".",
    "Làm xong 1 việc nhỏ cũng là tiến bộ lớn rồi, bắt đầu từ \"{firstTodo}\" đi!",
    "Mình ngồi đây vẫy tay cổ vũ bạn hoàn thành \"{firstTodo}\" nè!",
  ],
  sleeping: [
    "Zzz... Hết việc rồi, ngủ một giấc ngon lành thôi...",
    "Khò khò... Áo ấm quá, ngủ chút nha bạn...",
    "Mọi todo đều xong hết rồi, giấc ngủ thật bình yên~",
    "Zzz... Mơ thấy cá hộp và pate...",
    "Cuộn tròn lại ngủ đây, có việc gì mới nhớ gọi mình nha.",
    "Ngủ ngoan trên Taskbar... Zzz...",
    "Hôm nay bạn làm việc năng suất lắm, mình ngủ thưởng nè!",
    "Zzz... Đừng gọi dậy nếu chưa có todo mới nha~",
    "Thở đều đều... ấm áp quá đi mất...",
    "Ngủ nạp pin chút rồi mai lại đi tuần tra tiếp~",
  ],
  happy: [
    "Yeay! Xong thêm 1 việc rồi, đỉnh quá bạn ơi! 🎉",
    "Meow~! Quá xuất sắc, thưởng cho bạn một tràng pháo tay!",
    "Tuyệt vời! Còn {count} việc nữa thôi, thẳng tiến nào!",
    "Nhảy ăn mừng thôi! Bạn làm việc siêu nhanh luôn!",
    "Đỉnh của chóp! Tick xanh nhìn thích mắt quá đi~",
    "Một bước gần hơn tới lúc được nghỉ ngơi rồi đó!",
    "Meow vui quá trời! Cứ đà này là xong sớm hết ngay!",
    "Hoàn hảo! Năng suất hôm nay 10/10 luôn!",
    "Tự hào về bạn ghê, làm tốt lắm!",
    "Ting! Lại thêm một todo bay màu thành công!",
  ],
  "sit-enter": ["Meow~ Để mình ngồi xuống nghe bạn dặn nè!"],
  "sit-loop": ["Đang chờ bạn thao tác đó~"],
  "sit-exit": ["Xong rồi ha, mình đi dạo tiếp đây!"],
  dragging: [
    "Á á á! Thả mình xuống coi chủ nhân ơi!",
    "Đừng nắm gáy mình nữa mà, chóng mặt quá!",
    "Meowwww! Chân ngắn không chạm đất rồi nè!",
    "Ê ê đừng quăng mình đi xa quá nha!",
    "Huhu đặt xuống Taskbar lại giùm đi~",
    "Bay lơ lửng kiểu Antigravity luôn rồi nè...",
    "Thả ra đi để mình còn đi nhắc todos cho bạn chứ!",
    "Á! Mình không phải quả bóng đâu nha!",
    "Vùng vẫy vùng vẫy... cho tiếp đất êm ái chút đi!",
    "Nhẹ tay thôi chủ nhân ơi, áo hươu cao cổ nhăn hết rồi!",
  ],
};

export function pickDialogue(
  mood: CatMood,
  todos: TodoItem[],
  lastLine?: string | null
): string {
  const pending = todos.filter((t) => !t.completed);
  const count = pending.length;
  const firstTodo = pending[0]?.text ?? "uống nước thư giãn";

  const pool =
    mood === "reminding" && count === 0
      ? MOOD_DIALOGUES.idle
      : MOOD_DIALOGUES[mood];

  const candidates = pool.filter((line) => line !== lastLine);
  const chosen =
    candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];

  return chosen
    .replace(/\{count\}/g, String(count))
    .replace(/\{firstTodo\}/g, firstTodo);
}
