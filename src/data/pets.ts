import walkWebp from "../assets/mochi/walk.webp";
import idleWebp from "../assets/mochi/idle.webp";
import remindWebp from "../assets/mochi/remind.webp";
import sleepWebp from "../assets/mochi/sleep.webp";
import happyWebp from "../assets/mochi/happy.webp";
import dragWebp from "../assets/mochi/drag.webp";
import sitEnterWebp from "../assets/mochi/sit-enter.webp";
import sitLoopWebp from "../assets/mochi/sit-loop.webp";
import sitExitWebp from "../assets/mochi/sit-exit.webp";
import chaneoWalkWebp from "../assets/chaneo/walk.webp";
import chaneoIdleWebp from "../assets/chaneo/idle.webp";
import chaneoRemindWebp from "../assets/chaneo/remind.webp";
import chaneoSleepWebp from "../assets/chaneo/sleep.webp";
import chaneoHappyWebp from "../assets/chaneo/happy.webp";
import chaneoDragWebp from "../assets/chaneo/drag.webp";
import chaneoSitEnterWebp from "../assets/chaneo/sit-enter.webp";
import chaneoSitLoopWebp from "../assets/chaneo/sit-loop.webp";
import chaneoSitExitWebp from "../assets/chaneo/sit-exit.webp";
import { CatMood, PetMenuId, PetProfileConfig } from "../types";

export interface PetProfile {
  id: string;
  defaultName: string;
  defaultMenu: PetMenuId;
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
    defaultMenu: "todos",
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
  {
    id: "chaneo",
    defaultName: "Chà Neo",
    defaultMenu: "token-usage",
    description: "Mèo mướp vàng nâu năng động",
    preview: chaneoIdleWebp,
    animations: {
      walk: chaneoWalkWebp,
      idle: chaneoIdleWebp,
      reminding: chaneoRemindWebp,
      sleeping: chaneoSleepWebp,
      happy: chaneoHappyWebp,
      dragging: chaneoDragWebp,
      "sit-enter": chaneoSitEnterWebp,
      "sit-loop": chaneoSitLoopWebp,
      "sit-exit": chaneoSitExitWebp,
    },
  },
];

export function getPetProfile(petId?: string): PetProfile {
  return PET_REGISTRY.find((p) => p.id === petId) ?? PET_REGISTRY[0];
}

export function getResolvedPetConfig(
  pets: PetProfileConfig[] | undefined,
  petId: string
): PetProfileConfig {
  const profile = getPetProfile(petId);
  const saved = pets?.find((p) => p.id === profile.id);
  return {
    id: profile.id,
    name: saved?.name?.trim() || profile.defaultName,
    menuId: saved?.menuId || profile.defaultMenu,
    enabled: saved?.enabled ?? true,
  };
}
