// Module enrollments — PORTS + INFRA + CONTAINER gộp gọn.
// Chuyển lớp / bảo lưu / nghỉ + gợi ý xếp lớp + lịch sử HV. Chỉ chủ/admin.

import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import { PermissionError } from "@/shared/kernel/result";
import { nowISO } from "@/shared/kernel/value-object";
import { holdCoversMonth, validateHold, type Enrollment, type EnrollmentStatus } from "./domain";
import { getClassRepo } from "@/modules/enrollment/container";
import { enrollStudent, unenrollStudent } from "@/modules/enrollment/use-cases";
import { isScheduleConflict } from "@/modules/enrollment/domain";

export interface IEnrollmentRepository {
  listByStudent(studentId: string): Promise<Enrollment[]>;
  listByClass(classId: string): Promise<Enrollment[]>;
  listAll(): Promise<Enrollment[]>;
  create(input: Omit<Enrollment, "id">): Promise<Enrollment>;
  update(id: string, patch: Partial<Omit<Enrollment, "id">>): Promise<void>;
}

function sb() {
  const c = getSupabaseClient();
  if (!c) throw new Error("Chưa cấu hình Supabase.");
  return c;
}

function eFromDoc(data: Record<string, unknown>): Enrollment {
  return {
    id: data.id as string, orgId: data.org_id as string | undefined,
    studentId: data.student_id as string, studentName: data.student_name as string,
    classId: data.class_id as string, className: data.class_name as string,
    status: (data.status as EnrollmentStatus) ?? "active",
    from: data.from_date as string, to: (data.to_date as string | null) ?? undefined,
    reason: (data.reason as string | null) ?? undefined,
    createdAt: data.created_at as string | undefined,
    updatedAt: data.updated_at as string | undefined,
  };
}

const E_KEY = "may_guitar_enrollments";
function readLocal(): Enrollment[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(E_KEY) ?? "[]") as Enrollment[];
  } catch {
    return [];
  }
}
function writeLocal(v: Enrollment[]): void {
  try {
    localStorage.setItem(E_KEY, JSON.stringify(v));
  } catch {}
}

class SupabaseEnrollmentRepo implements IEnrollmentRepository {
  async listByStudent(studentId: string): Promise<Enrollment[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("enrollments").select("*").eq("org_id", org).eq("student_id", studentId);
    if (error) throw error;
    return (data ?? []).map((r) => eFromDoc(r as Record<string, unknown>));
  }
  async listByClass(classId: string): Promise<Enrollment[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("enrollments").select("*").eq("org_id", org).eq("class_id", classId);
    if (error) throw error;
    return (data ?? []).map((r) => eFromDoc(r as Record<string, unknown>));
  }
  async listAll(): Promise<Enrollment[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("enrollments").select("*").eq("org_id", org);
    if (error) throw error;
    return (data ?? []).map((r) => eFromDoc(r as Record<string, unknown>));
  }
  async create(input: Omit<Enrollment, "id">): Promise<Enrollment> {
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const row = {
      org_id: org, student_id: input.studentId, student_name: input.studentName,
      class_id: input.classId, class_name: input.className, status: input.status,
      from_date: input.from, to_date: input.to ?? null, reason: input.reason ?? null,
    };
    const { data, error } = await sb().from("enrollments").insert(row).select("*").single();
    if (error) throw error;
    return eFromDoc(data as Record<string, unknown>);
  }
  async update(id: string, patch: Partial<Omit<Enrollment, "id">>): Promise<void> {
    const row: Record<string, unknown> = { updated_at: nowISO() };
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.from !== undefined) row.from_date = patch.from;
    if (patch.to !== undefined) row.to_date = patch.to;
    if (patch.reason !== undefined) row.reason = patch.reason;
    if (patch.classId !== undefined) row.class_id = patch.classId;
    if (patch.className !== undefined) row.class_name = patch.className;
    const { error } = await sb().from("enrollments").update(row).eq("id", id);
    if (error) throw error;
  }
}

