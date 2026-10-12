// Module enrollments — DOMAIN (thuần). Vòng đời HV trong lớp (F1-04):
// active (đang học) / transferred (đã chuyển đi) / on-hold (bảo lưu) / dropped (nghỉ hẳn).

export type EnrollmentStatus = "active" | "transferred" | "on-hold" | "dropped";

export interface Enrollment {
  id: string;
  orgId?: string;
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  status: EnrollmentStatus;
  from: string; // YYYY-MM-DD bắt đầu trạng thái
  to?: string; // YYYY-MM-DD kết thúc (bảo lưu)
  reason?: string;
  createdAt?: string;
  updatedAt?: string;
}

// Tháng YYYY-MM có nằm trong khoảng bảo lưu không.
export function holdCoversMonth(from: string, to: string | undefined, monthKey: string): boolean {
  if (!to) return true; // bảo lưu mở
  const [y, m] = monthKey.split("-").map(Number);
  const monthStart = `${monthKey}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const monthEnd = `${monthKey}-${String(lastDay).padStart(2, "0")}`;
  return from <= monthEnd && to >= monthStart;
}

export function validateHold(from: string, to: string): void {
  if (!from || !to) throw new Error("Bảo lưu cần từ ngày đến ngày.");
  if (from > to) throw new Error("Ngày kết thúc phải sau ngày bắt đầu.");
}
