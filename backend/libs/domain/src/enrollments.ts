import { ValidationError } from "@app/common";

export type EnrollmentStatus = "active" | "transferred" | "on-hold" | "dropped";

export interface Enrollment {
  id: string;
  orgId?: string;
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  status: EnrollmentStatus;
  from: string;
  to?: string;
  reason?: string;
  createdAt?: string;
  updatedAt?: string;
}

export function holdCoversMonth(from: string, to: string | undefined, monthKey: string): boolean {
  if (!to) return true;
  const [y, m] = monthKey.split("-").map(Number);
  const monthStart = `${monthKey}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const monthEnd = `${monthKey}-${String(lastDay).padStart(2, "0")}`;
  return from <= monthEnd && to >= monthStart;
}

export function validateHold(from: string, to: string): void {
  if (!from || !to) throw new ValidationError("Bảo lưu cần từ ngày đến ngày.");
  if (from > to) throw new ValidationError("Ngày kết thúc phải sau ngày bắt đầu.");
}