class LocalEnrollmentRepo implements IEnrollmentRepository {
  async listByStudent(studentId: string): Promise<Enrollment[]> {
    return readLocal().filter((e) => e.studentId === studentId);
  }
  async listByClass(classId: string): Promise<Enrollment[]> {
    return readLocal().filter((e) => e.classId === classId);
  }
  async listAll(): Promise<Enrollment[]> {
    return [...readLocal()];
  }
  async create(input: Omit<Enrollment, "id">): Promise<Enrollment> {
    const created = { ...input, id: `enr-${Date.now()}`, createdAt: nowISO(), updatedAt: nowISO() };
    writeLocal([created, ...readLocal()]);
    return created;
  }
  async update(id: string, patch: Partial<Omit<Enrollment, "id">>): Promise<void> {
    writeLocal(readLocal().map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }
}

function isCloudEnabled(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

let repo: IEnrollmentRepository | null = null;
export function getEnrollmentRepo(): IEnrollmentRepository {
  if (repo) return repo;
  repo = isCloudEnabled() ? new SupabaseEnrollmentRepo() : new LocalEnrollmentRepo();
  return repo;
}

function scoped<T extends { orgId?: string }>(list: T[]): T[] {
  const org = identityGetOrgId();
  if (!org) return [];
  return list.filter((x) => x.orgId === undefined || x.orgId === org);
}

// HV có đang bảo lưu lớp này trong tháng không → phí tháng bỏ qua.
export async function isOnHold(studentId: string, classId: string, monthKey: string): Promise<boolean> {
  const all = await getEnrollmentRepo().listByStudent(studentId).catch(() => []);
  return scoped(all).some(
    (e) =>
      e.classId === classId &&
      e.status === "on-hold" &&
      holdCoversMonth(e.from, e.to, monthKey)
  );
}

// Chuyển lớp: đóng enrollment cũ (transferred) + mở mới (active) + cập nhật sĩ số 2 lớp.
export async function transferStudent(
  studentId: string,
  studentName: string,
  fromClassId: string,
  toClassId: string,
  toClassName: string,
  reason?: string
): Promise<void> {
  if (fromClassId === toClassId) throw new Error("Lớp đích trùng lớp hiện tại.");
  const classRepo = getClassRepo();
  const toCls = await classRepo.getById(toClassId);
  if (!toCls) throw new Error("Không tìm thấy lớp đích.");
  const max = toCls.maxStudents ?? 12;
  if (toCls.studentIds.length >= max) {
    throw new Error(`Lớp đích đã đầy (${toCls.studentIds.length}/${max}).`);
  }
  // Trùng lịch với các lớp HV đang học (trừ lớp cũ).
  const allClasses = await classRepo.list().catch(() => []);
  const others = allClasses.filter(
    (c) => c.id !== fromClassId && c.id !== toClassId && c.active && c.studentIds.includes(studentId)
  );
  const clash = others.find((c) => isScheduleConflict(c.schedule, toCls.schedule));
  if (clash) {
    throw new Error(`Trùng lịch với lớp "${clash.name}" (${clash.schedule.dayOfWeek} ${clash.schedule.time}).`);
  }
  const r = getEnrollmentRepo();
  const today = new Date().toISOString().split("T")[0];
  const existing = await r.listByStudent(studentId).catch(() => []);
  const oldRec = scoped(existing).find((e) => e.classId === fromClassId && e.status === "active");
  if (oldRec) {
    await r.update(oldRec.id, { status: "transferred", to: today, reason: reason || `Chuyển sang ${toClassName}` });
  }
  await r.create({
    studentId,
    studentName,
    classId: toClassId,
    className: toClassName,
    status: "active",
    from: today,
    reason,
  });
  await unenrollStudent(classRepo, fromClassId, studentId).catch(() => {});
  await enrollStudent(classRepo, toClassId, studentId);
}

// Bảo lưu: đánh dấu khoảng nghỉ, giữ chỗ (không gỡ khỏi lớp).
export async function holdStudent(
  studentId: string,
  studentName: string,
  classId: string,
  className: string,
  from: string,
  to: string,
  reason?: string
): Promise<void> {
  validateHold(from, to);
  const r = getEnrollmentRepo();
  await r.create({ studentId, studentName, classId, className, status: "on-hold", from, to, reason });
}

// Gợi ý xếp lớp: còn chỗ + không trùng lịch với các lớp HV đang học.
// (Lớp chưa có trường trình độ nên chưa lọc theo level — bổ sung khi schema lớp có level.)
export async function suggestClasses(studentId: string): Promise<string[]> {
  const classRepo = getClassRepo();
  const classes = await classRepo.list().catch(() => []);
  const mine = classes.filter((c) => c.studentIds.includes(studentId));
  return classes
    .filter((c) => {
      if (!c.active || c.studentIds.includes(studentId)) return false;
      const max = c.maxStudents ?? 12;
      if (c.studentIds.length >= max) return false;
      return !mine.some(
        (m) => m.active && m.id !== c.id && isScheduleConflict(m.schedule, c.schedule)
      );
    })
    .map((c) => c.id);
}

export type { Enrollment, EnrollmentStatus };
