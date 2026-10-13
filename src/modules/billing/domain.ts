// Module billing — DOMAIN: Invoice + InvoiceMonth VO (month/monthKey chuẩn sort P0).
import { AmountVND, InvoiceMonth } from "@/shared/kernel/value-object";
import { ValidationError } from "@/shared/kernel/result";

export type InvoiceStatus = "paid" | "pending";
// F2-02: biên lai CK do HV nộp, GV duyệt tay (không VNPay).
// none: chưa nộp · submitted: chờ GV duyệt · approved: GV xác nhận (kèm status paid)
// rejected: GV từ chối, HV nộp lại đè lên.
export type ProofStatus = "none" | "submitted" | "approved" | "rejected";
export interface Invoice {
  id: string;
  orgId?: string;
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  month: string;
  monthKey: string;
  amount: number;
  discount?: number;
  paymentMethod?: string;
  status: InvoiceStatus;
  paidAt?: string;
  createdAt?: string;
  // Ai tạo bill (để GV lọc lớp mình dạy).
  createdByUid?: string;
  proofUrl?: string;
  proofStatus?: ProofStatus;
  proofSubmittedAt?: string;
}

export function validateInvoiceInput(input: Omit<Invoice, "id" | "monthKey" | "createdAt"> & { monthKey?: string }): { month: string; monthKey: string } {
  if (!input.studentId) throw new ValidationError("Thiếu học viên.");
  if (!input.classId) throw new ValidationError("Thiếu lớp.");
  AmountVND.create(input.amount, "Học phí");
  if (input.discount !== undefined && input.discount < 0) throw new ValidationError("Giảm giá không được âm.");
  const m = InvoiceMonth.create(input.month);
  return { month: m.month, monthKey: m.monthKey };
}

// Uniqueness (studentId, classId, monthKey) — dùng cho batch + Function P3-07.
export function invoiceKey(studentId: string, classId: string, monthKey: string): string {
  return `${studentId}|${classId}|${monthKey}`;
}

export function proofOf(inv: Pick<Invoice, "proofStatus">): ProofStatus {
  return inv.proofStatus ?? "none";
}

// HV chỉ được nộp khi hóa đơn còn pending và chưa có biên lai chờ duyệt.
export function canSubmitProof(inv: Pick<Invoice, "status" | "proofStatus">): boolean {
  if (inv.status !== "pending") return false;
  return proofOf(inv) === "none" || proofOf(inv) === "rejected";
}

// GV chỉ duyệt biên lai đang chờ.
export function canReviewProof(inv: Pick<Invoice, "status" | "proofStatus">): boolean {
  return inv.status === "pending" && proofOf(inv) === "submitted";
}

export function applyProofSubmit(inv: Invoice, proofUrl: string, nowISO: string): Invoice {
  if (!canSubmitProof(inv)) throw new ValidationError("Hóa đơn này không nộp được biên lai (đã đóng hoặc đang chờ duyệt).");
  if (!/^https:\/\//.test(proofUrl)) throw new ValidationError("Link biên lai không hợp lệ.");
  return { ...inv, proofUrl, proofStatus: "submitted", proofSubmittedAt: nowISO, paymentMethod: "transfer" };
}

export function applyProofReview(inv: Invoice, approve: boolean, nowISO: string): Invoice {
  if (!canReviewProof(inv)) throw new ValidationError("Không có biên lai nào đang chờ duyệt.");
  if (approve) {
    return { ...inv, proofStatus: "approved", status: "paid", paidAt: nowISO };
  }
  return { ...inv, proofStatus: "rejected" };
}
