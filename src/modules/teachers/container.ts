// Module teachers — PORTS + INFRA (Firestore/Local/Cached) + CONTAINER, gộp gọn.
// Pattern giống billing/attendance: adapter Firestore ràng buộc orgId, cache local,
// container lọc + gắn org + chặn chéo.

import { collection, doc, getDocs, getDoc, addDoc, updateDoc, deleteDoc, query, where, orderBy } from "firebase/firestore";
import { getFirebaseDb, isFirebaseConfigured } from "@/lib/firebase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import { PermissionError } from "@/shared/kernel/result";
import { nowISO } from "@/shared/kernel/value-object";
import { StudentPhone, Email, AmountVND } from "@/shared/kernel/value-object";
import { ValidationError } from "@/shared/kernel/result";
import { SPECIALTIES, type Teacher, type ContractType } from "./domain";

export interface ITeacherRepository {
  list(): Promise<Teacher[]>;
  getById(id: string): Promise<Teacher | null>;
  create(input: Omit<Teacher, "id">): Promise<Teacher>;
  update(id: string, patch: Partial<Omit<Teacher, "id">>): Promise<void>;
  delete(id: string): Promise<void>;
}

export function validateTeacherInput(input: Omit<Teacher, "id" | "createdAt" | "updatedAt">): void {
  if (!input.name.trim()) throw new ValidationError("Vui lòng nhập tên giáo viên.");
  StudentPhone.create(input.phone);
  Email.createOptional(input.email);
  if (!input.specialties.length) throw new ValidationError("Chọn ít nhất 1 chuyên môn.");
  if (!input.specialties.every((s) => (SPECIALTIES as string[]).includes(s))) {
    throw new ValidationError("Chuyên môn không hợp lệ.");
  }
  if (!["fulltime", "parttime", "freelance"].includes(input.contract.type)) {
    throw new ValidationError("Loại hợp đồng không hợp lệ.");
  }
  AmountVND.create(input.contract.hourlyRate, "Rate/giờ");
  if (input.contract.from > input.contract.to) throw new ValidationError("Ngày kết thúc phải sau ngày bắt đầu.");
}

function db() {
  const d = getFirebaseDb();
  if (!d) throw new Error("Chưa cấu hình Firebase.");
  return d;
}

function fromDoc(id: string, data: Record<string, unknown>): Teacher {
  return {
    id,
    orgId: data.orgId as string | undefined,
    userId: data.userId as string | undefined,
    name: data.name as string,
    phone: data.phone as string,
    email: (data.email as string) || undefined,
    specialties: (data.specialties as Teacher["specialties"]) ?? [],
    contract: data.contract as Teacher["contract"],
    availability: (data.availability as Teacher["availability"]) ?? [],
    active: (data.active as boolean) ?? true,
    createdAt: data.createdAt as string | undefined,
    updatedAt: data.updatedAt as string | undefined,
  };
}

const T_KEY = "may_guitar_teachers";
function readLocal(): Teacher[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(T_KEY) ?? "[]") as Teacher[];
  } catch {
    return [];
  }
}
function writeLocal(v: Teacher[]): void {
  try {
    localStorage.setItem(T_KEY, JSON.stringify(v));
  } catch {}
}

class FirestoreTeacherRepo implements ITeacherRepository {
  async list(): Promise<Teacher[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const snap = await getDocs(
      query(collection(db(), "teachers"), where("orgId", "==", org), orderBy("createdAt", "desc"))
    );
    return snap.docs.map((d) => fromDoc(d.id, d.data()));
  }
  async getById(id: string): Promise<Teacher | null> {
    const s = await getDoc(doc(db(), "teachers", id));
    if (!s.exists()) return null;
    const t = fromDoc(s.id, s.data());
    const org = identityGetOrgId();
    if (t.orgId !== undefined && t.orgId !== org) return null;
    return t;
  }
  async create(input: Omit<Teacher, "id">): Promise<Teacher> {
    validateTeacherInput(input);
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const payload = { ...input, orgId: org, createdAt: nowISO(), updatedAt: nowISO() };
    const ref = await addDoc(collection(db(), "teachers"), payload);
    return { ...input, orgId: org, id: ref.id, createdAt: payload.createdAt, updatedAt: payload.updatedAt };
  }
  async update(id: string, patch: Partial<Omit<Teacher, "id">>): Promise<void> {
    const cur = await this.getById(id);
    if (!cur) throw new PermissionError();
    if (patch.phone) StudentPhone.create(patch.phone);
    if (patch.email !== undefined) Email.createOptional(patch.email);
    if (patch.contract) AmountVND.create(patch.contract.hourlyRate, "Rate/giờ");
    await updateDoc(doc(db(), "teachers", id), { ...patch, updatedAt: nowISO() });
  }
  async delete(id: string): Promise<void> {
    const cur = await this.getById(id);
    if (!cur) throw new PermissionError();
    await deleteDoc(doc(db(), "teachers", id));
  }
}

class LocalTeacherRepo implements ITeacherRepository {
  async list(): Promise<Teacher[]> {
    return [...readLocal()];
  }
  async getById(id: string): Promise<Teacher | null> {
    return readLocal().find((t) => t.id === id) ?? null;
  }
  async create(input: Omit<Teacher, "id">): Promise<Teacher> {
    validateTeacherInput(input);
    const created = { ...input, id: `tch-${Date.now()}` };
    writeLocal([created, ...readLocal()]);
    return created;
  }
  async update(id: string, patch: Partial<Omit<Teacher, "id">>): Promise<void> {
    writeLocal(readLocal().map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }
  async delete(id: string): Promise<void> {
    writeLocal(readLocal().filter((t) => t.id !== id));
  }
}

function isCloudEnabled(): boolean {
  return isFirebaseConfigured() && getFirebaseDb() !== null;
}

let repo: ITeacherRepository | null = null;
export function getTeacherRepo(): ITeacherRepository {
  if (repo) return repo;
  if (!isCloudEnabled()) {
    repo = new LocalTeacherRepo();
    return repo;
  }
  const cloud = new FirestoreTeacherRepo();
  const local = new LocalTeacherRepo();
  const scoped = (list: Teacher[]) => {
    const org = identityGetOrgId();
    if (!org) return [];
    return list.filter((t) => t.orgId === undefined || t.orgId === org);
  };
  repo = {
    list: async () => {
      try {
        const l = await cloud.list();
        writeLocal(l);
        return scoped(l);
      } catch {
        return local.list();
      }
    },
    getById: (id) => cloud.getById(id).catch(() => local.getById(id)),
    create: (input) => cloud.create(input).catch(() => local.create(input)),
    update: (id, p) => cloud.update(id, p),
    delete: (id) => cloud.delete(id).catch(() => local.delete(id)),
  };
  return repo;
}

export type { Teacher, ContractType };
export type { TeacherContract, Availability, Specialty } from "./domain";
