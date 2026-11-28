import walkWebp from "../assets/walk.webp";
import idleWebp from "../assets/idle.webp";
import remindWebp from "../assets/remind.webp";
import sleepWebp from "../assets/sleep.webp";
import happyWebp from "../assets/happy.webp";
import dragWebp from "../assets/drag.webp";
import sitEnterWebp from "../assets/sit-enter.webp";
import sitLoopWebp from "../assets/sit-loop.webp";
import sitExitWebp from "../assets/sit-exit.webp";
import { CatMood } from "../types";

export interface PetProfile {
  id: string;
  defaultName: string;
  description: string;
  preview: string;
  animations: Record<CatMood, string>;
}

/**
 * Danh sách các bé mèo có sẵn.
 * Sau này chỉ cần thêm bộ .webp (walk, idle, remind, sleep, happy, drag, sit-*)
 * và khai báo thêm 1 object vào mảng PET_REGISTRY bên dưới.
 */
export const PET_REGISTRY: PetProfile[] = [
  {
    id: "mochi",
    defaultName: "Mochi",
    description: "Mèo đen chân ngắn mặc áo hươu cao cổ",
    preview: idleWebp,
    animations: {
      walk: walkWebp,
      idle: idleWebp,
      reminding: remindWebp,
      sleeping: sleepWebp,
      happy: happyWebp,
      dragging: dragWebp,
      "sit-enter": sitEnterWebp,
      "sit-loop": sitLoopWebp,
      "sit-exit": sitExitWebp,
    },
  },
];

export function getPetProfile(petId?: string): PetProfile {
  return PET_REGISTRY.find((p) => p.id === petId) ?? PET_REGISTRY[0];
}
