// Module payroll — PORTS + INFRA + CONTAINER gộp gọn (pattern billing/teachers).
// Chấm công từ sheets, ứng lương, duyệt/chi. Chỉ chủ/admin (teacher không thấy lương).

import { collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, query, where } from "firebase/firestore";
import { getFirebaseDb, isFirebaseConfigured } from "@/lib/firebase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import { PermissionError } from "@/shared/kernel/result";
import { nowISO } from "@/shared/kernel/value-object";
import { AmountVND } from "@/shared/kernel/value-object";
import { ValidationError } from "@/shared/kernel/result";
import {
  SESSION_HOURS, calcBasePay, calcTotal, countWeekdayInMonth,
  type Payroll, type Advance, type PayrollStatus,
} from "./domain";
import { getTeacherRepo } from "@/modules/teachers/container";
import { getClassRepo } from "@/modules/enrollment/container";
import { getSheetRepo } from "@/modules/attendance/container";

export interface IPayrollRepository {
  listByMonth(monthKey: string): Promise<Payroll[]>;
  get(teacherId: string, monthKey: string): Promise<Payroll | null>;
  save(p: Payroll): Promise<void>;
}

export interface IAdvanceRepository {
  listUndeducted(teacherId: string): Promise<Advance[]>;
  listByTeacher(teacherId: string): Promise<Advance[]>;
  create(input: Omit<Advance, "id" | "deducted">): Promise<Advance>;
  markDeducted(ids: string[], monthKey: string): Promise<void>;
  delete(id: string): Promise<void>;
}

function db() {
  const d = getFirebaseDb();
  if (!d) throw new Error("Chưa cấu hình Firebase.");
  return d;
}

function pFromDoc(id: string, data: Record<string, unknown>): Payroll {
  return {
    id, orgId: data.orgId as string | undefined,
    teacherId: data.teacherId as string, teacherName: data.teacherName as string,
    monthKey: data.monthKey as string, sessions: (data.sessions as number) ?? 0,
    expectedSessions: (data.expectedSessions as number) ?? 0,
    missingSessions: (data.missingSessions as number) ?? 0,
    hourlyRate: (data.hourlyRate as number) ?? 0,
    sessionHours: (data.sessionHours as number) ?? SESSION_HOURS,
    basePay: (data.basePay as number) ?? 0, bonus: (data.bonus as number) ?? 0,
    advances: (data.advances as number) ?? 0,
    advanceIds: (data.advanceIds as string[]) ?? [],
    total: (data.total as number) ?? 0, status: (data.status as PayrollStatus) ?? "draft",
    approvedBy: data.approvedBy as string | undefined,
    paidAt: data.paidAt as string | undefined,
    createdAt: data.createdAt as string | undefined,
    updatedAt: data.updatedAt as string | undefined,
  };
}

function aFromDoc(id: string, data: Record<string, unknown>): Advance {
  return {
    id, orgId: data.orgId as string | undefined,
    teacherId: data.teacherId as string, teacherName: data.teacherName as string,
    amount: data.amount as number, date: data.date as string,
    note: (data.note as string) ?? "", deducted: (data.deducted as boolean) ?? false,
    deductedIn: data.deductedIn as string | undefined,
  };
}

function payrollId(teacherId: string, monthKey: string): string {
  return `${teacherId}_${monthKey}`;
}

class FirestorePayrollRepo implements IPayrollRepository {
  async listByMonth(monthKey: string): Promise<Payroll[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const snap = await getDocs(
      query(collection(db(), "payrolls"), where("orgId", "==", org), where("monthKey", "==", monthKey))
    );
    return snap.docs.map((d) => pFromDoc(d.id, d.data()));
  }
  async get(teacherId: string, monthKey: string): Promise<Payroll | null> {
    const s = await getDoc(doc(db(), "payrolls", payrollId(teacherId, monthKey)));
    if (!s.exists()) return null;
    const p = pFromDoc(s.id, s.data());
    const org = identityGetOrgId();
    if (p.orgId !== undefined && p.orgId !== org) return null;
    return p;
  }
  async save(p: Payroll): Promise<void> {
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const existing = await this.get(p.teacherId, p.monthKey);
    if (existing && existing.orgId !== undefined && existing.orgId !== org) throw new PermissionError();
    if (existing && existing.status === "paid") throw new ValidationError("Bảng lương đã chi, không sửa được.");
    await setDoc(doc(db(), "payrolls", payrollId(p.teacherId, p.monthKey)), { ...p, orgId: org, updatedAt: nowISO() }, { merge: true });
  }
}

