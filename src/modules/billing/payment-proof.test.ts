// Test F2-02: nộp/duyệt biên lai CK (thuần, không firebase).

import { describe, expect, it } from "vitest";
import {
  applyProofReview,
  applyProofSubmit,
  canReviewProof,
  canSubmitProof,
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
