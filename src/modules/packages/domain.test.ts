import { describe, it, expect } from "vitest";
import {
  remainingSessions,
  packageStatus,
  packageCovers,
  validatePackageInput,
  type SessionPackage,
} from "./domain";

const pkg = (over: Partial<SessionPackage> = {}): SessionPackage => ({
  id: "pkg-1",
  studentId: "std-1",
  studentName: "A",
  totalSessions: 12,
  usedSessions: 3,
  price: 8000000,
  startDate: "2026-09-01",
  expiryDate: "2026-12-01",
  ...over,
});

describe("packageStatus", () => {
  it("còn buổi + còn hạn → active", () => {
    expect(packageStatus(pkg(), "2026-10-01")).toBe("active");
    expect(remainingSessions(pkg())).toBe(9);
  });
  it("dùng hết → depleted (kể cả còn hạn)", () => {
    expect(packageStatus(pkg({ usedSessions: 12 }), "2026-10-01")).toBe("depleted");
    expect(remainingSessions(pkg({ usedSessions: 20 }))).toBe(0);
  });
  it("quá hạn → expired", () => {
    expect(packageStatus(pkg(), "2026-12-02")).toBe("expired");
  });
});

describe("packageCovers", () => {
  it("ràng lớp thì đúng lớp + trong hạn mới tính", () => {
    const p = pkg({ classId: "class-1" });
    expect(packageCovers(p, "class-1", "2026-10-01")).toBe(true);
    expect(packageCovers(p, "class-2", "2026-10-01")).toBe(false);
    expect(packageCovers(p, "class-1", "2026-08-01")).toBe(false);
  });
  it("không ràng lớp thì lớp nào cũng tính", () => {
    expect(packageCovers(pkg({ classId: undefined }), "class-9", "2026-10-01")).toBe(true);
  });
});

describe("validatePackageInput", () => {
  it("chỉ 12/24/48 buổi, giá và hạn hợp lệ", () => {
    expect(() =>
      validatePackageInput({ totalSessions: 12, price: 1000, startDate: "2026-09-01", expiryDate: "2026-12-01" })
    ).not.toThrow();
    expect(() =>
      validatePackageInput({ totalSessions: 10, price: 1000, startDate: "2026-09-01", expiryDate: "2026-12-01" })
    ).toThrow();
    expect(() =>
      validatePackageInput({ totalSessions: 12, price: 1000, startDate: "2026-12-02", expiryDate: "2026-12-01" })
    ).toThrow();
  });
});
