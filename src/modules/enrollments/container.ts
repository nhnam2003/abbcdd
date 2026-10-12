// Module enrollments — PORTS + INFRA + CONTAINER gộp gọn.
// Chuyển lớp / bảo lưu / nghỉ + gợi ý xếp lớp + lịch sử HV. Chỉ chủ/admin.

import { collection, doc, getDocs, addDoc, updateDoc, query, where } from "firebase/firestore";
import { getFirebaseDb, isFirebaseConfigured } from "@/lib/firebase-client";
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

function db() {
  const d = getFirebaseDb();
  if (!d) throw new Error("Chưa cấu hình Firebase.");
  return d;
}

function eFromDoc(id: string, data: Record<string, unknown>): Enrollment {
  return {
    id, orgId: data.orgId as string | undefined,
    studentId: data.studentId as string, studentName: data.studentName as string,
    classId: data.classId as string, className: data.className as string,
    status: (data.status as EnrollmentStatus) ?? "active",
    from: data.from as string, to: data.to as string | undefined,
    reason: data.reason as string | undefined,
    createdAt: data.createdAt as string | undefined,
    updatedAt: data.updatedAt as string | undefined,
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

class FirestoreEnrollmentRepo implements IEnrollmentRepository {
  async listByStudent(studentId: string): Promise<Enrollment[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const snap = await getDocs(
      query(collection(db(), "enrollments"), where("orgId", "==", org), where("studentId", "==", studentId))
    );
    return snap.docs.map((d) => eFromDoc(d.id, d.data()));
  }
  async listByClass(classId: string): Promise<Enrollment[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const snap = await getDocs(
      query(collection(db(), "enrollments"), where("orgId", "==", org), where("classId", "==", classId))
    );
    return snap.docs.map((d) => eFromDoc(d.id, d.data()));
  }
  async listAll(): Promise<Enrollment[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const snap = await getDocs(query(collection(db(), "enrollments"), where("orgId", "==", org)));
    return snap.docs.map((d) => eFromDoc(d.id, d.data()));
  }
  async create(input: Omit<Enrollment, "id">): Promise<Enrollment> {
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const payload = { ...input, orgId: org, createdAt: nowISO(), updatedAt: nowISO() };
    const ref = await addDoc(collection(db(), "enrollments"), payload);
    return { ...input, orgId: org, id: ref.id, createdAt: payload.createdAt, updatedAt: payload.updatedAt };
  }
  async update(id: string, patch: Partial<Omit<Enrollment, "id">>): Promise<void> {
    await updateDoc(doc(db(), "enrollments", id), { ...patch, updatedAt: nowISO() });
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
  return isFirebaseConfigured() && getFirebaseDb() !== null;
}

let repo: IEnrollmentRepository | null = null;
export function getEnrollmentRepo(): IEnrollmentRepository {
  if (repo) return repo;
  repo = isCloudEnabled() ? new FirestoreEnrollmentRepo() : new LocalEnrollmentRepo();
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
