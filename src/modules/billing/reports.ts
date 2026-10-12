// Tổng hợp doanh thu thuần cho báo cáo (F1-06). Thuần, có test.

import type { Invoice } from "./container";

export interface MonthRevenue {
  monthKey: string;
  paid: number;
  pending: number;
}

export interface SplitRevenue {
  name: string;
  paid: number;
  pending: number;
  rate: number; // % đã thu
}

export interface RevenueReport {
  months: MonthRevenue[]; // 12 tháng gần nhất, cũ → mới
  byTeacher: SplitRevenue[];
  byClass: SplitRevenue[];
  totalPaid: number;
  totalPending: number;
  rate: number;
  topDebtors: { studentName: string; pending: number }[];
}

function last12Months(today = new Date()): string[] {
  const out: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export function aggregateRevenue(
  invoices: Invoice[],
  classTeacherOf: (classId: string) => string,
  today = new Date()
): RevenueReport {
  const months = last12Months(today);
  const byMonth = new Map<string, { paid: number; pending: number }>(
    months.map((m) => [m, { paid: 0, pending: 0 }])
  );
  const byTeacher = new Map<string, { paid: number; pending: number }>();
  const byClass = new Map<string, { paid: number; pending: number }>();
  const debtors = new Map<string, number>();
  let totalPaid = 0;
  let totalPending = 0;

  for (const inv of invoices) {
    const slot = byMonth.get(inv.monthKey);
    if (slot) slot[inv.status === "paid" ? "paid" : "pending"] += inv.amount;
    if (inv.status === "paid") totalPaid += inv.amount;
    else {
      totalPending += inv.amount;
      debtors.set(inv.studentName, (debtors.get(inv.studentName) ?? 0) + inv.amount);
    }
    const teacher = classTeacherOf(inv.classId) || "Chưa xếp GV";
    const t = byTeacher.get(teacher) ?? { paid: 0, pending: 0 };
    t[inv.status === "paid" ? "paid" : "pending"] += inv.amount;
    byTeacher.set(teacher, t);
    const c = byClass.get(inv.classId) ?? { paid: 0, pending: 0 };
    c[inv.status === "paid" ? "paid" : "pending"] += inv.amount;
    byClass.set(inv.classId, c);
  }

  const toSplit = (entries: [string, { paid: number; pending: number }][], nameOf: (id: string) => string): SplitRevenue[] =>
    entries
      .map(([id, v]) => ({
        name: nameOf(id),
        paid: v.paid,
        pending: v.pending,
        rate: v.paid + v.pending > 0 ? Math.round((v.paid / (v.paid + v.pending)) * 100) : 0,
      }))
      .filter((x) => x.paid + x.pending > 0)
      .sort((a, b) => b.paid + b.pending - (a.paid + a.pending));

  return {
    months: months.map((m) => ({ monthKey: m, ...byMonth.get(m)! })),
    byTeacher: toSplit([...byTeacher.entries()], (name) => name),
    byClass: toSplit([...byClass.entries()], (id) => id),
    totalPaid,
    totalPending,
    rate: totalPaid + totalPending > 0 ? Math.round((totalPaid / (totalPaid + totalPending)) * 100) : 0,
    topDebtors: [...debtors.entries()]
      .map(([studentName, pending]) => ({ studentName, pending }))
      .sort((a, b) => b.pending - a.pending)
      .slice(0, 5),
  };
}

// ClassId → tên lớp hiển thị (resolve ở UI vì cần danh sách lớp).
export function withClassNames(
  report: RevenueReport,
  classNameOf: (classId: string) => string
): RevenueReport {
  return {
    ...report,
    byClass: report.byClass.map((c) => ({ ...c, name: classNameOf(c.name) })),
  };
}