class FirestoreAdvanceRepo implements IAdvanceRepository {
  async listUndeducted(teacherId: string): Promise<Advance[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const snap = await getDocs(
      query(
        collection(db(), "advances"),
        where("orgId", "==", org),
        where("teacherId", "==", teacherId),
        where("deducted", "==", false)
      )
    );
    return snap.docs.map((d) => aFromDoc(d.id, d.data()));
  }
  async listByTeacher(teacherId: string): Promise<Advance[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const snap = await getDocs(
      query(collection(db(), "advances"), where("orgId", "==", org), where("teacherId", "==", teacherId))
    );
    return snap.docs.map((d) => aFromDoc(d.id, d.data()));
  }
  async create(input: Omit<Advance, "id" | "deducted">): Promise<Advance> {
    AmountVND.create(input.amount, "Tiền ứng");
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const ref = await addDoc(collection(db(), "advances"), { ...input, orgId: org, deducted: false });
    return { ...input, orgId: org, id: ref.id, deducted: false };
  }
  async markDeducted(ids: string[], monthKey: string): Promise<void> {
    await Promise.all(
      ids.map((id) => updateDoc(doc(db(), "advances", id), { deducted: true, deductedIn: monthKey }))
    );
  }
  async delete(id: string): Promise<void> {
    await deleteDoc(doc(db(), "advances", id));
  }
}

