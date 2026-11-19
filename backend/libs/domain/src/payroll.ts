export const SESSION_HOURS = 1.5;

export type PayrollStatus = "draft" | "approved" | "paid";

export interface Payroll {
  id: string;
  orgId?: string;
  teacherId: string;
  teacherName: string;
  monthKey: string;
  sessions: number;
  expectedSessions: number;
  missingSessions: number;
  hourlyRate: number;
  sessionHours: number;
  basePay: number;
  bonus: number;
  advances: number;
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
  date: string;
  note: string;
  deducted: boolean;
  deductedIn?: string;
}

export function calcBasePay(sessions: number, hourlyRate: number, sessionHours = SESSION_HOURS): number {
  return Math.round(sessions * hourlyRate * sessionHours);
}

export function calcTotal(basePay: number, bonus: number, advances: number): number {
  return Math.max(0, Math.round(basePay + bonus - advances));
}

export function countWeekdayInMonth(dayOfWeek: string, monthKey: string): number {
  const map: Record<string, number> = {
    "Chủ Nhật": 0,
    "Thứ 2": 1,
    "Thứ 3": 2,
    "Thứ 4": 3,
    "Thứ 5": 4,
    "Thứ 6": 5,
    "Thứ 7": 6,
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
