import { Injectable } from "@nestjs/common";
import { NotFoundError, ValidationError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  AmountVND,
  SESSION_HOURS,
  calcBasePay,
  calcTotal,
  countWeekdayInMonth,
  nowISO,
  type Advance,
  type GuitarClass,
  type Payroll,
  type Teacher,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";

export interface CreateAdvanceInput {
  teacherId: string;
  teacherName: string;
  amount: number;
  date: string;
  note: string;
}

export interface PayrollRow extends Payroll {
  teacherActive: boolean;
}

@Injectable()
export class PayrollService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  private payrollId(teacherId: string, monthKey: string): string {
    return `${teacherId}_${monthKey}`;
  }

  private pFromDoc(id: string, data: Record<string, unknown>): Payroll {
    return {
      id,
      orgId: data.orgId as string | undefined,
      teacherId: data.teacherId as string,
      teacherName: data.teacherName as string,
      monthKey: data.monthKey as string,
      sessions: (data.sessions as number) ?? 0,
      expectedSessions: (data.expectedSessions as number) ?? 0,
      missingSessions: (data.missingSessions as number) ?? 0,
      hourlyRate: (data.hourlyRate as number) ?? 0,
      sessionHours: (data.sessionHours as number) ?? SESSION_HOURS,
      basePay: (data.basePay as number) ?? 0,
      bonus: (data.bonus as number) ?? 0,
      advances: (data.advances as number) ?? 0,
      advanceIds: (data.advanceIds as string[]) ?? [],
      total: (data.total as number) ?? 0,
      status: (data.status as Payroll["status"]) ?? "draft",
      approvedBy: data.approvedBy as string | undefined,
      paidAt: data.paidAt as string | undefined,
      createdAt: data.createdAt as string | undefined,
      updatedAt: data.updatedAt as string | undefined,
    };
  }

  private aFromDoc(id: string, data: Record<string, unknown>): Advance {
    return {
      id,
      orgId: data.orgId as string | undefined,
      teacherId: data.teacherId as string,
      teacherName: data.teacherName as string,
      amount: data.amount as number,
      date: data.date as string,
      note: (data.note as string) ?? "",
      deducted: (data.deducted as boolean) ?? false,
      deductedIn: data.deductedIn as string | undefined,
    };
  }

  private async loadSaved(orgId: string, monthKey: string): Promise<Payroll[]> {
    const snap = await this.db
      .collection("payrolls")
      .where("orgId", "==", orgId)
      .where("monthKey", "==", monthKey)
      .get();
    return snap.docs.map((d) => this.pFromDoc(d.id, d.data()));
  }

  async compute(caller: Caller, monthKey: string): Promise<PayrollRow[]> {
    const orgId = requireOrg(caller);
    if (!/^\d{4}-\d{2}$/.test(monthKey ?? "")) throw new ValidationError("Tháng phải dạng YYYY-MM.");
    const [teachersSnap, classesSnap, saved, advancesSnap] = await Promise.all([
      this.db.collection("teachers").where("orgId", "==", orgId).get(),
      this.db.collection("classes").where("orgId", "==", orgId).get(),
      this.loadSaved(orgId, monthKey),
      this.db
        .collection("advances")
        .where("orgId", "==", orgId)
        .where("deducted", "==", false)
        .get(),
    ]);
    const teachers = teachersSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Teacher, "id">),
    }));
    const classes = classesSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<GuitarClass, "id">),
    }));
    const savedByTeacher = new Map(saved.map((p) => [p.teacherId, p]));
    const advances = advancesSnap.docs.map((d) => this.aFromDoc(d.id, d.data()));

    const rows: PayrollRow[] = [];
    for (const t of teachers.filter((x) => x.active)) {
      const myClasses = classes.filter(
        (c) =>
          (c.active as boolean) &&
          (c.teacherId === t.id ||
            (t.userId && c.teacherId === t.userId) ||
            String(c.teacherName ?? "")
              .trim()
              .toLowerCase() === t.name.trim().toLowerCase()),
      );
      let sessions = 0;
      let expected = 0;
      for (const c of myClasses) {
        const sheetSnap = await this.db
          .collection("attendance_sheets")
          .where("orgId", "==", orgId)
          .where("classId", "==", c.id)
          .where("monthKey", "==", monthKey)
          .get();
        sessions += sheetSnap.size;
        const schedule = (c.schedule as { dayOfWeek: string }) ?? { dayOfWeek: "" };
        expected += countWeekdayInMonth(schedule.dayOfWeek, monthKey);
      }
      const missing = Math.max(0, expected - sessions);
      const mine = advances.filter((a) => a.teacherId === t.id || a.teacherId === t.name);
      const advSum = mine.reduce((s, a) => s + a.amount, 0);
      const basePay = calcBasePay(sessions, t.contract.hourlyRate);
      const prev = savedByTeacher.get(t.id);
      if (prev && prev.status !== "draft") {
        rows.push({ ...prev, sessions, expectedSessions: expected, missingSessions: missing, teacherActive: true });
        continue;
      }
      const bonus = prev?.bonus ?? 0;
      rows.push({
        id: this.payrollId(t.id, monthKey),
        orgId,
        teacherId: t.id,
        teacherName: t.name,
        monthKey,
        sessions,
        expectedSessions: expected,
        missingSessions: missing,
        hourlyRate: t.contract.hourlyRate,
        sessionHours: SESSION_HOURS,
        basePay,
        bonus,
        advances: advSum,
        advanceIds: mine.map((a) => a.id),
        total: calcTotal(basePay, bonus, advSum),
        status: prev?.status ?? "draft",
        teacherActive: true,
      });
    }
    return rows;
  }

  private async save(row: Payroll): Promise<void> {
    if (!row.orgId) throw new ValidationError("Thiếu tổ chức.");
    await this.db
      .collection("payrolls")
      .doc(this.payrollId(row.teacherId, row.monthKey))
      .set({ ...row, updatedAt: nowISO() }, { merge: true });
  }

  private async rowOf(caller: Caller, teacherId: string, monthKey: string): Promise<PayrollRow> {
    const rows = await this.compute(caller, monthKey);
    const row = rows.find((r) => r.teacherId === teacherId);
    if (!row) throw new NotFoundError("Không tìm thấy giáo viên.");
    return row;
  }

  async setBonus(caller: Caller, teacherId: string, monthKey: string, bonus: number) {
    if (!(bonus >= 0)) throw new ValidationError("Thưởng không được âm.");
    const row = await this.rowOf(caller, teacherId, monthKey);
    if (row.status !== "draft") throw new ValidationError("Bảng đã duyệt/chi, không sửa được.");
    await this.save({ ...row, bonus, total: calcTotal(row.basePay, bonus, row.advances) });
    return { ok: true, total: calcTotal(row.basePay, bonus, row.advances) };
  }

  async approve(caller: Caller, teacherId: string, monthKey: string) {
    const row = await this.rowOf(caller, teacherId, monthKey);
    if (row.status !== "draft") throw new ValidationError("Chỉ duyệt bảng nháp.");
    await this.save({ ...row, status: "approved", approvedBy: caller.uid });
    return { ok: true };
  }

  async pay(caller: Caller, teacherId: string, monthKey: string) {
    const row = await this.rowOf(caller, teacherId, monthKey);
    if (row.status !== "approved") throw new ValidationError("Phải duyệt trước khi chi.");
    const batch = this.db.batch();
    for (const id of row.advanceIds) {
      batch.update(this.db.collection("advances").doc(id), { deducted: true, deductedIn: monthKey });
    }
    batch.set(
      this.db.collection("payrolls").doc(this.payrollId(teacherId, monthKey)),
      { ...row, status: "paid", paidAt: nowISO(), updatedAt: nowISO() },
      { merge: true },
    );
    await batch.commit();
    return { ok: true };
  }

  async unlock(caller: Caller, teacherId: string, monthKey: string) {
    const orgId = requireOrg(caller);
    const ref = this.db.collection("payrolls").doc(this.payrollId(teacherId, monthKey));
    const snap = await ref.get();
    if (!snap.exists) throw new NotFoundError("Chưa có bảng lương.");
    const p = this.pFromDoc(snap.id, snap.data()!);
    if (p.orgId && p.orgId !== orgId) throw new NotFoundError("Chưa có bảng lương.");
    await ref.update({ status: "draft", paidAt: null, updatedAt: nowISO() });
    return { ok: true };
  }

  async listAdvances(caller: Caller, teacherId?: string): Promise<Advance[]> {
    const orgId = requireOrg(caller);
    let query = this.db.collection("advances").where("orgId", "==", orgId);
    if (teacherId) query = query.where("teacherId", "==", teacherId);
    const snap = await query.get();
    return snap.docs.map((d) => this.aFromDoc(d.id, d.data()));
  }

  async createAdvance(caller: Caller, input: CreateAdvanceInput): Promise<Advance> {
    const orgId = requireOrg(caller);
    AmountVND.create(input.amount, "Tiền ứng");
    if (!input.teacherId || !input.teacherName) throw new ValidationError("Thiếu giáo viên.");
    const payload = { ...input, orgId, deducted: false };
    const ref = await this.db.collection("advances").add(payload);
    return this.aFromDoc(ref.id, payload);
  }

  async deleteAdvance(caller: Caller, id: string): Promise<{ ok: true }> {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("advances").doc(id).get();
    if (!snap.exists) throw new NotFoundError("Không tìm thấy khoản ứng.");
    const a = this.aFromDoc(snap.id, snap.data()!);
    if (a.orgId && a.orgId !== orgId) throw new NotFoundError("Không tìm thấy khoản ứng.");
    await snap.ref.delete();
    return { ok: true };
  }
}
