import { describe, it, expect } from "vitest";
import { calcBasePay, calcTotal, countWeekdayInMonth, SESSION_HOURS } from "./domain";

describe("payroll formula", () => {
  it("8 buổi × 200k × 1.5h", () => {
    expect(SESSION_HOURS).toBe(1.5);
    expect(calcBasePay(8, 200000)).toBe(2400000);
    expect(calcBasePay(0, 200000)).toBe(0);
  });
  it("total = base + thưởng − ứng, không âm", () => {
    expect(calcTotal(2400000, 500000, 1000000)).toBe(1900000);
    expect(calcTotal(100000, 0, 500000)).toBe(0);
  });
  it("đếm thứ trong tháng", () => {
    // 8/2026: Thứ 7 có 5 ngày (1,8,15,22,29)
    expect(countWeekdayInMonth("Thứ 7", "2026-08")).toBe(5);
    expect(countWeekdayInMonth("Ngày lễ", "2026-08")).toBe(0);
  });
});
