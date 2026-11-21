// Module teachers — PORTS + INFRA (Firestore/Local/Cached) + CONTAINER, gộp gọn.
// Pattern giống billing/attendance: adapter Firestore ràng buộc orgId, cache local,
// container lọc + gắn org + chặn chéo.

import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase-client";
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

function sb() {
  const c = getSupabaseClient();
  if (!c) throw new Error("Chưa cấu hình Supabase.");
  return c;
}

function fromDoc(data: Record<string, unknown>): Teacher {
  return {
    id: data.id as string,
    orgId: data.org_id as string | undefined,
    userId: (data.user_id as string | null) ?? undefined,
    name: data.name as string,
    phone: data.phone as string,
    email: (data.email as string) || undefined,
    specialties: (data.specialties as Teacher["specialties"]) ?? [],
    contract: data.contract as Teacher["contract"],
    availability: (data.availability as Teacher["availability"]) ?? [],
    active: (data.active as boolean) ?? true,
    createdAt: data.created_at as string | undefined,
    updatedAt: data.updated_at as string | undefined,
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

class SupabaseTeacherRepo implements ITeacherRepository {
  async list(): Promise<Teacher[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("teachers").select("*").eq("org_id", org).order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => fromDoc(r as Record<string, unknown>));
  }
  async getById(id: string): Promise<Teacher | null> {
    const org = identityGetOrgId();
    if (!org) return null;
    const { data, error } = await sb().from("teachers").select("*").eq("id", id).eq("org_id", org).maybeSingle();
    if (error) throw error;
    return data ? fromDoc(data as Record<string, unknown>) : null;
  }
  async create(input: Omit<Teacher, "id">): Promise<Teacher> {
    validateTeacherInput(input);
    const org = identityGetOrgId();
    if (!org) throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
    const row = {
      org_id: org, user_id: input.userId ?? null, name: input.name, phone: input.phone,
      email: input.email ?? null, specialties: input.specialties, contract: input.contract,
      availability: input.availability ?? [], active: input.active ?? true,
    };
    const { data, error } = await sb().from("teachers").insert(row).select("*").single();
    if (error) throw error;
    return fromDoc(data as Record<string, unknown>);
  }
  async update(id: string, patch: Partial<Omit<Teacher, "id">>): Promise<void> {
    const cur = await this.getById(id);
    if (!cur) throw new PermissionError();
    if (patch.phone) StudentPhone.create(patch.phone);
    if (patch.email !== undefined) Email.createOptional(patch.email);
    if (patch.contract) AmountVND.create(patch.contract.hourlyRate, "Rate/giờ");
    const row: Record<string, unknown> = { updated_at: nowISO() };
    if (patch.userId !== undefined) row.user_id = patch.userId;
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.phone !== undefined) row.phone = patch.phone;
    if (patch.email !== undefined) row.email = patch.email;
    if (patch.specialties !== undefined) row.specialties = patch.specialties;
    if (patch.contract !== undefined) row.contract = patch.contract;
    if (patch.availability !== undefined) row.availability = patch.availability;
    if (patch.active !== undefined) row.active = patch.active;
    const { error } = await sb().from("teachers").update(row).eq("id", id);
    if (error) throw error;
  }
  async delete(id: string): Promise<void> {
    const cur = await this.getById(id);
    if (!cur) throw new PermissionError();
    const { error } = await sb().from("teachers").delete().eq("id", id);
    if (error) throw error;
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
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

let repo: ITeacherRepository | null = null;
export function getTeacherRepo(): ITeacherRepository {
  if (repo) return repo;
  if (!isCloudEnabled()) {
    repo = new LocalTeacherRepo();
    return repo;
  }
  const cloud = new SupabaseTeacherRepo();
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
