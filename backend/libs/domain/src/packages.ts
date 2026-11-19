import { ValidationError } from "@app/common";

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
  startDate: string;
  expiryDate: string;
  createdAt?: string;
}

export interface PackageLedgerEntry {
  id: string;
  orgId?: string;
  packageId: string;
  studentId: string;
  sheetId: string;
  date: string;
  deducted: number;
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

export function packageCovers(pkg: SessionPackage, classId: string, date: string): boolean {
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
    throw new ValidationError("Gói chỉ có 12 / 24 / 48 buổi.");
  }
  if (!(input.price >= 0)) throw new ValidationError("Giá gói không hợp lệ.");
  if (input.startDate > input.expiryDate) throw new ValidationError("Hạn dùng phải sau ngày bắt đầu.");
}
