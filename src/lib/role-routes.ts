// Map route dashboard → roles được phép (P0-01, mở rộng M0: owner ~ admin).
// Pure map, không import firebase/react. Layout + ProtectedRoute dùng chung.
// Nguồn bảng phân quyền: docs/01-chuc-nang-hien-co.md.

import type { UserRole } from "@/modules/identity/domain";

export type AllowedRoles = UserRole[] | undefined;

const ALL_DASHBOARD: UserRole[] = ["owner", "admin", "teacher", "student"];

export function rolesForPath(path: string, role?: UserRole): AllowedRoles {
  // Parent dùng portal riêng, chặn toàn bộ dashboard.
  if (role === "parent") return [];
  if (path.startsWith("/dashboard/classes")) return ["owner", "admin"];
  if (path.startsWith("/dashboard/students")) return ["owner", "admin"];
  if (path.startsWith("/dashboard/teachers")) return ["owner", "admin"];
  if (path.startsWith("/dashboard/payroll")) return ["owner", "admin"];
  if (path.startsWith("/dashboard/reports")) return ["owner", "admin"];
  if (path.startsWith("/dashboard/leads")) return ["owner", "admin"];
  if (path.startsWith("/dashboard/settings")) return ["owner", "admin"];
  if (path.startsWith("/dashboard/members")) return ["owner", "admin"];
  if (path.startsWith("/dashboard/attendance")) return ["owner", "admin", "teacher"];
  if (path.startsWith("/dashboard/billing")) return ["owner", "admin", "teacher", "student"];
  if (path.startsWith("/dashboard/schedule")) return ALL_DASHBOARD;
  if (path.startsWith("/dashboard/profile")) return ALL_DASHBOARD;
  if (path.startsWith("/dashboard/notifications")) return ALL_DASHBOARD;
  if (path.startsWith("/dashboard/my-students")) return ["owner", "admin", "teacher"];
  if (path.startsWith("/dashboard/notices")) return ["owner", "admin", "teacher"];
  // /dashboard (overview) + fallback: mọi role đã login (trừ superadmin — có khu riêng).
  return ALL_DASHBOARD;
}
