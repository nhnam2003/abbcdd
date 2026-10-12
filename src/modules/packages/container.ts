// Module packages — PORTS + INFRA + CONTAINER gộp gọn.
// Bán gói, trừ buổi khi chấm, gia hạn, sổ cái. Chỉ chủ/admin.

import { collection, doc, getDocs, addDoc, updateDoc, query, where } from "firebase/firestore";
import { getFirebaseDb, isFirebaseConfigured } from "@/lib/firebase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import { PermissionError } from "@/shared/kernel/result";
import { nowISO } from "@/shared/kernel/value-object";
import {
  packageStatus, packageCovers, validatePackageInput,
  type SessionPackage, type PackageLedgerEntry,
} from "./domain";
import type { AttendanceRecord } from "@/modules/attendance/container";

export interface IPackageRepository {
  listByStudent(studentId: string): Promise<SessionPackage[]>;
  listAll(): Promise<SessionPackage[]>;
  listActive(studentId: string, classId: string, date: string): Promise<SessionPackage[]>;
  hasAnyPackage(studentId: string): Promise<boolean>;
  create(input: Omit<SessionPackage, "id" | "usedSessions" | "createdAt">): Promise<SessionPackage>;
  update(id: string, patch: Partial<Omit<SessionPackage, "id" | "createdAt">>): Promise<void>;
  addLedger(entry: Omit<PackageLedgerEntry, "id">): Promise<void>;
}

function db() {
  const d = getFirebaseDb();
  if (!d) throw new Error("Chưa cấu hình Firebase.");
  return d;
}

function pFromDoc(id: string, data: Record<string, unknown>): SessionPackage {
  return {
    id, orgId: data.orgId as string | undefined,
    studentId: data.studentId as string, studentName: data.studentName as string,
    classId: data.classId as string | undefined,
    totalSessions: data.totalSessions as number, usedSessions: (data.usedSessions as number) ?? 0,
    price: (data.price as number) ?? 0,
    startDate: data.startDate as string, expiryDate: data.expiryDate as string,
    createdAt: data.createdAt as string | undefined,
  };
}

const P_KEY = "may_guitar_packages";
function readLocal(): SessionPackage[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(P_KEY) ?? "[]") as SessionPackage[];
  } catch {
    return [];
  }
}
function writeLocal(v: SessionPackage[]): void {
  try {
    localStorage.setItem(P_KEY, JSON.stringify(v));
  } catch {}
}

class FirestorePackageRepo implements IPackageRepository {
  async listByStudent(studentId: string): Promise<SessionPackage[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const snap = await getDocs(
      query(collection(db(), "packages"), where("orgId", "==", org), where("studentId", "==", studentId))
    );
    return snap.docs.map((d) => pFromDoc(d.id, d.data()));
  }
  async listAll(): Promise<SessionPackage[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const snap = await getDocs(
      query(collection(db(), "packages"), where("orgId", "==", org))
    );
    return snap.docs.map((d) => pFromDoc(d.id, d.data()));
  }
  async listActive(studentId: string, classId: string, date: string): Promise<SessionPackage[]> {
    const all = await this.listByStudent(studentId);
    return all.filter((p) => packageStatus(p, date) === "active" && packageCovers(p, classId, date));
  }
  async hasAnyPackage(studentId: string): Promise<boolean> {
    return (await this.listByStudent(studentId)).length > 0;
  }
  async create(input: Omit<SessionPackage, "id" | "usedSessions" | "createdAt">): Promise<SessionPackage> {
    validatePackageInput(input);
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const payload = { ...input, orgId: org, usedSessions: 0, createdAt: nowISO() };
    const ref = await addDoc(collection(db(), "packages"), payload);
    return { ...input, orgId: org, usedSessions: 0, id: ref.id, createdAt: payload.createdAt };
  }
  async update(id: string, patch: Partial<Omit<SessionPackage, "id" | "createdAt">>): Promise<void> {
    await updateDoc(doc(db(), "packages", id), { ...patch });
  }
  async addLedger(entry: Omit<PackageLedgerEntry, "id">): Promise<void> {
    const org = identityGetOrgId();
    await addDoc(collection(db(), "packageLedger"), { ...entry, orgId: org ?? entry.orgId });
  }
}

