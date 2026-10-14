// Test F2-03: planners nhắc phí / lịch / báo nghỉ (thuần, không firebase).

import { describe, expect, it } from "vitest";
import {
  addDaysISO,
  daysBetween,
  dedupKey,
  isOverdueDays,
  leaveBody,
  toISODate,
  vnDayName,
} from "./domain";
import {
  planLeaveNotifications,
  planOverdueNotifications,
  planTomorrowNotifications,
  validateNoticeInput,
  type RecipientInput,
} from "./use-cases";

const noPrefs = () => null;

describe("vnDayName", () => {
  it("map đúng thứ tiếng Việt", () => {
    // 2026-10-13 là Thứ 3.
    expect(vnDayName(new Date("2026-10-13T00:00:00"))).toBe("Thứ 3");
    expect(vnDayName(new Date("2026-10-18T00:00:00"))).toBe("Chủ Nhật");
    expect(vnDayName(new Date("2026-10-19T00:00:00"))).toBe("Thứ 2");
  });
  it("toISODate + addDaysISO qua tháng", () => {
    expect(toISODate(new Date("2026-10-13T00:00:00"))).toBe("2026-10-13");
    expect(addDaysISO("2026-10-31", 1)).toBe("2026-11-01");
  });
});

describe("isOverdueDays", () => {
  it("đủ 7 ngày mới nhắc (ranh giới 6/7/8)", () => {
    expect(isOverdueDays("2026-10-07T10:00:00", "2026-10-13")).toBe(false); // 6 ngày
    expect(isOverdueDays("2026-10-06T10:00:00", "2026-10-13")).toBe(true); // 7 ngày
    expect(isOverdueDays("2026-10-05T10:00:00", "2026-10-13")).toBe(true); // 8 ngày
  });
  it("thiếu createdAt thì không nhắc khống", () => {
    expect(isOverdueDays(undefined, "2026-10-13")).toBe(false);
  });
});

describe("planOverdueNotifications", () => {
  const invoices = [
    { id: "inv1", studentId: "s1", studentName: "An", month: "9/2026", amount: 800000, status: "pending", createdAt: "2026-10-01T00:00:00" },
    { id: "inv2", studentId: "s1", studentName: "An", month: "10/2026", amount: 800000, status: "pending", createdAt: "2026-10-10T00:00:00" },
    { id: "inv3", studentId: "s1", studentName: "An", month: "8/2026", amount: 800000, status: "paid", createdAt: "2026-08-01T00:00:00" },
  ];
  const recipients: RecipientInput[] = [
    { uid: "ph1", orgId: "org1", linkedStudentIds: ["s1"] },
    { uid: "ph2", orgId: "org1", linkedStudentIds: ["s2"] },
  ];
  it("chỉ nhắc hóa đơn pending quá hạn của đúng con", () => {
    const drafts = planOverdueNotifications(invoices, recipients, noPrefs, "2026-10-13");
    expect(drafts).toHaveLength(1);
    expect(drafts[0].uid).toBe("ph1");
    expect(drafts[0].body).toContain("An");
    expect(drafts[0].body).toContain("9/2026");
  });
  it("tắt prefs thì không nhắc", () => {
    const drafts = planOverdueNotifications(invoices, recipients, () => ({
      uid: "ph1", orgId: "org1", overdueFee: false, classTomorrow: true, teacherLeave: true, paymentProof: true, autoBill: true,
    }), "2026-10-13");
    expect(drafts).toHaveLength(0);
  });
  it("dedupKey ổn định theo invoice + người nhận", () => {
    const a = planOverdueNotifications(invoices, recipients, noPrefs, "2026-10-13");
    const b = planOverdueNotifications(invoices, recipients, noPrefs, "2026-10-14");
    expect(a[0].dedupKey).toBe(b[0].dedupKey);
    expect(a[0].dedupKey).toBe(dedupKey("overdue_fee", "inv1", "ph1"));
  });
});

describe("planTomorrowNotifications", () => {
  const classes = [
    { id: "c1", name: "Guitar T3", schedule: { dayOfWeek: "Thứ 4", time: "18:00 - 19:30" }, teacherId: "gv1", teacherName: "Thầy B", studentIds: ["s1"] },
    { id: "c2", name: "Guitar T5", schedule: { dayOfWeek: "Thứ 5", time: "18:00 - 19:30" }, teacherId: "gv2", teacherName: "Cô C", studentIds: ["s1"] },
  ];
  const recipients: RecipientInput[] = [
    { uid: "ph1", orgId: "org1", linkedStudentIds: ["s1"] },
    { uid: "gv1", orgId: "org1", linkedStudentIds: [] },
    { uid: "gv2", orgId: "org1", linkedStudentIds: [] },
  ];
  it("chỉ nhắc lớp đúng thứ ngày mai + GV dạy lớp đó", () => {
    const drafts = planTomorrowNotifications(classes, recipients, noPrefs, "Thứ 4", "2026-10-14");
    const uids = drafts.map((d) => d.uid).sort();
    expect(uids).toEqual(["gv1", "ph1"]);
    expect(drafts[0].body).toContain("18:00 - 19:30");
  });
  it("GV nhận link điểm danh, PH nhận link portal", () => {
    const drafts = planTomorrowNotifications(classes, recipients, noPrefs, "Thứ 4", "2026-10-14");
    expect(drafts.find((d) => d.uid === "gv1")?.link).toBe("/dashboard/attendance");
    expect(drafts.find((d) => d.uid === "ph1")?.link).toBe("/portal");
  });
});

describe("planLeaveNotifications", () => {
  const notice = {
    id: "n1", orgId: "org1", classId: "c1", className: "Guitar T3",
    date: "2026-10-20", makeupDate: "2026-10-22", reason: "GV đi công tác",
    byUid: "gv1", byName: "Thầy B", createdAt: "2026-10-13T00:00:00",
  };
  it("body có ngày nghỉ + ngày bù + lý do", () => {
    expect(leaveBody(notice.date, notice.reason, notice.makeupDate)).toContain("2026-10-22");
    const drafts = planLeaveNotifications(notice, ["s1"], [
      { uid: "ph1", orgId: "org1", linkedStudentIds: ["s1"] },
      { uid: "ph2", orgId: "org1", linkedStudentIds: ["s9"] },
    ]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].title).toContain("Guitar T3");
  });
});

describe("validateNoticeInput", () => {
  it("báo lỗi thiếu lớp / sai ngày / bù trước nghỉ", () => {
    expect(() => validateNoticeInput({ date: "2026-10-20" })).toThrow("Thiếu lớp");
    expect(() => validateNoticeInput({ classId: "c1", date: "20/10" })).toThrow("YYYY-MM-DD");
    expect(() => validateNoticeInput({ classId: "c1", date: "2026-10-20", makeupDate: "2026-10-18" })).toThrow("sau ngày nghỉ");
  });
  it("hợp lệ không throw", () => {
    expect(() => validateNoticeInput({ classId: "c1", date: "2026-10-20", makeupDate: "2026-10-22", reason: "ok" })).not.toThrow();
  });
});

describe("daysBetween", () => {
  it("đếm đúng số ngày", () => {
    expect(daysBetween("2026-10-06", "2026-10-13")).toBe(7);
  });
});
