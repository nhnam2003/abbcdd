// Test F2-02: nộp/duyệt biên lai CK (thuần, không firebase).

import { describe, expect, it } from "vitest";
import {
  applyProofReview,
  applyProofSubmit,
  canReviewProof,
  canSubmitProof,
  invoiceKey,
  isEffective,
  monthLabel,
  planAutoBills,
  type Invoice,
} from "./domain";

function inv(patch: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv1", studentId: "s1", studentName: "An", classId: "c1", className: "Guitar T3",
    month: "10/2026", monthKey: "2026-10", amount: 800000, status: "pending", ...patch,
  };
}

describe("canSubmitProof", () => {
  it("pending + chưa nộp thì được nộp", () => {
    expect(canSubmitProof(inv())).toBe(true);
  });
  it("đã đóng thì không nộp", () => {
    expect(canSubmitProof(inv({ status: "paid" }))).toBe(false);
  });
  it("đang chờ duyệt thì không nộp đè", () => {
    expect(canSubmitProof(inv({ proofStatus: "submitted" }))).toBe(false);
  });
  it("bị từ chối thì được nộp lại", () => {
    expect(canSubmitProof(inv({ proofStatus: "rejected" }))).toBe(true);
  });
});

describe("applyProofSubmit", () => {
  it("gán proofUrl + submitted + transfer", () => {
    const out = applyProofSubmit(inv(), "https://x.supabase.co/p.jpg", "2026-10-13T00:00:00");
    expect(out.proofStatus).toBe("submitted");
    expect(out.paymentMethod).toBe("transfer");
    expect(out.proofSubmittedAt).toBe("2026-10-13T00:00:00");
  });
  it("link lạ bị chặn", () => {
    expect(() => applyProofSubmit(inv(), "ftp://x/p.jpg", "2026-10-13T00:00:00")).toThrow("không hợp lệ");
  });
  it("hóa đơn đã đóng nộp là lỗi", () => {
    expect(() => applyProofSubmit(inv({ status: "paid" }), "https://x/p.jpg", "2026-10-13T00:00:00")).toThrow();
  });
});

describe("applyProofReview", () => {
  it("duyệt → paid + approved + paidAt", () => {
    const out = applyProofReview(inv({ proofStatus: "submitted" }), true, "2026-10-13T01:00:00");
    expect(out.status).toBe("paid");
    expect(out.proofStatus).toBe("approved");
    expect(out.paidAt).toBe("2026-10-13T01:00:00");
  });
  it("từ chối → rejected, vẫn pending để nộp lại", () => {
    const out = applyProofReview(inv({ proofStatus: "submitted" }), false, "2026-10-13T01:00:00");
    expect(out.proofStatus).toBe("rejected");
    expect(out.status).toBe("pending");
    expect(canReviewProof(out)).toBe(false);
  });
  it("không có biên lai chờ thì lỗi", () => {
    expect(() => applyProofReview(inv(), true, "2026-10-13T01:00:00")).toThrow("chờ duyệt");
  });
});

describe("planAutoBills", () => {
  const classes = [
    { id: "c1", name: "Guitar T2", studentIds: ["s1", "s2", "s3"], tuitionRate: 800000, active: true },
    { id: "c2", name: "Lớp nghỉ", studentIds: ["s1"], tuitionRate: 500000, active: false },
  ];
  const names = new Map([["s1", "An"], ["s2", "Bình"]]);
  it("bỏ lớp nghỉ, gói buổi, bảo lưu, trùng", () => {
    const existing = new Set([invoiceKey("s1", "c1", "2026-11")]);
    const r = planAutoBills(
      classes,
      (id) => names.get(id) ?? null,
      "2026-11",
      existing,
      (sid) => sid === "s2", // s2 gói buổi
      (sid) => sid === "s3" // s3 bảo lưu
    );
    expect(r.picks).toHaveLength(0);
    expect(r.skippedDup).toBe(1);
    expect(r.skippedPackaged).toBe(1);
    expect(r.skippedHeld).toBe(1);
  });
  it("tạo đủ bill + tên fallback", () => {
    const r = planAutoBills(classes.slice(0, 1), () => null, "2026-11", new Set(), () => false, () => false);
    expect(r.picks).toHaveLength(3);
    expect(r.picks[0].studentName).toBe("Học viên");
    expect(r.picks[0].amount).toBe(800000);
  });
  it("monthLabel + isEffective", () => {
    expect(monthLabel("2026-11")).toBe("11/2026");
    expect(isEffective(inv({}))).toBe(true);
    expect(isEffective(inv({ ownerChecked: false }))).toBe(false);
  });
});
