import { ValidationError } from "@app/common";
import { AmountVND, InvoiceMonth } from "./kernel";

export type InvoiceStatus = "paid" | "pending";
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
  createdByUid?: string;
  ownerChecked?: boolean;
  proofUrl?: string;
  proofStatus?: ProofStatus;
  proofSubmittedAt?: string;
}

export function validateInvoiceInput(
  input: Omit<Invoice, "id" | "monthKey" | "createdAt"> & { monthKey?: string },
): { month: string; monthKey: string } {
  if (!input.studentId) throw new ValidationError("Thiếu học viên.");
  if (!input.classId) throw new ValidationError("Thiếu lớp.");
  AmountVND.create(input.amount, "Học phí");
  if (input.discount !== undefined && input.discount < 0) {
    throw new ValidationError("Giảm giá không được âm.");
  }
  const m = InvoiceMonth.create(input.month);
  return { month: m.month, monthKey: m.monthKey };
}

export function invoiceKey(studentId: string, classId: string, monthKey: string): string {
  return `${studentId}|${classId}|${monthKey}`;
}

export function proofOf(inv: Pick<Invoice, "proofStatus">): ProofStatus {
  return inv.proofStatus ?? "none";
}

export function isEffective(inv: Pick<Invoice, "ownerChecked">): boolean {
  return inv.ownerChecked !== false;
}

export function canSubmitProof(inv: Pick<Invoice, "status" | "proofStatus">): boolean {
  if (inv.status !== "pending") return false;
  return proofOf(inv) === "none" || proofOf(inv) === "rejected";
}

export function canReviewProof(inv: Pick<Invoice, "status" | "proofStatus">): boolean {
  return inv.status === "pending" && proofOf(inv) === "submitted";
}

export function applyProofSubmit(inv: Invoice, proofUrl: string, nowISO: string): Invoice {
  if (!canSubmitProof(inv)) {
    throw new ValidationError("Hóa đơn này không nộp được biên lai (đã đóng hoặc đang chờ duyệt).");
  }
  if (!/^https:\/\//.test(proofUrl)) throw new ValidationError("Link biên lai không hợp lệ.");
  return { ...inv, proofUrl, proofStatus: "submitted", proofSubmittedAt: nowISO, paymentMethod: "transfer" };
}

export function applyProofReview(inv: Invoice, approve: boolean, nowISO: string): Invoice {
  if (!canReviewProof(inv)) throw new ValidationError("Không có biên lai nào đang chờ duyệt.");
  if (approve) return { ...inv, proofStatus: "approved", status: "paid", paidAt: nowISO };
  return { ...inv, proofStatus: "rejected" };
}

export interface AutoBillClass {
  id: string;
  name: string;
  studentIds: string[];
  tuitionRate: number;
  active: boolean;
}

export interface AutoBillPick {
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  amount: number;
}

export function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  return `${Number(m)}/${y}`;
}

export function planAutoBills(
  classes: AutoBillClass[],
  studentNameOf: (id: string) => string | null,
  monthKey: string,
  existingKeys: Set<string>,
  isPackaged: (studentId: string, classId: string) => boolean,
  isHeld: (studentId: string, classId: string) => boolean,
): { picks: AutoBillPick[]; skippedPackaged: number; skippedHeld: number; skippedDup: number } {
  const picks: AutoBillPick[] = [];
  let skippedPackaged = 0;
  let skippedHeld = 0;
  let skippedDup = 0;
  for (const c of classes) {
    if (!c.active) continue;
    for (const sid of c.studentIds) {
      if (existingKeys.has(invoiceKey(sid, c.id, monthKey))) {
        skippedDup++;
        continue;
      }
      if (isPackaged(sid, c.id)) {
        skippedPackaged++;
        continue;
      }
      if (isHeld(sid, c.id)) {
        skippedHeld++;
        continue;
      }
      picks.push({
        studentId: sid,
        studentName: studentNameOf(sid) ?? "Học viên",
        classId: c.id,
        className: c.name,
        amount: c.tuitionRate,
      });
    }
  }
  return { picks, skippedPackaged, skippedHeld, skippedDup };
}
