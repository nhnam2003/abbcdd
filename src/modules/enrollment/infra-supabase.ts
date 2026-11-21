// Module enrollment — Supabase Postgres adapter (infrastructure).
// Nơi duy nhất trong module enrollment đọc/ghi bảng students + classes.

import { getSupabaseClient } from "@/lib/supabase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import { nowISO } from "@/shared/kernel/value-object";
import type { Student, GuitarClass } from "./domain";
import type { IStudentRepository, IClassRepository } from "./ports";

function sb() {
  const client = getSupabaseClient();
  if (!client) throw new Error("Chưa cấu hình Supabase.");
  return client;
}

function toStudent(row: Record<string, unknown>): Student {
  return {
    id: row.id as string,
    orgId: (row.org_id as string | null) ?? undefined,
    name: row.name as string,
    parentName: (row.parent_name as string) ?? "",
    phoneNumber: (row.phone_number as string) ?? "",
    guitarLevel: row.guitar_level as Student["guitarLevel"],
    joinDate: row.join_date as string,
    email: (row.email as string | null) ?? undefined,
    birthDate: (row.birth_date as string | null) ?? undefined,
    address: (row.address as string | null) ?? undefined,
    note: (row.note as string | null) ?? undefined,
    avatarUrl: (row.avatar_url as string | null) ?? undefined,
    createdAt: row.created_at as string | undefined,
    updatedAt: row.updated_at as string | undefined,
  };
}

function toClass(row: Record<string, unknown>): GuitarClass {
  return {
    id: row.id as string,
    orgId: (row.org_id as string | null) ?? undefined,
    name: row.name as string,
    teacherId: (row.teacher_id as string) ?? "",
    teacherName: (row.teacher_name as string) ?? "",
    studentIds: (row.student_ids as string[] | null) ?? [],
    schedule: {
      dayOfWeek: (row.schedule_day_of_week as string) ?? "",
      time: (row.schedule_time as string) ?? "",
    },
    tuitionRate: Number(row.tuition_rate ?? 0),
    active: (row.active as boolean) ?? true,
    maxStudents: (row.max_students as number | null) ?? undefined,
    branchId: (row.branch_id as string | null) ?? undefined,
    createdAt: row.created_at as string | undefined,
    updatedAt: row.updated_at as string | undefined,
  };
}

function studentRow(input: Partial<Student>, orgId?: string) {
  const row: Record<string, unknown> = {};
  if (orgId !== undefined) row.org_id = orgId;
  if (input.name !== undefined) row.name = input.name;
  if (input.parentName !== undefined) row.parent_name = input.parentName;
  if (input.phoneNumber !== undefined) row.phone_number = input.phoneNumber;
  if (input.guitarLevel !== undefined) row.guitar_level = input.guitarLevel;
  if (input.joinDate !== undefined) row.join_date = input.joinDate;
  if (input.email !== undefined) row.email = input.email;
  if (input.birthDate !== undefined) row.birth_date = input.birthDate;
  if (input.address !== undefined) row.address = input.address;
  if (input.note !== undefined) row.note = input.note;
  if (input.avatarUrl !== undefined) row.avatar_url = input.avatarUrl;
  return row;
}

function classRow(input: Partial<GuitarClass>, orgId?: string) {
  const row: Record<string, unknown> = {};
  if (orgId !== undefined) row.org_id = orgId;
  if (input.name !== undefined) row.name = input.name;
  if (input.teacherId !== undefined) row.teacher_id = input.teacherId;
  if (input.teacherName !== undefined) row.teacher_name = input.teacherName;
  if (input.studentIds !== undefined) row.student_ids = input.studentIds;
  if (input.schedule !== undefined) {
    row.schedule_day_of_week = input.schedule.dayOfWeek;
    row.schedule_time = input.schedule.time;
  }
  if (input.tuitionRate !== undefined) row.tuition_rate = input.tuitionRate;
  if (input.active !== undefined) row.active = input.active;
  if (input.maxStudents !== undefined) row.max_students = input.maxStudents;
  if (input.branchId !== undefined) row.branch_id = input.branchId;
  return row;
}

