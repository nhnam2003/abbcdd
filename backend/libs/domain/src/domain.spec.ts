import { describe, expect, it } from "vitest";
import {
  assertCapacity,
  isScheduleConflict,
  type GuitarClass,
} from "./enrollment";
import { InvoiceMonth, StudentPhone, AmountVND } from "./kernel";
import { spamBlockReason } from "./leads";
import { calcBasePay, calcTotal, countWeekdayInMonth } from "./payroll";
import { amountToWords, buildTransferContent } from "./receipt";

describe("value objects", () => {
  it("normalizes Vietnamese phone numbers", () => {
    expect(StudentPhone.create("0912 345 678").value).toBe("0912345678");
    expect(() => StudentPhone.create("12345")).toThrow();
  });

  it("normalizes invoice month", () => {
    expect(InvoiceMonth.create("9/2026").monthKey).toBe("2026-09");
    expect(InvoiceMonth.create("2026-09").month).toBe("9/2026");
  });

  it("rejects negative amounts", () => {
    expect(() => AmountVND.create(-1)).toThrow();
    expect(AmountVND.create(1500.4)).toBe(1500);
  });
});

describe("class policies", () => {
  it("detects overlapping teacher schedules", () => {
    expect(
      isScheduleConflict(
        { dayOfWeek: "Thứ 2", time: "18:00-19:30" },
        { dayOfWeek: "Thứ 2", time: "19:00-20:00" },
      ),
    ).toBe(true);
    expect(
      isScheduleConflict(
        { dayOfWeek: "Thứ 2", time: "18:00-19:00" },
        { dayOfWeek: "Thứ 3", time: "18:00-19:00" },
      ),
    ).toBe(false);
  });

  it("enforces class capacity", () => {
    const cls = { studentIds: ["a", "b"] } as Pick<GuitarClass, "studentIds">;
    expect(() => assertCapacity(cls.studentIds, 2)).not.toThrow();
    expect(() => assertCapacity([...cls.studentIds, "c"], 2)).toThrow();
  });
});

describe("lead spam guard", () => {
  const now = "2026-09-01T10:00:00.000Z";
  it("blocks an open lead from the same phone", () => {
    expect(spamBlockReason([{ status: "new", createdAt: now }], now)).toMatch(/đang chờ/);
  });
  it("allows a fresh phone", () => {
    expect(spamBlockReason([], now)).toBeNull();
  });
});

describe("payroll", () => {
  it("computes base pay and total", () => {
    expect(calcBasePay(10, 200000)).toBe(3000000);
    expect(calcTotal(3000000, 500000, 1000000)).toBe(2500000);
  });
  it("counts weekdays in month", () => {
    expect(countWeekdayInMonth("Thứ 2", "2026-09")).toBe(4);
  });
});

describe("receipt", () => {
  it("converts amount to Vietnamese words", () => {
    expect(amountToWords(1500000)).toBe("Một triệu năm trăm nghìn đồng");
  });
  it("builds ascii transfer content", () => {
    expect(buildTransferContent("student-123", "2026-09")).toBe("HP ENT123 202609");
  });
});
