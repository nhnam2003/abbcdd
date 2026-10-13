import { describe, it, expect } from "vitest";
import { rolesForPath } from "./role-routes";

describe("rolesForPath", () => {
  it("classes/students/members chỉ owner+admin", () => {
    expect(rolesForPath("/dashboard/classes")).toEqual(["owner", "admin"]);
    expect(rolesForPath("/dashboard/students")).toEqual(["owner", "admin"]);
    expect(rolesForPath("/dashboard/members")).toEqual(["owner", "admin"]);
  });
  it("attendance thêm teacher, billing thêm student", () => {
    expect(rolesForPath("/dashboard/attendance")).toContain("teacher");
    expect(rolesForPath("/dashboard/attendance")).not.toContain("student");
    expect(rolesForPath("/dashboard/billing")).toContain("student");
    // F2-02: GV tạo bill + duyệt biên lai lớp mình dạy.
    expect(rolesForPath("/dashboard/billing")).toContain("teacher");
  });
  it("overview/schedule/profile cho mọi role login", () => {
    for (const p of ["/dashboard", "/dashboard/schedule", "/dashboard/profile"]) {
      expect(rolesForPath(p)).toEqual(["owner", "admin", "teacher", "student"]);
    }
  });
});
