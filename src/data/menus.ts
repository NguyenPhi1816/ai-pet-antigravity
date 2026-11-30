export type PetMenuId = "todos" | "token-usage" | "none" | (string & {});

export interface PetMenuDefinition {
  id: PetMenuId;
  label: string;
  description: string;
}

export const PET_MENU_REGISTRY: PetMenuDefinition[] = [
  {
    id: "todos",
    label: "Quản lý Todos",
    description: "Theo dõi công việc từ file Markdown và nhắc nhở tiến độ",
  },
  {
    id: "token-usage",
    label: "Antigravity Token Usage",
    description: "Theo dõi mức tiêu thụ token Antigravity (sẵn sàng mở rộng)",
  },
  {
    id: "none",
    label: "Chỉ đi dạo",
    description: "Không mở menu công việc khi nhấn vào bé mèo",
  },
];

export function getPetMenuDefinition(menuId?: string): PetMenuDefinition {
  return (
    PET_MENU_REGISTRY.find((m) => m.id === menuId) ?? PET_MENU_REGISTRY[0]
  );
}
