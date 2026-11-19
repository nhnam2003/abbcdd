// Test F2-04: lead domain thuần — validate, chuyển trạng thái, chống spam, conversion.

import { describe, expect, it } from "vitest";
import {
  assertTransition,
  canTransition,
  conversionStats,
  isOpenStatus,
  levelFromCourse,
  monthKeyFromDate,
  spamBlockReason,
  type Lead,
} from "./domain";
import { validateLeadInput } from "./use-cases";

describe("validateLeadInput", () => {
  it("hợp lệ: trim + chuẩn hóa SĐT", () => {
    const r = validateLeadInput({
      name: "  Nguyễn Văn A  ",
      phone: "0912 345.678",
      course: "Cơ bản (Đệm hát)",
      note: "Muốn học buổi tối",
    });
    expect(r.name).toBe("Nguyễn Văn A");
    expect(r.phone).toBe("0912345678");
    expect(r.course).toBe("Cơ bản (Đệm hát)");
    expect(r.note).toBe("Muốn học buổi tối");
  });
  it("báo lỗi thiếu tên / SĐT sai / khóa lạ / note dài", () => {
    expect(() => validateLeadInput({ phone: "0912345678", course: "Cơ bản (Đệm hát)" })).toThrow("họ và tên");
    expect(() => validateLeadInput({ name: "A", phone: "123", course: "Cơ bản (Đệm hát)" })).toThrow("Số điện thoại");
    expect(() => validateLeadInput({ name: "A", phone: "0912345678", course: "Python" })).toThrow("khóa học");
    expect(() =>
      validateLeadInput({ name: "A", phone: "0912345678", course: "Cơ bản (Đệm hát)", note: "x".repeat(501) })
    ).toThrow("Ghi chú quá dài");
  });
  it("note optional bỏ trống", () => {
    const r = validateLeadInput({ name: "A", phone: "0912345678", course: "Cổ điển (Classic)" });
    expect(r.note).toBeUndefined();
  });
});

describe("chuyển trạng thái", () => {
  it("mới liên hệ được mọi đích mở, không quay lại terminal", () => {
    expect(canTransition("new", "contacted")).toBe(true);
    expect(canTransition("new", "won")).toBe(true);
    expect(canTransition("contacted", "new")).toBe(false);
    expect(canTransition("won", "lost")).toBe(false);
    expect(canTransition("lost", "won")).toBe(false);
  });
  it("assertTransition bỏ qua same-state, chặn hop cấm", () => {
    expect(() => assertTransition("new", "new")).not.toThrow();
    expect(() => assertTransition("trial", "contacted")).toThrow("Không thể chuyển");
  });
  it("isOpenStatus: won/lost đóng", () => {
    expect(isOpenStatus("new")).toBe(true);
    expect(isOpenStatus("trial")).toBe(true);
    expect(isOpenStatus("won")).toBe(false);
    expect(isOpenStatus("lost")).toBe(false);
  });
});

describe("spamBlockReason", () => {
  const now = "2026-10-20T10:00:00";
  it("lead đang mở → chặn ngay (lần gửi thứ 2)", () => {
    const reason = spamBlockReason([{ status: "new", createdAt: "2026-10-20T09:59:00" }], now);
    expect(reason).toContain("đang chờ liên hệ");
  });
  it("≥2 lead trong 24h kể cả đã chốt/mất → chặn", () => {
    const reason = spamBlockReason(
      [
        { status: "lost", createdAt: "2026-10-19T10:00:00" },
        { status: "won", createdAt: "2026-10-20T08:00:00" },
      ],
      now
    );
    expect(reason).toContain("24 giờ");
  });
  it("1 lead cũ ngoài 24h + terminal → cho qua", () => {
    expect(
      spamBlockReason([{ status: "lost", createdAt: "2026-10-10T10:00:00" }], now)
    ).toBeNull();
  });
  it("chưa từng đăng ký → null", () => {
    expect(spamBlockReason([], now)).toBeNull();
  });
});

describe("conversionStats", () => {
  const leads: Lead[] = [
    mkLead("l1", "2026-10", "won"),
    mkLead("l2", "2026-10", "new"),
    mkLead("l3", "2026-10", "lost"),
    mkLead("l4", "2026-09", "won"),
  ];
  it("đúng tháng: 3 lead, 1 won, rate 33%", () => {
    const s = conversionStats(leads, "2026-10");
    expect(s).toEqual({ total: 3, won: 1, rate: 33 });
  });
  it("tháng trống rate 0", () => {
    expect(conversionStats(leads, "2026-08")).toEqual({ total: 0, won: 0, rate: 0 });
  });
  it("monthKeyFromDate cắt YYYY-MM", () => {
    expect(monthKeyFromDate("2026-10-20T10:00:00")).toBe("2026-10");
  });
});

describe("levelFromCourse", () => {
  it("map đúng, thiếu mặc định cơ bản", () => {
    expect(levelFromCourse("Nâng cao (Fingerstyle)")).toBe("Nâng cao (Fingerstyle)");
    expect(levelFromCourse("gì đó")).toBe("Cơ bản (Đệm hát)");
  });
});

function mkLead(id: string, createdMonth: string, status: Lead["status"]): Lead {
  return {
    id,
    orgId: "org1",
    name: "HV " + id,
    phone: "0912345678",
    course: "Cơ bản (Đệm hát)",
    status,
    source: "landing",
    createdMonth,
    createdAt: `${createdMonth}-01T00:00:00`,
    updatedAt: `${createdMonth}-01T00:00:00`,
  };
}
