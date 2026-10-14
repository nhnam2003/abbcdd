import { describe, it, expect } from "vitest";
import {
  normalizeRole,
  hasRole,
  requireRole,
  canActAsParent,
  canManageOrg,
  canTakeAttendance,
  toVietnameseAuthError,
  type UserProfile,
} from "./domain";

const admin: UserProfile = { uid: "1", email: "a@x.com", displayName: "A", role: "admin" };
const teacher: UserProfile = { ...admin, role: "teacher" };
const owner: UserProfile = { ...admin, role: "owner" };

describe("normalizeRole", () => {
  it("giữ 5 role hợp lệ, lạ → student", () => {
    expect(normalizeRole("owner")).toBe("owner");
    expect(normalizeRole("superadmin")).toBe("superadmin");
    expect(normalizeRole("root")).toBe("student");
  });
});

describe("role helpers", () => {
  it("hasRole/requireRole", () => {
    expect(hasRole(admin, ["admin"])).toBe(true);
    expect(hasRole(teacher, ["admin"])).toBe(false);
    expect(hasRole(null, ["admin"])).toBe(false);
    expect(() => requireRole(teacher, ["admin"])).toThrow();
  });
  it("owner tương đương admin, teacher được điểm danh", () => {
    expect(hasRole(owner, ["owner", "admin"])).toBe(true);
    expect(canManageOrg("owner")).toBe(true);
    expect(canManageOrg("teacher")).toBe(false);
    expect(canTakeAttendance("teacher")).toBe(true);
    expect(canTakeAttendance("student")).toBe(false);
  });
});

describe("canActAsParent", () => {
  it("PH luôn được; HV thường không; HV có cờ thì được", () => {
    expect(canActAsParent({ role: "parent" })).toBe(true);
    expect(canActAsParent({ role: "student" })).toBe(false);
    expect(canActAsParent({ role: "student", canSelfPay: true })).toBe(true);
    expect(canActAsParent({ role: "teacher", canSelfPay: true })).toBe(false);
    expect(canActAsParent(null)).toBe(false);
  });
});

describe("toVietnameseAuthError", () => {
  it("map mã Firebase phổ biến", () => {
    expect(toVietnameseAuthError("auth/invalid-credential")).toContain("không đúng");
    expect(toVietnameseAuthError("auth/too-many-requests")).toContain("tạm khóa");
    expect(toVietnameseAuthError("permission-denied")).toContain("không có quyền");
    expect(toVietnameseAuthError("firestore/unavailable")).toContain("Mất kết nối");
  });
  it("mã lạ → thông báo chung", () => {
    expect(toVietnameseAuthError("weird")).toContain("thử lại");
    expect(toVietnameseAuthError(undefined)).toContain("thử lại");
  });
});