function orgChannel(table: string, cb: () => void): () => void {
  const client = getSupabaseClient();
  const orgId = identityGetOrgId();
  if (!client || !orgId) return () => {};
  const ch = client
    .channel(`${table}-${orgId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table, filter: `org_id=eq.${orgId}` },
      () => cb()
    )
    .subscribe();
  return () => {
    void client.removeChannel(ch);
  };
}

export class SupabaseStudentRepository implements IStudentRepository {
  async list(): Promise<Student[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb()
      .from("students")
      .select("*")
      .eq("org_id", org)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => toStudent(r as Record<string, unknown>));
  }

  async getById(id: string): Promise<Student | null> {
    const { data, error } = await sb().from("students").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? toStudent(data as Record<string, unknown>) : null;
  }

  async findByPhone(phone: string): Promise<Student | null> {
    const org = identityGetOrgId();
    if (!org) return null;
    const { data, error } = await sb()
      .from("students")
      .select("*")
      .eq("org_id", org)
      .eq("phone_number", phone)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data ? toStudent(data as Record<string, unknown>) : null;
  }

  async create(input: Omit<Student, "id">): Promise<Student> {
    const row = studentRow(input, input.orgId ?? identityGetOrgId());
    const { data, error } = await sb().from("students").insert(row).select("*").single();
    if (error) throw error;
    return toStudent(data as Record<string, unknown>);
  }

  async update(id: string, patch: Partial<Omit<Student, "id">>): Promise<void> {
    const row = studentRow(patch);
    row.updated_at = nowISO();
    const { error } = await sb().from("students").update(row).eq("id", id);
    if (error) throw error;
  }

  async delete(id: string): Promise<void> {
    const { error } = await sb().from("students").delete().eq("id", id);
    if (error) throw error;
  }

  subscribe(cb: (list: Student[]) => void): () => void {
    const reload = () => {
      void this.list().then(cb).catch(() => cb([]));
    };
    const unsub = orgChannel("students", reload);
    reload();
    return unsub;
  }
}

export class SupabaseClassRepository implements IClassRepository {
  async list(): Promise<GuitarClass[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb()
      .from("classes")
      .select("*")
      .eq("org_id", org)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => toClass(r as Record<string, unknown>));
  }

  async getById(id: string): Promise<GuitarClass | null> {
    const { data, error } = await sb().from("classes").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? toClass(data as Record<string, unknown>) : null;
  }

  async listActiveByTeacher(teacherId: string): Promise<GuitarClass[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb()
      .from("classes")
      .select("*")
      .eq("org_id", org)
      .eq("teacher_id", teacherId)
      .eq("active", true);
    if (error) throw error;
    return (data ?? []).map((r) => toClass(r as Record<string, unknown>));
  }

  async create(input: Omit<GuitarClass, "id">): Promise<GuitarClass> {
    const row = classRow(input, input.orgId ?? identityGetOrgId());
    const { data, error } = await sb().from("classes").insert(row).select("*").single();
    if (error) throw error;
    return toClass(data as Record<string, unknown>);
  }

  async update(id: string, patch: Partial<Omit<GuitarClass, "id">>): Promise<void> {
    const row = classRow(patch);
    row.updated_at = nowISO();
    const { error } = await sb().from("classes").update(row).eq("id", id);
    if (error) throw error;
  }

  async delete(id: string): Promise<void> {
    const { error } = await sb().from("classes").delete().eq("id", id);
    if (error) throw error;
  }

  subscribe(cb: (list: GuitarClass[]) => void): () => void {
    const reload = () => {
      void this.list().then(cb).catch(() => cb([]));
    };
    const unsub = orgChannel("classes", reload);
    reload();
    return unsub;
  }
}
