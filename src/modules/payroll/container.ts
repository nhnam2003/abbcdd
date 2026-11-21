// Module payroll — PORTS + INFRA + CONTAINER gộp gọn (pattern billing/teachers).
// Chấm công từ sheets, ứng lương, duyệt/chi. Chỉ chủ/admin (teacher không thấy lương).

import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase-client";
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

function sb() {
  const c = getSupabaseClient();
  if (!c) throw new Error("Chưa cấu hình Supabase.");
  return c;
}

function pFromDoc(data: Record<string, unknown>): Payroll {
  return {
    id: data.id as string, orgId: data.org_id as string | undefined,
    teacherId: data.teacher_id as string, teacherName: data.teacher_name as string,
    monthKey: data.month_key as string, sessions: (data.sessions as number) ?? 0,
    expectedSessions: (data.expected_sessions as number) ?? 0,
    missingSessions: (data.missing_sessions as number) ?? 0,
    hourlyRate: Number(data.hourly_rate ?? 0),
    sessionHours: Number(data.session_hours ?? SESSION_HOURS),
    basePay: Number(data.base_pay ?? 0), bonus: Number(data.bonus ?? 0),
    advances: Number(data.advances ?? 0),
    advanceIds: (data.advance_ids as string[]) ?? [],
    total: Number(data.total ?? 0), status: (data.status as PayrollStatus) ?? "draft",
    approvedBy: (data.approved_by as string | null) ?? undefined,
    paidAt: (data.paid_at as string | null) ?? undefined,
    createdAt: data.created_at as string | undefined,
    updatedAt: data.updated_at as string | undefined,
  };
}

function aFromDoc(data: Record<string, unknown>): Advance {
  return {
    id: data.id as string, orgId: data.org_id as string | undefined,
    teacherId: data.teacher_id as string, teacherName: data.teacher_name as string,
    amount: Number(data.amount ?? 0), date: data.date as string,
    note: (data.note as string) ?? "", deducted: (data.deducted as boolean) ?? false,
    deductedIn: (data.deducted_in as string | null) ?? undefined,
  };
}

function payrollId(teacherId: string, monthKey: string): string {
  return `${teacherId}_${monthKey}`;
}

class SupabasePayrollRepo implements IPayrollRepository {
  async listByMonth(monthKey: string): Promise<Payroll[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("payrolls").select("*").eq("org_id", org).eq("month_key", monthKey);
    if (error) throw error;
    return (data ?? []).map((r) => pFromDoc(r as Record<string, unknown>));
  }
  async get(teacherId: string, monthKey: string): Promise<Payroll | null> {
    const org = identityGetOrgId();
    if (!org) return null;
    const { data, error } = await sb().from("payrolls").select("*").eq("org_id", org).eq("teacher_id", teacherId).eq("month_key", monthKey).maybeSingle();
    if (error) throw error;
    return data ? pFromDoc(data as Record<string, unknown>) : null;
  }
  async save(p: Payroll): Promise<void> {
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const existing = await this.get(p.teacherId, p.monthKey);
    if (existing && existing.status === "paid") throw new ValidationError("Bảng lương đã chi, không sửa được.");
    const row = {
      org_id: org, teacher_id: p.teacherId, teacher_name: p.teacherName, month_key: p.monthKey,
      sessions: p.sessions, expected_sessions: p.expectedSessions, missing_sessions: p.missingSessions,
      hourly_rate: p.hourlyRate, session_hours: p.sessionHours, base_pay: p.basePay,
      bonus: p.bonus, advances: p.advances, advance_ids: p.advanceIds, total: p.total,
      status: p.status, approved_by: p.approvedBy ?? null, paid_at: p.paidAt ?? null,
      updated_at: nowISO(),
    };
    const { error } = await sb().from("payrolls").upsert(row, { onConflict: "teacher_id,month_key" });
    if (error) throw error;
  }
}

class SupabaseAdvanceRepo implements IAdvanceRepository {
  async listUndeducted(teacherId: string): Promise<Advance[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("advances").select("*").eq("org_id", org).eq("teacher_id", teacherId).eq("deducted", false);
    if (error) throw error;
    return (data ?? []).map((r) => aFromDoc(r as Record<string, unknown>));
  }
  async listByTeacher(teacherId: string): Promise<Advance[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("advances").select("*").eq("org_id", org).eq("teacher_id", teacherId);
    if (error) throw error;
    return (data ?? []).map((r) => aFromDoc(r as Record<string, unknown>));
  }
  async create(input: Omit<Advance, "id" | "deducted">): Promise<Advance> {
    AmountVND.create(input.amount, "Tiền ứng");
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const { data, error } = await sb().from("advances").insert({
      org_id: org, teacher_id: input.teacherId, teacher_name: input.teacherName,
      amount: input.amount, date: input.date, note: input.note, deducted: false,
    }).select("*").single();
    if (error) throw error;
    return aFromDoc(data as Record<string, unknown>);
  }
  async markDeducted(ids: string[], monthKey: string): Promise<void> {
    if (ids.length === 0) return;
    const { error } = await sb().from("advances").update({ deducted: true, deducted_in: monthKey }).in("id", ids);
    if (error) throw error;
  }
  async delete(id: string): Promise<void> {
    const { error } = await sb().from("advances").delete().eq("id", id);
    if (error) throw error;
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
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

let payrollRepo: IPayrollRepository | null = null;
let advanceRepo: IAdvanceRepository | null = null;

export function getPayrollRepo(): IPayrollRepository {
  if (payrollRepo) return payrollRepo;
  payrollRepo = isCloudEnabled() ? new SupabasePayrollRepo() : new LocalPayrollRepo();
  return payrollRepo;
}

export function getAdvanceRepo(): IAdvanceRepository {
  if (advanceRepo) return advanceRepo;
  advanceRepo = isCloudEnabled() ? new SupabaseAdvanceRepo() : new LocalAdvanceRepo();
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
