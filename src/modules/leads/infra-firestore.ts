// Module leads — INFRA Supabase (client, manager đọc pipeline org mình).
import { getSupabaseClient } from "@/lib/supabase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import type { Lead, LeadStatus } from "./domain";
import type { ILeadRepository } from "./ports";

function sb() {
  const c = getSupabaseClient();
  if (!c) throw new Error("Chưa cấu hình Supabase.");
  return c;
}

function fromDoc(data: Record<string, unknown>): Lead {
  return {
    id: data.id as string,
    orgId: data.org_id as string | undefined,
    name: data.name as string,
    phone: data.phone as string,
    course: data.course as string,
    note: (data.note as string | null) ?? undefined,
    status: (data.status as LeadStatus) ?? "new",
    consultantUid: (data.consultant_uid as string | null) ?? undefined,
    consultantName: (data.consultant_name as string | null) ?? undefined,
    trialDate: (data.trial_date as string | null) ?? undefined,
    studentId: (data.student_id as string | null) ?? undefined,
    source: "landing",
    createdMonth: (data.created_month as string) ?? (data.created_at as string ?? "").slice(0, 7),
    createdAt: (data.created_at as string) ?? "",
    updatedAt: (data.updated_at as string) ?? "",
  };
}

export class SupabaseLeadRepo implements ILeadRepository {
  async list(): Promise<Lead[]> {
    const org = identityGetOrgId();
    if (!org) return [];
    const { data, error } = await sb().from("leads").select("*").eq("org_id", org).order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => fromDoc(r as Record<string, unknown>));
  }
  async update(id: string, patch: Partial<Omit<Lead, "id">>): Promise<void> {
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.phone !== undefined) row.phone = patch.phone;
    if (patch.course !== undefined) row.course = patch.course;
    if (patch.note !== undefined) row.note = patch.note;
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.consultantUid !== undefined) row.consultant_uid = patch.consultantUid;
    if (patch.consultantName !== undefined) row.consultant_name = patch.consultantName;
    if (patch.trialDate !== undefined) row.trial_date = patch.trialDate;
    if (patch.studentId !== undefined) row.student_id = patch.studentId;
    const { error } = await sb().from("leads").update(row).eq("id", id);
    if (error) throw error;
  }
  subscribe(cb: (list: Lead[]) => void): () => void {
    const org = identityGetOrgId();
    if (!org) {
      cb([]);
      return () => {};
    }
    const client = sb();
    const reload = () => {
      void this.list().then(cb).catch(() => cb([]));
    };
    const ch = client
      .channel(`leads-${org}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "leads", filter: `org_id=eq.${org}` }, reload)
      .subscribe();
    reload();
    return () => {
      void client.removeChannel(ch);
    };
  }
}
