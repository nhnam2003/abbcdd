import { Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError, PermissionError, ValidationError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  AmountVND,
  InvoiceMonth,
  aggregateRevenue,
  amountToWords,
  buildTransferContent,
  buildVietQrUrl,
  invoiceKey,
  nowISO,
  validateInvoiceInput,
  type Invoice,
  type InvoiceStatus,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";
import { ClassesService } from "../classes/classes.service";

export interface CreateInvoiceInput {
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  month: string;
  amount: number;
  discount?: number;
  paymentMethod?: string;
  status?: InvoiceStatus;
}

export interface MonthlyInvoicePick {
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  amount: number;
}

@Injectable()
export class BillingService {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly classes: ClassesService,
  ) {}

  private get db() {
    return this.firebase.db;
  }

  private fromDoc(id: string, data: Record<string, unknown>): Invoice {
    const month = data.month as string;
    return {
      id,
      orgId: data.orgId as string | undefined,
      studentId: data.studentId as string,
      studentName: data.studentName as string,
      classId: data.classId as string,
      className: data.className as string,
      month,
      monthKey: (data.monthKey as string) ?? month,
      amount: data.amount as number,
      discount: data.discount as number | undefined,
      paymentMethod: data.paymentMethod as string | undefined,
      status: data.status as InvoiceStatus,
      paidAt: data.paidAt as string | undefined,
      createdAt: data.createdAt as string | undefined,
      createdByUid: data.createdByUid as string | undefined,
      ownerChecked: data.ownerChecked as boolean | undefined,
      proofUrl: data.proofUrl as string | undefined,
      proofStatus: data.proofStatus as Invoice["proofStatus"],
      proofSubmittedAt: data.proofSubmittedAt as string | undefined,
    };
  }

  private async teacherClassIds(caller: Caller): Promise<Set<string> | null> {
    if (caller.role !== "teacher") return null;
    const classes = await this.classes.list(caller);
    return new Set(classes.map((c) => c.id));
  }

  async list(caller: Caller): Promise<Invoice[]> {
    const orgId = requireOrg(caller);
    const [snap, teacherIds] = await Promise.all([
      this.db
        .collection("invoices")
        .where("orgId", "==", orgId)
        .orderBy("monthKey", "desc")
        .get(),
      this.teacherClassIds(caller),
    ]);
    return snap.docs
      .map((d) => this.fromDoc(d.id, d.data()))
      .filter((i) => (teacherIds ? teacherIds.has(i.classId) : true));
  }

  async get(caller: Caller, id: string): Promise<Invoice> {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("invoices").doc(id).get();
    if (!snap.exists) throw new NotFoundError("Hóa đơn không tồn tại.");
    const inv = this.fromDoc(snap.id, snap.data()!);
    if (inv.orgId && inv.orgId !== orgId) throw new PermissionError();
    if (caller.role === "teacher") {
      const ids = await this.teacherClassIds(caller);
      if (ids && !ids.has(inv.classId)) throw new PermissionError();
    }
    return inv;
  }

  async byStudent(caller: Caller, studentId: string): Promise<Invoice[]> {
    const orgId = requireOrg(caller);
    const [snap, teacherIds] = await Promise.all([
      this.db
        .collection("invoices")
        .where("orgId", "==", orgId)
        .where("studentId", "==", studentId)
        .orderBy("monthKey", "desc")
        .get(),
      this.teacherClassIds(caller),
    ]);
    return snap.docs
      .map((d) => this.fromDoc(d.id, d.data()))
      .filter((i) => (teacherIds ? teacherIds.has(i.classId) : true));
  }

  async create(caller: Caller, input: CreateInvoiceInput): Promise<Invoice> {
    const orgId = requireOrg(caller);
    const { month, monthKey } = validateInvoiceInput({
      ...input,
      status: input.status ?? "pending",
    });
    const dup = await this.db
      .collection("invoices")
      .where("orgId", "==", orgId)
      .where("studentId", "==", input.studentId)
      .where("classId", "==", input.classId)
      .where("monthKey", "==", monthKey)
      .limit(1)
      .get();
    if (!dup.empty) {
      throw new ConflictError(`Đã có hóa đơn tháng ${month} cho học viên này.`);
    }
    const now = nowISO();
    const payload = {
      studentId: input.studentId,
      studentName: input.studentName,
      classId: input.classId,
      className: input.className,
      month,
      monthKey,
      amount: input.amount,
      discount: input.discount,
      paymentMethod: input.paymentMethod,
      status: input.status ?? "pending",
      ownerChecked: true,
      createdByUid: caller.uid,
      orgId,
      createdAt: now,
    };
    const ref = await this.db.collection("invoices").add(payload);
    return this.fromDoc(ref.id, payload);
  }

  async update(
    caller: Caller,
    id: string,
    patch: Partial<CreateInvoiceInput>,
  ): Promise<{ ok: true }> {
    await this.get(caller, id);
    const clean: Record<string, unknown> = { ...patch };
    delete clean.month;
    if (patch.month) {
      const m = InvoiceMonth.create(patch.month);
      clean.month = m.month;
      clean.monthKey = m.monthKey;
    }
    if (patch.amount !== undefined) clean.amount = AmountVND.create(patch.amount, "Học phí");
    if (patch.discount !== undefined && patch.discount < 0) {
      throw new ValidationError("Giảm giá không được âm.");
    }
    await this.db.collection("invoices").doc(id).update(clean);
    return { ok: true };
  }

  async updateStatus(caller: Caller, id: string, status: InvoiceStatus): Promise<{ ok: true }> {
    if (status !== "paid" && status !== "pending") throw new ValidationError("Trạng thái không hợp lệ.");
    await this.get(caller, id);
    await this.db.collection("invoices").doc(id).update({
      status,
      paidAt: status === "paid" ? nowISO() : null,
    });
    return { ok: true };
  }

  async remove(caller: Caller, id: string): Promise<{ ok: true }> {
    await this.get(caller, id);
    await this.db.collection("invoices").doc(id).delete();
    return { ok: true };
  }

  async createMonthly(
    caller: Caller,
    month: string,
    picks: MonthlyInvoicePick[],
  ): Promise<{ created: number; skipped: number }> {
    let created = 0;
    let skipped = 0;
    for (const p of picks ?? []) {
      try {
        await this.create(caller, { ...p, month, status: "pending" });
        created++;
      } catch {
        skipped++;
      }
    }
    return { created, skipped };
  }

  async logPrint(caller: Caller, invoiceId: string): Promise<{ ok: true }> {
    const orgId = requireOrg(caller);
    await this.get(caller, invoiceId);
    await this.db.collection("print_logs").add({
      orgId,
      invoiceId,
      byUid: caller.uid,
      at: nowISO(),
    });
    return { ok: true };
  }

  async receipt(caller: Caller, invoiceId: string) {
    const inv = await this.get(caller, invoiceId);
    const orgId = requireOrg(caller);
    const orgSnap = await this.db.collection("organizations").doc(orgId).get();
    const org = orgSnap.data() ?? {};
    const bankBin = (org.bankBin as string) ?? "";
    const accountNumber = (org.accountNumber as string) ?? "";
    const accountName = (org.accountName as string) ?? "";
    const content = buildTransferContent(inv.studentId, inv.monthKey);
    return {
      invoice: inv,
      amountWords: amountToWords(inv.amount),
      transferContent: content,
      qrUrl:
        bankBin && accountNumber
          ? buildVietQrUrl(bankBin, accountNumber, accountName, inv.amount, content)
          : null,
    };
  }

  async revenue(caller: Caller, classNameOf = new Map<string, string>()) {
    const orgId = requireOrg(caller);
    const [snap, classes] = await Promise.all([
      this.db.collection("invoices").where("orgId", "==", orgId).get(),
      this.classes.list(caller),
    ]);
    const invoices = snap.docs.map((d) => this.fromDoc(d.id, d.data()));
    const teacherOf = new Map(classes.map((c) => [c.id, c.teacherName || "Chưa xếp GV"]));
    const report = aggregateRevenue(invoices, (classId) => teacherOf.get(classId) ?? "");
    return {
      ...report,
      byClass: report.byClass.map((c) => ({ ...c, name: classNameOf.get(c.name) ?? c.name })),
    };
  }

  /** Dùng cho notifications sweep: tạo hóa đơn auto (ownerChecked=false). */
  async autoBillKey(studentId: string, classId: string, monthKey: string): Promise<string> {
    return invoiceKey(studentId, classId, monthKey);
  }
}