const P_KEY = "may_guitar_payrolls";
const A_KEY = "may_guitar_advances";
function readLocal<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as T[];
  } catch {
    return [];
  }
}
function writeLocal(key: string, v: unknown[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

class LocalPayrollRepo implements IPayrollRepository {
  async listByMonth(monthKey: string): Promise<Payroll[]> {
    return readLocal<Payroll>(P_KEY).filter((p) => p.monthKey === monthKey);
  }
  async get(teacherId: string, monthKey: string): Promise<Payroll | null> {
    return readLocal<Payroll>(P_KEY).find((p) => p.teacherId === teacherId && p.monthKey === monthKey) ?? null;
  }
  async save(p: Payroll): Promise<void> {
    const all = readLocal<Payroll>(P_KEY);
    const i = all.findIndex((x) => x.teacherId === p.teacherId && x.monthKey === p.monthKey);
    const row = { ...p, id: payrollId(p.teacherId, p.monthKey) };
    if (i >= 0) all[i] = row;
    else all.push(row);
    writeLocal(P_KEY, all);
  }
}

class LocalAdvanceRepo implements IAdvanceRepository {
  async listUndeducted(teacherId: string): Promise<Advance[]> {
    return readLocal<Advance>(A_KEY).filter((a) => a.teacherId === teacherId && !a.deducted);
  }
  async listByTeacher(teacherId: string): Promise<Advance[]> {
    return readLocal<Advance>(A_KEY).filter((a) => a.teacherId === teacherId);
  }
  async create(input: Omit<Advance, "id" | "deducted">): Promise<Advance> {
    const created = { ...input, id: `adv-${Date.now()}`, deducted: false };
    writeLocal(A_KEY, [created, ...readLocal<Advance>(A_KEY)]);
    return created;
  }
  async markDeducted(ids: string[], monthKey: string): Promise<void> {
    writeLocal(
      A_KEY,
      readLocal<Advance>(A_KEY).map((a) => (ids.includes(a.id) ? { ...a, deducted: true, deductedIn: monthKey } : a))
    );
  }
  async delete(id: string): Promise<void> {
    writeLocal(A_KEY, readLocal<Advance>(A_KEY).filter((a) => a.id !== id));
  }
}

function isCloudEnabled(): boolean {
  return isFirebaseConfigured() && getFirebaseDb() !== null;
}

let payrollRepo: IPayrollRepository | null = null;
let advanceRepo: IAdvanceRepository | null = null;

export function getPayrollRepo(): IPayrollRepository {
  if (payrollRepo) return payrollRepo;
  payrollRepo = isCloudEnabled() ? new FirestorePayrollRepo() : new LocalPayrollRepo();
  return payrollRepo;
}

export function getAdvanceRepo(): IAdvanceRepository {
  if (advanceRepo) return advanceRepo;
  advanceRepo = isCloudEnabled() ? new FirestoreAdvanceRepo() : new LocalAdvanceRepo();
  return advanceRepo;
}

// Tính lương tháng cho mọi GV đang hợp tác: đếm buổi từ sheets lớp GV dạy.
export interface PayrollRow extends Payroll {
  teacherActive: boolean;
}

export async function computeMonthPayroll(monthKey: string): Promise<PayrollRow[]> {
  const [teachers, classes] = await Promise.all([
    getTeacherRepo().list(),
    getClassRepo().list(),
  ]);
  const sheetRepo = getSheetRepo();
  const payrollRepo = getPayrollRepo();
  const advanceRepo = getAdvanceRepo();
  const saved = await payrollRepo.listByMonth(monthKey);
  const savedByTeacher = new Map(saved.map((p) => [p.teacherId, p]));

  const rows: PayrollRow[] = [];
  for (const t of teachers.filter((x) => x.active)) {
    const myClasses = classes.filter(
      (c) =>
        c.active &&
        (c.teacherId === t.id ||
          (t.userId && c.teacherId === t.userId) ||
          c.teacherName.trim().toLowerCase() === t.name.trim().toLowerCase())
    );
    let sessions = 0;
    let expected = 0;
    for (const c of myClasses) {
      const sheets = await sheetRepo.listByClassMonth(c.id, monthKey).catch(() => []);
      sessions += sheets.length;
      expected += countWeekdayInMonth(c.schedule.dayOfWeek, monthKey);
    }
    const missing = Math.max(0, expected - sessions);
    const undeducted = await advanceRepo.listUndeducted(t.id).catch(() => []);
    const advSum = undeducted.reduce((s, a) => s + a.amount, 0);
    const basePay = calcBasePay(sessions, t.contract.hourlyRate);
    const prev = savedByTeacher.get(t.id);
    // Bảng đã duyệt/chi thì khóa số, chỉ refresh số buổi để đối chiếu.
    if (prev && prev.status !== "draft") {
      rows.push({ ...prev, sessions, expectedSessions: expected, missingSessions: missing, teacherActive: true });
      continue;
    }
    const bonus = prev?.bonus ?? 0;
    rows.push({
      id: payrollId(t.id, monthKey),
      orgId: t.orgId,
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
      advanceIds: undeducted.map((a) => a.id),
      total: calcTotal(basePay, bonus, advSum),
      status: prev?.status ?? "draft",
      teacherActive: true,
    });
  }
  return rows;
}

export async function savePayrollBonus(teacherId: string, monthKey: string, bonus: number): Promise<void> {
  if (bonus < 0) throw new ValidationError("Thưởng không được âm.");
  const rows = await computeMonthPayroll(monthKey);
  const row = rows.find((r) => r.teacherId === teacherId);
  if (!row) throw new ValidationError("Không tìm thấy giáo viên.");
  if (row.status !== "draft") throw new ValidationError("Bảng đã duyệt/chi, không sửa được.");
  await getPayrollRepo().save({ ...row, bonus, total: calcTotal(row.basePay, bonus, row.advances) });
}

export async function approvePayroll(teacherId: string, monthKey: string, approverUid: string): Promise<void> {
  const rows = await computeMonthPayroll(monthKey);
  const row = rows.find((r) => r.teacherId === teacherId);
  if (!row) throw new ValidationError("Không tìm thấy giáo viên.");
  if (row.status !== "draft") throw new ValidationError("Chỉ duyệt bảng nháp.");
  await getPayrollRepo().save({ ...row, status: "approved", approvedBy: approverUid });
}

export async function payPayroll(teacherId: string, monthKey: string): Promise<void> {
  const rows = await computeMonthPayroll(monthKey);
  const row = rows.find((r) => r.teacherId === teacherId);
  if (!row) throw new ValidationError("Không tìm thấy giáo viên.");
  if (row.status !== "approved") throw new ValidationError("Phải duyệt trước khi chi.");
  await getAdvanceRepo().markDeducted(row.advanceIds, monthKey);
  await getPayrollRepo().save({ ...row, status: "paid", paidAt: new Date().toISOString() });
}

export function unlockPayroll(teacherId: string, monthKey: string): Promise<void> {
  return getPayrollRepo()
    .get(teacherId, monthKey)
    .then((p) => {
      if (!p) throw new ValidationError("Chưa có bảng lương.");
      // Mở khóa về nháp để sửa (có log ở F3-04 sau).
      return getPayrollRepo().save({ ...p, status: "draft", paidAt: undefined });
    });
}

export type { Payroll, Advance, PayrollStatus };
