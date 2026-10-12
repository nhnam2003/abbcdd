import { describe, it, expect } from "vitest";
import { aggregateRevenue } from "./reports";
import type { Invoice } from "./container";

const inv = (over: Partial<Invoice> = {}): Invoice => ({
  id: `inv-${Math.random()}`,
  studentId: "std-1",
  studentName: "Nguyễn Minh Đức",
  classId: "class-1",
  className: "A1",
  month: "8/2026",
  monthKey: "2026-08",
  amount: 800000,
  status: "paid",
  ...over,
});

const teacherOf = (classId: string) => (classId === "class-1" ? "Thầy Tiến" : "Cô Phương");

describe("aggregateRevenue", () => {
  it("tổng + % khớp billing", () => {
    const r = aggregateRevenue(
      [
        inv({ monthKey: "2026-08", amount: 800000, status: "paid" }),
        inv({ monthKey: "2026-08", amount: 800000, status: "pending", studentName: "B" }),
      ],
      teacherOf,
      new Date(2026, 7, 15)
    );
    expect(r.totalPaid).toBe(800000);
    expect(r.totalPending).toBe(800000);
    expect(r.rate).toBe(50);
    const aug = r.months.find((m) => m.monthKey === "2026-08")!;
    expect(aug.paid).toBe(800000);
    expect(aug.pending).toBe(800000);
  });
  it("gộp theo GV + top nợ", () => {
    const r = aggregateRevenue(
      [
        inv({ classId: "class-1", amount: 800000, status: "paid" }),
        inv({ classId: "class-2", amount: 1200000, status: "pending", studentName: "B" }),
      ],
      teacherOf,
      new Date(2026, 7, 15)
    );
    expect(r.byTeacher.find((t) => t.name === "Thầy Tiến")?.paid).toBe(800000);
    expect(r.byTeacher.find((t) => t.name === "Cô Phương")?.pending).toBe(1200000);
    expect(r.topDebtors[0]).toEqual({ studentName: "B", pending: 1200000 });
  });
  it("tháng ngoài 12 tháng không vào biểu đồ nhưng vẫn vào tổng", () => {
    const r = aggregateRevenue(
      [inv({ monthKey: "2020-01", amount: 100000, status: "paid" })],
      teacherOf,
      new Date(2026, 7, 15)
    );
    expect(r.totalPaid).toBe(100000);
    expect(r.months.every((m) => m.paid === 0)).toBe(true);
  });
});
