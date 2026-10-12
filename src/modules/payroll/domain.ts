// Module payroll — DOMAIN (thuần). Lương GV từ buổi điểm danh (F1-02).
// Công thức chốt: total = sessions × hourlyRate × SESSION_HOURS + bonus − advances.

export const SESSION_HOURS = 1.5;

export type PayrollStatus = "draft" | "approved" | "paid";

export interface Payroll {
  id: string;
  orgId?: string;
  teacherId: string;
  teacherName: string;
  monthKey: string; // YYYY-MM
  sessions: number; // buổi đã chấm
  expectedSessions: number; // buổi theo lịch tuần
  missingSessions: number; // thiếu (không tính lương khống)
  hourlyRate: number;
  sessionHours: number;
  basePay: number;
  bonus: number;
  advances: number; // tạm ứng đã trừ kỳ này
  advanceIds: string[];
  total: number;
  status: PayrollStatus;
  approvedBy?: string;
  paidAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Advance {
  id: string;
  orgId?: string;
  teacherId: string;
  teacherName: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note: string;
  deducted: boolean;
  deductedIn?: string; // monthKey đã trừ
}

export function calcBasePay(sessions: number, hourlyRate: number, sessionHours = SESSION_HOURS): number {
  return Math.round(sessions * hourlyRate * sessionHours);
}

export function calcTotal(basePay: number, bonus: number, advances: number): number {
  return Math.max(0, Math.round(basePay + bonus - advances));
}

export function countWeekdayInMonth(dayOfWeek: string, monthKey: string): number {
  // Thứ 2..Chủ Nhật → JS day 1..0
  const map: Record<string, number> = {
    "Chủ Nhật": 0, "Thứ 2": 1, "Thứ 3": 2, "Thứ 4": 3,
    "Thứ 5": 4, "Thứ 6": 5, "Thứ 7": 6,
  };
  const target = map[dayOfWeek];
  if (target === undefined) return 0;
  const [y, m] = monthKey.split("-").map(Number);
  let count = 0;
  for (let d = 1; d <= 31; d++) {
    const dt = new Date(y, m - 1, d);
    if (dt.getMonth() !== m - 1) break;
    if (dt.getDay() === target) count++;
  }
  return count;
}
