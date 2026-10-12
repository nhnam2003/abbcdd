import { describe, it, expect } from "vitest";
import {
  StudentPhone,
  Email,
  AmountVND,
  InvoiceMonth,
  monthKeyFromDate,
  sheetId,
} from "./value-object";
import { ValidationError } from "./result";

describe("StudentPhone", () => {
  it("chấp nhận SĐT VN hợp lệ", () => {
    expect(StudentPhone.create("0912345678").value).toBe("0912345678");
  });
  it("chuẩn hóa khoảng trắng/chấm/gạch", () => {
    expect(StudentPhone.create("0912 345 678").value).toBe("0912345678");
    expect(StudentPhone.create("0912.345.678").value).toBe("0912345678");
  });
  it("từ chối SĐT sai", () => {
    expect(() => StudentPhone.create("123")).toThrow(ValidationError);
    expect(() => StudentPhone.create("0212345678")).toThrow(ValidationError);
    expect(() => StudentPhone.create("")).toThrow(ValidationError);
  });
});

describe("Email", () => {
  it("bỏ trống được (optional)", () => {
    expect(Email.createOptional("")).toBe("");
    expect(Email.createOptional(undefined)).toBe("");
  });
  it("lowercase + trim", () => {
    expect(Email.createOptional("  ABC@Gmail.com ")).toBe("abc@gmail.com");
  });
  it("từ chối sai format", () => {
    expect(() => Email.createOptional("abc@")).toThrow(ValidationError);
    expect(() => Email.createOptional("a@b")).toThrow(ValidationError);
  });
});

describe("AmountVND", () => {
  it("chặn âm, cho phép 0 (học thử)", () => {
    expect(() => AmountVND.create(-1)).toThrow(ValidationError);
    expect(AmountVND.create(0)).toBe(0);
    expect(AmountVND.create(800000)).toBe(800000);
  });
  it("chặn quá lớn + không phải số", () => {
    expect(() => AmountVND.create(999_999_999)).toThrow(ValidationError);
    expect(() => AmountVND.create(NaN)).toThrow(ValidationError);
  });
});

describe("InvoiceMonth", () => {
  it("parse M/YYYY ra monthKey sortable", () => {
    const m = InvoiceMonth.create("8/2026");
    expect(m.monthKey).toBe("2026-08");
    expect(InvoiceMonth.create("12/2026").monthKey).toBe("2026-12");
  });
  it("sort đúng 1 < 7 < 8 < 12", () => {
    const keys = ["8/2026", "1/2026", "12/2026", "7/2026"].map((x) => InvoiceMonth.create(x).monthKey);
    expect([...keys].sort()).toEqual(["2026-01", "2026-07", "2026-08", "2026-12"]);
  });
  it("từ chối sai format", () => {
    expect(() => InvoiceMonth.create("2026")).toThrow(ValidationError);
    expect(() => InvoiceMonth.create("13/202")).toThrow(ValidationError);
  });
});

describe("monthKeyFromDate + sheetId", () => {
  it("cắt YYYY-MM từ ngày", () => {
    expect(monthKeyFromDate("2026-08-03")).toBe("2026-08");
  });
  it("sheetId = classId_date", () => {
    expect(sheetId("class-1", "2026-08-03")).toBe("class-1_2026-08-03");
    expect(() => sheetId("class-1", "03/08/2026")).toThrow(ValidationError);
  });
});
