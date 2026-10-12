// Module packages — DOMAIN (thuần). Gói buổi trừ dần theo điểm danh (F1-03).
// Quy tắc chốt: present/absent trừ 1, excused không trừ. Hết buổi/hết hạn → chặn.

export type PackageStatus = "active" | "depleted" | "expired";

export interface SessionPackage {
  id: string;
  orgId?: string;
  studentId: string;
  studentName: string;
  classId?: string;
  totalSessions: number;
  usedSessions: number;
  price: number;
  startDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  createdAt?: string;
}

export interface PackageLedgerEntry {
  id: string;
  orgId?: string;
  packageId: string;
  studentId: string;
  sheetId: string;
  date: string;
  deducted: number; // 0 | 1
  reason: string;
}

export function remainingSessions(pkg: SessionPackage): number {
  return Math.max(0, pkg.totalSessions - pkg.usedSessions);
}

export function packageStatus(pkg: SessionPackage, todayStr?: string): PackageStatus {
  const today = todayStr ?? new Date().toISOString().split("T")[0];
  if (pkg.usedSessions >= pkg.totalSessions) return "depleted";
  if (today > pkg.expiryDate) return "expired";
  return "active";
}

// Gói áp dụng cho buổi này không: cùng HV + (không ràng lớp hoặc đúng lớp) + còn hạn dùng.
export function packageCovers(
  pkg: SessionPackage,
  classId: string,
  date: string
): boolean {
  if (pkg.classId && pkg.classId !== classId) return false;
  return date >= pkg.startDate && date <= pkg.expiryDate;
}

export function validatePackageInput(input: {
  totalSessions: number;
  price: number;
  startDate: string;
  expiryDate: string;
}): void {
  if (![12, 24, 48].includes(input.totalSessions)) {
    throw new Error("Gói chỉ có 12 / 24 / 48 buổi.");
  }
  if (!(input.price >= 0)) throw new Error("Giá gói không hợp lệ.");
  if (input.startDate > input.expiryDate) {
    throw new Error("Hạn dùng phải sau ngày bắt đầu.");
  }
}
