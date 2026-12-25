/** Roles come from the existing org_members table; none are defined here. */
export type Role = "org_admin" | "inventory_manager" | "staff" | "viewer";

export type Permission =
  | "items.view"
  | "items.manage"
  | "movements.view"
  | "stock.receive"
  | "stock.issue"
  | "stock.return"
  | "stock.writeoff"
  | "stock.adjust"
  | "stock.move"
  | "requests.create"
  | "requests.view_all"
  | "requests.approve"
  | "reports.view";

const all: Permission[] = [
  "items.view", "items.manage", "movements.view", "stock.receive", "stock.issue", "stock.return",
  "stock.writeoff", "stock.adjust", "stock.move", "requests.create", "requests.view_all",
  "requests.approve", "reports.view",
];

const byRole: Record<Role, Permission[]> = {
  org_admin: all,
  inventory_manager: [
    "items.view", "movements.view", "stock.issue", "stock.return",
    "requests.create", "requests.view_all", "requests.approve", "reports.view",
  ],
  staff: ["items.view", "requests.create"],
  viewer: ["items.view", "movements.view", "requests.view_all"],
};

export const permissionsFor = (role: string): Permission[] => byRole[role as Role] ?? [];