class LocalPackageRepo implements IPackageRepository {
  async listByStudent(studentId: string): Promise<SessionPackage[]> {
    return readLocal().filter((p) => p.studentId === studentId);
  }
  async listAll(): Promise<SessionPackage[]> {
    return [...readLocal()];
  }
  async listActive(studentId: string, classId: string, date: string): Promise<SessionPackage[]> {
    return readLocal().filter(
      (p) => p.studentId === studentId && packageStatus(p, date) === "active" && packageCovers(p, classId, date)
    );
  }
  async hasAnyPackage(studentId: string): Promise<boolean> {
    return readLocal().some((p) => p.studentId === studentId);
  }
  async create(input: Omit<SessionPackage, "id" | "usedSessions" | "createdAt">): Promise<SessionPackage> {
    validatePackageInput(input);
    const created = { ...input, usedSessions: 0, id: `pkg-${Date.now()}`, createdAt: nowISO() };
    writeLocal([created, ...readLocal()]);
    return created;
  }
  async update(id: string, patch: Partial<Omit<SessionPackage, "id" | "createdAt">>): Promise<void> {
    writeLocal(readLocal().map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }
  async addLedger(): Promise<void> {}
}

function isCloudEnabled(): boolean {
  return isFirebaseConfigured() && getFirebaseDb() !== null;
}

let repo: IPackageRepository | null = null;
export function getPackageRepo(): IPackageRepository {
  if (repo) return repo;
  repo = isCloudEnabled() ? new FirestorePackageRepo() : new LocalPackageRepo();
  return repo;
}

function scoped<T extends { orgId?: string }>(list: T[]): T[] {
  const org = identityGetOrgId();
  if (!org) return [];
  return list.filter((x) => x.orgId === undefined || x.orgId === org);
}

// Trừ buổi sau khi lưu điểm danh. HV không dùng gói → bỏ qua im lặng.
// HV có gói nhưng hết/hết hạn → throw để UI báo đỏ (buổi đã lưu, chỉ thiếu trừ buổi).
export async function deductForAttendance(
  classId: string,
  date: string,
  records: AttendanceRecord[]
): Promise<void> {
  const r = getPackageRepo();
  const problems: string[] = [];
  // Gom theo HV để tránh đọc lặp.
  const byStudent = new Map<string, AttendanceRecord[]>();
  for (const rec of records) {
    if (rec.status === "excused") continue;
    if (!byStudent.has(rec.studentId)) byStudent.set(rec.studentId, []);
    byStudent.get(rec.studentId)!.push(rec);
  }
  for (const [studentId, recs] of byStudent) {
    const all = await r.listByStudent(studentId).catch(() => []);
    const mine = scoped(all);
    if (mine.length === 0) continue; // HV trả theo tháng, không dùng gói.
    const actives = mine.filter((p) => packageStatus(p, date) === "active" && packageCovers(p, classId, date));
    if (actives.length === 0) {
      const name = recs[0]?.studentName ?? studentId;
      const depleted = mine.some((p) => packageStatus(p, date) === "depleted");
      problems.push(
        depleted ? `${name}: hết gói buổi, bán gói mới trước` : `${name}: gói hết hạn, gia hạn trước`
      );
      continue;
    }
    const pkg = actives.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
    const deduct = Math.min(recs.length, Math.max(0, pkg.totalSessions - pkg.usedSessions));
    await r.update(pkg.id, { usedSessions: pkg.usedSessions + deduct });
    await r.addLedger({
      packageId: pkg.id,
      studentId,
      sheetId: `${classId}_${date}`,
      date,
      deducted: deduct,
      reason: `Điểm danh ${date} (${recs.length} bản ghi)`,
    });
    if (deduct < recs.length) {
      problems.push(`${recs[0]?.studentName ?? studentId}: gói chỉ còn ${deduct} buổi`);
    }
  }
  if (problems.length > 0) {
    throw new Error(problems.join("; ") + ". Buổi đã lưu, kiểm tra gói buổi.");
  }
}

// HV có gói đang dùng cho lớp này không → phí tháng bỏ qua (P1-02 + function).
export async function hasActivePackage(studentId: string, classId: string, date: string): Promise<boolean> {
  const actives = await getPackageRepo().listActive(studentId, classId, date).catch(() => []);
  return actives.length > 0;
}

export type { SessionPackage, PackageLedgerEntry };
