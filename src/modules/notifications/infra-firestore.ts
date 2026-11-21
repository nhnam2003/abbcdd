// Module notifications — INFRA Supabase (client).
import { getSupabaseClient } from "@/lib/supabase-client";
import { identityGetOrgId } from "@/modules/identity/container";
import { nowISO } from "@/shared/kernel/value-object";
import type { ClassNotice, Notification, NotificationDraft, NotifyPrefs } from "./domain";
import type { INoticeRepository, INotificationRepository, IPrefsRepository } from "./ports";

function sb() {
  const c = getSupabaseClient();
  if (!c) throw new Error("Chưa cấu hình Supabase.");
  return c;
}

function fromNotif(data: Record<string, unknown>): Notification {
  return {
    id: data.id as string,
    orgId: data.org_id as string,
    uid: data.uid as string,
    type: data.type as Notification["type"],
    title: data.title as string,
    body: data.body as string,
    link: (data.link as string | null) ?? undefined,
    dedupKey: data.dedup_key as string,
    read: (data.read as boolean) ?? false,
    createdAt: data.created_at as string,
  };
}

export class SupabaseNotificationRepo implements INotificationRepository {
  async listByUid(uid: string): Promise<Notification[]> {
    const orgId = identityGetOrgId();
    if (!orgId) return [];
    const { data, error } = await sb()
      .from("notifications")
      .select("*")
      .eq("uid", uid)
      .eq("org_id", orgId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return (data ?? []).map((r) => fromNotif(r as Record<string, unknown>));
  }

  async countUnread(uid: string): Promise<number> {
    return (await this.listByUid(uid)).filter((n) => !n.read).length;
  }

  async createIdempotent(draft: NotificationDraft): Promise<boolean> {
    const dup = await sb()
      .from("notifications")
      .select("id")
      .eq("dedup_key", draft.dedupKey)
      .limit(1)
      .maybeSingle();
    if (dup.error) throw dup.error;
    if (dup.data) return false;
    const { error } = await sb().from("notifications").insert({
      org_id: draft.orgId,
      uid: draft.uid,
      type: draft.type,
      title: draft.title,
      body: draft.body,
      link: draft.link ?? null,
      dedup_key: draft.dedupKey,
      created_at: draft.createdAt ?? nowISO(),
    });
    if (error) {
      if (error.code === "23505") return false;
      throw error;
    }
    return true;
  }

  async markRead(uid: string, id: string): Promise<void> {
    const { error } = await sb()
      .from("notifications")
      .update({ read: true })
      .eq("id", id)
      .eq("uid", uid);
    if (error) throw error;
  }

  async markAllRead(uid: string): Promise<void> {
    const { error } = await sb().from("notifications").update({ read: true }).eq("uid", uid).eq("read", false);
    if (error) throw error;
  }
}

export class SupabasePrefsRepo implements IPrefsRepository {
  async get(uid: string): Promise<NotifyPrefs | null> {
    const { data, error } = await sb().from("notification_prefs").select("*").eq("uid", uid).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const v = data as Record<string, unknown>;
    return {
      uid,
      orgId: v.org_id as string,
      overdueFee: (v.overdue_fee as boolean | undefined) ?? true,
      classTomorrow: (v.class_tomorrow as boolean | undefined) ?? true,
      teacherLeave: (v.teacher_leave as boolean | undefined) ?? true,
      paymentProof: (v.payment_proof as boolean | undefined) ?? true,
      autoBill: (v.auto_bill as boolean | undefined) ?? true,
      updatedAt: (v.updated_at as string | undefined) ?? undefined,
    };
  }

  async save(prefs: NotifyPrefs): Promise<void> {
    const { error } = await sb()
      .from("notification_prefs")
      .upsert({
        uid: prefs.uid,
        org_id: prefs.orgId,
        overdue_fee: prefs.overdueFee,
        class_tomorrow: prefs.classTomorrow,
        teacher_leave: prefs.teacherLeave,
        payment_proof: prefs.paymentProof,
        auto_bill: prefs.autoBill,
        updated_at: nowISO(),
      });
    if (error) throw error;
  }
}

function fromNotice(data: Record<string, unknown>): ClassNotice {
  return {
    id: data.id as string,
    orgId: data.org_id as string,
    classId: data.class_id as string,
    className: data.class_name as string,
    date: data.date as string,
    makeupDate: (data.makeup_date as string | null) ?? undefined,
    reason: (data.reason as string) ?? "",
    byUid: data.by_uid as string,
    byName: (data.by_name as string) ?? "",
    fannedOut: (data.fanned_out as boolean) ?? false,
    createdAt: data.created_at as string,
  };
}

export class SupabaseNoticeRepo implements INoticeRepository {
  async listByOrg(orgId: string): Promise<ClassNotice[]> {
    const { data, error } = await sb()
      .from("class_notices")
      .select("*")
      .eq("org_id", orgId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return (data ?? []).map((r) => fromNotice(r as Record<string, unknown>));
  }

  async listUnfanned(orgId: string): Promise<ClassNotice[]> {
    return (await this.listByOrg(orgId)).filter((n) => !n.fannedOut);
  }

  async create(input: Omit<ClassNotice, "id" | "createdAt">): Promise<ClassNotice> {
    const { data, error } = await sb()
      .from("class_notices")
      .insert({
        org_id: input.orgId,
        class_id: input.classId,
        class_name: input.className,
        date: input.date,
        makeup_date: input.makeupDate ?? null,
        reason: input.reason,
        by_uid: input.byUid,
        by_name: input.byName,
        fanned_out: input.fannedOut,
      })
      .select("*")
      .single();
    if (error) throw error;
    return fromNotice(data as Record<string, unknown>);
  }

  async markFannedOut(id: string): Promise<void> {
    const { error } = await sb().from("class_notices").update({ fanned_out: true }).eq("id", id);
    if (error) throw error;
  }
}
